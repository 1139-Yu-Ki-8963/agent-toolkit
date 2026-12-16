#!/usr/bin/env node
// 目的: 記入の根拠(file、line、quote)を、パスワードを伏せて読むスクリプト read-masked.mjs と同じ伏せ方で読んだ行に当てて確かめる関数を置く。根拠の行を選ぶのは AI で、このスクリプトは選ばない。
// 引数: なし(ほかのスクリプトが require で読み込む)
// 読むもの: 根拠の file のファイル(準備の一式のフォルダからの相対パスか絶対パス)。read-masked.mjs を --secrets <準備の一式のフォルダ> で呼んで読む。roleEvidenceReason は、<一時フォルダ>/target.json の serverScripts も読む
// 書くもの: なし
// 終了コード: なし(コマンドとして実行しない)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const MASK = '<パスワードの字>';
const READ_MASKED = path.join(__dirname, 'read-masked.mjs');

// file を伏せて読んだ、行の番号と行の字の対応。読めないときは null。
function maskedLines(abs, kitDir) {
  const args = [READ_MASKED].concat(kitDir ? ['--secrets', kitDir] : [], [abs]);
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) return null;
  const lines = new Map();
  for (const raw of r.stdout.split('\n')) {
    const m = /^\s*(\d+)\t(.*)$/.exec(raw.replace(/\r$/, ''));
    if (m) lines.set(Number(m[1]), m[2]);
  }
  return lines;
}

// 引用が、伏せて読んだ file の line 行目に字のままあり、伏せた字を含まないか。外れのときは理由、当たりのときは null。
function quoteReason({ file, line, quote }, kitDir) {
  if (String(quote).includes(MASK)) return '引用「' + quote + '」が、伏せた字 ' + MASK + ' を含む';
  const lines = maskedLines(path.resolve(kitDir, file), kitDir);
  if (!lines) return 'ファイル ' + file + ' を、パスワードを伏せて読めない';
  if (!lines.has(line) || !lines.get(line).includes(quote)) return file + ' の ' + line + ' 行目(パスワードを伏せて読んだ行)に、引用「' + quote + '」が字のままない';
  return null;
}

// 役割の答えの根拠の確かめ。file が、target.json の serverScripts か menuFiles(メニューの定義のファイル)のどれかで、引用が quoteReason を通ること。serverScripts と menuFiles は base(作業フォルダ)からの相対パス。
function roleEvidenceReason(evidence, { base, tmp, kitDir, menuFiles = [] }) {
  let target = {};
  try { target = JSON.parse(fs.readFileSync(path.join(tmp, 'target.json'), 'utf8')); } catch (e) { return 'target.json を読めない(' + tmp + ')'; }
  const allowed = (Array.isArray(target.serverScripts) ? target.serverScripts : []).concat(menuFiles).map(f => path.resolve(base, f));
  if (!allowed.includes(path.resolve(kitDir, evidence.file))) return 'file ' + evidence.file + ' が、target.json の serverScripts にも、authState.menuFiles のメニューの定義のファイルにもない';
  return quoteReason(evidence, kitDir);
}

module.exports = { quoteReason, roleEvidenceReason };
