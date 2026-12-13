#!/usr/bin/env node
// 目的: step 4-5 がファイルを書くツールで書いたあとに、書く中身のフォルダの下のすべてのファイルが、出力先のフォルダの同じ相対パスのファイルと 1 字も違わないかを確かめ、出力先のフォルダの scripts/ の下の全階層のファイルを実行可能にする(step 4-6)
// 引数: "<書く中身のフォルダ>" "<出力先のフォルダ>"
// 読むもの: <書く中身のフォルダ> の下の全階層のファイル、<出力先のフォルダ> の下の同じ相対パスのファイル、<出力先のフォルダ>/scripts/ の下のファイルの一覧
// 書くもの: <出力先のフォルダ>/scripts/ の下の全階層のファイルの権限(0o755)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべてのファイルが同じ中身で、scripts/ の下のファイルを実行可能にした。1 は中身が違うかないファイルがあるか、実行可能にできない。2 は引数の誤りか、書く中身のフォルダを読めない
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [draftDir, outDir] = process.argv.slice(2);
if (!draftDir || !outDir || process.argv.length !== 4) {
  stop(2, '引数が 2 個でない。', 'node "<SKILL.md があるフォルダ>/scripts/check-written-files.mjs" "<書く中身のフォルダ>" "<出力先のフォルダ>" の形で、もう一度実行する。');
}

// フォルダの下の全階層のファイルを、フォルダからの相対パス(区切りは /)で並べる。
const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')];
});

let drafts;
try { drafts = walk(draftDir).sort(); } catch (e) {
  stop(2, `書く中身のフォルダ ${draftDir} を読めない(${e.code ?? e.message})。`, 'step 4-1 と step 4-4 で書く中身をこのフォルダに書いたかを確かめてから、もう一度実行する。');
}
const read = (file) => { try { return fs.readFileSync(file); } catch { return null; } };
// step 4-2 が一覧に入れなかったファイルは、もともと同じ中身なので、書く中身のフォルダの全件を比べれば、書いたファイルと書かなかったファイルの両方を確かめられる。
const differ = drafts.filter((rel) => {
  const now = read(path.join(outDir, rel));
  return now === null || !now.equals(fs.readFileSync(path.join(draftDir, rel)));
});
if (differ.length > 0) {
  const list = differ.map((rel) => `${outDir.replace(/\/$/, '')}/${rel}`).join('、');
  stop(1, `${list} が、書く中身のフォルダの中身と違うか、ない。`, '書く中身のフォルダのファイルの全文を、ファイルを書くツールでそのまま書いたかを確かめてから、もう一度実行する。');
}

const scripts = path.join(outDir, 'scripts');
try {
  if (fs.existsSync(scripts)) for (const rel of walk(scripts)) fs.chmodSync(path.join(scripts, rel), 0o755);
} catch {
  stop(1, `${outDir.replace(/\/$/, '')}/scripts/ の下のファイルを実行可能にできない。`, 'ファイルの権限を確かめてから、もう一度実行する。');
}
