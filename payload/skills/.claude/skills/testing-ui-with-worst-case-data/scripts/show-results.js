#!/usr/bin/env node
// 目的: 作る範囲が「すべての流れ」のときは崩れの一覧(texts-for-user.js summary-list に、write-report.js が残した render-report.js の「書いた:」の行を渡したもの)を、準備の一式が前の形のときは準備の一式を新しい形へ移す手順の塊(texts-for-user.js done の出力の、見出し「準備の一式を新しい形へ移す手順」からあと)を、step 8-9 の save-adapter.mjs が使う人に聞けずに書いた準備情報にアダプタの記録を追加する方法の塊(一時フォルダの adapter-unasked.txt)があるときはその塊を、チャットに出す文面として標準出力に出す。どれにも当たらないときは、何も出さない。
// 引数: --tmp <一時フォルダのパス>
// 読むもの: <一時フォルダ>/confirmed-input.json、report-line.txt、adapter-unasked.txt、compare.json と target.json(texts-for-user.js done が読む)
// 書くもの: なし(標準出力に、チャットに出す文面)
// 終了コード: 0 は正常(文面がないときは、標準出力が空)。2 は中止か呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const FULL = 'すべての流れ';
const MIGRATE = '**準備の一式を新しい形へ移す手順**';
// save-adapter.mjs --answer unasked が一時フォルダに書く、準備情報にアダプタの記録を追加する方法の塊のファイルの名前。
const UNASKED = 'adapter-unasked.txt';

class Stop extends Error {
  constructor(reason, next) { super(reason); this.next = next; }
}

// 標準エラーの最初の行を、中止の理由の括弧に入れるため。
const firstLine = (s) => String(s || '').split('\n').find((l) => l.trim()) || '標準エラーなし';
const texts = (args) => spawnSync(process.execPath, [path.join(__dirname, 'texts-for-user.js'), ...args], { encoding: 'utf8' });

function run(argv) {
  if (argv.length !== 2 || argv[0] !== '--tmp') throw new Stop('引数が「--tmp <一時フォルダのパス>」の形でない。', 'SKILL.md の step の引数のとおりに、もう一度実行する。');
  const tmp = argv[1];
  let inp;
  try { inp = JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8')); }
  catch (e) { throw new Stop(path.join(tmp, 'confirmed-input.json') + ' を読めない(' + firstLine(e.message) + ')。', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。'); }
  const parts = [];
  if (inp['作る範囲'] === FULL) {
    let line;
    try { line = fs.readFileSync(path.join(tmp, 'report-line.txt'), 'utf8').trim(); }
    catch (e) { throw new Stop('崩れの一覧の文面を作れない(' + firstLine(e.message) + ')。', '標準エラーの理由を確かめてから、もう一度実行する。'); }
    const r = texts(['summary-list', '--tmp', tmp, '--render-line', line]);
    if (r.status !== 0) throw new Stop('崩れの一覧の文面を作れない(' + firstLine(r.stderr) + ')。', '標準エラーの理由を確かめてから、もう一度実行する。');
    // 塊の間の空の行を、いつも 1 行にするため。
    parts.push(r.stdout.replace(/\n+$/, ''));
  }
  if (inp['準備の一式の形'] === '前の形') {
    const r = texts(['done', '--tmp', tmp]);
    if (r.status !== 0) throw new Stop('準備の一式を新しい形へ移す手順の文面を作れない(' + firstLine(r.stderr) + ')。', '標準エラーの理由を確かめてから、もう一度実行する。');
    const at = r.stdout.indexOf(MIGRATE);
    // 塊の間の空の行を、いつも 1 行にするため。
    if (at >= 0) parts.push(r.stdout.slice(at).replace(/\n+$/, ''));
  }
  // 使う人に聞けずにアダプタの記録を追加しなかったときに、追加する方法を、完了の報告の前に見せるため。
  const unasked = path.join(tmp, UNASKED);
  if (fs.existsSync(unasked)) {
    // 塊の間の空の行を、いつも 1 行にするため。
    try { parts.push(fs.readFileSync(unasked, 'utf8').replace(/\n+$/, '')); }
    catch (e) { throw new Stop(unasked + ' を読めない(' + firstLine(e.message) + ')。', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。'); }
  }
  return parts.length ? parts.join('\n\n') + '\n' : '';
}

function main(argv) {
  try { process.stdout.write(run(argv)); return 0; }
  catch (e) {
    const next = e instanceof Stop ? e.next : '標準エラーの理由を確かめてから、もう一度実行する。';
    process.stderr.write('理由: ' + e.message + '\nユーザーが次にすること: ' + next + '\n');
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { run };
