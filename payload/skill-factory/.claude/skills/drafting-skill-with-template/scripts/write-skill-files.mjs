#!/usr/bin/env node
// 目的: step 4-1 が書く中身のフォルダに書いたファイルを、出力先のフォルダの同じ相対パスのファイルと比べ、step 4-5 がファイルを書くツールで書くファイルの一覧(書く先と、書く中身のフォルダの中のパスの組)を出す(step 4-2)。出力先のフォルダに既にあるスキルのファイルがあり、--overwrite がないときは、一覧を出さずに、中身が違うファイルのパスの一覧を出す。--overwrite があるときは、今の中身と書く中身が同じファイルを一覧に入れない。出力先のフォルダには書かない
// 引数: "<書く中身のフォルダ>" "<出力先のフォルダ>" [--overwrite]
// 読むもの: <書く中身のフォルダ> の下の全階層のファイル、<出力先のフォルダ>/SKILL.md と <出力先のフォルダ>/references/ と <出力先のフォルダ>/scripts/ の下の全階層のファイル(あるときだけ)
// 書くもの: 標準出力に JSON。一覧を出すときは {"書くファイルの一覧": [{"書く先", "一時フォルダの中のパス"}](どちらも絶対パス), "中身が同じファイルの一覧"(出力先のフォルダをつないだ形)}、上書きを聞くときは {"中身が違うファイルのパスの一覧"}(出力先のフォルダをつないだ形)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書くファイルの一覧を出した。1 は --overwrite がなく、既にあるスキルのファイルがあるので一覧を出さなかった(上書きを聞く)。2 は引数の誤りか、書く中身のフォルダを読めないか、書く中身のフォルダが SKILL.md を持たない
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
const overwrite = args.includes('--overwrite');
const [draftDir, outDir, ...extra] = args.filter((a) => a !== '--overwrite');
if (!draftDir || !outDir || extra.length > 0) {
  stop(2, 'スキルのファイルを比べるスクリプトの引数が、"<書く中身のフォルダ>" と "<出力先のフォルダ>" の 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/write-skill-files.mjs" "<書く中身のフォルダ>" "<出力先のフォルダ>" [--overwrite] の形で、もう一度実行する。');
}

// フォルダの下の全階層のファイルを、フォルダからの相対パス(区切りは /)で並べる。
const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')];
});
const join = (rel) => `${outDir.replace(/\/$/, '')}/${rel}`;
// step 4-5 のファイルを読むツールとファイルを書くツールは絶対パスを求めるので、書くファイルの一覧のパスは絶対パス(区切りは /)にする。
const abs = (dir, rel) => path.resolve(dir, rel).split(path.sep).join('/');

let drafts;
try { drafts = walk(draftDir).sort(); } catch (e) {
  stop(2, `書く中身のフォルダ ${draftDir} を読めない(${e.code ?? e.message})。`, 'step 4-1 で書く中身をこのフォルダに書いたかを確かめてから、もう一度実行する。');
}
// step 4-1 が書く中身は、SKILL.md を必ず持つ。
if (!drafts.includes('SKILL.md')) {
  stop(2, `書く中身のフォルダ ${draftDir} に SKILL.md がない。`, 'step 4-1 で SKILL.md の中身を書く中身のフォルダに書いてから、もう一度実行する。');
}

// 既にあるスキルのファイルは、step 2-7 と同じく、SKILL.md と references/ と scripts/ の下の全階層のファイルとする。
const existing = [];
if (fs.existsSync(path.join(outDir, 'SKILL.md'))) existing.push('SKILL.md');
for (const sub of ['references', 'scripts']) {
  const d = path.join(outDir, sub);
  if (fs.existsSync(d) && fs.statSync(d).isDirectory()) existing.push(...walk(d).map((r) => `${sub}/${r}`));
}

const read = (file) => { try { return fs.readFileSync(file); } catch { return null; } };
const same = drafts.filter((rel) => {
  const now = read(path.join(outDir, rel));
  return now !== null && now.equals(fs.readFileSync(path.join(draftDir, rel)));
});

if (existing.length > 0 && !overwrite) {
  // 上書きを聞く step 4-3 の質問の一覧は、既にあるスキルのファイルのうち、中身が同じファイルの一覧にないパスとする。
  console.log(JSON.stringify({ 中身が違うファイルのパスの一覧: existing.filter((rel) => !same.includes(rel)).map(join) }));
  process.exit(1);
}

const toWrite = drafts.filter((rel) => !same.includes(rel)).map((rel) => ({ 書く先: abs(outDir, rel), 一時フォルダの中のパス: abs(draftDir, rel) }));
console.log(JSON.stringify({ 書くファイルの一覧: toWrite, 中身が同じファイルの一覧: same.map(join) }));
process.exit(0);
