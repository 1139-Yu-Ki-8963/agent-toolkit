#!/usr/bin/env node
// 目的: references/テストケースの作り方.md の章「テストケースの例」の 3 つの md を見本のフォルダに書き、render-html.js でテスト仕様書の HTML を書く。
// 引数: "<見本のフォルダ>"
// 読むもの: references/テストケースの作り方.md、render-html.js が読むもの(references/テスト観点表.md、assets/skill-output.css)
// 書くもの: <見本のフォルダ>/テストケース-単体.md、テストケース-結合.md、テストケース-総合.md、テスト仕様書.html(フォルダがなければ作る)
// 終了コード: 0 は書けた。1 は見本の md を取り出せないか、render-html.js が失敗した。2 は引数の誤り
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
const STAGES = ['単体', '結合', '総合'];
const text = fs.readFileSync(path.join(skill, 'references', 'テストケースの作り方.md'), 'utf8');
const at = text.indexOf('\n## テストケースの例\n');
// 見本の md は、章「テストケースの例」の後ろの ````markdown の囲みの 3 つ。章「テストケースの md の雛形」の囲みは取らない。
const blocks = at < 0 ? [] : text.slice(at).split('````markdown\n').slice(1, 4).map((b) => b.split('\n````')[0]);
if (blocks.length !== 3 || blocks.some((b, i) => b.split('\n')[0] !== `# ${STAGES[i]}のテストケース`)) {
  console.error('references/テストケースの作り方.md の章「テストケースの例」から、単体、結合、総合の 3 つの見本の md を取り出せない。章の ````markdown の囲みの 1 行目が「# <工程>のテストケース」かを確かめてください。');
  process.exit(1);
}
fs.mkdirSync(out, { recursive: true });
STAGES.forEach((s, i) => fs.writeFileSync(path.join(out, `テストケース-${s}.md`), blocks[i] + '\n'));
// render-html.js は、出力先に既にある HTML の指摘のデータを読むので、前に書いた HTML を消して、流すたびに同じ入力にする。
fs.rmSync(path.join(out, 'テスト仕様書.html'), { force: true });
try {
  execFileSync(process.execPath, [path.join(skill, 'scripts', 'render-html.js'), out], { stdio: ['ignore', 'ignore', 'inherit'] });
} catch (e) {
  console.error(`render-html.js が終了コード ${e.status} で失敗した。上の標準エラーの理由を直してから、もう一度実行してください。`);
  process.exit(1);
}
console.log(`書いた: ${out} の ${STAGES.map((s) => `テストケース-${s}.md`).join('、')}、テスト仕様書.html`);
