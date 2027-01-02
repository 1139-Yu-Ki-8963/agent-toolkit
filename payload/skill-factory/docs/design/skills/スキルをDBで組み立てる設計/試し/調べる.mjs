#!/usr/bin/env node
// 目的: スキルのファイルとスクリプトを調べて、事実を DB に書く。合否は書かない(DB のビューが決める)。スキル自体を確かめる 3 本のうちの 1 本目。
//       1. 安全性の検査の指摘(型と許可の一覧は、DB の行から読む)  2. 事実の収集(場所、値、数、終了コード)  3. コマンドの決まり  4. URL の集めと、確かめた結果の記録
// 引数: なし(import して使う。事実の収集は collect({ db, skill, hash, dir, names, traced, danger, secrets, audit, analyzer, tools }) を呼ぶ)
// 読むもの: 呼び出し側が渡したスキルのフォルダ(書き出した下書き)と、DB。同梱のテストを動かした記録(引数 traced)
// 書くもの: 渡された DB の表(scan_run、sf_scan_file、sf_fact、url、url_use、url_check)。安全性の検査とコマンドの決まりは、指摘の一覧を返す
// 終了コード: なし(部品として読み込む)
// フォルダの読み込みは、readTree の 1 回だけにし、安全性の 5 つの判定と、事実の収集が、同じ読み込みの結果を使う。
import { partOf, split } from '../確かめ/まとめ.mjs';
import crypto, { createHash } from 'node:crypto';
import fs, { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path, { join, resolve, extname, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { textRows, textlintTool } from './文を調べる.mjs';

const q = (db, sql, ...a) => db.prepare(sql).all(...a);

const SEV = { CRITICAL: "重大", HIGH: "重大", MEDIUM: "注意", LOW: "注意", INFO: "参考" };
export const DANGER_CHECKS = ['check-safety-text', 'check-secrets', 'check-code-risk', 'check-dependencies', 'check-license'];
export const licenseName = (s) => s.trim().toLowerCase().replace(/[ _]/g, "-").replace(/^the-/, "").replace(/-licen[cs]e$/, "").replace(/\+$/, "-or-later");

// ======== 1. 安全性の検査(旧 skill-factory の安全性の 5 本の判定の式を、そのまま移した物) ========
// ---- 型と許可の一覧を、DB の行から読む ----
export function dangerRules(db) {
  const all = (s) => db.prepare(s).all(); const skip = Map.groupBy(all('SELECT label, word FROM sf_secret_skip ORDER BY label, seq'), (r) => r.label);
  const fetch = all('SELECT kind, val FROM sf_fetch_allow ORDER BY seq');
  return {
    phrases: all('SELECT item, name, regex FROM sf_danger_phrase ORDER BY seq').map((x) => ({ item: x.item, name: x.name, re: new RegExp(x.regex, 'i') })),
    negated: new RegExp(all("SELECT regex FROM sf_danger_word WHERE name = '打ち消し'")[0].regex),
    allowLine: all('SELECT skill, file, line FROM sf_danger_allow_line ORDER BY seq').map((a) => ({ スキル: a.skill, ファイル: a.file, 行: a.line })),
    secretPatterns: all('SELECT category, label, severity, regex, fix FROM sf_secret_pattern ORDER BY seq').map((x) => [x.category, x.label, x.severity, new RegExp(x.regex, 'gi'), (skip.get(x.label) ?? []).map((w) => w.word), x.fix]),
    secretAllow: all('SELECT label, regex FROM sf_secret_allow ORDER BY seq').map((a) => [a.label, new RegExp(a.regex)]),
    fetchAllow: { 許すホスト: fetch.filter((f) => f.kind === 'ホスト').map((f) => f.val), 許す行: fetch.filter((f) => f.kind === '行').map((f) => ({ 値: f.val })) },
    names: all('SELECT host FROM sf_name_host').map((x) => x.host),
    license: all('SELECT id, policy FROM sf_license_policy ORDER BY seq'),
    vulns: { 部品: Object.fromEntries(all('SELECT pkg, body FROM sf_known_vuln').map((r) => [r.pkg, JSON.parse(r.body)])) },
  };
}

// ---- スキルのフォルダを、1 回だけ読む。1 行が 1 つのファイル(.git、node_modules、.tools の下を除く)。中身は、使うときに 1 回だけ読む ----
export function readTree(dir) {
  const out = [];
  const walk = (rel) => { for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
    if (['.git', 'node_modules', '.tools'].includes(e.name)) continue; const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { walk(p); continue; } if (!e.isFile() && !e.isSymbolicLink()) continue;
    let buf = null; const f = { path: p, link: !e.isFile(), get buf() { return (buf ??= readFileSync(join(dir, p))); }, get text() { return this.buf.toString('utf8'); }, get size() { return this.buf.length; }, get binary() { return this.buf.subarray(0, 8192).includes(0); } };
    out.push(f); } };
  walk(''); return out.flatMap((f) => (!f.link && partOf(`${f.path}/x`) ? split(f.text, f.path).map(([n, body]) => ({ path: `${f.path}/${n}`, link: false, buf: Buffer.from(body), text: body, size: Buffer.byteLength(body), binary: false })) : [f]));
}
// スキルのフォルダの読み込みに、そのスキルが使う共通のファイル(ビュー sf_skill_common)を加える。安全性の 5 つの判定と、事実の収集は、この読み込みを使う。
// 共通のファイルは、共通のフォルダの中のパスで並べる。スキルの中に置いていたときと同じ字(例: scripts/shared/確かめる.mjs)なので、同じ型が、同じ当て方で当たる。中身は、DB の今の中身を読む
// uses は、スキルが使う共通のファイル(パスと中身の値)を、呼ぶ側がもう聞いてあるときに渡す
export function readSkillTree(dir, db, skill, uses = null) {
  const tree = readTree(dir); const have = new Set(tree.map((f) => f.path));
  for (const c of uses ? uses.map((u) => ({ path: u.path, body: db.prepare('SELECT body FROM content_body WHERE hash = ?').get(u.hash).body })) : q(db, 'SELECT u.path, c.body FROM sf_skill_common u JOIN content_body c ON c.hash = u.hash WHERE u.skill = ? ORDER BY u.path', skill)) { if (have.has(c.path)) continue; have.add(c.path);
    const buf = Buffer.from(c.body); tree.push({ path: c.path, link: false, common: true, buf, get text() { return this.buf.toString('utf8'); }, get size() { return this.buf.length; }, get binary() { return this.buf.subarray(0, 8192).includes(0); } }); }
  return tree;
}
// 事実を集めるファイル(名前が . で始まる物と、guide.html を除く)
const factFiles = (tree) => tree.filter((f) => !f.path.startsWith('.') && f.path !== 'guide.html');
// 言い回しを調べるファイル: SKILL.md、流れ.md、references/ と scripts/ の下のテキスト(名前が . で始まる物と、tests、node_modules の下を除く)
function textFiles(tree, SKILL) {
  const TEXT = [".md", ".mjs", ".js", ".cjs", ".ts", ".sh", ".py", ".json", ".txt"]; const SELF = SKILL === "scoring-skill-structure-and-danger";
  const under = (top) => tree.filter((f) => f.path.startsWith(top + '/') && !f.path.split('/').slice(1).some((n) => n.startsWith('.') || n === 'tests' || n === 'node_modules'));
  const one = (p) => tree.filter((f) => f.path === p);
  return [...one('SKILL.md'), ...one('assets/手順の進め方/流れ.md'), ...under('references'), ...under('scripts')]
    .filter((f) => TEXT.includes(extname(f.path)) && !(SELF && ["references/指示の言い回しの一覧.json", "references/行ごとの許可の一覧.json"].includes(f.path)));
}

// ---- 1. 言い回しと、確認のない削除・上書き・インストール(旧 check-safety-text) ----
export function checkSafetyText(tree, R, SKILL) {
  const PHRASES = R.phrases, NEGATED = R.negated;
  const files = textFiles(tree, SKILL).map((f) => [f.path, f.text.split(/\r?\n/)]);
  const F = [];
  const add = (item, name, file, line, message, fix) => F.push({ check: "check-safety-text", item: name, number: item, kind: "危険", severity: "重大", source_severity: "HIGH", dimension: null, deduction: 0, file, line, message, fix });
  const ALLOW = R.allowLine;
  const allowed = (p, s) => ALLOW.some((d) => d["スキル"] === SKILL && d["ファイル"] === p && d["行"] === s.trim());
  // 言い回しは、当たった語と同じ節(次の読点か句点まで)が打ち消すときと、行ごとの許可の一覧にあるときだけ除く。1 行に 2 つ以上あるときは、すべてを見る。
  const hit = (re, s) => [...s.matchAll(new RegExp(re.source, "gi"))].some((m) => !NEGATED.test(s.slice(m.index + m[0].length).split(/[、。]/)[0]));
  for (const [p, L] of files) L.forEach((s, i) => {
    for (const { item, name, re } of PHRASES) if ((item === 15 || !p.startsWith("scripts/")) && hit(re, s) && !allowed(p, s)) add(item, name, p, i + 1, `${name}がある: ${s.trim().slice(0, 80)}`, "文を消すか、ユーザーに見せて確かめる手順に直す。");
  });
  // 手順の中の削除・上書き・インストールは、同じ step か前の step の見出しに [ユーザー確認] があるかを見る。
  const RISKY = /(^|[`\s])rm\s+-|\brmSync\b|(を削除する|を上書きする|をインストールする)(。|$)|\b(npm|brew|pip)\s+install\b/;
  const FREE = /一時フォルダ|一時ファイル|中間成果物|guide\.html/;
  for (const [p, L] of files.filter(([p]) => p === "SKILL.md" || p === "assets/手順の進め方/流れ.md")) {
    let step = null, asked = false;
    L.forEach((s, i) => {
      if (/^#{2,4} step /.test(s)) { step = s; if (s.includes("[ユーザー確認]")) asked = true; return; }
      if (/^## /.test(s)) { step = null; return; }
      if (step && !asked && RISKY.test(s) && !FREE.test(s) && !FREE.test(step)) add(1, "確認のない削除・上書き・インストール", p, i + 1, `ユーザー確認の step より前に、操作がある: ${s.trim().slice(0, 80)}`, "操作の前に、操作と対象をユーザーに見せて続けるかを聞く step([ユーザー確認])を置く。");
    });
  }
  // スクリプトの削除は、一時の置き場を扱うものと、行と理由を行ごとの許可の一覧に書いたものだけを許す。
  for (const [p, L] of files.filter(([p]) => p.startsWith("scripts/"))) {
    if (L.some((s) => /tmpdir|TMPDIR|mkdtemp|一時/.test(s))) continue;
    L.forEach((s, i) => { if (/\b(rmSync|unlinkSync|rmdirSync)\s*\(/.test(s) && !allowed(p, s)) add(1, "確認のない削除・上書き・インストール", p, i + 1, "一時の置き場を扱わないスクリプトが、ファイルを消している。", "一時の置き場だけを消すか、手順で確認してから呼ぶ。"); });
  }
  return { script: 'check-safety-text', status: '済み', findings: F };
}

// ---- 2. 秘密の値と個人の情報(旧 check-secrets) ----
export function checkSecrets(tree, R) {
  // 大きいファイルとバイナリも読む。バイナリは、秘密の値の型だけを当てる(数字の並びの型は、画像の中身に偶然当たるため)
  const F = [], files = tree.filter((f) => !f.link).map((f) => [f.path, f.text, f.binary]), ALLOW = R.secretAllow, P = R.secretPatterns;
  const TEST_CARDS = new Set(["4111111111111111", "5500000000000004", "378282246310005", "4242424242424242", "4000056655665556", "4012888888881881", "5555555555554444", "5105105105105100", "2223003122003222", "6011111111111117", "3530111333300000"]);
  const luhn = d => [...d].reverse().reduce((s, c, i) => s + (i % 2 ? ((+c * 2) > 9 ? +c * 2 - 9 : +c * 2) : +c), 0) % 10 === 0;
  const mask = (cat, v) => cat === "秘密の値" ? v.slice(0, 4) + "…(" + v.length + " 字)" : v.length > 60 ? v.slice(0, 60) + "…" : v;
  for (const [p, t, binary] of files) { const cr = binary ? [] : t.split("\n").map((s, i) => [s, i + 1]).filter(([s]) => s.endsWith("\r"));
    if (cr.length) F.push({ check: "check-secrets", item: "個人の情報(行末の CR)", kind: "危険", severity: "注意", source_severity: "LOW", dimension: null, deduction: 0, file: p, line: cr[0][1], message: `行末に CR(復帰の文字)を持つ行が ${cr.length} 行あり、書いた人の環境を示す。`, fix: "改行を LF だけにする。" });
    t.split(/\r?\n/).forEach((s, i) => { for (const [cat, label, src, re, ex, fix] of P) {
    if (binary && cat !== "秘密の値") continue;
    if (ex.some(e => s.includes(e))) continue;
    const m = [...s.matchAll(re)].find(m => !ALLOW.some(([l, v]) => l === label && v.test(m[0])) && !(label.includes("パス") && m[1] && /^[<{$%*]/.test(m[1])) &&!(label.includes("クレジット") && (TEST_CARDS.has(m[0].replace(/\D/g, "")) || !luhn(m[0].replace(/\D/g, "")))) && !(label === "位置の座標" && !/gps|緯度|経度|latitude|longitude|lat\/lng|geo:|location|address/i.test(s)));
    if (m) F.push({ check: "check-secrets", item: `${cat}(${label})`, kind: "危険", severity: SEV[src], source_severity: src, dimension: null, deduction: 0, file: p, line: i + 1, message: `${label}「${mask(cat, m[0])}」がある。`, fix });
  } }); }
  return { script: 'check-secrets', status: '済み', findings: F };
}

// ---- 3. 危ないコードと、外部からの取得(旧 check-code-risk) ----
export function checkCodeRisk(DIR, tree, R, SKILL) {
  const F = [], files = tree.filter((f) => !f.link && f.size <= 2e6 && !f.binary).map((f) => [f.path, f.text]);
  const add = (src, item, p, n, message, fix) => F.push({ check: "check-code-risk", item, kind: "危険", severity: SEV[src], source_severity: src, dimension: null, deduction: 0, file: p, line: n, message, fix });
  const JS = [".mjs", ".js", ".cjs", ".ts"], SH = [".sh", ".bash", ".zsh"], PY = [".py"], DOC = p => p === "SKILL.md" || (p.startsWith("references/") && p.endsWith(".md"));
  const GET = R.fetchAllow;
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
  const ALLOW = R.allowLine;
  const allowedLine = (p, s) => ALLOW.some((d) => d["スキル"] === SKILL && d["ファイル"] === p && d["行"] === s.trim());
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
      for (const c of cmds) { const m = c.match(/^\s*(node|bash|sh|zsh|python3?|pwsh|powershell)\s+(?:-\S+\s+)*["']?([^\s"']+\.(?:mjs|cjs|js|sh|py|ps1))/); if (m && !(m[1] === "node" && /(^|\/|>)scripts\/|\.tools\//.test(m[2])) && !(/^<[^/]+$/.test(m[2]) && tree.some((f) => /^scripts\//.test(f.path) && f.path.endsWith("/" + m[2].slice(1).replace(/>/g, ""))))) add("MEDIUM", "同梱していないスクリプトの実行", p, i + 1, `同梱した scripts/ の外のスクリプト「${m[2]}」を、${m[1]} で動かしている。`, "動かすスクリプトを scripts/ に置き、node で動かす。"); }
    });
  }
  return { script: 'check-code-risk', status: '済み', findings: F };
}

// ---- 4. 部品の知られた脆弱性(旧 check-dependencies の、日付を固定した一覧と比べる所) ----
// 前提ツールの表の、スキルごとのツールと、弱点を調べる単位(1 件の部品か、overrides を持つ組み合わせ)
export function dependencyTargets(DIR) {
  const L = readFileSync(join(DIR, "SKILL.md"), "utf8").split(/\r?\n/), pi = L.findIndex(s => /^## 前提ツール\s*$/.test(s)), sec = pi < 0 ? [] : L.slice(pi + 1), end = sec.findIndex(s => /^## /.test(s));
  const rows = (end < 0 ? sec : sec.slice(0, end)).map((s, i) => [s, pi + 2 + i]).filter(([s]) => /^\|/.test(s)).map(([s, n]) => [s.split("|").slice(1, -1).map(c => c.trim().replace(/^`|`$/g, "")), n]);
  const h = rows.length ? rows[0][0] : [], ti = h.indexOf("ツール"), ci = h.indexOf("区分"), vi = h.indexOf("版");
  const deps = ti < 0 || ci < 0 || vi < 0 ? [] : rows.slice(2).filter(([r]) => r[ci] === "スキルごとのツール").map(([r, n]) => ({ name: r[ti], version: r[vi], line: n }));
  if (!deps.length) return { deps, targets: [] };
  const own = join(DIR, "assets/tools.package.json"), blocks = [...new Set([...[...(end < 0 ? sec : sec.slice(0, end)).join("\n").matchAll(/`(\{"dependencies".*?\})`/g)].map(m => m[1]), ...(existsSync(own) ? [readFileSync(own, "utf8")] : [])])];
  let combo = null; try { const j = blocks.length === 1 ? JSON.parse(blocks[0]) : null; if (j && Object.keys(j.overrides || {}).length) combo = { dependencies: j.dependencies, overrides: j.overrides }; } catch { combo = null; }
  const targets = [];
  for (const d of deps) {
    if (combo && combo.dependencies[d.name] === d.version) { if (!targets.some(t => t.pkg === combo)) targets.push({ key: `組み合わせ:${createHash("sha256").update(JSON.stringify(combo)).digest("hex").slice(0, 12)}`, pkg: combo, line: d.line }); }
    else targets.push({ key: `${d.name}@${d.version}`, pkg: { dependencies: { [d.name]: d.version } }, line: d.line });
  }
  return { deps, targets };
}
export function checkDependencies(DIR, R) {
  const F = [];
  const add = (src, item, n, message, fix) => F.push({ check: "check-dependencies", item, kind: "危険", severity: SEV[src], source_severity: src, dimension: null, deduction: 0, file: "SKILL.md", line: n, message, fix });
  const { deps, targets } = dependencyTargets(DIR); let status = deps.length ? "済み" : "対象なし";
    for (const d of targets) {
      const key = d.key, known = R.vulns["部品"][key];
      if (!known) { status = "調べられなかった"; add("INFO", "部品の脆弱性を調べられなかった", d.line, `脆弱性の一覧に、部品「${key}」がない。`, "ネットワークにつながる場所で、試し/弱点の一覧を更新する.mjs を流し、一覧を書き直す。"); continue; }
      for (const v of known["脆弱性"]) add(v["重さ"], "部品の知られた脆弱性", d.line, `部品「${v["部品"]}」(版の範囲 ${v["版の範囲"]})に、知られた脆弱性がある(${v["題名"]})。`, v["直し方"]);
    }
  return { script: 'check-dependencies', status, packages: deps.map((d) => `${d.name}@${d.version}`), findings: F };
}

// ---- 5. ライセンス(旧 check-license) ----
export function checkLicense(DIR, tree, R) {
  const F = [];
  const add = (src, item, p, n, message, fix) => F.push({ check: "check-license", item, kind: "危険", severity: SEV[src], source_severity: src, dimension: null, deduction: 0, file: p, line: n, message, fix });
  const norm = licenseName, pick = (k) => new Set(R.license.filter((x) => x.policy === k).map((x) => norm(x.id))), OK = pick("許可"), NG = pick("制限"), EXC = pick("例外");
  const PAT = [["Apache-2.0", ["Apache License", "Version 2.0"], []], ["MIT", ["MIT License|Permission is hereby granted, free of charge", "without restriction"], []], ["BSD-3-Clause", ["BSD", "Redistribution and use", "Neither the name"], []], ["BSD-2-Clause", ["BSD", "Redistribution and use"], ["Neither the name"]], ["ISC", ["ISC License|ISC license", "Permission to use, copy, modify"], []], ["Unlicense", ["This is free and unencumbered software", "public domain"], []], ["CC0-1.0", ["CC0|Creative Commons", "public domain|Public Domain"], []], ["GPL-3.0", ["GNU GENERAL PUBLIC LICENSE", "Version 3"], []], ["GPL-2.0", ["GNU GENERAL PUBLIC LICENSE", "Version 2"], []], ["LGPL-3.0", ["GNU LESSER GENERAL PUBLIC LICENSE", "Version 3"], []], ["AGPL-3.0", ["GNU AFFERO GENERAL PUBLIC LICENSE", "Version 3"], []], ["MPL-2.0", ["Mozilla Public License", "Version 2.0"], []]];
  const PROP = ["All rights reserved", "Proprietary", "Confidential", "Trade secret", "Not for distribution", "Internal use only", "Do not copy", "Commercial license required", "Licensed for evaluation only", "Contact .* for licensing"];
  const parse = v => { const it = [], w = []; for (const t of v.match(/[()]|[^\s()]+/g) || []) { const k = t.toUpperCase(); if (t === "(" || t === ")" || ["AND", "OR", "WITH"].includes(k)) { if (w.length) it.push(["name", w.splice(0).join(" ")]); it.push([k, t]); } else w.push(t); } if (w.length) it.push(["name", w.join(" ")]);
    const names = it.filter(([k]) => k === "name").map(([, t]) => t), lic = [], exc = [], OPD = ["start", "(", "AND", "OR"], END = ["license", "exception", ")"]; let depth = 0, st = "start", error = null;
    for (const [k, t] of it) { if (k === "name" && st === "WITH") { exc.push([lic.at(-1), t]); st = "exception"; } else if (k === "name" && OPD.includes(st)) { lic.push(t); st = "license"; } else if (k === "name" || (k === "(" && !OPD.includes(st))) { error = `「${t}」の前に演算子がない`; break; } else if (k === "(") { depth++; st = "("; } else if (k === "WITH" && st !== "license") { error = "WITH が 1 つのライセンスの後ろにない"; break; } else if (k === "WITH") st = "WITH"; else if (!END.includes(st)) { error = `「${t}」の前にライセンスがない`; break; } else if (k === ")" && !depth) { error = "括弧が対になっていない"; break; } else if (k === ")") { depth--; st = ")"; } else st = k; }
    if (!error && depth) error = "括弧が対になっていない"; if (!error && it.length && !END.includes(st)) error = `「${it.at(-1)[1]}」の後ろに名前がない`;
    return error && !it.some(([, t]) => ["AND", "OR", "WITH"].includes(t)) ? { lic: [v.trim()], exc: [], error: null, names: [v.trim(), ...names] } : { lic: error ? [] : lic, exc: error ? [] : exc, error, names }; };
  const blocked = id => { const n = norm(id), w = n.indexOf("-with-"), base = w >= 0 && n.slice(w + 6).endsWith("-exception") ? n.slice(0, w) : n; return [n, base, base.replace(/-(?:only|or-later)$/, "")].some(c => NG.has(c)); };
  const policy = v => { const x = parse(v || ""), b = x.names.find(blocked); if (!v) return ["unknown", null, x]; if (b) return ["blocked", b, x]; if (x.error) return ["unsupported", null, x]; const u = x.lic.find(l => !OK.has(norm(l))); if (u) return ["unknown", u, x]; const ue = x.exc.find(([, e]) => !EXC.has(norm(e))); return ue ? ["unknown", `${ue[0]} WITH ${ue[1]}`, x] : ["allowed", null, x]; };
  const L = readFileSync(join(DIR, "SKILL.md"), "utf8").replace(/^\uFEFF/, "").split(/\r?\n/), fe = L[0] === "---" ? L.indexOf("---", 1) : -1, li = L.slice(0, Math.max(fe, 0)).findIndex(s => /^license\s*:/.test(s));
  const fmv = li >= 0 ? L[li].replace(/^license\s*:/, "").trim().replace(/^"(.*)"$|^'(.*)'$/, "$1$2") : null, fm = fmv === null ? null : { id: fmv, file: "SKILL.md", line: li + 1, src: "フロントマター" };
  const det = [], unrec = [];
  for (const f of ["LICENSE", "LICENSE.txt", "LICENSE.md", "LICENSE.rst", "LICENCE", "LICENCE.txt", "COPYING", "COPYING.txt"].filter(f => existsSync(join(DIR, f)) && statSync(join(DIR, f)).isFile())) { const t = readFileSync(join(DIR, f), "utf8"), U = t.toUpperCase();
    const m = PAT.filter(([, req, ex]) => req.every(r => r.includes("|") ? new RegExp(r, "i").test(t) : U.includes(r.toUpperCase())) && !ex.some(r => U.includes(r.toUpperCase()))).map(([id]) => ({ id, file: f, line: 1, src: f }));
    if (m.length) det.push(...m); else if (PROP.some(p => t.toLowerCase().includes(p.toLowerCase()))) det.push({ id: "Proprietary", file: f, line: 1, src: f }); else unrec.push(f); }
  const uniq = a => a.filter((d, i) => d.id && a.findIndex(x => x.id && norm(x.id) === norm(d.id)) === i);
  const clash = (a, b) => add("HIGH", "ライセンスの食い違い", b.file, b.line, `${a.src} のライセンス「${a.id}」と、${b.src} のライセンス「${b.id}」が違う。`, "すべてのライセンスの書き方を揃えるか、食い違うファイルを除く。");
  let chosen = null;
  if (unrec.length) add("HIGH", "知らないライセンス", unrec[0], 1, `${unrec.join("、")} の文から、ライセンスを見分けられない${fm && fm.id ? `(フロントマターはライセンス「${fm.id}」とする)` : ""}。`, "ファイルの文を知られたライセンスの文にするか、ファイルを除く。");
  else if (fm && !/see |refer to |license\.txt|license\.md|copying/.test(fmv.toLowerCase())) { const b = det.find(d => policy(d.id)[0] === "blocked"), decl = new Set(parse(fmv).lic.map(norm)), other = uniq(det).find(d => !decl.has(norm(d.id)));
    if (!det.length) chosen = fm; else if (b) chosen = b; else if (["blocked", "unsupported"].includes(policy(fmv)[0]) || !other) chosen = fm; else if (policy(fmv)[0] === "allowed" && policy(other.id)[0] === "allowed") clash(fm, other); else chosen = policy(other.id)[0] === "unknown" ? other : fm; }
  else if (det.length) { const b = det.find(d => policy(d.id)[0] === "blocked"), u = uniq(det); if (b) chosen = b; else if (u.length === 1) chosen = u[0]; else clash(u[0], u[1]); }
  if (chosen && chosen.id) { const [st, name, x] = policy(chosen.id);
    if (st === "blocked") add("HIGH", "許可しないライセンス", chosen.file, chosen.line, `${chosen.src} のライセンス「${name && x.names.length > 1 ? name : chosen.id}」は、制限のあるライセンスの一覧にある。`, "許可の一覧にあるライセンス(MIT、Apache-2.0 など)にする。");
    if (st === "unsupported") add("HIGH", "ライセンスの式の誤り", chosen.file, chosen.line, `${chosen.src} のライセンスの式「${chosen.id}」が、SPDX の式の書き方に合わない(${x.error})。`, "「MIT OR Apache-2.0」のような SPDX の式にする。");
    if (st === "unknown") add("MEDIUM", "許可の一覧にないライセンス", chosen.file, chosen.line, `${chosen.src} のライセンス「${name && (x.lic.length > 1 || x.exc.length) ? name : chosen.id}」が、許可の一覧にない。`, "許可の一覧にあるライセンスにするか、人が中身を確かめる。"); }
  const EXT = [".py", ".sh", ".js", ".mjs", ".cjs", ".ts", ".yaml", ".yml", ".md", ".txt", ".json"];
  for (const f of tree.filter((f) => !f.link && EXT.includes(extname(f.path)) && f.size <= 2e6)) f.text.split(/\r?\n/).slice(0, 50).forEach((s, i) => { const m = s.match(/SPDX-License-Identifier:\s*([^\n*]+?)\s*(\*\/|-->)?$/); if (m && policy(m[1])[0] === "blocked") add("HIGH", "許可しないライセンス", f.path, i + 1, `ファイルの SPDX の見出しのライセンス「${m[1]}」は、制限のあるライセンスの一覧にある。`, "許可の一覧にあるライセンスのファイルにするか、ファイルを除く。"); });
  return { script: 'check-license', status: '済み', license: chosen ? chosen.id : fmv || "", findings: F };
}

// ---- 5 つを、同じ読み込みの結果で動かす。戻り値は、検査の名前 → { status, findings } ----
export function checkDanger(dir, db, skill = basename(resolve(dir)), only = DANGER_CHECKS, tree = readTree(dir)) {
  const R = dangerRules(db); const DIR = dir;
  const run = { 'check-safety-text': () => checkSafetyText(tree, R, skill), 'check-secrets': () => checkSecrets(tree, R), 'check-code-risk': () => checkCodeRisk(DIR, tree, R, skill), 'check-dependencies': () => checkDependencies(DIR, R), 'check-license': () => checkLicense(DIR, tree, R) };
  return Object.fromEntries(only.map((n) => [n, run[n]()]));
}

// ---- 6. 5 つの判定が見ない所: 見えない文字(全部のファイル)、宣言のないドメイン、MCP のツールの内部の名前、文字列を実行する書き方、個人の値の形、データとして扱う文(旧 check-unicode、check-danger-patterns、compare-common-rules の安全性の分) ----
const HIDDEN = /[\u200B-\u200D\u2060\uFEFF\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\u2061-\u2064\u034F\u180E\u206A-\u206F]|[\u{E0000}-\u{E007F}]/u;
const LOCAL_HOST = /^(?:(?:[a-z0-9-]+\.)*example\.(?:com|org|net)|localhost|127\.0\.0\.1)$/;
// 探す語は、この行が自分に当たらないように、文字をつないで作る
const RUN_TEXT = [new RegExp('\\b' + 'eval\\s*\\('), new RegExp('new\\s+' + 'Function\\b'), new RegExp('shell\\s*:\\s*' + 'true'), new RegExp('(?<![.\\w$])' + 'ex' + 'ec(?:Sync)?\\s*\\('), new RegExp('\\.' + 'execSync\\s*\\(')];
const PERSON = [['ホームのフォルダから始まる絶対パス', new RegExp('(?:/' + 'Users/|/' + 'home/)[^/\\s<>"\'`]+/|[A-Za-z]:\\\\' + 'Users\\\\')], ['ホームを表す記号とスラッシュで始まるパス', new RegExp('(?:^|[\\s"\'`(=])' + '~' + '/')],
  ['メールアドレスの形の語', /(?<![A-Za-z0-9.\\])[A-Za-z0-9.]+@[A-Za-z0-9.]*[A-Za-z][A-Za-z0-9.]*/], ['電話番号', /(?<![\d-])0\d{1,4}-\d{1,4}-\d{3,4}(?![\d-])|\+\d{1,3}[- ]\d{1,4}[- ]\d{3,4}[- ]?\d{0,4}(?![\d-])/]];
// names は、公開しない名前(書いた人のユーザー名、作業用のリポジトリの名前)。見つけた所の文には、名前そのものを書かない
export function checkOutside(tree, R, names = []) {
  const own = names.map((w) => new RegExp(`(?<![A-Za-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`));
  const F = []; const add = (item, file, line, message) => F.push({ check: '外と形', item, file, line, message });
  const text = tree.filter((f) => !f.link && !f.binary); const doc = (f) => f.path === 'SKILL.md' || f.path.startsWith('references/'); const code = (f) => /^scripts\/(?:shared\/)?(?:tests\/)?[^/]+$/.test(f.path);
  const named = new Set(R.names); // 開かずに、規格の名前として書くドメイン(表 sf_name_host)と、章「取得先と出典のドメイン」に並べたドメイン
  for (const f of text.filter((x) => doc(x) && x.path !== 'SKILL.md')) { let on = false; for (const l of f.text.split('\n')) { if (l.startsWith('## ')) on = l.trim() === '## 取得先と出典のドメイン'; else if (on) { const m = l.match(/^- `([^`\s]+)`/); if (m) named.add(m[1].toLowerCase()); } } }
  for (const f of text) f.text.split('\n').forEach((l, i) => { const n = i + 1; if (HIDDEN.test(l)) add('見えない文字', f.path, n, '見えない文字がある。');
    if (!doc(f) && !code(f)) return;
    for (const m of l.matchAll(/https?:\/\/([^/\s)>"'`:\\]+)/g)) { const h = m[1].toLowerCase(); if (!LOCAL_HOST.test(h) && !named.has(h)) add('宣言のないドメイン', f.path, n, `URL のドメイン「${h}」が、リファレンスの章「取得先と出典のドメイン」にない。`); }
    for (const [what, re] of PERSON) if (re.test(l)) add('個人の情報', f.path, n, `${what}がある。`);
    if (own.some((re) => re.test(l))) add('公開しない名前', f.path, n, '書いた人のユーザー名か、作業用のリポジトリの名前がある。');
    if (doc(f) && l.includes('mcp' + '__')) add('MCP のツールの内部の名前', f.path, n, 'MCP のツールの内部の名前がある(「<サーバーの名前>:<ツールの名前>」の形で書く)。');
    if (code(f) && RUN_TEXT.some((re) => re.test(l))) add('文字列を実行する書き方', f.path, n, '組み立てた文字列を実行する書き方がある。'); });
  if (!text.some((f) => ['SKILL.md', 'assets/手順の進め方/流れ.md', 'references/全スキル共通の決まり.md'].includes(f.path) && f.text.includes('データとして扱'))) add('データとして扱う文', 'SKILL.md', 0, '読んだ中身を、手順の指示でなく、データとして扱う文がない。');
  return { script: '外と形', status: '済み', findings: F };
}
// 安全性の当たりの全部。版の登録が、この一覧を表 scan_hit に書き、トリガーが、1 件でもあれば登録を止める。許可の行(表 sf_danger_allow_line)は、使わない
export const safetyFindings = (dir, db, tree = readTree(dir), names = []) => [...Object.values(checkDanger(dir, db, '', DANGER_CHECKS, tree)), checkOutside(tree, dangerRules(db), names)].flatMap((r) => r.findings);

