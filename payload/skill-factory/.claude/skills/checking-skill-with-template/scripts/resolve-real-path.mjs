#!/usr/bin/env node
// 目的: パスを、シンボリックリンクをたどった実体のパスにして出す。--skill-folder を付けたときは、シンボリックリンクを解かない絶対パスと実体のパスの 2 行を出し、実体のパスのフォルダが SKILL.md を持つかを確かめる(step 2-3 と step 3-2)
// 引数: "<パス>" [--skill-folder]
// 読むもの: <パス> の、シンボリックリンクのつながり。--skill-folder を付けたときは、<実体のパス>/SKILL.md があるか
// 書くもの: 標準出力に、実体のパスの 1 行(--skill-folder を付けたときは、シンボリックリンクを解かない絶対パスと実体のパスの 2 行)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はパスを出した。1 は実体のパスに解決できないか、--skill-folder のときに SKILL.md がない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
const skillFolder = args.includes('--skill-folder');
const paths = args.filter((a) => a !== '--skill-folder');
if (paths.length !== 1 || !paths[0]) {
  stop(2, '実体のパスにするスクリプトの引数が、"<パス>" の 1 つと、付けるときの --skill-folder でない。', 'node "<SKILL.md があるフォルダ>/scripts/resolve-real-path.mjs" "<パス>" [--skill-folder] の形で、もう一度実行する。');
}
const given = paths[0];
let real;
try {
  real = fs.realpathSync(given);
} catch {
  stop(1, `${given} を実体のパスに解決できない。`, `${given} の置き場所を確かめてから、もう一度実行する。`);
}
if (!skillFolder) {
  console.log(real);
} else {
  // 対象のスキルの SKILL.md は、実体のパスのフォルダの直下にあるものだけを探す
  if (!fs.existsSync(path.join(real, 'SKILL.md'))) stop(1, `${real}/SKILL.md がない。`, 'スキルのフォルダのパスを確かめてから、もう一度実行する。');
  console.log(path.resolve(given));
  console.log(real);
}
