#!/usr/bin/env node
// 目的: check-intermediate-names.mjs が、中間成果物の表を SKILL.md か構成.md の一方に正しい形で持つスキルで 0 を、表がない、両方にある、列が足りない、見出しにない step の番号、一時フォルダか手順の進め方の値の行の抜けで 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空の SKILL.md と assets/ のファイルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "check-intermediate-names.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-check-intermediate-names-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let f = 0;
const t = (code, args, want, name) => { const r = spawnSync(process.execPath, [S, ...args], { encoding: "utf8" }); const out = r.stdout + r.stderr; if (r.status !== code || (want && !out.includes(want))) { console.log(`失敗: ${name}(終了コード ${r.status}): ${out}`); f = 1; } else console.log(`成功: ${name}`); };
const w = (name, body, extra = {}) => { const d = join(D, name); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "SKILL.md"), body); for (const [rel, c] of Object.entries(extra)) { mkdirSync(dirname(join(d, rel)), { recursive: true }); writeFileSync(join(d, rel), c); } return join(d, "SKILL.md"); };
const skill = `# 試しの確認

## 全体像

- 目的: スクリプトを試す。

## phase 2 入力の確定

### step 2-1 依頼を読み取る [AI]

読み取る。

### step 2-2 一時フォルダを作る [固定]

作る。

### step 2-3 結果を決める [AI]

決める。

### step 2-5 中間成果物を消す [固定]

消す。
`;
const FLOW = "# 手順の進め方\n\n## 目次\n\n- step 2-4 書く [固定]\n\n### step 2-4 書く [固定]\n\n書く。\n";
const TABLE = "### 中間成果物\n\n| 名前 | 置き場 | 作る step | 消す step |\n|---|---|---|---|\n| 一時フォルダ | `<OS の一時フォルダ>/x-<乱数>/` | 2-2 | 2-5。中止のときも消す |\n| 結果の JSON | `<一時フォルダのパス>/結果.json`(step 2-9 の補足) | 2-3 | 2-5。中止のときも消す |\n| 手順の進め方の値 | `<一時フォルダのパス>/手順の進め方の値.json` | 2-4 | 2-5。中止のときも消す |\n";
const layout = (tb) => `# guide.html の元のデータ\n\n## 目次\n\n- 中間成果物\n\n${tb}`;
t(0, [w("ok", skill, { "assets/guide/構成.md": layout(TABLE), "assets/手順の進め方/流れ.md": FLOW })], "", "構成.md の表が正しい形なら指摘なし(流れ.md の step の番号と、丸括弧の中の番号を数えない形を含む)");
t(0, [w("in-skill", skill.replace("## phase 2", TABLE + "\n## phase 2"), { "assets/手順の進め方/流れ.md": FLOW })], "", "SKILL.md の全体像に表を置く形も指摘なし");
t(0, [w("none", skill.replace("### step 2-2 一時フォルダを作る [固定]", "### step 2-2 数える [固定]"), { "assets/guide/構成.md": layout("### 中間成果物\n\nなし\n") })], "", "中間成果物がないスキルの「なし」は指摘なし");
t(1, [w("missing", skill)], "SKILL.md にも assets/guide/構成.md にもない", "表がどこにもない");
t(1, [w("both", skill.replace("## phase 2", TABLE + "\n## phase 2"), { "assets/guide/構成.md": layout(TABLE), "assets/手順の進め方/流れ.md": FLOW })], "両方にある", "表が両方にある");
t(1, [w("column", skill, { "assets/guide/構成.md": layout(TABLE.replace("| 消す step |\n|---|---|---|---|", "|\n|---|---|---|").replace(/ \| 2-5。中止のときも消す \|/g, " |")), "assets/手順の進め方/流れ.md": FLOW })], "列「消す step」を持たない", "列が足りない");
t(1, [w("step", skill, { "assets/guide/構成.md": layout(TABLE.replace("| 2-3 | 2-5", "| 2-8 | 2-5")), "assets/手順の進め方/流れ.md": FLOW })], "step 2-8 の見出しが", "見出しにない step の番号");
t(1, [w("tmp-row", skill, { "assets/guide/構成.md": layout(TABLE.replace(/\| 一時フォルダ \|.*\n/, "")), "assets/手順の進め方/流れ.md": FLOW })], "「一時フォルダ」の行がない", "一時フォルダの行の抜け");
t(1, [w("next-row", skill, { "assets/guide/構成.md": layout(TABLE.replace(/\| 手順の進め方の値 \|.*\n/, "")), "assets/手順の進め方/流れ.md": FLOW })], "「手順の進め方の値」の行がない", "手順の進め方の値の行の抜け");
t(2, [join(D, "none.md")], "使い方", "ないファイルは呼び出しの誤り");
t(2, [], "使い方", "引数なしは呼び出しの誤り");
process.exit(f);
