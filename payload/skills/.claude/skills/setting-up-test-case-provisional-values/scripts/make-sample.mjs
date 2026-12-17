#!/usr/bin/env node
// 目的: 架空のテストケースの JSON(tests/make-sample-input/)から、このスキルのスクリプトを順に流し、見本のフォルダに新しい版の JSON、決めた記録、テスト仕様書の HTML、表示「仮を決めました」(.txt)を書く。
// 引数: "<見本のフォルダ>"
// 読むもの: tests/make-sample-input/テストケース-単体.json(読むだけで書き換えない)、流すスクリプトが読むもの
// 書くもの: <見本のフォルダ>/テストケース-単体-1.json、決めた記録-単体.json、テスト仕様書-単体-1.html、仮を決めました.txt(フォルダがなければ作り、前に書いた同じ名前のファイルは消してから書く)。一時フォルダは TMPDIR の下に作り、終わる前に消す
// 終了コード: 0 は書けた。1 は流したスクリプトの失敗か入力の欠け。2 は引数の誤り
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args.length !== 1 || !args[0]) {
  console.error('理由: 引数の数が違う。');
  console.error('ユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で、見本のフォルダを 1 つ渡して実行してください。');
  process.exit(2);
}
const out = path.resolve(args[0]);
const here = path.dirname(fileURLToPath(import.meta.url));
const input = path.join(here, 'tests', 'make-sample-input', 'テストケース-単体.json');
if (!fs.existsSync(input)) {
  console.error(`理由: ${input} がない。`);
  console.error('ユーザーが次にすること: tests/make-sample-input/ に架空のテストケースの JSON を置いてから、もう一度実行してください。');
  process.exit(1);
}
const FIXED_DAY = '2026-12-17';
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
const work = path.join(tmp, '入力');
const q = path.join(tmp, '一時');
const run = (cwd, file, ...a) => execFileSync(process.execPath, [path.join(here, file), ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
try {
  fs.mkdirSync(work, { recursive: true });
  fs.mkdirSync(q, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  for (const n of fs.readdirSync(out)) {
    if (/^(テストケース-単体-\d+\.json|テスト仕様書-単体-\d+\.html|決めた記録-単体\.json|仮を決めました\.txt)$/.test(n)) fs.rmSync(path.join(out, n));
  }
  const src = path.join(work, 'テストケース-単体.json');
  fs.copyFileSync(input, src);
  run(work, 'read-test-cases.mjs', src, q);
  run(work, 'select-carried-decisions.mjs', src, out, q);
  run(work, 'make-materials.mjs', src, q);
  const answers = path.join(q, '使う人の答えの文.txt');
  fs.writeFileSync(answers, ['決めた人: 鈴木', '仮-1: /members/new', '仮-2: 「登録」ボタンを押す', '仮-3: 今は決めない', '仮-4: 200 件', ''].join('\n'));
  run(work, 'make-decisions.mjs', q, '名乗りなし', answers, '--日', FIXED_DAY);
  run(work, 'append-records.mjs', src, q, out);
  const made = JSON.parse(run(work, 'make-new-version.mjs', src, q, out));
  for (const w of made.書く一覧) {
    const dest = path.join(out, path.basename(w.書く先));
    fs.copyFileSync(w.一時フォルダの中のパス, dest);
  }
  const jsonName = made.新しい版のファイル名;
  const htmlName = jsonName.replace(/^テストケース-/, 'テスト仕様書-').replace(/\.json$/, '.html');
  run(out, 'render-html.js', jsonName, htmlName);
  const shown = run(out, 'show-result.mjs', path.join(q, '決めた値の一覧.json'), jsonName, '決めた記録-単体.json', htmlName);
  fs.writeFileSync(path.join(out, '仮を決めました.txt'), shown);
  console.log(`書いた: ${out}`);
} catch (e) {
  console.error(`理由: 流したスクリプトが失敗した(${e.message.split('\n')[0]})。`);
  console.error('ユーザーが次にすること: 上の標準エラーの理由を直してから、もう一度実行してください。');
  process.exit(1);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
