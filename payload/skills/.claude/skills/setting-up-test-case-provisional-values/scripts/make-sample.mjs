#!/usr/bin/env node
// 目的: 架空のテストケースの JSON(tests/make-sample-input/)から、このスキルのスクリプトを順に流し、一時フォルダで新しい版の JSON と決めた記録を作り、見本のフォルダには、テスト仕様書の HTML と表示「仮を決めました」(.txt)だけを書く。
// 引数: "<見本のフォルダ>"
// 読むもの: tests/make-sample-input/テストケース-単体.json(読むだけで書き換えない)、流すスクリプトが読むもの、決まり/まとめ.sql/見本の失敗.sql
// 書くもの: <見本のフォルダ>/テスト仕様書-単体-仮を決めた版-1.html、仮を決めました.txt(フォルダがなければ作り、前に書いた同じ形の名前のファイルは消してから書く)。一時フォルダは TMPDIR の下に作り、終わる前に消す
// 終了コード: 0 は書けた。1 は流したスクリプトの失敗か入力の欠け。2 は引数の誤り
import スキル from '../../共通/scripts/スキル.js';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const args = process.argv.slice(2);
if (args.length !== 1 || !args[0]) {
  console.error(止まる文('引数の数が違う。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、見本のフォルダを 1 つ渡して実行してください。'));
  process.exit(2);
}
const out = path.resolve(args[0]);
const here = path.dirname(fileURLToPath(import.meta.url));
const input = path.join(here, 'tests', 'make-sample-input', 'テストケース-単体.json');
if (!fs.existsSync(input)) {
  console.error(止まる文(`${input} がない。`, 'tests/make-sample-input/ に架空のテストケースの JSON を置いてから、もう一度実行してください。'));
  process.exit(1);
}
const { argv } = await import('./tests/呼び方.mjs');
const FIXED_DAY = '2026-12-17';
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
const work = path.join(tmp, '入力');
const q = path.join(tmp, '一時');
const outWork = path.join(tmp, '出力');
const run = (cwd, file, ...a) => execFileSync(process.execPath, argv(here, file, a), { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
try {
  fs.mkdirSync(work, { recursive: true });
  fs.mkdirSync(q, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  fs.mkdirSync(outWork, { recursive: true });
  for (const n of fs.readdirSync(out)) {
    // 見本を書き直すとき、前に書いた同じ形の名前のファイルだけを消し、ほかのファイルは残すため、名前を正規表現で当てる。
    if (/^(テストケース-単体-仮を決めた版-\d+\.json|テスト仕様書-単体-仮を決めた版-\d+\.html|決めた記録-単体\.json|仮を決めました\.txt)$/.test(n)) fs.rmSync(path.join(out, n));
  }
  const src = path.join(work, 'テストケース-単体.json');
  fs.copyFileSync(input, src);
  run(work, 'read-test-cases.mjs', src, q);
  run(work, 'select-carried-decisions.mjs', src, outWork, q);
  run(work, 'make-materials.mjs', src, q);
  run(work, 'decide-ask-mode.mjs', q);
  const answers = path.join(q, '使う人の答えの文-1.txt');
  fs.writeFileSync(answers, ['決めた人: 鈴木', '仮-1: /members/new', '仮-2: 「登録」ボタンを押す', '仮-3: 今は決めない', '仮-4: 「年齢を入れてください」', ''].join('\n'));
  run(work, 'make-decisions.mjs', q, '名乗りなし', '--日', FIXED_DAY);
  // 決めた記録は、実行者がファイルを書くツールで書く(step 6-6)ので、ここでは書く一覧のとおりにコピーする
  const appended = JSON.parse(run(work, 'append-records.mjs', src, q, outWork));
  for (const w of appended.書く一覧) fs.copyFileSync(w.一時フォルダの中のパス, w.書く先);
  const made = JSON.parse(run(work, 'make-new-version.mjs', src, q, outWork));
  run(work, '../../共通/scripts/shared/確かめる.mjs', fileURLToPath(new URL('./決まり/まとめ.sql/書いた中身.sql', import.meta.url)), `中身:=${path.join(q, '書く中身')}`, `先:=${outWork}`);
  const jsonName = made.新しい版のファイル名;
  const htmlName = path.basename(made['テスト仕様書の HTML のパス']);
  run(outWork, '../../共通/scripts/shared/HTMLを作る.mjs', 'テスト仕様書/画面.json', jsonName, htmlName);
  const shown = run(outWork, '../../共通/scripts/shared/書き出す.mjs', '決まり/まとめ.sql/仮を決めた表示.sql', '--形', '一覧=../references/決めた値の一覧.schema.json', `一覧=${path.join(q, '決めた値の一覧.json')}`, `元=${src}`, `新=${jsonName}`, '記録:=決めた記録-単体.json', `HTML:=${htmlName}`);
  fs.copyFileSync(path.join(outWork, htmlName), path.join(out, htmlName));
  fs.writeFileSync(path.join(out, '仮を決めました.txt'), shown);
  console.log(`書いた: ${out}`);
} catch (e) {
  // 止まる文と、終了コードは 決まり/まとめ.sql/見本の失敗.sql が決める
  const [p] = judgeSync({ rules: path.join(here, '決まり', 'まとめ.sql/見本の失敗.sql'), inputs: { 失敗: { 中身: { 文: e.message.trim() } } }, 守る: ['失敗'] }).問題;
  console.error(止まる文(p.理由, p.直し方));
  process.exit(p.終了);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
