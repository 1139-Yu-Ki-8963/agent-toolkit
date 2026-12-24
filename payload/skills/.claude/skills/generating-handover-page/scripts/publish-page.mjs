#!/usr/bin/env node
// 目的: 確かめに合格した説明の HTML を、一式のフォルダの直下に置く。中身が同じファイルは、そのまま残す
// 引数: "<確かめた HTML のパス>" "<一式のフォルダのパス>" [--yes](中身の違う既存のファイルを上書きする)
// 読むもの: 確かめた HTML、<一式のフォルダ>/これだけお読みください.html(あるときだけ)
// 書くもの: <一式のフォルダ>/これだけお読みください.html。標準出力に、書き先のパス
// 終了コード: 0 は書いた。1 は確かめた HTML か今ある HTML を読めないか、書き先が通常のファイルでないか、書けない。2 は引数の誤り。3 は同じ中身なので書かなかった。4 は中身の違うファイルがあり上書きの確認が要る
import fs from 'node:fs';
import path from 'node:path';

export const PAGE_NAME = 'これだけお読みください.html';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
const yes = args.length === 3 && args[2] === '--yes';
if (args.length !== 2 && !yes) stop(2, '引数の形が違う。', 'node "<SKILL.md があるフォルダ>/scripts/publish-page.mjs" "<確かめた HTML のパス>" "<一式のフォルダのパス>" [--yes] の形で実行する。');
const [source, kitDir] = args;
// 末尾の区切りを除き、区切りが 2 つ重なったパスを表示しない
const target = `${kitDir.replace(/[\\/]+$/, '')}/${PAGE_NAME}`;
let next;
try {
  next = fs.readFileSync(source);
} catch (e) {
  stop(1, `確かめた HTML ${source} を読めない(${e.code || e.message})。`, `${source} を読めるかを確かめてから、もう一度頼む。`);
}
let stat = null;
let same = false;
try {
  try { stat = fs.lstatSync(path.resolve(target)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  // シンボリックリンクに書くと、一式の外のファイルが変わることがある
  if (stat && !stat.isFile()) stop(1, `${target} が通常のファイルでない。`, `${target} を移してから、もう一度頼む。`);
  same = stat !== null && fs.readFileSync(target).equals(next);
} catch (e) {
  stop(1, `今ある ${target} を読めない(${e.code || e.message})。`, `${target} と一式のフォルダを読めるかを確かめてから、もう一度頼む。`);
}
if (same) {
  console.log(`${target}(変更なし)`);
  process.exit(3);
}
if (stat && !yes) {
  console.log(target);
  process.exit(4);
}
try {
  fs.writeFileSync(target, next);
  console.log(target);
} catch (e) {
  stop(1, `${target} を書けない(${e.code || e.message})。`, '一式のフォルダに書けるかを確かめてから、もう一度頼む。');
}
