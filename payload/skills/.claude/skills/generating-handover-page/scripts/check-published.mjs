#!/usr/bin/env node
// 目的: 一式のフォルダに置いた説明の HTML が、確かめに合格した HTML と同じ中身かを確かめる
// 引数: "<確かめた HTML のパス>" "<一式のフォルダのパス>"
// 読むもの: 確かめた HTML、<一式のフォルダ>/これだけお読みください.html
// 書くもの: なし
// 終了コード: 0 は同じ中身。1 は置いた HTML か確かめた HTML がないか読めないか、中身が違う。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const PAGE_NAME = 'これだけお読みください.html';
const CHECK_NAME = '置いた説明の HTML の中身';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
if (args.length !== 2) stop(2, '引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-published.mjs" "<確かめた HTML のパス>" "<一式のフォルダのパス>" の形で実行する。');
const [source, kitDir] = args;
const target = path.join(kitDir, PAGE_NAME);
const read = (file) => {
  try {
    return fs.readFileSync(file);
  } catch (e) {
    return stop(1, `${CHECK_NAME}: ${file} を読めない(${e.code || e.message})。`, `${file} があるかと、読めるかを確かめてから、もう一度頼む。`);
  }
};
if (!read(target).equals(read(source))) stop(1, `${CHECK_NAME}: ${target} の中身が、確かめに合格した HTML と違う。`, '一式のフォルダに書くほかの処理がないかを確かめてから、もう一度頼む。');
console.log(`${CHECK_NAME}: 合格`);
