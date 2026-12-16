#!/usr/bin/env node
// 目的: 項目の型の一覧を作る前に、点検の道ごとの準備をまとめて行う。API の道では測る設定 measure.json を書いて API の本当の応答を取り、DB の道では前の実行のアダプタと記録を一時フォルダに写して、プロジェクトのアダプタと雛形の版を比べる。ブラウザ側の道では何もしない。
// 引数: --tmp <一時フォルダ>
// 読むもの: <一時フォルダ>/target.json(route、kitDir、componentName、measure)、DB の道では <準備の一式のフォルダ>/screens/<部品の名前>/ の adapter.ts、adapter-notes.json、adjust.json
// 書くもの: API の道では <一時フォルダ> の measure.json と api-sample.json(measure-breaks.js が書く)。DB の道では、<一時フォルダ> に、前の実行の adapter.ts、adapter-notes.json(欄 fills を除く)、adjust.json のうち、あって一時フォルダにまだないもの。標準出力は、DB の道で雛形の版が新しいときだけ、project-parts.mjs compare の差分と直す提案(チャットに出す文面)
// 終了コード: 0 は正常、2 は中止(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)か呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { e2ePath } = require('./e2e-path.js');

const USAGE = '使い方: node prepare-items-route.js --tmp <一時フォルダ>\n';
const COPY = ['adapter.ts', 'adapter-notes.json', 'adjust.json'];

class Stop extends Error {
  constructor(reason, next) { super(reason); this.next = next; }
}
const firstLine = text => (String(text || '').split('\n').find(l => l.trim() !== '') || '').trim();
const node = (args) => spawnSync(process.execPath, args, { encoding: 'utf8' });

// API の道の、応答を取る処理の失敗を、標準エラーの文で見分けて、中止の理由とユーザーが次にすることにする。
function captureStop(err) {
  const line = firstLine(err);
  if (line.includes('ログインの状態で画面を開けない')) return new Stop('ログインの状態で画面を開けない(' + line + ')', 'プロジェクトの E2E の準備(global setup)を実行して、ログインの状態のファイルを作り直してから、もう一度実行する。ログインの状態のファイルが「なし」のときは、プロジェクトの Playwright の設定の storageState にログインの状態のファイルを決めてから、もう一度実行する');
  // 「<API のパス> に当たる応答が <秒数> 秒で来ない」の文を、秒数によらずに見分けるため。
  if (/に当たる応答が .* 秒で来ない/.test(line)) return new Stop(line, '開発サーバーと API のサーバーと開発 DB が動いているかと、依頼の文の URL が、その API を呼ぶ画面の URL かを確かめてから、もう一度実行する');
  if (line.includes('の応答に、オブジェクトの配列がない')) return new Stop(line, '開発 DB に、この画面が描く行を 1 件以上入れてから、もう一度実行する');
  return new Stop('API の応答を取れない(' + line + ')', '理由の行が挙げたことを確かめてから、もう一度実行する。Claude Code のサンドボックスの中で「listen EPERM」か Chromium の起動の失敗が出るときは、サンドボックスの外で実行してから、もう一度実行する');
}

function api(tmp) {
  const measure = path.join(__dirname, 'measure-breaks.js');
  const c = node([measure, '--config-from', path.join(tmp, 'target.json')]);
  if (c.status !== 0) throw new Stop('測る設定を書けない(' + firstLine(c.stderr) + ')', '理由の行が挙げたことを確かめてから、もう一度実行する');
  const r = node([measure, '--capture', path.join(tmp, 'measure.json')]);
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
      // 測る前の段で書き直した記入 fills は、その実行の一時フォルダにだけあり、次の実行に引き継がないため除く。
      const j = JSON.parse(fs.readFileSync(s, 'utf8'));
      delete j.fills;
      fs.writeFileSync(d, JSON.stringify(j, null, 2) + '\n');
    } else fs.copyFileSync(s, d);
  }
}

function db(tmp, target) {
  const kitDir = target.kitDir, screen = target.componentName;
  if (typeof kitDir !== 'string' || typeof screen !== 'string') throw new Stop('target.json に準備の一式のフォルダ kitDir か部品の名前 componentName がない', '理由の行が挙げたことを確かめてから、もう一度実行する');
  const place = e2ePath(kitDir, 'screens/<画面>/', { '画面': screen }).replace(/[\\/]$/, '');
  try { copyPrevious(tmp, kitDir, screen); }
  catch (e) { throw new Stop('前の実行のアダプタと記録を一時フォルダに写せない(' + firstLine(e.message) + ')', place + ' の adapter.ts、adapter-notes.json、adjust.json を読めるかを確かめてから、もう一度実行する'); }
  // 画面を開ける役割の根拠の行(権限の判定の行)を、サーバー側のスクリプトから出す。AI は、auth-lines.json の組から、役割ごとの答えと根拠を選ぶ。
  const al = spawnSync(process.execPath, [path.join(__dirname, 'find-auth-lines.js'), '--tmp', tmp], { encoding: 'utf8' });
  if (al.status !== 0) throw new Stop('画面を開ける役割の根拠の行を出せない(' + firstLine(al.stderr) + ')', '標準エラーの理由を確かめてから、もう一度実行する');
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
    catch (e) { throw new Stop('target.json を読めない(' + path.join(tmp, 'target.json') + ')', '一時フォルダを読めるかを確かめてから、もう一度実行する'); }
    if (!['API', 'DB', 'ブラウザ側'].includes(target.route)) throw new Stop('target.json の点検の道 route が、ブラウザ側、DB、API のどれでもない', '理由の行が挙げたことを確かめてから、もう一度実行する');
    const out = target.route === 'API' ? api(tmp) : target.route === 'DB' ? db(tmp, target) : '';
    if (out) process.stdout.write(out);
    return 0;
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    process.stderr.write('理由: ' + e.message + '\nユーザーが次にすること: ' + e.next + '\n');
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { main, captureStop, copyPrevious };
