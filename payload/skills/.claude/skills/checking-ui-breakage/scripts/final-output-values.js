#!/usr/bin/env node
// 目的: 最終出力の表の見分け方の山かっこの名前ごとの値を、点検の道と確定した入力の値から決め、「<名前>=<値>」の 8 行を標準出力に出す。その点検の道で作らない最終出力の山かっこの値は「なし」にする。
// 引数: --tmp <一時フォルダのパス> --tools-dir <ツールのフォルダのパス>(step 8-10 が使う形。ほかの値は一時フォルダの confirmed-input.json から取る)か、--tools-dir <ツールのフォルダのパス> --route <点検の道> --write-to <書く先のパス> --data-file <ふだんのデータのファイル> --project <プロジェクトの有無> --report-dir <レポートの置き場> --component <部品の名前> --kit-dir <準備の一式のフォルダ>
// 読むもの: --tmp の形では <一時フォルダ>/confirmed-input.json。ほかの形では、なし(値はすべて引数で受ける)
// 書くもの: 標準出力の「<名前>=<値>」の 8 行
// 終了コード: 0 は正常、2 は中止か呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 使い方: node final-output-values.js --tmp "<一時フォルダのパス>" --tools-dir "<ツールのフォルダのパス>" か、node final-output-values.js --tools-dir "<ツールのフォルダのパス>" --route "<点検の道>" --write-to "<書く先のパス>" --data-file "<ふだんのデータのファイル>" --project "<プロジェクトの有無>" --report-dir "<レポートの置き場>" --component "<部品の名前>" --kit-dir "<準備の一式のフォルダ>"
//   8 行の名前の並び: SKILL.md があるフォルダの実体、書く先のパス、ふだんのデータのファイルの名前、拡張子、レポートの置き場、部品の名前、準備の一式のフォルダ、回(調べ直しのときだけ、recheck.js が値を持たせる)。
//   SKILL.md があるフォルダの実体は、ツールのフォルダのパスの末尾の /.tools を除いたパス。
//   書く先のパス、ふだんのデータのファイルの名前、拡張子は、点検の道が「ブラウザ側」のときだけ値を持つ。ふだんのデータのファイルの名前は、ふだんのデータのファイルの最後の「.」より前の名前、拡張子は最後の「.」より後ろ。プロジェクトの有無が「プロジェクトがない」ときは、部品の名前と js。
//   準備の一式のフォルダは、点検の道が「DB」のときだけ値を持つ。レポートの置き場は、確定した入力の値のまま(作る範囲が「点検用のデータと切り替えだけ」のときは「なし」)。
'use strict';
const fs = require('fs');
const path = require('path');

const NONE = 'なし';
const ROUTES = ['ブラウザ側', 'API', 'DB'];
const NAMES = ['SKILL.md があるフォルダの実体', '書く先のパス', 'ふだんのデータのファイルの名前', '拡張子', 'レポートの置き場', '部品の名前', '準備の一式のフォルダ', '回'];
const ARGS = ['--tools-dir', '--route', '--write-to', '--data-file', '--project', '--report-dir', '--component', '--kit-dir'];

function fail(msg) { const e = new Error(msg); e.fail = true; throw e; }

// --tmp の形で、confirmed-input.json の値を、ほかの形の引数と同じキーにするため。
function fromTmp(tmp, toolsDir) {
  let inp;
  try { inp = JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8')); }
  catch (e) { fail(path.join(tmp, 'confirmed-input.json') + ' を読めない(' + e.message.split('\n')[0] + ')'); }
  const v = (k) => (inp[k] === undefined || inp[k] === null ? NONE : String(inp[k]));
  return { toolsDir, route: v('点検の道'), writeTo: v('書く先のパス'), dataFile: v('ふだんのデータのファイルのパス'), project: v('プロジェクトの有無'), reportDir: v('レポートの置き場'), component: v('部品の名前'), kitDir: v('準備の一式のフォルダ') };
}

function parseArgs(argv) {
  if (argv.includes('--tmp')) {
    const o = {};
    for (let i = 0; i < argv.length; i += 2) o[argv[i]] = argv[i + 1];
    if (argv.length !== 4 || !o['--tmp'] || !o['--tools-dir']) fail('使い方: --tmp <一時フォルダのパス> --tools-dir <ツールのフォルダのパス> の形でない');
    return fromTmp(o['--tmp'], o['--tools-dir']);
  }
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (!ARGS.includes(k) || argv[i + 1] === undefined) fail('使い方: 知らない引数か、値がない引数: ' + k);
    // 引数の名前を camelCase のキーにするため。
    a[k.slice(2).replace(/-([a-z])/g, (m, c) => c.toUpperCase())] = argv[++i];
  }
  for (const k of ARGS) {
    // 引数の名前(--kit-dir の形)を、値を持つ欄の名前(kitDir の形)にそろえるため。
    const key = k.slice(2).replace(/-([a-z])/g, (m, c) => c.toUpperCase());
    if (a[key] === undefined) fail('使い方: ' + k + ' がない');
  }
  return a;
}

// 点検の道ごとに、8 つの名前の値を決める。
function decide(a) {
  if (!ROUTES.includes(a.route)) fail('点検の道が ' + ROUTES.join('、') + ' のどれでもない: ' + a.route);
  // 末尾の /.tools を除いて、SKILL.md があるフォルダの実体にするため。
  const m = /^(.+)\/\.tools\/?$/.exec(a.toolsDir);
  if (!m) fail('ツールのフォルダのパスが /.tools で終わらない: ' + a.toolsDir);
  const v = {
    'SKILL.md があるフォルダの実体': m[1],
    '書く先のパス': NONE,
    'ふだんのデータのファイルの名前': NONE,
    '拡張子': NONE,
    'レポートの置き場': a.reportDir,
    '部品の名前': a.component,
    '準備の一式のフォルダ': NONE,
    '回': a.round || NONE,
  };
  if (a.route === 'ブラウザ側') {
    v['書く先のパス'] = a.writeTo;
    if (a.project === 'プロジェクトがない') {
      v['ふだんのデータのファイルの名前'] = a.component;
      v['拡張子'] = 'js';
    } else {
      const base = path.posix.basename(a.dataFile.split(path.sep).join('/'));
      const dot = base.lastIndexOf('.');
      if (a.dataFile === NONE || a.dataFile === '' || dot <= 0) fail('ふだんのデータのファイルから名前と拡張子を取れない: ' + a.dataFile);
      v['ふだんのデータのファイルの名前'] = base.slice(0, dot);
      v['拡張子'] = base.slice(dot + 1);
    }
  }
  if (a.route === 'DB') v['準備の一式のフォルダ'] = a.kitDir;
  return NAMES.map((n) => n + '=' + v[n]);
}

function main(argv) {
  try { process.stdout.write(decide(parseArgs(argv)).join('\n') + '\n'); return 0; }
  // 中止の理由とユーザーが次にすることを、中止の表示に写せる 2 行で出すため。
  catch (e) { process.stderr.write('理由: 最終出力の見分け方の値を決められない(' + e.message + ')。\nユーザーが次にすること: 標準エラーの理由を確かめてから、もう一度実行する。\n'); return 2; }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { decide, NAMES };
