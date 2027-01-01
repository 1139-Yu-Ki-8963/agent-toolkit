#!/usr/bin/env node
// 目的: 直しの記録の対を対象のファイルの全文に当てた中身を一時フォルダに書き、直す前の全文の写しを残す(対象のファイルは書かない。書くのは、step 4-2 で実行者がファイルを書くツールで行う)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの記録.json と、直しの記録にある対象のファイル
// 書くもの: <一時フォルダのパス> の 直す前の写し/、書く中身/、書く中身の一覧.json。標準出力に、書くファイルごとの「書くファイル: <書く中身のパス> → <書く先のパス>」の行
// 終了コード: 0 は書いた。1 は中止(ファイルを読めないか、前の文が 1 か所だけにない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { argsOf, stop, readJson, readText, applyPairs, filesOf, writeContents } from './common.mjs';

const [tmp] = argsOf(['一時フォルダのパス']);
const pairs = readJson(tmp, '直しの記録.json').直し;
const before = filesOf(pairs).map((f) => [f, readText(f, 'ファイルの権限を確かめてから、もう一度実行する。')]);
const after = before.map(([f, text]) => {
  const r = applyPairs(text, pairs.filter((p) => p.ファイル === f));
  if (r.bad) stop(1, `${f} の前の文「${r.bad.前の文}」を直せない(${r.why})。`, 'ファイルを書き換えていないかを確かめてから、もう一度実行する。');
  return [f, r.text];
});
// 写しの名前は、書く中身の同じ番号のファイルと同じにする
const copies = path.join(tmp, '直す前の写し');
fs.rmSync(copies, { recursive: true, force: true });
fs.mkdirSync(copies, { recursive: true });
before.forEach(([f, text], i) => fs.writeFileSync(path.join(copies, `${i + 1}${path.extname(f)}`), text));
writeContents(tmp, '書く中身', after);
