#!/usr/bin/env node
// 目的: check-heading-order.mjs が、雛形の見出しの並びに合う SKILL.md(なくてよい見出しを assets/guide/構成.md に移した形を含む)で 0 を、固定の見出しの違いと抜け、表「### 受け渡す値」、step の角括弧と小見出しの外れ、流れ.md と構成.md の見出しの外れで 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空の SKILL.md と assets/ のファイルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "check-heading-order.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-check-heading-order-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let f = 0;
const t = (code, args, want, name) => { const r = spawnSync(process.execPath, [S, ...args], { encoding: "utf8" }); const out = r.stdout + r.stderr; if (r.status !== code || (want && !out.includes(want))) { console.log(`失敗: ${name}(終了コード ${r.status}): ${out}`); f = 1; } else console.log(`成功: ${name}`); };
// 名前ごとのフォルダに SKILL.md と、渡した assets/ のファイルを書き、SKILL.md のパスを返す。
const w = (name, body, extra = {}) => { const d = join(D, name); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "SKILL.md"), body); for (const [rel, c] of Object.entries(extra)) { mkdirSync(dirname(join(d, rel)), { recursive: true }); writeFileSync(join(d, rel), c); } return join(d, "SKILL.md"); };
const base = `---
name: trying-fixture
description: 試しの SKILL.md。
---

# 試しの確認

## 全体像

- 目的: スクリプトを試す。

### 開始時の入力

| 項目 | 入力の種類 | 必須か任意か | 受け取り方 | 読み取れないときの動作 |
|---|---|---|---|---|
| パス | ユーザーのチャット入力 | 必須 | 依頼の文面 | 中止する(step 2-1) |

### 最終出力

| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |
|---|---|---|---|
| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 完了の 1 行 | いいえ |

## できないこと

- 扱わない依頼: なし
- 扱えない入力: なし

## 使い方の例

依頼の文の例:

\`\`\`text
試して。
\`\`\`

## 前提ツール

なし

## phase 1 全スキル共通の決まりの読み込み

合格の条件: \`assets/合格の条件.md\` の章「phase 1」

### step 1-1 全スキル共通の決まりを読む [固定]

\`\`\`\`markdown
\`\`\`text
### step 9-9 コードブロックの中の見出し
\`\`\`
\`\`\`\`

## phase 2 入力の確定

合格の条件: \`assets/合格の条件.md\` の章「phase 2」

### step 2-1 依頼を読み取る [AI]

パスを読み取る。

## phase 3 最終出力の確認とユーザーへの完了の報告

合格の条件: \`assets/合格の条件.md\` の章「phase 3」

### step 3-1 最終出力を確かめて完了を報告する [固定]

報告する。
`;
const LAYOUT = "# guide.html の元のデータ\n\n## 目次\n\n- 中間成果物\n- 流れ\n- 使用するスクリプト\n- 使用するリファレンス\n\n### 中間成果物\n\nなし\n\n### 流れ\n\n| phase | 名前 | step |\n|---|---|---|\n\n## 使用するスクリプト\n\nなし\n\n## 使用するリファレンス\n\nなし\n";
const FLOW = "# 手順の進め方のスクリプト next.mjs が行う step\n\n## 目次\n\n- step 2-2 書く [固定]\n\n### step 2-2 書く [固定]\n\n書く。\n";
t(0, [w("ok", base, { "assets/guide/構成.md": LAYOUT, "assets/手順の進め方/流れ.md": FLOW })], "", "構成.md に表を移した SKILL.md は指摘なし");
const inSkill = base.replace("### 最終出力", "### 中間成果物\n\nなし\n\n### 最終出力").replace("## phase 1 ", "## 使用するスクリプト\n\nなし\n\n## 使用するリファレンス\n\nなし\n\n## phase 1 ");
t(0, [w("in-skill", inSkill)], "", "なくてよい見出しを SKILL.md に置いた形も指摘なし");
t(1, [w("pass", base.replace("### 最終出力", "### 受け渡す値\n\n| 名前 | 出す step | 使う step |\n|---|---|---|\n\n### 最終出力"))], "「### 受け渡す値」がある", "表「受け渡す値」は外れ");
t(1, [w("no-cant", base.replace("## できないこと\n\n- 扱わない依頼: なし\n- 扱えない入力: なし\n\n", ""))], "## できないこと | ", "「## できないこと」の抜け");
t(1, [w("order", base.replace("### 開始時の入力", "### 開始時の入力 X"))], "「### 開始時の入力 X」がある", "固定の見出しの文字の違い");
t(1, [w("bracket", base.replace("### step 2-1 依頼を読み取る [AI]", "### step 2-1 依頼を読み取る"))], "の形でない", "step の見出しの角括弧の抜け");
t(1, [w("bad-bracket", base.replace("[AI]", "[判断]"))], "の形でない", "6 つにない角括弧");
t(1, [w("sub", base.replace("パスを読み取る。", "#### 手順\n\nパスを読み取る。"))], "「#### 手順」がある(step は小見出しを持たない)", "step の小見出しは外れ");
t(1, [w("flow-bad", base, { "assets/手順の進め方/流れ.md": FLOW.replace("### step 2-2 書く [固定]\n\n書く", "### step 2-2 書く [AI]\n\n書く") })], "流れ.md", "流れ.md の step が [固定] でない");
t(1, [w("flow-toc", base, { "assets/手順の進め方/流れ.md": FLOW.replace("## 目次\n\n- step 2-2 書く [固定]\n\n", "") })], "「## 目次」でない", "流れ.md の目次の抜け");
t(0, [w("layout-decide", base, { "assets/guide/構成.md": LAYOUT.replace("## 使用するリファレンス", "### 確認の決め方\n\n## 使用するリファレンス").replace("### 確認の決め方\n\n## 使用するリファレンス", "## 使用するリファレンス").replace(/(### 流れ\n)/, "$1\n### 確認の決め方\n"), "assets/手順の進め方/流れ.md": FLOW })], "", "構成.md の表「確認の決め方」は指摘なし");
t(1, [w("layout-bad", base, { "assets/guide/構成.md": LAYOUT.replace("## 使用するリファレンス", "## メモ") })], "「## メモ」がある", "構成.md の雛形にない見出し");
t(1, [w("no-phase", base.slice(0, base.indexOf("## phase 1")))], "## phase 1 <名前> | ", "phase の見出しがない");
t(2, [join(D, "none.md")], "使い方", "ないファイルは呼び出しの誤り");
t(2, [], "使い方", "引数なしは呼び出しの誤り");
process.exit(f);
