#!/usr/bin/env node
// 目的: このスキル自身の SKILL.md のパスを、シンボリックリンクをたどった実体のパスにして出す(step 2-3)
// 引数: "<SKILL.md のパス>"
// 読むもの: <SKILL.md のパス> の、シンボリックリンクのつながり
// 書くもの: 標準出力に実体のパスの 1 行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は実体のパスを出した。1 は実体のパスに解決できない。2 は引数の誤り
import fs from 'node:fs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
if (args.length !== 1 || !args[0]) {
  stop(2, '実体のパスにするスクリプトの引数が、"<SKILL.md のパス>" の 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/resolve-real-path.mjs" "<SKILL.md のパス>" の形で、もう一度実行する。');
}
try {
  console.log(fs.realpathSync(args[0]));
} catch {
  stop(1, 'SKILL.md のパスを実体のパスに解決できない。', 'スキルのフォルダの置き場所を確かめてから、もう一度実行する。');
}
