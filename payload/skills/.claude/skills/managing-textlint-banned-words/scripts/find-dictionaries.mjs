#!/usr/bin/env node
// 目的: 作業フォルダから禁止語の辞書 ai-words-dict.json を探し、設定のフォルダの値か、ユーザーに聞くときの候補を標準出力の JSON に出す
// 引数: "<作業フォルダ>"
// 読むもの: <作業フォルダ> の全階層のフォルダの中身(名前が . で始まるフォルダと node_modules を除く)
// 書くもの: なし
// 終了コード: 0 は探し終えた。2 は引数の不足。5 はフォルダを読めない。9 は想定外の失敗
import fs from 'node:fs';
import path from 'node:path';
import { runWhenDirect, stop } from './guard-shape.mjs';

export function findFolders(root) {
  const found = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      return stop(5, `${dir} の中身を読めない(${e.code})`, 'フォルダのパスと権限を確かめてから、もう一度実行する');
    }
    // Windows の区切りも / にして、依頼の文と同じ形で見せる
    if (entries.some((e) => e.isFile() && e.name === 'ai-words-dict.json')) found.push(path.relative(root, dir).split(path.sep).join('/') || '.');
    for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules') walk(path.join(dir, e.name));
    return undefined;
  };
  walk(root);
  // 読む順は OS によって違うので、同じ作業フォルダで同じ候補が推奨になるように、名前の順にする
  return found.sort();
}

export function decideFolder(folders) {
  const candidates = folders.length
    ? folders.map((f, i) => ({ フォルダ: f, 推奨: i === 0, 理由: '既にある辞書を引き継げるため' }))
    : [{ フォルダ: 'linter', 推奨: true, 理由: '辞書と設定だけを置く専用のフォルダになるため' }];
  return { 設定のフォルダ: folders.length === 1 ? folders[0] : 'ユーザーのチャット入力にない', 候補のフォルダの一覧: candidates };
}

runWhenDirect(import.meta.url, (argv) => {
  if (argv.length !== 1 || !argv[0]) stop(2, '引数が 1 つでない', 'node find-dictionaries.mjs "<作業フォルダ>" の形で実行する');
  console.log(JSON.stringify(decideFolder(findFolders(path.resolve(argv[0]))), null, 2));
});
