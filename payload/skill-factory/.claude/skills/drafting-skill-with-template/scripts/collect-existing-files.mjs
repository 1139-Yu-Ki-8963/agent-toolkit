#!/usr/bin/env node
// 目的: 出力先のフォルダの既にあるスキルのファイル(SKILL.md と、references/ と scripts/ の下の全階層の、すべての種類のファイル。ほかの場所の assets/ と guide.html は探さず、除くものはない)のパスを集め、構成の案のパスが「なし」なのにファイルがあるときは止まる(step 2-7)
// 引数: "<出力先のフォルダ>" "<構成の案のパス>"(構成の案のパスがないときは「なし」)
// 読むもの: <出力先のフォルダ>/SKILL.md の有無と、<出力先のフォルダ>/references/ と <出力先のフォルダ>/scripts/ の下のファイルの一覧(フォルダがないときは 0 件)
// 書くもの: 標準出力に JSON {"既にあるファイルのパスの一覧"}(パスは出力先のフォルダをつないだ形。0 件なら空の一覧)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は集めた。1 は構成の案のパスが「なし」で、既にあるファイルが 1 件以上ある。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
if (args.length !== 2 || !args[0] || !args[1]) {
  stop(2, '既にあるファイルを集めるスクリプトの引数が、"<出力先のフォルダ>" と "<構成の案のパス>" の 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/collect-existing-files.mjs" "<出力先のフォルダ>" "<構成の案のパスか「なし」>" の形で、もう一度実行する。');
}
const [outDir, planPath] = args;

// フォルダの下の全階層のファイルを、フォルダからの相対パス(区切りは /)で並べる。
const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')];
});

const found = [];
if (fs.existsSync(path.join(outDir, 'SKILL.md'))) found.push('SKILL.md');
for (const sub of ['references', 'scripts']) {
  const d = path.join(outDir, sub);
  if (fs.existsSync(d) && fs.statSync(d).isDirectory()) found.push(...walk(d).sort().map((r) => `${sub}/${r}`));
}
const list = found.map((rel) => `${outDir.replace(/\/$/, '')}/${rel}`);

if (list.length > 0 && planPath === 'なし') {
  stop(1, `${list.join('、')} が既にある。`, '別の名前か出力先を決めてから、もう一度実行する。');
}
console.log(JSON.stringify({ 既にあるファイルのパスの一覧: list }));
process.exit(0);
