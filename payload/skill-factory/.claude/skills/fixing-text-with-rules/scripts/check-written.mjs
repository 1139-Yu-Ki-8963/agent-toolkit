#!/usr/bin/env node
// 目的: 実行者がファイルを書くツールで書いた対象のファイルが、一時フォルダの中身と 1 字も違わないかを確かめる
// 引数: "<一時フォルダのパス>" <書く中身 か 戻す中身>
// 読むもの: <一時フォルダのパス> の <書く中身 か 戻す中身>の一覧.json と直しの記録.json と、一覧にある中身のファイルと書く先のファイル
// 書くもの: なし(標準出力に件数の 1 行)
// 終了コード: 0 はすべて同じ。1 は違うか読めない。2 は引数の誤り
import fs from 'node:fs';
import { argsOf, stop, readJson, restoreOf } from './common.mjs';

const [tmp, folder] = argsOf(['一時フォルダのパス', '書く中身か戻す中身']);
if (!['書く中身', '戻す中身'].includes(folder)) stop(2, `引数 ${folder} が、書く中身か戻す中身でない。`, '引数を確かめて、もう一度実行する。');
const pairs = readJson(tmp, '直しの記録.json').直し;
const list = readJson(tmp, `${folder}の一覧.json`).書くファイル;
const bytes = (f) => { try { return fs.readFileSync(f); } catch { return null; } };
const bad = list.filter((x) => { const a = bytes(x.中身); const b = bytes(x.書く先); return !a || !b || !a.equals(b); });
if (bad.length > 0) stop(1, `${bad.map((x) => x.書く先).join('、')} が、${folder}のファイルと同じでない。`, restoreOf(pairs));
console.log(`同じ中身: ${list.length} 件`);
