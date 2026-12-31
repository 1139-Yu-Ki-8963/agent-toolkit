#!/usr/bin/env node
// 目的: scripts/tests/受注の見本 のシナリオの JSON(シナリオ-結合.json、シナリオ-総合.json)から、shared/HTMLを作る.mjs でシナリオの HTML を書き、結合の JSON から 決まり/まとめ.sql/show-report.sql でチャットの報告を書く。
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/受注の見本/シナリオ-結合.json、scripts/tests/受注の見本/シナリオ-総合.json(読むだけで書き換えない)、shared/HTMLを作る.mjs と 決まり/まとめ.sql/show-report.sql が読むもの
// 書くもの: <見本のフォルダ>/シナリオ-結合.html と シナリオ-総合.html と チャットの報告.txt(フォルダがなければ作る)。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書けた。1 は見本の JSON を読めないか、shared/HTMLを作る.mjs が失敗した。2 は引数の誤り
import スキル from '../../共通/scripts/スキル.js';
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
fs.mkdirSync(out, { recursive: true });
for (const stage of ['結合', '総合']) {
  const source = path.join(skill, 'scripts', 'tests', '受注の見本', `シナリオ-${stage}.json`);
  if (!fs.existsSync(source)) {
    console.error(`${source} がない。scripts/tests/受注の見本 にシナリオの JSON の見本を置いてから、もう一度実行してください。`);
    process.exit(1);
  }
  const target = path.join(out, `シナリオ-${stage}.html`);
  try {
    execFileSync(process.execPath, [path.join(skill, 'scripts', '../../共通/scripts/shared', 'HTMLを作る.mjs'), path.join(skill, 'assets', 'シナリオの画面.json'), source, target, '--yes'], { stdio: ['ignore', 'ignore', 'inherit'] });
  } catch (e) {
    console.error(`shared/HTMLを作る.mjs が終了コード ${e.status} で失敗した。上の標準エラーの理由を直してから、もう一度実行してください。`);
    process.exit(1);
  }
  console.log(`書いた: ${target}`);
}

// チャットの報告の見本。表示するパスが見本の架空の置き場になるように、一時フォルダの docs/ に写してから、決まり/まとめ.sql/show-report.sql を流す。
const work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-chat-'));
try {
  fs.mkdirSync(path.join(work, 'docs'));
  fs.copyFileSync(path.join(skill, 'scripts', 'tests', '受注の見本', 'シナリオ-結合.json'), path.join(work, 'docs', 'シナリオ-結合.json'));
  const report = execFileSync(process.execPath, [path.join(skill, 'scripts', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/show-report.sql', 'シナリオ=docs/シナリオ-結合.json', 'html:=docs/シナリオ-結合.html'], { cwd: work, stdio: ['ignore', 'pipe', 'inherit'] });
  fs.writeFileSync(path.join(out, 'チャットの報告.txt'), report);
  console.log(`書いた: ${path.join(out, 'チャットの報告.txt')}`);
} catch (e) {
  console.error(`チャットの報告の見本を書けない(${e.message.trim()})。上の標準エラーの理由を直してから、もう一度実行してください。`);
  process.exitCode = 1;
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
