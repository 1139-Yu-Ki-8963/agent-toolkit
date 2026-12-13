#!/usr/bin/env node
// 目的: このスキルの全スキル共通の決まりと、全スキル共通のスクリプトとそのテストの 3 本を、書く中身のフォルダの同じ相対パスに写し、出力先のフォルダの同じパスの今の中身と比べて、中身が違う 3 本までの組(書く先と、書く中身のフォルダの中のパス)を、step 4-5 がファイルを書くツールで書くファイルの一覧として出す(step 4-4)。出力先のフォルダには書かない
// 引数: "<書く中身のフォルダ>" "<出力先のフォルダ>"
// 読むもの: このスキルの references/全スキル共通の決まり.md、scripts/check-final-outputs.mjs、scripts/tests/check-final-outputs.test.mjs、<出力先のフォルダ> の下の同じパスのファイル(あるときだけ)
// 書くもの: <書く中身のフォルダ> の下の references/全スキル共通の決まり.md、scripts/check-final-outputs.mjs、scripts/tests/check-final-outputs.test.mjs。標準出力に JSON({"写したファイルの一覧"(相対パス), "書くファイルの一覧": [{"書く先", "一時フォルダの中のパス"}](どちらも絶対パス), "中身が同じファイルの一覧"(出力先のフォルダをつないだ形)})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は 3 本を写した。1 は写せない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [draftDir, outDir] = process.argv.slice(2);
if (!draftDir || !outDir || process.argv.length !== 4) {
  stop(2, '引数が 2 個でない。', 'node "<SKILL.md があるフォルダ>/scripts/copy-common-files.mjs" "<書く中身のフォルダ>" "<出力先のフォルダ>" の形で、もう一度実行する。');
}
const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = ['references/全スキル共通の決まり.md', 'scripts/check-final-outputs.mjs', 'scripts/tests/check-final-outputs.test.mjs'];
// step 4-5 のファイルを読むツールとファイルを書くツールは絶対パスを求めるので、組のパスは絶対パス(区切りは /)にする。
const abs = (dir, rel) => path.resolve(dir, rel).split(path.sep).join('/');
try {
  for (const rel of files) {
    const to = path.join(draftDir, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(skillDir, rel), to);
  }
} catch (e) {
  stop(1, `全スキル共通のファイルを ${draftDir} に写せない(${e.message})。`, `${draftDir} に書けるかを確かめてから、もう一度実行する。`);
}
// 出力先のフォルダの今の中身と同じファイルは、書くと skill-guard.js の守るファイルの書き込みになるので、書くファイルの一覧に入れない。
const read = (file) => { try { return fs.readFileSync(file); } catch { return null; } };
const same = files.filter((rel) => {
  const now = read(path.join(outDir, rel));
  return now !== null && now.equals(fs.readFileSync(path.join(skillDir, rel)));
});
console.log(JSON.stringify({
  写したファイルの一覧: files,
  書くファイルの一覧: files.filter((rel) => !same.includes(rel)).map((rel) => ({ 書く先: abs(outDir, rel), 一時フォルダの中のパス: abs(draftDir, rel) })),
  中身が同じファイルの一覧: same.map((rel) => `${outDir.replace(/\/$/, '')}/${rel}`),
}));
