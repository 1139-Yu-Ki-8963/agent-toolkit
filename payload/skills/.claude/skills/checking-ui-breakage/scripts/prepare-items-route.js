#!/usr/bin/env node
// 目的: 項目の型の一覧を作る前に、点検の道ごとの準備をまとめて行う。API の道では測る設定 measure.json を書いて API の本当の応答を取り、DB の道では前の実行のアダプタと記録を一時フォルダに写して、プロジェクトのアダプタと雛形の版を比べる。ブラウザ側の道では何もしない。
// 引数: --tmp <一時フォルダ>
// 読むもの: <一時フォルダ>/target.json(route、kitDir、componentName、measure)、DB の道では <準備の一式のフォルダ>/screens/<部品の名前>/ の adapter.ts、adapter-notes.json、adjust.json、共通/scripts/決まり/まとめ.sql/点検の道の準備の確かめ.sql(点検の道と、DB の道の欄の合否と、中止の文)
// 書くもの: API の道では <一時フォルダ> の measure.json と api-sample.json(measure-breaks.js が書く)。DB の道では、<一時フォルダ> に、前の実行の adapter.ts、adapter-notes.json(欄 fills を除く)、adjust.json のうち、あって一時フォルダにまだないもの。標準出力は、DB の道で雛形の版が新しいときだけ、project-parts.mjs compare の差分と直す提案(チャットに出す文面)
// 終了コード: 0 は正常、127 は前提ツールがない(本文の step 1-2 が、入れてよいかを 1 回だけ聞く)、2 は中止(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)か呼び出しの誤り
'use strict';
const スキル = require('../../共通/scripts/スキル.js');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
require('../../共通/scripts/スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { e2ePath } = require('../../共通/scripts/e2e-layout.mjs');
const { judgeSync } = require('../../共通/scripts/shared/確かめる.mjs');
const { 止まる文 } = require('../../共通/scripts/shared/止まる文.mjs');

const USAGE = '使い方: node prepare-items-route.js --tmp <一時フォルダ>\n';
const COPY = ['adapter.ts', 'adapter-notes.json', 'adjust.json'];

// 止まる理由と次にすることの文は、共通/scripts/決まり/まとめ.sql/準備の止まりの文.sql が決める。
const words = (段, 事実) => judgeSync({ rules: path.join(__dirname, '../../共通/scripts/決まり/まとめ.sql/準備の止まりの文.sql'), inputs: { 段: { 値: 段 }, 事実: { 中身: 事実 } } }).出す物.答え;

class Stop extends Error {
  constructor(reason, next, code = 2) { super(reason); this.next = next; this.code = code; }
}
const firstLine = text => (String(text || '').split('\n').find(l => l.trim() !== '') || '').trim();
const node = (args) => spawnSync(process.execPath, args, { encoding: 'utf8' });

// API の道の、応答を取る処理の失敗を、標準エラーの文で見分けて、中止の理由とユーザーが次にすることにする。
function captureStop(err) {
  const line = firstLine(err);
  const r = words('準備の応答の取得', { line: line.replace(/[\0\uD800-\uDFFF]/g, '\uE000') });
  return new Stop(r.前 + line + r.後, r.次);
}

function api(tmp) {
  const measure = path.join(__dirname, 'measure-breaks.js');
  const c = node([measure, '--config-from', path.join(tmp, 'target.json')]);
  if (c.status !== 0) throw new Stop('測る設定を書けない(' + firstLine(c.stderr) + ')', '理由の行が挙げたことを確かめてから、もう一度実行する');
  const r = node([measure, '--capture', path.join(tmp, 'measure.json')]);
  // 前提ツールがないときは、呼んだ先の 2 行のまま、聞く step へ回す。
  const said = (head) => (r.stderr.split('\n').find(l => l.startsWith(head)) || '').slice(head.length);
  if (r.status === 127) throw new Stop(said('理由: '), said('ユーザーが次にすること: '), 127);
  if (r.status !== 0) throw captureStop(r.stderr);
  return '';
}

// 前の実行が screens/<部品の名前>/ に残したアダプタと記録を、一時フォルダに写す。一時フォルダに同じ名前のファイルがあるとき(調べて合わせるから戻ったとき)は、この実行の記録を残すため写さない。
function copyPrevious(tmp, kitDir, screen) {
  for (const n of COPY) {
    const s = e2ePath(kitDir, 'screens/<画面>/' + n, { '画面': screen });
    const d = path.join(tmp, n);
    if (!fs.existsSync(s) || fs.existsSync(d)) continue;
    if (n === 'adapter-notes.json') {
      // 測る前の step で書き直した記入 fills は、その実行の一時フォルダにだけあり、次の実行に引き継がないため除く。
      const j = JSON.parse(fs.readFileSync(s, 'utf8'));
      delete j.fills;
      fs.writeFileSync(d, JSON.stringify(j, null, 2) + '\n');
    } else fs.copyFileSync(s, d);
  }
}

function db(tmp, target) {
  const kitDir = target.kitDir, screen = target.componentName;
  // 後ろの区切りの字を除き、続けてファイルの名前をつなげられるようにするため。
  const place = e2ePath(kitDir, 'screens/<画面>/', { '画面': screen }).replace(/[\\/]$/, '');
  try { copyPrevious(tmp, kitDir, screen); }
  catch (e) { const r = words('写せない', {}); throw new Stop(r.前 + firstLine(e.message) + r.後, place + r.次, r.終了); }
  const r = spawnSync(process.execPath, [path.join(__dirname, 'project-parts.mjs'), 'compare', '--kit', kitDir, '--screen', screen], { encoding: 'utf8' });
  if (r.status === 1) return r.stdout;
  if (r.status !== 0) throw new Stop('プロジェクトのアダプタと雛形の版を比べられない(' + firstLine(r.stderr) + ')', place + '/adapter.ts を読めるかを確かめてから、もう一度実行する');
  return '';
}

function main(argv) {
  if (argv.length !== 2 || argv[0] !== '--tmp') { process.stderr.write(USAGE); return 2; }
  const tmp = path.resolve(argv[1]);
  try {
    let target;
    try { target = JSON.parse(fs.readFileSync(path.join(tmp, 'target.json'), 'utf8')); }
    catch (e) { const r = words('対象を読めない', {}); throw new Stop(r.前 + path.join(tmp, 'target.json') + r.後, r.次, r.終了); }
    const 材 = { route: typeof target.route === 'string' ? target.route : null, kitDir: typeof target.kitDir, componentName: typeof target.componentName };
    const stop = judgeSync({ rules: path.join(__dirname, '../../共通/scripts/決まり/まとめ.sql/点検の道の準備の確かめ.sql'), inputs: { 材: { 中身: 材 } } }).問題[0];
    if (stop) throw new Stop(stop.理由, stop.直し方);
    const out = target.route === 'API' ? api(tmp) : target.route === 'DB' ? db(tmp, target) : '';
    if (out) process.stdout.write(out);
    return 0;
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    process.stderr.write(`${止まる文(e.message, e.next)}\n`);
    return e.code;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { main, captureStop, copyPrevious };