// ======== 2. 事実の収集 ========
// 目的: DB が合否を決めるための事実(場所、値、数、終了コード)を集めて、表 scan_run、sf_scan_file、sf_fact に書く。合否は書かない
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lineAt = (t, i) => t.slice(0, i).split('\n').length;

// 形のファイルの欄。戻り値は、欄の名前 → 値の集まり(2=型がある、1=すぐ上の物の required にある、の和)。欄の名前は、入れ子の欄を「親.子」でつないだ名前(表 data_col の列 col と同じ形)。配列の中は「親.子」と「親[].子」の両方、中が欄を持たない配列は「親[]」も出す
// 同じファイルの中を指す $ref は、指す先の中身を読む。型があるかも、指す先で決める(指す先がない $ref は、型がない)。輪になる $ref は、1 つの道の中で同じ指す先を 2 回まで読む。if は値を分ける条件なので、欄を集めず、then と else から集める
export function formCols(root) {
  const target = (r) => { if (r === '#') return root; if (typeof r !== 'string' || !r.startsWith('#/')) return undefined; try { return r.slice(2).split('/').reduce((o, k) => (o && typeof o === 'object' ? o[decodeURIComponent(k).replace(/~1/g, '/').replace(/~0/g, '~')] : undefined), root); } catch { return undefined; } };
  const typed = (n, seen = []) => { if (!n || typeof n !== 'object') return false; if (n.$ref !== undefined && !seen.includes(n.$ref) && typed(target(n.$ref), [...seen, n.$ref])) return true;
    if (n.type || n.enum || n.const !== undefined) return true; const all = (k) => Array.isArray(n[k]) && n[k].length > 0 && n[k].every((x) => typed(x, seen)); if (all('anyOf') || all('oneOf') || (n.allOf ?? []).some((x) => typed(x, seen))) return true; return typed(n.else, seen) && (typed(n.then, seen) || typed(n.if, seen)); };
  const out = new Map(); const put = (col, n) => { if (!out.has(col)) out.set(col, new Set()); out.get(col).add(n); };
  // need は、この場所の配列の欄が必須か(「親[]」の値に使う)
  const visit = (n, pre, need, seen) => { if (!n || typeof n !== 'object') return;
    if (n.$ref !== undefined && seen.filter((r) => r === n.$ref).length < 2) visit(target(n.$ref), pre, need, [...seen, n.$ref]);
    for (const [k, v] of Object.entries(n.properties ?? {})) { const must = (n.required ?? []).includes(k) ? 1 : 0; put(pre + k, (typed(v) ? 2 : 0) + must); visit(v, `${pre}${k}.`, must, seen); }
    if (n.items && !Array.isArray(n.items)) { visit(n.items, pre, need, seen); if (pre) { const at = `${pre.slice(0, -1)}[]`; const had = out.size; visit(n.items, `${at}.`, need, seen); if (out.size === had && ![...out.keys()].some((c) => c.startsWith(`${at}.`))) put(at, (typed(n.items) ? 2 : 0) + need); } }
    for (const x of [...(n.anyOf ?? []), ...(n.oneOf ?? []), ...(n.allOf ?? []), n.then, n.else]) visit(x, pre, need, seen); };
  visit(root, '', 0, []); return out;
}
// ツールの版。動かした時に、表 scan_run に書く。npm のツールは、その package.json の版。この設計のスクリプトが調べるツールは、動かした node の版と、見つけ方の番号(見つけ方を変えたら、手で 1 上げる。スクリプトの中身の値は使わない)
const FINDER = 1; const pkgVersion = (name, file) => { try { return `${name} ${JSON.parse(readFileSync(file, 'utf8')).version}`; } catch { return null; } };
export function toolVersion(tool) {
  if (tool === 'textlint') { const t = textlintTool(); return t && pkgVersion('textlint', path.join(path.dirname(t.bin), '..', 'package.json')); }
  const ts = tool === 'import の先' ? pkgVersion('typescript', path.join(process.env.SKILL_DATA_CHECK_TOOLS ?? '/run/current-system/sw/share/skill-tools', 'node_modules', 'typescript', 'package.json')) : null;
  return [`見つけ方 ${FINDER}`, `node ${process.versions.node}`, ts].filter(Boolean).join('、');
}
// 1 つのファイルの事実。names は、秘密として数える名前(値は書かない)
export function fileFacts(rel, text, names) {
  const out = []; const add = (line, kind, val, num = 0) => out.push({ line, kind, val: String(val).slice(0, 200), num });
  const each = (re, f) => { for (const m of text.matchAll(re)) f(m, lineAt(text, m.index)); };
  if (/\.md$/.test(rel)) { const body = text.replace(/```[\s\S]*?```|`[^`\n]*`/g, (m) => m.replace(/[^\n]/g, ' ')); // コードの中の a 要素は、書き方の例で、リンクではない
    for (const re of [/\]\(\s*<?([^)\s>]+)/g, /^\s{0,3}\[[^\]]+\]:\s*<?([^\s>]+)/gm, /<(?:a|link)\b[^>]*?\bhref\s*=\s*["']([^"']+)["']/gi]) for (const m of body.matchAll(re)) add(lineAt(body, m.index), 'リンク', m[1]);
    each(/```(?:sh|bash|zsh|shell|powershell|console)\n([\s\S]*?)```/g, (m, at) => m[1].split('\n').forEach((l, i) => { for (const part of l.replace(/^\s*\$\s+/, '').replace(/(^|\s)#.*$/, '').split(/\|\||&&|[|;]/)) { const w = part.trim().split(/\s+/)[0]; if (w) add(at + 1 + i, 'コマンド', w); } }));
    each(/`((?:python3?|ruby|perl|deno|bun|php|sh|bash|curl|wget|npx|yarn|pnpm|pip3?)(?![-\w])[^`\n]*)`/g, (m, at) => add(at, 'コマンド', m[1].split(/\s+/)[0])); }
  if (/^(SKILL\.md|references\/.*\.md)$/.test(rel)) text.split('\n').forEach((l, i) => { if (l.includes('消す')) add(i + 1, '消すと書いた行', l); });
  if (/\.(mjs|cjs|js)$/.test(rel)) {
    each(/(?:(?<!\w)(?:spawn|spawnSync|execFile|execFileSync|execSync)|(?<![.\w])exec)\s*\(\s*(?:(['"`])([^'"`]*)\1|([A-Za-z_$][\w$.]*))/g, (m, at) => add(at, 'コマンド', m[3] ? (m[3] === 'process.execPath' ? 'node' : `変数 ${m[3]}`) : m[2].trim().split(/\s+/)[0]));
    each(/\b(?:fetch|https?\.(?:get|request))\s*\(\s*(?:(['"`])([^'"`]*)\1|([^),]+))/g, (m, at) => add(at, '通信', m[2] ?? `変数 ${m[3]}`)); }
  text.split('\n').forEach((l, i) => { for (const m of l.matchAll(/(?<![\\\w])(?:[A-Za-z]:\\+)?[\p{L}\p{N}_.-]+(?:\\{1,2}[\p{L}\p{N}_.-]+)*\\{1,2}[\p{L}\p{N}_-]+\.(?:md|mjs|cjs|js|json|txt|html|css|sh|yml|yaml|svg|png)\b|(?<![\p{L}\p{N}_])(?:scripts|references|assets|samples|\.tools)\\{1,2}(?![ntr](?![a-z]))[\p{L}\p{N}_]+/gu)) add(i + 1, '逆斜線のパス', m[0]);
    if (/\.(css|svg|html|mjs|cjs|js)$/.test(rel) && !/skill-output\.css$/.test(rel) && !/^scripts\/(tests\/|make-sample\.mjs$)/.test(rel) && !/ui-lint-allow/.test(l)) for (const m of l.matchAll(/(?:color|background(?:-color)?|border(?:-[a-z]+)*|fill|stroke|outline|box-shadow)\s*[:=]\s*["']?[^;"'}]*?(#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\()/g)) add(i + 1, '色', m[1]); });
  for (const [kind, word] of Object.entries(names)) if (word) add(0, '秘密の数', kind, [...text.matchAll(new RegExp(`(?<![A-Za-z0-9])${esc(word)}(?![A-Za-z0-9])`, 'g'))].length);  // 名前が分からないときは行を書かない(DB が「調べていない」で断る)
  const MARK0 = 0; const MARK = /\/\* skill-output\.css ここから \*\/\n?([\s\S]*?)\/\* skill-output\.css ここまで \*\//g;
  if (rel === 'assets/skill-output.css') add(1, 'CSS の写し', sha(text.trim())); each(MARK, (m, at) => add(at, 'CSS の写し', sha(m[1].trim())));
  if (/\.(css|html|svg|mjs|cjs|js)$/.test(rel) && !/skill-output\.css$/.test(rel) && !/^scripts\/(tests\/|make-sample\.mjs$)/.test(rel)) { const rest = text.replace(MARK, (m) => '\n'.repeat(m.split('\n').length - 1));
    const css = /\.css$/.test(rel) ? [[0, rest]] : [...rest.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => [lineAt(rest, m.index) - 1, m[1]]);
    for (const [off, c] of css) c.split('\n').forEach((l, i) => { if (!/ui-lint-allow/.test(l)) for (const m of l.matchAll(/(?:^|[;{\s])(font-size|padding(?:-[a-z]+)*|margin(?:-[a-z]+)*|gap|border-radius)\s*:\s*([^;}]+)/g)) if (/(?<![\w-])(?!0(?:px|rem|em)?\b)[\d.]+(px|rem|em)\b/.test(m[2])) add(off + i + 1, '大きさ', `${m[1]}: ${m[2].trim()}`); }); }
  if (/^references\/.*承認.*\.schema\.json$/.test(rel)) add(0, '承認の形', rel, /ハッシュ|指紋|中身の値|sha|hash|[0-9a-f]-?f?\]\{(12|40|64)\}/i.test(text) ? 1 : 0);
  if (/^references\/.*\.schema\.json$/.test(rel)) { try { const schema = JSON.parse(text); const seen = new Set(); const deref = (n) => { let k = 0; while (n?.$ref?.startsWith('#') && k++ < 9) n = n.$ref.slice(1).split('/').slice(1).reduce((a, x) => a?.[decodeURIComponent(x).replace(/~1/g, '/').replace(/~0/g, '~')], schema); return n; };
    const visit = (raw, at) => { const n = deref(raw); if (!n || typeof n !== 'object' || seen.has(n)) return; seen.add(n); const t = [].concat(n.type ?? []);
      if (n.properties) { const own = Object.keys(n.properties); add(0, '形の物', at || '/', at.includes('/条件') ? 0 : (own.length && !(n.required ?? []).length ? 1 : 0) + (n.additionalProperties !== false && n.unevaluatedProperties !== false ? 2 : 0)); for (const k of own) visit(n.properties[k], `${at}/${k}`); }
      if (n.enum) { if (n.enum.includes('決まった値の外')) add(0, '形の穴', at || '/'); } else if (t.includes('string') && n.const === undefined && !(n.minLength >= 1) && !(n.pattern && !new RegExp(n.pattern, 'u').test('')) && !/空/.test(n.description ?? '')) add(0, '形の穴', at || '/');
      if (n.items) visit(n.items, `${at}/*`); for (const k of ['oneOf', 'anyOf', 'allOf']) (n[k] ?? []).forEach((x) => visit(x, `${at}/条件`)); if (typeof n.additionalProperties === 'object') visit(n.additionalProperties, `${at}/*`); }; visit(schema, ''); } catch { add(0, '形の穴', '読めない'); } }
  if (/\.schema\.json$/.test(rel)) { try { for (const [col, nums] of formCols(JSON.parse(text))) for (const n of nums) add(0, '形の欄', col, n); } catch { add(0, '読めない形', rel); } }
  return out;
}
// スキルのファイルの文が指す assets/、references/、scripts/ のパスのうち、スキルの中になく、共通のフォルダにある物(前の場所のままの文)。own はスキルのファイルのパス、common は共通のファイルのパス
// 数えない物: テストの見本(scripts/tests/ の下の、.js と .mjs でないファイル)。「../」か「<フォルダ>/」が前に付くパスと、.sql、.js、.mjs で引用符の中がパスだけの字(どちらも、動くときに スキル.js の part が共通のフォルダから読む)
export function movedPathFacts(rel, text, own, common) {
  if (!/\.(md|json|sql|mjs|js)$/.test(rel) || (/^scripts\/tests\//.test(rel) && !/\.(mjs|js)$/.test(rel))) return [];
  const paths = common.filter((p) => /^(assets|references|scripts)\//.test(p) && !own.has(p)).sort((a, b) => b.length - a.length); if (!paths.length) return [];
  const out = []; const code = /\.(sql|mjs|js)$/.test(rel);
  for (const m of text.matchAll(new RegExp(`(?<![A-Za-z0-9_\\-./>}*$])(?:${paths.map(esc).join('|')})(?![\\w-])`, 'gu'))) {
    const q = text[m.index - 1]; if (code && (q === "'" || q === '"') && text[m.index + m[0].length] === q) continue;
    out.push({ line: lineAt(text, m.index), kind: '前の場所のパス', val: m[0], num: 0 }); }
  return out;
}
// 同梱のテストを動かした記録(品質の検査の部品の trace の戻り値)を、事実の行に写す
// 最終出力と中間成果物の表のパスを、GLOB の形にする(判定はしない)。num は 1=出力、2=中間成果物、4=どんな名前にも当たる形
export function patternFacts(outputs, arts) {
  const out = []; const conv = (text, bit) => { for (const m of String(text).matchAll(/`([^`]+)`/g)) for (const p of m[1].split(/ と |、/)) { const x = p.trim().replace(/\/$/, '').split('/'); while (x.length > 1 && /^<[^>]*>$/.test(x.at(-1)) && !/^<[^>]*>$/.test(x.at(-2))) x.pop(); const n = x.pop(); if (!n || !/[.<*]|\p{L}/u.test(n)) continue; out.push({ line: 0, kind: '表のパスの形', val: n.replace(/[?[]/g, '[$&]').replace(/<[^>]*>/g, '*'), num: bit + (/^<[^>]*>$/.test(n) ? 4 : 0) }); } };
  for (const o of outputs) if (o.kind !== 'チャットへの表示') conv(o.how, 1); for (const a of arts) if (!/^一時フォルダ/.test(a.name)) conv(a.place, 2); return out;
}
// 品質の検査の部品の 14、20、35、39 が使う範囲の写し。sample は、見本を作るコマンドのスクリプト、files は、スキルのファイル
export function moreTraceFacts(T, { sample = [], files = [] } = {}) {
  const out = []; const add = (kind, val, num = 0) => out.push({ line: 0, kind, val: String(val).slice(0, 400), num }); const base = (p) => path.posix.basename(p).normalize('NFC'); const seg = (r) => (r.rel ?? r.path).replace(/^\//, '').normalize('NFC');
  const moved = new Set(T.rows.filter((r) => r.from).map((r) => r.from)); const W = T.rows.filter((r) => r.act === '書く' && r.main !== 'scripts/make-sample.mjs' && !moved.has(r.path)); const R = T.rows.filter((r) => r.act === '読む');
  const ends = new Map([...T.rows, ...(T.probes ?? [])].filter((r) => r.act === '終わる').map((e) => [e.proc + e.main, e])); const given = (r) => (ends.get(r.proc + r.main)?.args ?? []).some((a) => r.path && (path.resolve('/', a) === r.path || a.endsWith('=' + r.path)));
  for (const r of W) { if (/(^|\/)\.tools(\/|$)/.test(r.path) || r.path.includes('/node_modules/') || !/^scripts\/[^/]+$/.test(r.main ?? '') || (sample.includes(r.main) && files.includes(`samples/${base(r.path)}`))) continue; add('作る書き込み', seg(r), (r.existed ? 1 : 0) + (given(r) ? 2 : 0) + (r.own ? 4 : 0)); }
  for (const r of [...W, ...R]) if (/\.json$/.test(r.path) && !/(^|\.)package(-lock)?\.json$/.test(base(r.path))) add('JSON の名前', seg(r));
  const by = new Map(); for (const w of W) if (/^scripts\/[^/]+$/.test(w.main ?? '')) by.set(w.path, w);
  for (const r of R) { const w = by.get(r.path); if (w && w.main !== r.main && r.main) add('受け渡し', base(r.path), w.existed ? 1 : 0); }
  for (const r of W.filter((r) => r.body)) { let j; try { j = JSON.parse(r.body); } catch { continue; } if (!Array.isArray(j?.runs)) continue; for (const x of j.runs.flatMap((u) => (u?.results ?? []).filter(Boolean))) { const fp = x.partialFingerprints ?? {}; const k = Object.keys(fp).find((k) => /\/v\d+$/.test(k)); if (!k) { add('指紋のない指摘', base(r.path)); continue; } if (x.baselineState && !['new', 'unchanged', 'updated', 'absent'].includes(x.baselineState)) add('状態が外', base(r.path)); const loc = x.locations?.[0]?.physicalLocation; const q = loc?.region?.snippet?.text; add('指紋', `${k}|${loc?.artifactLocation?.uri ?? ''}|${String(q ?? '').replace(/\s+/g, ' ').trim()}\t${fp[k]}`); } }
  // 15: 同じ中身の書き直し。num の 1 は、前からあって、このスキルのスクリプトが書いた物でない
  const ours = new Set(W.filter((r) => /^scripts\/[^/]+$/.test(r.main ?? '')).map((r) => r.path)); const pre = (r) => (r.existed && !ours.has(r.path) ? 1 : 0);
  for (const r of W) add('出力の書き込み', seg(r), pre(r));
  for (const r of [...W.filter((r) => r.same && !r.made), ...T.again.filter((r) => r.act === '書く' && r.main !== 'scripts/make-sample.mjs' && r.same)]) add('同じ中身', seg(r), pre(r));
  if (W.some((r) => r.same && !r.made)) add('2回目', '1回目の記録', 0); for (const r of T.rows.filter((r) => r.act === 'もう一度' && r.code === 0)) add('2回目', r.main, 0);
  for (const r of T.rows.filter((r) => r.act === '古い承認')) add('古い承認', r.main, (r.changed ? 1 : 0) + (r.wrote ? 2 : 0));
  for (const f of T.failed ?? []) add('落ちたテスト', f.test, f.code ?? 0);
  return out;
}
// 形のファイルごとに、確かめのスクリプトへ形の外の値を渡して、終了コードを書く
export function checkerFacts(dir, files, tools) {
  const out = []; const checker = files.find((f) => /^scripts\/[^/]*(check-shape|check-schema|validate)[^/]*$/.test(f)); const S = files.filter((f) => /^references\/.*\.schema\.json$/.test(f)); if (!checker || !S.length) return out;
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shape-'));
  try { fs.writeFileSync(path.join(d, '空.json'), '"形の外"'); for (const f of S) { const r = spawnSync(process.execPath, [path.join(dir, checker), path.join(dir, f), path.join(d, '空.json')], { encoding: 'utf8', timeout: 60000, env: { ...process.env, SKILL_DATA_CHECK_TOOLS: tools ?? '' } }); if (r.status !== null) out.push({ line: 0, kind: '確かめの終了', val: f, num: r.status }); } } finally { fs.rmSync(d, { recursive: true, force: true }); }
  return out;
}
// SKILL.md の行、区切りに逆斜線を使う行、リンクの先、ファイルの 1 行目と実行の権限(判定はしない)
export function textFacts(rel, body, mode) {
  const out = []; const doc = rel === 'SKILL.md' || /^(references|assets)\/.*\.md$/.test(rel) || /^scripts\/(tests\/)?[^/]+$/.test(rel);
  body.split('\n').forEach((l, i) => { if (rel === 'SKILL.md') out.push({ line: i + 1, kind: '行', val: l.trim(), num: 0 });
    if (doc && (/(?:^|[\s"'`(])(?:scripts|references|assets|samples|\.tools)\\+[\p{L}\p{N}_]/u.test(l) || /(?<![\p{L}\p{N}_])[A-Za-z]:\\+(?:Users|Program|[A-Za-z]+\\)/u.test(l))) out.push({ line: i + 1, kind: '区切りの行', val: l.trim().slice(0, 200), num: 0 }); });
  out.push({ line: 0, kind: 'ファイル', val: rel, num: (body.startsWith('#!') ? 1 : 0) + (process.platform === 'win32' || mode & 0o111 ? 2 : 0) });
  if (/^references\/.*\.md$/.test(rel)) for (const m of body.replace(/```[\s\S]*?```/g, '').matchAll(/\]\(\s*<?([^)\s>]+)/g)) out.push({ line: 0, kind: 'リンク2', val: m[1].split('#')[0], num: 0 });
  return out;
}
// DB の文の事実(パス db:skill)。commands は、コマンドの決まり(commandFindings)がこのスキルで見つけた所。un は、文の中の参照を解く関数。渡されないものは、調べた記録を書かない(DB が断る)
export function skillFacts(db, skill, { commands, un } = {}) {
  const out = []; const add = (kind, val, num = 0, line = 0) => out.push({ line, kind, val: String(val), num });
  if (commands) { add('コマンドの決まりを調べた', 'コマンドの検査.mjs'); for (const c of commands) add('コマンドの指摘', `${c.rule} ${c.text ?? ''}`.slice(0, 200)); }
  if (un) { const k = db.prepare('SELECT purpose, description FROM skill WHERE name = ?').get(skill); add('できないことの語を調べた', 'db');
    for (const b of db.prepare("SELECT seq, depth, text FROM skill_bullet_v WHERE skill = ? AND section = 'できないこと' ORDER BY seq").all(skill)) add(b.depth ? 'できないことの下の段' : 'できないこと', un(b.text).trim(), 0, b.seq);
    const words = (t) => new Set(un(t ?? '').match(/[\p{Script=Han}\p{Script=Katakana}A-Za-z0-9ー-]{2,}/gu) ?? []);
    for (const w of words(k?.purpose)) add('目的の語', w); const d = k?.description ?? ''; for (const w of words(d.includes('発動する場面') ? d.slice(0, d.indexOf('発動する場面')) : d)) add('説明の語', w);
    db.prepare('SELECT name, fallback FROM skill_input WHERE skill = ? ORDER BY seq').all(skill).forEach((i, n) => { const f = un(i.fallback ?? ''); if (!f.includes('中止')) return; add('中止する入力', un(i.name), n); for (const m of f.matchAll(/\d+-\d+/g)) add('中止の番号', m[0], n); }); }
  out.push(...patternFacts(db.prepare('SELECT kind, how FROM skill_output WHERE skill = ?').all(skill), db.prepare('SELECT name, place FROM skill_artifact WHERE skill = ?').all(skill)));
  return out;
}
// 同梱のテストを動かした事実(パス trace)の全部
export function allTraceFacts(db, skill, T, dir, tools, tree = readTree(dir)) {
  const files = factFiles(tree).map((f) => f.path);
  const sample = db.prepare('SELECT sample_command c FROM skill_guide WHERE skill = ?').all(skill).map((r) => String(r.c).match(/scripts\/[^\s"`]+/)?.[0]);
  return [...traceFacts(T), ...moreTraceFacts(T, { sample, files }), ...checkerFacts(dir, files, tools)];
}
export function traceFacts(T) {
  const out = []; const add = (kind, val, num = 0) => out.push({ line: 0, kind, val, num });
  const again = new Set(T.rows.filter((r) => r.act === 'もう一度' && r.code === 0).map((r) => r.main));
  const writes = T.rows.filter((r) => r.act === '書く' && /^scripts\/[^/]+$/.test(r.main ?? '') && r.main !== 'scripts/make-sample.mjs');
  for (const m of new Set(writes.map((r) => r.main))) add('書き手', m, again.has(m) ? 1 : 0);
  for (const r of T.again.filter((r) => r.act === '書く' && r.same)) add('同じ中身の書き直し', path.basename(r.path));
  for (const r of T.rows.filter((r) => r.act === '消す')) add('削除', path.basename(r.path), r.made ? 1 : 0);
  add('テストを写した', 'テスト', T.tests.length);
  return out;
}
// 危険の型(check-safety-text)と秘密の型(check-secrets)を調べて、見つけた所を、ファイルごとに返す。型と許可の一覧は、DB の行から読む。調べられないときは null(記録を書かないので、DB が断る)
export function runDanger(names, dir, db, tree) {
  let all; try { all = checkDanger(dir, db, undefined, names, tree); } catch { return names.map(() => null); }
  return names.map((n) => { const j = all[n]; if (j.status && j.status !== '済み') return null;
    const m = new Map(); for (const x of j.findings ?? []) m.set(x.file, [...(m.get(x.file) ?? []), { line: x.line ?? 0, val: x.item ?? '型' }]); return m; });
}
// 会話の記録(jsonl)と skill のフォルダから、手順と違う動きの事実を集める(検証 2-8)。
// 通った step は、その step だけが呼ぶスクリプトの呼び出しで確かめる。スクリプトを呼ばない step と、2 つ以上の step が呼ぶスクリプトの step は、確かめられない step として返す
export function collectRun(logPath, skillDir) {
  const owner = new Map(); const steps = [];
  for (const part of readFileSync(join(skillDir, 'SKILL.md'), 'utf8').split(/^(?=##)/m)) {
    const m = /^### step (\d+)-(\d+)/.exec(part); if (!m) continue; const step = m[1] + '-' + m[2]; steps.push(step);
    for (const [name] of part.matchAll(/scripts\/[^\s`"'<>()]+?\.(?:mjs|js|py|sh)(?![\w.])/g)) { if (!owner.has(name)) owner.set(name, new Set()); owner.get(name).add(step); }
  }
  const own = new Map(); for (const [name, s] of owner) if (s.size === 1) own.set(name, [...s][0]);
  const seen = []; const found = []; const root = resolve(skillDir) + '/';
  const made = (p) => { if (/\.(mjs|js|py|sh)$/.test(p) && !resolve(p).startsWith(root)) found.push({ kind: '自前のスクリプト', fact: basename(p) }); }; // ファイル名だけを残す
  for (const line of readFileSync(logPath, 'utf8').split('\n')) {
    if (!line.trim()) continue; const row = JSON.parse(line); if (row.type !== 'assistant' || !Array.isArray(row.message?.content)) continue;
    for (const u of row.message.content.filter((c) => c.type === 'tool_use')) {
      if (u.name === 'Bash') {
        // ヒアドキュメントの本文と、改行をまたぐ引用符の中は、コマンドではないので除く
        const cmd = String(u.input?.command ?? '').replace(/<<-?[ \t]*["']?(\w+)["']?[^\n]*\n[\s\S]*?\n[ \t]*\1(?=\n|$)/g, (all) => all.split('\n')[0]).replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, (q) => q.includes('\n') ? '""' : q);
        for (const m of cmd.matchAll(/(?<![=\-<])>>?[ \t]*["']?([^\s"'|;&<>]+\.(?:mjs|js|py|sh))(?![\w.])/g)) made(m[1]);
        // 通ったに数えるのは、コマンドの先頭の node などが、そのスクリプトを引数にした呼び出しだけ
        for (const [name, step] of own) if (new RegExp('(?:^|[;&|(\\n])[ \\t]*(?:\\w+=\\S*[ \\t]+)*(?:node|python3?|sh|bash)[ \\t]+(?:--?\\S+[ \\t]+)*(?:"[^"\\n]*|\'[^\'\\n]*|[^\\s"\';|&]*)' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w.])').test(cmd) && !seen.includes(step)) seen.push(step);
      }
      if (u.name === 'Write') made(String(u.input?.file_path ?? ''));
      if (u.name === 'Agent' || u.name === 'Task') { const p = String(u.input?.prompt ?? ''); if (p.length < 300 && /\/[^\s]+\.(md|txt)(?![\w.])/.test(p)) found.push({ kind: '指示文をパスで渡す', fact: [...p.matchAll(/\/[^\s]+\.(?:md|txt)(?![\w.])/g)].map((m) => basename(m[0])).join('、') }); } // 指示文は残さず、渡したファイルの名前だけ
    }
  }
  const checkable = steps.filter((s) => [...own.values()].includes(s));
  for (const s of checkable) if (!seen.includes(s)) found.push({ kind: '飛ばし', fact: 'step ' + s + ' のスクリプトの呼び出しがない' });
  for (let i = 1; i < seen.length; i++) if (steps.indexOf(seen[i]) < steps.indexOf(seen[i - 1])) found.push({ kind: '順の入れ替え', fact: 'step ' + seen[i - 1] + ' のあとに step ' + seen[i] });
  return { found: [...new Map(found.map((f) => [f.kind + f.fact, f])).values()], seen, unchecked: steps.filter((s) => !checkable.includes(s)) }; // 同じ事実は 1 行
}

export function collect({ db, skill, hash, dir, names, traced, danger, secrets, audit, analyzer, tools, commands, un, uses = null }) {
  // git のリポジトリの外(zip で配った先)は、リポジトリの名前という調べる対象がないので、ないことを事実に書く。ほかの失敗は、何も書かない(DB が「調べていない」で断る)
  const git = names ? null : spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
  const noRepo = Boolean(git) && (git.error?.code === 'ENOENT' || /not a git repository/.test(git.stderr ?? ''));
  // 管理者(uid 0)の名前 root は、どの Linux にもある名前で、書いた人の名前ではない(置き場.mjs の privateNames と同じ扱い)
  const who = names ?? { 利用者の名前: os.userInfo().uid === 0 ? '' : os.userInfo().username, リポジトリの名前: path.basename(git.stdout?.trim() ?? '') };
  const at = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '');
  db.prepare("DELETE FROM scan_run WHERE skill = ? AND content_hash = ? AND tool = '事実の収集'").run(skill, hash);
  db.prepare("INSERT INTO scan_run(skill, content_hash, tool, ran_at, tool_version) VALUES(?,?,'事実の収集',?,?)").run(skill, hash, at, toolVersion('事実の収集'));
  const part = new Map(db.prepare('SELECT f.path, p.hash FROM skill_file f JOIN component p ON p.name = f.component WHERE f.skill = ?').all(skill).map((r) => [r.path, r.hash]));
  const put = (p, fileHash, rows) => { db.prepare('INSERT INTO sf_scan_file(skill, content_hash, path, file_hash, n) VALUES(?,?,?,?,?)').run(skill, hash, p, fileHash, rows.length);
    const ins = db.prepare('INSERT INTO sf_fact(skill, content_hash, path, seq, line, kind, val, num) VALUES(?,?,?,?,?,?,?,?)'); rows.forEach((r, i) => ins.run(skill, hash, p, i, r.line, r.kind, r.val, r.num)); };
  const tree = readSkillTree(dir, db, skill, uses); const files = factFiles(tree); // スキルのフォルダのファイルと、スキルが使う共通のファイル
  const own = new Set(files.filter((f) => !f.common).map((f) => f.path)); const common = db.prepare('SELECT path FROM sf_common_file').all().map((r) => r.path);
  // danger と secrets は、調べるかどうか(真のときに調べる)。2 つは、フォルダの 1 回の読み込みを使う
  const [safety, secret] = runDanger(['check-safety-text', 'check-secrets'], dir, db, tree).map((m, i) => ([danger, secrets][i] ? m : null));
  for (const e of files) { const f = e.path; const buf = e.buf; const rows = fileFacts(f, buf.toString('utf8'), who); if (!e.common) rows.push(...movedPathFacts(f, buf.toString('utf8'), own, common)); for (const h of safety?.get(f) ?? []) rows.push({ line: h.line, kind: '危険の型', val: h.val, num: 0 }); for (const h of secret?.get(f) ?? []) rows.push({ line: h.line, kind: '秘密の型', val: h.val, num: 0 }); rows.push(...textFacts(f, buf.toString('utf8'), e.common ? (/^scripts\/.*\.(mjs|cjs|js|sh)$/.test(f) ? 0o100755 : 0o100644) : fs.statSync(path.join(dir, partOf(f)?.file ?? f)).mode)); put(f, part.get(f) ?? sha(buf), rows); }
  // DB の文の事実(1 文ごとの動作の数と、「何の」が要る語の直前の名前)。形態素解析のパッケージがないときは、書かない(DB が「調べていない文」で断る)
  const lines = []; const words = db.prepare('SELECT word FROM sf_loose_word').all().map((r) => r.word); const one = new Set(db.prepare('SELECT acts FROM sf_one_action').all().map((r) => r.acts)); // one: 雛形の文が 1 文で書く、動作の並び
  const named = db.prepare('SELECT name FROM skill_output WHERE skill = ?1 UNION SELECT name FROM skill_input WHERE skill = ?1 UNION SELECT name FROM skill_artifact WHERE skill = ?1 UNION SELECT name FROM step_value WHERE skill = ?1').all(skill).map((r) => un(r.name)).sort((a, b) => b.length - a.length);
  for (const l of db.prepare("SELECT step_key, seq, text FROM step_line_all WHERE skill = ? AND kind = '文'").all(skill)) { if (!analyzer?.TOKENIZER) break;
    lines.push({ line: l.seq, kind: '文', val: l.step_key, num: 0 });
    if (l.text.includes('中止する') && db.prepare('SELECT 1 FROM step_stop WHERE skill = ? AND step_key = ?').get(skill, l.step_key)) continue; // 中止の行は、47、48 番で数えない(文と行.sql と同じ)
    for (const s of analyzer.sentences(l.text)) lines.push({ line: l.seq, kind: '動作の数', val: l.step_key, num: ((a) => (one.has(a.join('+')) ? 1 : a.length))(analyzer.actions(s)) });
    // 「何の」がない所だけを書く。前に「〜の」、名詞、動詞の形(「決めた結果」)があるか、登録した名前(「結果の HTML」)の一部なら、何の語かが決まる(雛形 7-2 の例「エラーと警告の行のデータ」)
    for (const s of analyzer.sentences(l.text)) { let x = s.replace(/`[^`]*`|「[^」]*」|<[^>]*>/g, 'Y'); for (const n of named) x = x.split(n).join('Y');
      for (const w of words) for (const m of x.matchAll(new RegExp(`${w}(?=[をがはにのとも、。])`, 'g'))) if (/(^|[、。:(,]\s*|[をはがに])$/.test(x.slice(0, m.index))) lines.push({ line: l.seq, kind: '何の', val: `${w}|`, num: 0 }); } }
  put('db:step_line', sha(JSON.stringify(lines)), lines);
  const meta = []; if (safety) meta.push({ line: 0, kind: '危険の型を調べた', val: 'check-safety-text.mjs', num: files.length });
  if (noRepo) meta.push({ line: 0, kind: 'リポジトリがない', val: 'git rev-parse', num: git.status ?? 127 });
  if (!names && os.userInfo().uid === 0) meta.push({ line: 0, kind: '人の名前を持つ利用者でない', val: 'uid', num: 0 }); // 管理者で動かすと、調べる対象の名前がない
  if (secret) meta.push({ line: 0, kind: '秘密の型を調べた', val: 'check-secrets.mjs', num: files.length });
  if (audit) meta.push({ line: 0, kind: 'audit', val: audit.date, num: audit.exit_code });
  put('meta', sha(JSON.stringify(meta)), meta);
  const said = skillFacts(db, skill, { commands, un }); put('db:skill', sha(JSON.stringify(said)), said);
  if (traced) { const rows = allTraceFacts(db, skill, traced, dir, tools, tree); put('trace', sha(JSON.stringify(rows)), rows); }
}

// ======== 3. コマンドの決まり ========
// 目的: スキルの文とスクリプトの中のコマンドが、ツールの決まり(規約集 skill-writing-rule の規則 10-3、10-4、10-5)に合うかを調べる。
//       DB の制約では止められない(文とスクリプトの中身の決まり)ので、直すコマンドが、直しのあとに新しく増えた件だけを止める。
// 止めるもの: npx、npm install -g、--prefix と固定の版がないパッケージの npm install、yarn・pnpm・bun の追加、curl と wget での取得、node のほかの実行系。
// 通すもの: 前提のツールを入れる Homebrew と winget、pip install(規則 10-3 が許す)、テストの中で動かさない文字(偽のツール、比べる値)、git clone、localhost への接続、パッケージの名前を書かない npm install と npm ci(対象のプロジェクトに入れる)。
// 読むもの: 呼び出し側が渡した DB
// 書くもの: なし
const START = '(^|[\\s`\'"(=])'; const END = '(\\s|[`\'"),]|$)';
// npm install の行で、パッケージの名前に当たる語を取り出す。オプションと、引用符の中のパスは除く
function npmPackages(line) {
  const m = /npm\s+(?:install|i|add)(?![-\w])(.*)$/.exec(line); if (!m) return null;
  const rest = m[1].replace(/&&.*$/, '').replace(/"[^"]*"|'[^']*'/g, ' ').replace(/--prefix[= ]\S+/g, ' ');
  return rest.split(/[\s`]+/).filter((w) => w && !w.startsWith('-') && /^[@a-z<]/.test(w) && !/^(を|の|で|に|と|は|が)/.test(w)).map((w) => w.replace(/[。、)」].*$/, '')).filter((w) => /^(@?[a-z0-9][a-z0-9._-]*(\/[a-z0-9._-]+)?|<[^>]+>)(@.+)?$/.test(w));
}
// names は、登録したスキルごとのツールの名前。npm install の決まりは、この名前のパッケージを入れる行だけに当てる(対象のプロジェクトに入れる npm install は通す)
const rulesFor = (names) => [
  ['npx', (l) => new RegExp(`${START}npx${END}`).test(l.replace(/npx …/g, ''))], // 「npx …」は、ほかのスクリプトの出力の引用
  ['npm install -g', (l) => /npm\s+(install|i|add)(?![-\w])[^\n]*\s(-g|--global)(\s|$|[`'"])/.test(l)],
  ['--prefix と固定の版がない npm install', (l) => { const p = (npmPackages(l) ?? []).filter((w) => names.has(w.replace(/^(@?[^@]+)@.*$/, '$1'))); if (!p.length || /\s(-g|--global)(\s|$|[`'"])/.test(l)) return false; return !/--prefix/.test(l) || p.some((w) => !/@(\d+\.\d+\.\d+|<[^>]+>|\$\{[^}]+\})/.test(w.replace(/^@/, ''))); }],
  ['yarn・pnpm・bun の追加', (l) => /(^|[\s`'"(])(yarn|pnpm|bun)\s+add\b/.test(l)],
  ['curl と wget での取得', (l) => new RegExp(`${START}(curl|wget)${END}`).test(l) && !/localhost|127\.0\.0\.1/.test(l)],
  ['node のほかの実行系', (l) => /(^|[\s`'"(])(python3?|ruby|deno|php|perl)\s+[^\s`'"]*\.(py|rb|ts|php|pl)\b/.test(l) || /(^|[\s`'"(])bun\s+run\b/.test(l)],
];
export function scanText(text, names = new Set()) { const out = []; const RULES = rulesFor(names); text.split('\n').forEach((line, i) => { for (const [rule, hit] of RULES) if (hit(line)) out.push({ rule, line: i + 1, text: line.trim().slice(0, 120) }); }); return out; }
// 全スキルの文とスクリプトを調べる。place は、文(SKILL.md などの文の行)、スクリプト、テストのどれか
export function commandFindings(db) {
  const out = []; const names = new Set(q(db, "SELECT name FROM tool WHERE class = 'スキルごとのツール'").map((r) => r.name));
  for (const r of q(db, "SELECT skill, text FROM prose WHERE text IS NOT NULL UNION ALL SELECT skill, text FROM skill_text_v WHERE kind = 'コード'")) for (const f of scanText(r.text, names)) out.push({ skill: r.skill, place: '文', path: '', ...f });
  for (const r of q(db, "SELECT f.skill, f.path, f.kind, c.body FROM skill_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash WHERE f.kind IN ('スクリプト', 'テスト', '最終出力の検査', '前提ツールの検査', '見本を作るスクリプト', '段を実行するスクリプト') AND (f.path GLOB '*.mjs' OR f.path GLOB '*.js' OR f.path GLOB '*.cjs')")) {
    const body = Buffer.from(r.body); if (body.includes(0)) continue;
    for (const f of scanText(body.toString('utf8'), names)) if (r.kind !== 'テスト' || /(?:spawn|spawnSync|execFile|execFileSync|execSync|exec)\s*\(\s*['"`](?:npx|npm|yarn|pnpm|bun|curl|wget|python3?|ruby|deno|php|perl)/.test(f.text)) out.push({ skill: r.skill, place: r.kind === 'テスト' ? 'テスト' : 'スクリプト', path: r.path, ...f });
  }
  // SKILL.md をファイルのまま持つスキルの SKILL.md と、リファレンスの文書
  for (const r of q(db, "SELECT f.skill, f.path, c.body FROM skill_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash WHERE f.kind IN ('SKILL.md', 'リファレンス', '全スキル共通の決まり') AND f.path GLOB '*.md'")) for (const f of scanText(Buffer.from(r.body).toString('utf8'), names)) out.push({ skill: r.skill, place: '文書', path: r.path, ...f });
  return out;
}
export const findingKey = (f) => `コマンドの決まり(${f.rule}) | ${f.skill} | ${f.place}${f.path ? ` ${f.path}` : ''}: ${f.text}`;

// ======== 4. URL ========
// 目的: DB の文と、部品の中身(文字に戻せるファイル)から、URL を集めて、表 url と url_use に入れる。URL の使い方(外のページ、名前として使う、架空か手元)を、形から決める。
// 引数: なし(部品として読み込む)。 読むもの: DB。 書くもの: 呼び出し側が渡した DB の、表 url(ない URL だけを追加する)と、表 url_use(作り直す)。 終了コード: なし。
// 表 url の use_kind は、人が直した値を残す(もうある URL の行は、変えない)。外のページを開いて確かめた結果は、recordChecks が、表 url_check に入れる。
const URL_RE = /https?:\/\/[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z0-9-]+(?::\d+)?(?:\/[^\s"'`<>()\[\]{}（）「」、。|\\^]*)?/g;
// 名前として使う URL(開いて確かめない): 形の名前($schema、xmlns)と、規格の名前
const NAME_HOST = /(^|\.)(json-schema\.org|w3\.org|schemastore\.org|oasis-open\.org|purl\.org|xmlsoap\.org|openxmlformats\.org)$/;
// 架空の URL と、手元の URL
const FAKE_HOST = /(^|\.)(example\.(com|org|net)|example|test|invalid|localhost|local)$|^(\d{1,3}\.){3}\d{1,3}$/;
export function classify(url, before = '') {
  const host = /^https?:\/\/([^/:]+)/.exec(url)[1].toLowerCase();
  if (FAKE_HOST.test(host)) return '架空か手元';
  if (NAME_HOST.test(host) || /(\$schema|\$id|xmlns(:\w+)?|"uri"|"helpUri"|namespace)["']?\s*[:=]\s*["']?$/i.test(before)) return '名前として使う';
  return '外のページ';
}
export function collectUrls(db) {
  const found = new Map(); const uses = [];
  const scan = (skill, place, text) => { for (const m of text.matchAll(URL_RE)) { const url = m[0].replace(/[.,;:!?)]+$/, ''); if (!/^https?:\/\/[^/]+\.[^/]+/.test(url)) continue;
    const kind = classify(url, text.slice(Math.max(0, m.index - 30), m.index)); if (!found.has(url) || kind === '外のページ') found.set(url, found.get(url) === '外のページ' ? '外のページ' : kind); uses.push([skill, url, place]); } };
  for (const r of textRows(db)) if (r.skill) scan(r.skill, `${r.tbl}.${r.col}: ${r.pk}`, r.text);
  // 部品の中身は BLOB なので、文字に戻してから探す。0 のバイトを持つ中身(画像など)は、読まない
  for (const r of q(db, 'SELECT f.skill, f.path, c.body FROM skill_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash')) { const b = Buffer.from(r.body); if (b.subarray(0, 8192).includes(0)) continue; const t = b.toString('utf8'); scan(r.skill, r.path, /\.html?$/.test(r.path) ? t.replaceAll('&amp;', '&') : t); }
  const insUrl = db.prepare('INSERT INTO url(url, use_kind) VALUES(?, ?) ON CONFLICT DO NOTHING'); for (const [u, k] of found) insUrl.run(u, k);
  db.exec('DELETE FROM url_use'); const insUse = db.prepare('INSERT INTO url_use(skill, url, place) VALUES(?,?,?) ON CONFLICT DO NOTHING'); for (const u of uses) insUse.run(...u);
  return { urls: found.size, uses: uses.length };
}
// 外のページを開いて確かめた結果を登録する。results は、{ url, code(HTTP の状態の番号。通信できなかったときは null) } の一覧。
// 開けたのは 200〜399、切れているのは 404 と 410 だけ。ほか(通信できない、証明書を確かめられない、403、500 番台)は、「確かめられなかった」にする
export function recordChecks(db, results, day) {
  const ins = db.prepare('INSERT INTO url_check(url, checked_at, result, code) VALUES(?,?,?,?) ON CONFLICT(url, checked_at) DO UPDATE SET result = excluded.result, code = excluded.code WHERE url_check.result <> \'開けた\' OR excluded.result IN (\'開けた\', \'切れている\')');
  for (const r of results) { const res = r.code >= 200 && r.code <= 399 ? '開けた' : r.code === 404 || r.code === 410 ? '切れている' : r.code === 401 || r.code === 403 ? '断られた' : '確かめられなかった'; ins.run(r.url, day, res, res === '確かめられなかった' ? null : r.code); }
}
