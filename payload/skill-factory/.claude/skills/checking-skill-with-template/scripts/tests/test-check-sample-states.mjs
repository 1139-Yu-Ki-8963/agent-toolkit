#!/usr/bin/env node
// 目的: check-sample-states.mjs が、見本のすべてが表に行を持ち、見せる字が見本に出ているスキルで 0 を、行がない見本、見えない字、別の字を含むだけの要素、消えた見本の行、空の欄、開けないブラウザで 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空のスキルのフォルダを一時フォルダに書いて使う)。HTML の確かめは Playwright を使う
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "check-sample-states.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-check-sample-states-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let f = 0, n = 0;
const t = (name, want, message, files, rows, env = {}) => {
  const d = join(D, String(++n));
  const table = rows ? `\n| 見本 | 読む人に分からせること | 見る所 | 見せる字 |\n|---|---|---|---|\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n` : "";
  const all = { "SKILL.md": "# 架空\n", "assets/guide/構成.md": `# 元\n\n## 見本を作るコマンド\n\n見本を作るコマンド: \`node scripts/make-sample.mjs "<見本のフォルダ>"\`\n${table}\n## 使用するスクリプト\n\nなし\n`, ...files };
  for (const [rel, c] of Object.entries(all)) { mkdirSync(dirname(join(d, rel)), { recursive: true }); writeFileSync(join(d, rel), c); }
  const r = spawnSync(process.execPath, [S, join(d, "SKILL.md")], { encoding: "utf8", env: { ...process.env, ...env } });
  const out = r.stdout + r.stderr;
  const ok = r.status === want && (message ? out.includes(message) : !out.trim());
  console.log(`${ok ? "成功" : "失敗"}: ${name}${ok ? "" : `(終了コード ${r.status}): ${out}`}`);
  if (!ok) f = 1;
};
// 機能の行を閉じた表。開くと ● と − が見えるが、最初の画面では ✕ だけが見える
const closed = '<p>● は問題なし、− は書かない</p><table><tr><td>✕</td></tr><tr hidden><td>●</td></tr><tr style="display:none"><td>−</td></tr></table><script>const m = "●−";</script>';
const open = "<table><tr><td>✕</td><td> ● </td><td>−</td></tr></table>";
const marks = ["✕", "●", "−"].map((m) => ["票.html", `${m} の見え方`, "`td`", m]);
t("見本がないスキルは、合格", 0, "", {});
t("すべての状態を最初の画面で見せる見本は、合格", 0, "", { "samples/票.html": open }, marks);
t("最初の画面が 1 つの状態だけの見本は、不合格", 1, "見せる字「●」だけを持つ見える要素がない", { "samples/票.html": closed }, marks);
t("書かれていても見えない − も、不合格", 1, "見せる字「−」だけを持つ見える要素がない", { "samples/票.html": closed }, marks);
t("表に行がない見本は、不合格", 1, "見本の行が", { "samples/票.html": open });
t("字を持つ .txt の見本は、合格", 0, "", { "samples/結果.txt": "- 判定: 不合格\n- a|b\n" }, [["結果.txt", "不合格の書き方", "全文", "判定: 不合格"], ["結果.txt", "縦棒の書き方", "全文", "a\\|b"]]);
t("字を持たない .txt の見本は、不合格", 1, "見せる字「不合格」を持つ行がない", { "samples/結果.txt": "判定: 合格\n" }, [["結果.txt", "不合格の書き方", "全文", "不合格"]]);
t("状態を持たない見本は、理由があれば合格", 0, "", { "samples/木.html": "<p>x</p>" }, [["木.html", "フォルダの図で、状態を持たない", "なし", "なし"]]);
t("理由がない「なし」は、不合格", 1, "列「読む人に分からせること」が空", { "samples/木.txt": "x" }, [["木.txt", "", "なし", "なし"]]);
t("samples/ にない見本の行は、不合格", 1, "samples/ にない", {}, [["消えた.txt", "x", "全文", "x"]]);
t("読めない CSS セレクタは、不合格", 1, "CSS セレクタとして読めない", { "samples/票.html": open }, [["票.html", "x", "`td[`", "✕"]]);
t("ブラウザが開けないときは、不合格", 1, "ブラウザで開けない", { "samples/票.html": open }, marks, { PLAYWRIGHT_BROWSERS_PATH: join(D, "none") });
const bad = spawnSync(process.execPath, [S], { encoding: "utf8" });
console.log(`${bad.status === 2 ? "成功" : "失敗"}: 引数がないときは、終了コード 2`);
if (bad.status !== 2) f = 1;
process.exit(f);
