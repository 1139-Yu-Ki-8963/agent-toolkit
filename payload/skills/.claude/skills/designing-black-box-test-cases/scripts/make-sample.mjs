#!/usr/bin/env node
// 目的: scripts/tests/見本の JSON の結果入りのテストケースの JSON(テストケース-結果-単体.json。証跡を空にした写し)と、scripts/tests/受注の見本のテストケースの JSON(テストケース-結合.json)から、render-html.js でテスト仕様書の HTML(単体と結合)を書き、単体の JSON から show-report.mjs でチャットの報告を書く。
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/見本の JSON/テストケース-結果-単体.json と scripts/tests/受注の見本/テストケース-結合.json と シナリオ-結合.json(読むだけで書き換えない)、render-html.js と show-report.mjs が読むもの
// 書くもの: <見本のフォルダ>/テスト仕様書.html と テスト仕様書-結合.html と チャットの報告.txt(フォルダがなければ作る)。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書けたか、同じ中身の HTML があって書かなかった。1 は見本の JSON を読めないか、render-html.js が失敗した。2 は引数の誤り
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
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
}
// 単体の見本の証跡は、見本のフォルダにない画像を指すので、証跡を空にした写しから HTML を作る。
const noEvidence = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-html-'));
process.on('exit', () => fs.rmSync(noEvidence, { recursive: true, force: true }));
const unit = JSON.parse(fs.readFileSync(samples[0][0], 'utf8'));
for (const c of unit['テストケース']) c['結果']['証跡'] = [];
const unitCopy = path.join(noEvidence, path.basename(samples[0][0]));
fs.writeFileSync(unitCopy, JSON.stringify(unit, null, 2));
for (const [source, name] of [[unitCopy, samples[0][1]], samples[1]]) {
  const target = path.join(out, name);
  try {
    execFileSync(process.execPath, [path.join(skill, 'scripts', 'render-html.js'), source, target], { stdio: ['ignore', 'ignore', 'inherit'] });
  } catch (e) {
    // 終了コード 3 は、見本のフォルダに同じ中身の HTML があって書かなかったことなので、失敗にしない
    if (e.status === 3) { console.log(`変更なし: ${target}`); continue; }
    console.error(`render-html.js が終了コード ${e.status} で失敗した。上の標準エラーの理由を直してから、もう一度実行してください。`);
    process.exit(1);
  }
  console.log(`書いた: ${target}`);
}

// HTML の確かめの結果の 1 行は、check-html.js が問題のないときに出す文と同じ形にする。
const count = JSON.parse(fs.readFileSync(samples[0][0], 'utf8'))['テストケース'].length;
const htmlCheck = `問題なし: docs/テスト仕様書-単体.html(テストケース ${count} 件、幅 375px と 1280px)`;
// チャットの報告の見本。表示するパスが見本の架空の置き場になるように、一時フォルダの docs/ に写してから、show-report.mjs を流す。
const work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-chat-'));
try {
  fs.mkdirSync(path.join(work, 'docs'));
  fs.copyFileSync(samples[0][0], path.join(work, 'docs', 'テストケース-単体.json'));
  const report = execFileSync(process.execPath, [path.join(skill, 'scripts', 'show-report.mjs'), 'docs/テストケース-単体.json', 'docs/テスト仕様書-単体.html', htmlCheck], { cwd: work, stdio: ['ignore', 'pipe', 'inherit'] });
  fs.writeFileSync(path.join(out, 'チャットの報告.txt'), report);
  console.log(`書いた: ${path.join(out, 'チャットの報告.txt')}`);
} catch (e) {
  console.error(`チャットの報告の見本を書けない(${e.message.trim()})。上の標準エラーの理由を直してから、もう一度実行してください。`);
  process.exitCode = 1;
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
