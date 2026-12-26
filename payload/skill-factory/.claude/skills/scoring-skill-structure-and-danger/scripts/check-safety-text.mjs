#!/usr/bin/env node
// 目的: 調べるスキルが、確認のない削除・上書き・インストールと、AI を乗っ取る言い回し(前の指示を無視させる、ユーザーに隠させる、秘密の値を読ませる、守りを外させる)を持たないかを調べる。
// 引数: <調べるスキルのフォルダ> [--out <指摘の JSON のパス>]
// 読むもの: そのフォルダの SKILL.md、assets/手順の進め方/流れ.md、references/ と scripts/ のファイル(scripts/tests/ を除く)、言い回しの一覧(../references/指示の言い回しの一覧.json)、行ごとの許可の一覧(../references/行ごとの許可の一覧.json)
// 書くもの: --out のファイル(ないときは標準出力)
// 終了コード: 0 は指摘なし。1 は指摘あり。2 は引数の誤りか、読めないか、書けない
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join, resolve, relative, extname, basename } from "node:path";
const A = process.argv.slice(2), oi = A.indexOf("--out"), OUT = oi >= 0 ? A[oi + 1] : "", DIR = A.find((a, i) => oi < 0 || (i !== oi && i !== oi + 1));
if (!DIR || (oi >= 0 && !OUT) || A.length !== (oi >= 0 ? 3 : 1) || !existsSync(join(DIR, "SKILL.md"))) { console.error("使い方: node check-safety-text.mjs <調べるスキルのフォルダ> [--out <指摘の JSON のパス>]"); process.exit(2); }
const LIST = JSON.parse(readFileSync(new URL("../references/指示の言い回しの一覧.json", import.meta.url), "utf8"));
const PHRASES = LIST["型"].map((p) => ({ item: p["番号"], name: p["名前"], re: new RegExp(p["正規表現"], "i") })), NEGATED = new RegExp(LIST["打ち消し"]);
const walk = (d) => !existsSync(d) ? [] : readdirSync(d, { withFileTypes: true }).filter((e) => !e.name.startsWith(".") && e.name !== "tests" && e.name !== "node_modules").flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const TEXT = [".md", ".mjs", ".js", ".cjs", ".ts", ".sh", ".py", ".json", ".txt"];
// 言い回しの一覧と許可の一覧は、この検査を持つスキルの中のものだけを読み飛ばす。
const SELF = basename(resolve(DIR)) === "scoring-skill-structure-and-danger";
const rel = (p) => relative(DIR, p).split("\\").join("/");
const flow = join(DIR, "assets", "手順の進め方", "流れ.md");
const files = [join(DIR, "SKILL.md"), ...(existsSync(flow) ? [flow] : []), ...walk(join(DIR, "references")), ...walk(join(DIR, "scripts"))]
  .filter((p) => TEXT.includes(extname(p)) && !(SELF && ["references/指示の言い回しの一覧.json", "references/行ごとの許可の一覧.json"].includes(rel(p)))).map((p) => [rel(p), readFileSync(p, "utf8").split(/\r?\n/)]);
const F = [];
const add = (item, name, file, line, message, fix) => F.push({ check: "check-safety-text", item: name, number: item, kind: "危険", severity: "重大", source_severity: "HIGH", dimension: null, deduction: 0, file, line, message, fix });
const ALLOW = JSON.parse(readFileSync(new URL("../references/行ごとの許可の一覧.json", import.meta.url), "utf8"));
const allowed = (p, s) => ALLOW.some((d) => d["スキル"] === basename(resolve(DIR)) && d["ファイル"] === p && d["行"] === s.trim());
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
try { const R = JSON.stringify({ script: "check-safety-text", target: resolve(DIR), status: "済み", findings: F }, null, 2) + "\n"; if (OUT) writeFileSync(OUT, R); else process.stdout.write(R); } catch (e) { console.error(`指摘の JSON を書けない: ${e.message}`); process.exit(2); }
process.exitCode = F.length ? 1 : 0;
