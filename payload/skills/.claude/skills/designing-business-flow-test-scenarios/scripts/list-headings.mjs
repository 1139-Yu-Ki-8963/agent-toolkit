#!/usr/bin/env node
// 目的: 目次の深さ 2 以下の見出しを、情報の項目の対応表で「満たす項目」を挙げる対象の候補の見出しとして、一時フォルダに書き、標準出力に出す。
// 引数: "<一時フォルダのパス>" "<目次の JSON のパス>"
// 読むもの: 引数の目次の JSON(形は references/目次の形.schema.json)
// 書くもの: <一時フォルダのパス>/候補の見出し.json(欄 候補の見出し: {ファイル, 見出し, 行の範囲, 深さ} の配列)。標準出力に、ファイルごとの「## <ファイル>」の行と、見出しの行(行の範囲<TAB>見出し)を出す
// 終了コード: 0 は書けた。1 は候補の見出しが 0 件。2 は引数の誤りか、目次を読めない
import fs from 'node:fs';
import path from 'node:path';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [dir, tocFile] = process.argv.slice(2);
if (process.argv.length !== 4 || !dir || !tocFile) die(2, '引数が、node list-headings.mjs <一時フォルダのパス> <目次の JSON のパス> の形でない', '引数をこの形にそろえて、もう一度実行する');
let toc;
try { toc = JSON.parse(fs.readFileSync(tocFile, 'utf8')); } catch (e) { die(2, `${tocFile} を JSON として読めない(${e.code || e.message})`, '目次の JSON のパスを確かめてから、もう一度実行する'); }
if (!Array.isArray(toc['ファイル'])) die(2, `${tocFile} が、目次の形(欄 ファイル)でない`, 'make-toc.mjs が書いた目次の JSON を渡して、もう一度実行する');

const candidates = [];
const lines = [];
for (const f of toc['ファイル']) {
  const hs = (f['見出し'] || []).filter((h) => h['深さ'] <= 2);
  if (hs.length === 0) continue;
  lines.push(`## ${f['パス']}`);
  for (const h of hs) {
    candidates.push({ ファイル: f['パス'], 見出し: h['名前'], 行の範囲: h['行の範囲'], 深さ: h['深さ'] });
    lines.push(`${h['行の範囲']}\t${h['名前']}`);
  }
}
if (candidates.length === 0) die(1, '目次に、深さ 2 以下の見出しがなく、候補の見出しが 0 件', '入力の資料に、深さ 1 か深さ 2 の見出しを付けてから、もう一度実行する');
fs.writeFileSync(path.join(dir, '候補の見出し.json'), JSON.stringify({ 候補の見出し: candidates }, null, 2) + '\n');
process.stdout.write(lines.join('\n') + '\n');
