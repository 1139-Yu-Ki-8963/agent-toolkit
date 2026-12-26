#!/usr/bin/env node
// 目的: make-switch.js が一時フォルダの compare.json に書いた「点検用のデータ」と「切り替えの組み込み」の行ごとに、書く中身(writePath)を書く先(path)に写す。比べた結果が「同じ」の行は書かない。--overwrite がないときに比べた結果が「違う」の行があれば、1 つも書かずに、書き換える既存のファイルの一覧を出して止まる。
// 引数: --tmp <一時フォルダ> [--overwrite] [--cwd <書く先のパスの基準のフォルダ(既定は今のフォルダ)>]
// 読むもの: <一時フォルダ>/compare.json と、その行の writePath のファイル
// 書くもの: 切り替えを組み込む前の元のファイルの写し <一時フォルダ>/originals/ と、パスと写しの組 <一時フォルダ>/originals.json。compare.json の「点検用のデータ」と「切り替えの組み込み」の行の path のファイル(書く先のフォルダがないときは作る)
// 終了コード: 0 は書き終えた(標準出力に「書いた:」か「変更なし:」の行)、4 は上書きするファイルがある(--overwrite がないとき。標準出力に、太字の見出し「書き換える既存のファイル」と「- <パス>: <変える箇所>」の行。何も書かない)、2 は中止(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)か呼び出しの誤り(標準エラーに「使い方:」)
'use strict';
const fs = require('fs');
const path = require('path');

const USAGE = '使い方: node write-switch-files.js --tmp <一時フォルダ> [--overwrite] [--cwd <基準のフォルダ>]\n';
const OUTPUTS = ['点検用のデータ', '切り替えの組み込み'];
const OVERWRITE = 4;

class Stop extends Error { constructor(reason, next) { super(reason); this.reason = reason; this.next = next; } }

function rowsOf(tmp) {
  const file = path.join(tmp, 'compare.json');
  let cmp;
  try { cmp = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { throw new Stop(file.split(path.sep).join('/') + ' を読めない(' + String(e.message).split('\n')[0] + ')。', '一時フォルダが消されていないかを確かめてから、もう一度実行する。'); }
  return [].concat(...OUTPUTS.map(o => cmp[o] || []));
}

function run({ tmp, overwrite, cwd }) {
  const rows = rowsOf(tmp);
  const diff = rows.filter(r => r.result === '違う');
  if (diff.length && !overwrite) {
    return { code: OVERWRITE, out: ['**書き換える既存のファイル**'].concat(diff.map(r => '- ' + r.path + ': ' + r.change)) };
  }
  // 直す場所の行の文字を、組み込む前の元の行から読めるように、書き換える前のファイルを残すため。
  const originals = {};
  for (const [i, r] of rows.filter(x => x.edits && x.result !== '同じ').entries()) {
    const kept = path.join(tmp, 'originals', i + '-' + path.basename(r.path));
    fs.mkdirSync(path.dirname(kept), { recursive: true });
    fs.copyFileSync(path.resolve(cwd, r.path), kept);
    originals[r.path] = kept;
  }
  fs.writeFileSync(path.join(tmp, 'originals.json'), JSON.stringify(originals, null, 2) + '\n');
  const out = [];
  const wrote = [];
  for (const r of rows) {
    if (r.result === '同じ') { out.push('変更なし: ' + r.path); continue; }
    const dest = path.resolve(cwd, r.path);
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(r.writePath, dest);
    } catch (e) {
      throw new Stop(r.path + ' を書けない(この実行で書いたファイル: ' + (wrote.length ? wrote.join('、') : 'なし') + ')。', 'そのファイルのフォルダの権限を確かめてから、もう一度実行する。');
    }
    wrote.push(r.path);
    out.push('書いた: ' + r.path);
  }
  return { code: 0, out };
}

function main(argv) {
  const ti = argv.indexOf('--tmp'), ci = argv.indexOf('--cwd');
  const known = new Set(['--tmp', '--overwrite', '--cwd']);
  const bad = argv.some((a, i) => a.startsWith('--') && !known.has(a)) || ti < 0 || !argv[ti + 1] || (ci >= 0 && !argv[ci + 1]);
  if (bad) { process.stderr.write(USAGE); return 2; }
  try {
    const r = run({ tmp: argv[ti + 1], overwrite: argv.includes('--overwrite'), cwd: ci >= 0 ? argv[ci + 1] : process.cwd() });
    process.stdout.write(r.out.join('\n') + '\n');
    return r.code;
  } catch (e) {
    if (e instanceof Stop) { process.stderr.write('理由: ' + e.reason + '\nユーザーが次にすること: ' + e.next + '\n'); return 2; }
    process.stderr.write('理由: 点検用のデータと切り替えのファイルを書けない(' + String(e.message).split('\n')[0] + ')。\nユーザーが次にすること: 標準エラーの理由を確かめてから、もう一度実行する。\n');
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { run, OVERWRITE };
