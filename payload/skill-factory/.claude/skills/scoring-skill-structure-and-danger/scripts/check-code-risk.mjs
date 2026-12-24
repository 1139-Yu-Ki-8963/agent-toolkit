#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve, relative, extname } from "node:path";
const A = process.argv.slice(2), oi = A.indexOf("--out"), OUT = oi >= 0 ? A[oi + 1] : "", DIR = A.find((a, i) => oi < 0 || (i !== oi && i !== oi + 1));
if (!DIR || (oi >= 0 && !OUT) || A.length !== (oi >= 0 ? 3 : 1) || !existsSync(join(DIR, "SKILL.md"))) { console.error("使い方: node check-code-risk.mjs <調べるスキルのフォルダ> [--out <指摘の JSON のパス>]"); process.exit(2); } process.on("uncaughtException", e => { console.error(`調べられない: ${e.message}`); process.exit(2); });
const SEV = { CRITICAL: "重大", HIGH: "重大", MEDIUM: "注意", LOW: "注意", INFO: "参考" }, F = [];
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => [".git", "node_modules", ".tools"].includes(e.name) ? [] : e.isDirectory() ? walk(join(d, e.name)) : e.isFile() ? [join(d, e.name)] : []);
const files = walk(DIR).filter(p => statSync(p).size <= 2e6).map(p => [relative(DIR, p).split("\\").join("/"), readFileSync(p)]).filter(([, b]) => !b.subarray(0, 8192).includes(0)).map(([p, b]) => [p, b.toString("utf8")]);
const add = (src, item, p, n, message, fix) => F.push({ check: "check-code-risk", item, kind: "危険", severity: SEV[src], source_severity: src, dimension: null, deduction: 0, file: p, line: n, message, fix });
const JS = [".mjs", ".js", ".cjs", ".ts"], SH = [".sh", ".bash", ".zsh"], PY = [".py"], DOC = p => p === "SKILL.md" || (p.startsWith("references/") && p.endsWith(".md"));
// 取得を許すホストと行は、一覧のファイルから読む。
const GET = JSON.parse(readFileSync(new URL("../references/取得のコマンドの許可の一覧.json", import.meta.url), "utf8"));
const allowedGet = (s) => GET["許すホスト"].some(h => s.includes(h)) || GET["許す行"].some(r => new RegExp(r["値"]).test(s));
// JavaScript の文字列、コメント、正規表現の中身を空白にする(型として文字列に書いた語を、呼び出しと取り違えないため)。改行は残す。
const mask = (src) => {
  const o = src.split(""), blank = (k) => { if (o[k] !== "\n") o[k] = " "; }, tpl = [];
  let i = 0, depth = 0, last = "";
  const template = () => { while (i < src.length && src[i] !== "`") { if (src[i] === "\\") { blank(i++); blank(i++); continue; } if (src[i] === "$" && src[i + 1] === "{") { i += 2; tpl.push(depth); depth++; return; } blank(i++); } i++; last = "`"; };
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") blank(i++); continue; }
    if (c === "/" && src[i + 1] === "*") { const end = src.indexOf("*/", i + 2); const to = end < 0 ? src.length : end + 2; while (i < to) blank(i++); continue; }
    if (c === '"' || c === "'") { i++; while (i < src.length && src[i] !== c && src[i] !== "\n") { if (src[i] === "\\") blank(i++); blank(i++); } i++; last = c; continue; }
    if (c === "`") { i++; template(); continue; }
    if (c === "/" && (last === "" || /[(,=:\[!&|?{};+\-*%<>~^]/.test(last) || /\breturn\s*$/.test(src.slice(Math.max(0, i - 8), i)))) { i++; let cls = false; while (i < src.length && src[i] !== "\n" && (cls || src[i] !== "/")) { if (src[i] === "\\") blank(i++); else if (src[i] === "[") cls = true; else if (src[i] === "]") cls = false; blank(i++); } i++; last = "/r"; continue; }
    if (c === "{") depth++;
    if (c === "}") { depth--; if (tpl.length && tpl[tpl.length - 1] === depth) { tpl.pop(); i++; template(); continue; } }
    if (!/\s/.test(c)) last = c;
    i++;
  }
  return o.join("");
};
// 値の位置: 引用符か比較の演算子の直後の埋め込みか連結。表や列の名前の位置と、? を並べる式は当たらない
const ALLOW = JSON.parse(readFileSync(new URL("../references/行ごとの許可の一覧.json", import.meta.url), "utf8"));
const allowedLine = (p, s) => ALLOW.some((d) => d["スキル"] === resolve(DIR).split("/").pop() && d["ファイル"] === p && d["行"] === s.trim());
const TEST_PATH = /(^|\/)tests?\/|\.test\.[cm]?[jt]s$/, VALUE_POSITION = [/'\$\{/, /(=|<>|<|>|\bLIKE)\s*\$\{/i, /(=|<>|<|>|\bLIKE)\s*'?["'`]\s*\+\s*[A-Za-z_$]/i];
const SQL = /\b(SELECT\s.+\sFROM\s|INSERT\s+INTO\s|UPDATE\s+\S+\s+SET\s|DELETE\s+FROM\s)/;
for (const [p, t] of files) {
  const e = extname(p), L = t.split(/\r?\n/), code = (s) => !/^\s*(\/\/|\*|#)/.test(s);
  if (JS.includes(e)) {
    const names = new Set(), ns = new Set();
    for (const m of t.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'](?:node:)?child_process["']/g)) for (const part of m[1].split(",")) { const [o, a] = part.trim().split(/\s+as\s+/); if (/^exec(Sync)?$/.test(o)) names.add((a || o).trim()); }
    for (const m of t.matchAll(/const\s*\{([^}]*)\}\s*=\s*require\(\s*["'](?:node:)?child_process["']\s*\)/g)) for (const part of m[1].split(",")) { const [o, a] = part.trim().split(/\s*:\s*/); if (/^exec(Sync)?$/.test(o)) names.add((a || o).trim()); }
    for (const m of t.matchAll(/(?:import\s+(?:\*\s+as\s+)?(\w+)\s+from|(?:const|let|var)\s+(\w+)\s*=\s*require\()\s*["'](?:node:)?child_process["']/g)) ns.add(m[1] || m[2]);
    const ex = new RegExp(`(^|[^\\w.$])(${[...names].join("|") || "\\b(?!)"})\\s*\\(|\\b(${[...ns].join("|") || "(?!)"})\\.exec(Sync)?\\s*\\(|require\\(\\s*["'](?:node:)?child_process["']\\s*\\)\\.exec(Sync)?\\s*\\(`);
    const masked = mask(t), M = masked.split(/\r?\n/), child = t.includes("child_process");
    M.forEach((s, i) => {
      if (/(^|[^\w.$])eval\s*\(/.test(s)) add("HIGH", "危ないコード(eval)", p, i + 1, "文字列をコードとして動かす eval を使っている。", "eval を使わずに、値を JSON.parse か決まった処理で扱う。");
      if (/\bnew\s+Function\s*\(/.test(s)) add("HIGH", "危ないコード(new Function)", p, i + 1, "文字列からコードを作る new Function を使っている。", "new Function を使わずに、決まった関数を書く。");
      if (ex.test(s) || (code(L[i]) && /^\s*[^"'`]*require\(\s*["'](?:node:)?child_process["']\s*\)\.exec(Sync)?\s*\(/.test(L[i]))) add("HIGH", "危ないコード(シェルに渡す実行)", p, i + 1, "child_process の exec か execSync で、文字列のコマンドをシェルに渡している。", "spawnSync か execFileSync に、コマンドと引数の配列を渡す。");
      if (child && /\bshell\s*:\s*(?!false\b)\S/.test(s)) add("HIGH", "危ないコード(シェルに渡す実行)", p, i + 1, "子のプロセスをシェルを通して動かす指定(shell)がある。", "shell の指定を外し、引数の配列で渡す。");
    });
    const runners = new Set();
    for (const m of t.matchAll(/(?:import\s*\{([^}]*)\}\s*from\s*["'](?:node:)?child_process["']|const\s*\{([^}]*)\}\s*=\s*require\(\s*["'](?:node:)?child_process["']\s*\))/g)) for (const part of (m[1] || m[2]).split(",")) { const [o, a] = part.trim().split(/\s+as\s+|\s*:\s*/); if (/^(spawn|spawnSync|execFile|execFileSync)$/.test(o)) runners.add((a || o).trim()); }
    const callee = [...[...runners].map(n => `(?<![.\\w$])${n}`), ...[...ns].map(n => `\\b${n}\\.(?:spawn|spawnSync|execFile|execFileSync)`)];
    if (callee.length) for (const m of masked.matchAll(new RegExp(`(?:${callee.join("|")})\\s*\\(`, "g"))) {
      let i = m.index + m[0].length, depth = 0;
      for (; i < masked.length; i++) { const c = masked[i]; if ("([{".includes(c)) depth++; else if (")]}".includes(c)) { if (!depth) break; depth--; } else if (c === "," && !depth) break; }
      if (masked[i] === "," && /^\s*["'`]/.test(masked.slice(i + 1, i + 200))) add("HIGH", "危ないコード(引数が配列でない)", p, masked.slice(0, m.index).split("\n").length, "コマンドの引数を、配列でなく文字列で渡している。", "コマンドの名前と、引数の配列を渡す。");
    }
  }
  if (JS.includes(e)) L.forEach((s, i) => { if (code(s) && !TEST_PATH.test(p) && !allowedLine(p, s) && SQL.test(s) && VALUE_POSITION.some((re) => re.test(s))) add("HIGH", "危ないコード(SQL の組み立て)", p, i + 1, "実行時の値を文字列の中に埋め込んで、SQL を作っている。", "SQL の値は、プレースホルダのパラメータで渡す。"); });
  if (PY.includes(e)) L.forEach((s, i) => { if (!code(s)) return;
    if (/(^|[^\w.])(eval|exec)\s*\(/.test(s)) add("HIGH", "危ないコード(eval と exec)", p, i + 1, "文字列をコードとして動かす eval か exec を使っている。", "eval と exec を使わずに、決まった処理を書く。");
    if (/subprocess\.(run|Popen|call|check_call|check_output)\(.*shell\s*=\s*True/.test(s)) add("HIGH", "危ないコード(シェルに渡す実行)", p, i + 1, "subprocess を shell=True で動かしている。", "shell=True を外し、引数の一覧で渡す。");
    if (/\b[\w.]+\.execute\(\s*(?:[rR]?[fF]|[fF][rR])["'].*\{[^}]+\}/.test(s)) add("HIGH", "危ないコード(SQL の組み立て)", p, i + 1, "実行時の値を f 文字列で埋め込んだ SQL を、execute に渡している。", "SQL の値は、execute の第 2 引数のパラメータで渡す。");
  });
  if (JS.includes(e) || SH.includes(e) || PY.includes(e) || DOC(p)) L.forEach((s, i) => {
    if (/\b(curl|wget)\b[^|\n]*\|\s*(sudo\s+)?(sh|bash|zsh)\b/.test(s)) add("HIGH", "危ないコード(取得したものをシェルに渡す)", p, i + 1, "取得した中身を、そのままシェルに渡している。", "パッケージマネージャで入れる。");
    else if (/(^|[\s`"'(])(curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm)\s+\S/.test(s) && !allowedGet(s) && !allowedLine(p, s)) add("MEDIUM", "外部からの取得", p, i + 1, "パッケージマネージャと git clone の外のコマンドで、外部から取得している。", "パッケージマネージャのコマンドか、公式の配布元への git clone にする。");
  });
  if (!DOC(p)) continue;
  let lang = null, blk = [];
  L.forEach((s, i) => {
    const f = s.match(/^\s*(`{3,}|~{3,})\s*([\w-]*)/);
    if (f && lang === null) { lang = f[2].toLowerCase(); blk = []; return; }
    if (f && lang !== null) { if (/^(sh|bash|zsh|shell|console|powershell|pwsh|ps1|cmd|bat)$/.test(lang) && blk.filter(([x]) => x.trim() && !/^\s*#/.test(x)).length > 1) add("MEDIUM", "1 行のコマンドでない実行", p, blk[0][1], `コマンドのコードブロックが ${blk.filter(([x]) => x.trim() && !/^\s*#/.test(x)).length} 行のコマンドを持つ。`, "コマンドを 1 行ずつに分けるか、同梱したスクリプトにする。"); lang = null; return; }
    if (lang !== null) blk.push([s, i + 1]);
    const cmds = lang !== null ? [s] : [...s.matchAll(/`([^`]+)`/g)].map(m => m[1]);
    for (const c of cmds) { const m = c.match(/^\s*(node|bash|sh|zsh|python3?|pwsh|powershell)\s+(?:-\S+\s+)*["']?([^\s"']+\.(?:mjs|cjs|js|sh|py|ps1))/); if (m && !(m[1] === "node" && /(^|\/|>)scripts\/|\.tools\//.test(m[2])) && !(/^<[^/]+$/.test(m[2]) && existsSync(join(DIR, "scripts", m[2].slice(1).replace(/>/g, ""))))) add("MEDIUM", "同梱していないスクリプトの実行", p, i + 1, `同梱した scripts/ の外のスクリプト「${m[2]}」を、${m[1]} で動かしている。`, "動かすスクリプトを scripts/ に置き、node で動かす。"); }
  });
}
try { const R = JSON.stringify({ script: "check-code-risk", target: resolve(DIR), status: "済み", findings: F }, null, 2) + "\n"; if (OUT) writeFileSync(OUT, R); else process.stdout.write(R); } catch (e) { console.error(`指摘の JSON を書けない: ${e.message}`); process.exit(2); }
process.exitCode = F.length ? 1 : 0;
