#!/usr/bin/env node
// 目的: 架空の確認事項の一覧の見本を書く。guide.html の章「出力の例」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: なし(架空の中身は、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ>/確認事項の一覧.txt
// 終了コード: 0 は書いた。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const [out] = process.argv.slice(2);
if (!out) {
  process.stderr.write('呼び出しの誤り: node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。\n');
  process.exit(2);
}
const file = path.join(out, '確認事項の一覧.txt');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(file, "# セッションの確認事項(2026-01-15 10:30 時点)\n\n# 🙋💬 返信待ち\n## 🙋💬 返信待ち：価格表修正\n- リンク: https://example.com/session/0001\n- すること:\n  - 改定日を 2 つの案から選ぶ\n\n# 🙋👀 レビュー待ち\n## 🙋👀 レビュー待ち：受付テスト修正\n- リンク: https://example.com/session/0002\n- 見る場所: 受付テストの手順書.md\n\n# 🤖 作業中\n- 🤖 作業中：在庫表作成\n");
process.stdout.write(`書いた: ${file}\n`);
