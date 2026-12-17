#!/usr/bin/env node
// 目的: check-flow-step-numbers.mjs が、SKILL.md と流れ.md を合わせた番号が合うスキル(流れの表を SKILL.md か構成.md に置く形)で 0 を、step と phase の番号の空きと重なり、流れの表の範囲の違い、ない step を指す行き先で 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空の SKILL.md と assets/ のファイルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "check-flow-step-numbers.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-check-flow-step-numbers-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let f = 0;
const t = (code, args, want, name) => { const r = spawnSync(process.execPath, [S, ...args], { encoding: "utf8" }); const out = r.stdout + r.stderr; if (r.status !== code || (want && !out.includes(want))) { console.log(`失敗: ${name}(終了コード ${r.status}): ${out}`); f = 1; } else console.log(`成功: ${name}`); };
const w = (name, body, extra = {}) => { const d = join(D, name); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "SKILL.md"), body); for (const [rel, c] of Object.entries(extra)) { mkdirSync(dirname(join(d, rel)), { recursive: true }); writeFileSync(join(d, rel), c); } return join(d, "SKILL.md"); };
const ok = `---
name: trying-fixture
description: 試しの SKILL.md。
---

# 試しの確認

## 全体像

- 目的: スクリプトを試す。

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

パスを読み取る → step 2-3。

### step 2-3 確かめる [ユーザー確認]

質問: 進めますか。
- 進める(推奨)→ step 3-1。理由: 進めるため。

## phase 3 最終出力の確認とユーザーへの完了の報告

合格の条件: \`assets/合格の条件.md\` の章「phase 3」

### step 3-1 最終出力を確かめて完了を報告する [固定]

報告する。
`;
const FLOW = "# 手順の進め方のスクリプト next.mjs が行う step\n\n## 目次\n\n- step 2-2 書く [固定]\n\n### step 2-2 書く [固定]\n\n`node \"<SKILL.md があるフォルダ>/scripts/write.mjs\"` を実行する。\n終了コード 0 → step 2-3、ほか → 中止。\n";
const LAYOUT = "# guide.html の元のデータ\n\n## 目次\n\n- 流れ\n\n### 流れ\n\n| phase | 名前 | step |\n|---|---|---|\n| 1 | 全スキル共通の決まりの読み込み | 1-1 |\n| 2 | 入力の確定 | 2-1 から 2-3 |\n| 3 | 最終出力の確認とユーザーへの完了の報告 | 3-1 |\n";
const both = { "assets/手順の進め方/流れ.md": FLOW, "assets/guide/構成.md": LAYOUT };
t(0, [w("ok", ok, both)], "", "SKILL.md と流れ.md を合わせた番号と、構成.md の流れの表が合えば指摘なし");
const tableInSkill = ok.replace("## phase 1 ", "### 流れ\n\n| phase | 名前 | step |\n|---|---|---|\n| 1 | 読み込み | 1-1 |\n| 2 | 入力の確定 | 2-1 から 2-3 |\n| 3 | 報告 | 3-1 |\n\n## phase 1 ");
t(0, [w("table-in-skill", tableInSkill, { "assets/手順の進め方/流れ.md": FLOW })], "", "流れの表を SKILL.md に置く形も指摘なし");
t(1, [w("no-flow", ok, { "assets/guide/構成.md": LAYOUT })], "見出しの step 2-3 の前の step が 2-1", "流れ.md がないと step 2-2 が空く");
t(1, [w("dup", ok.replace("### step 2-3 確かめる", "### step 2-2 確かめる").replace("→ step 2-3", "→ step 2-2"), both)], "step 2-2 の見出しが 2 つある", "SKILL.md と流れ.md で同じ番号");
t(1, [w("phase", ok.replace(/^## phase 3 /m, "## phase 4 ").replace(/### step 3-1/, "### step 4-1"), both)], "phase 4 の前の phase が 2", "phase の番号の空き");
t(1, [w("range", ok, { ...both, "assets/guide/構成.md": LAYOUT.replace("2-1 から 2-3", "2-1 から 2-4") })], "流れの表の step は 2-1 から 2-4、見出しの step は 2-1 から 2-3", "構成.md の流れの表の範囲の違い");
t(1, [w("dest", ok.replace("- 進める(推奨)→ step 3-1", "- 進める(推奨)→ step 3-2"), both)], "行き先の step 3-2 の見出しが", "ない step を指す行き先");
t(1, [w("no-table", ok, { "assets/手順の進め方/流れ.md": FLOW })], "流れの表の行がない", "流れの表がどこにもない");
t(2, [join(D, "none.md")], "使い方", "ないファイルは呼び出しの誤り");
t(2, [], "使い方", "引数なしは呼び出しの誤り");
process.exit(f);
