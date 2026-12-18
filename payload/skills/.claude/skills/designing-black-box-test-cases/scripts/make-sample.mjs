#!/usr/bin/env node
// 目的: scripts/tests/見本の JSON の結果入りのテストケースの JSON(テストケース-結果-単体.json)と、scripts/tests/受注の見本のテストケースの JSON(テストケース-結合.json)から、render-html.js でテスト仕様書の HTML(単体と結合)を書く。
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/見本の JSON/テストケース-結果-単体.json と scripts/tests/受注の見本/テストケース-結合.json と シナリオ-結合.json(読むだけで書き換えない)、render-html.js が読むもの(assets/skill-output.css)
// 書くもの: <見本のフォルダ>/テスト仕様書.html と テスト仕様書-結合.html(フォルダがなければ作る)
// 終了コード: 0 は書けた。1 は見本の JSON を読めないか、render-html.js が失敗した。2 は引数の誤り
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args.length !== 1 || !args[0]) {
  console.error('引数の数が違う。node scripts/make-sample.mjs "<見本のフォルダ>" の形で、見本のフォルダを 1 つ渡して実行してください。');
  process.exit(2);
}
const out = path.resolve(args[0]);
const skill = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// 単体の見本(結果入り)と、結合の見本(シナリオの JSON と同じフォルダのテストケースの JSON。業務ごとの塊と絞り込みが出る)
const samples = [
  [path.join(skill, 'scripts', 'tests', '見本の JSON', 'テストケース-結果-単体.json'), 'テスト仕様書.html'],
  [path.join(skill, 'scripts', 'tests', '受注の見本', 'テストケース-結合.json'), 'テスト仕様書-結合.html'],
];
fs.mkdirSync(out, { recursive: true });
for (const [source, name] of samples) {
  if (!fs.existsSync(source)) {
    console.error(`${source} がない。scripts/tests の見本の JSON を置いてから、もう一度実行してください。`);
    process.exit(1);
  }
  const target = path.join(out, name);
  try {
    execFileSync(process.execPath, [path.join(skill, 'scripts', 'render-html.js'), source, target], { stdio: ['ignore', 'ignore', 'inherit'] });
  } catch (e) {
    console.error(`render-html.js が終了コード ${e.status} で失敗した。上の標準エラーの理由を直してから、もう一度実行してください。`);
    process.exit(1);
  }
  console.log(`書いた: ${target}`);
}
