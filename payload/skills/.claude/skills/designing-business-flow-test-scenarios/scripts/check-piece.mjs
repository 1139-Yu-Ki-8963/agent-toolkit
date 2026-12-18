#!/usr/bin/env node
// 目的: AI が決めた見出しの分け方の結果の JSON が、目次の見出しと 1 行ずつ対応し、分け方に「決まらない」を持たないかを確かめ、外れを欄の場所と直し方とともに標準エラーに出す。欄と型と決まった値は、check-shape.mjs が references/見出しの分け方の形.schema.json で確かめる(この確かめも、先に同じ形で確かめる)。
// 引数: "<見出しの分け方の JSON のパス>" "<目次の JSON のパス>"
// 読むもの: 引数の 2 ファイル、references/見出しの分け方の形.schema.json、references/目次の形.schema.json
// 書くもの: なし(問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は形の外れか、目次の見出しとの食い違いがある。2 は引数の誤りか、ファイルを読めない。3 は分け方に「決まらない」がある
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [file, tocFile] = process.argv.slice(2);
const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
if (process.argv.length !== 4 || !file || !tocFile) die(2, '引数が、node check-piece.mjs <見出しの分け方の JSON のパス> <目次の JSON のパス> の形でない', '引数をこの形にそろえて、もう一度実行する');

// 結果の JSON と目次の JSON は、先に形のファイルで確かめ、外れがあれば、その行を出して止まる
for (const [schema, target] of [['見出しの分け方の形', file], ['目次の形', tocFile]]) {
  const r = checkShape(path.join(HERE, '..', 'references', `${schema}.schema.json`), target);
  if (r.code !== 0) die(r.code === 2 ? 2 : 1, `${target} が形のファイル ${schema}.schema.json に合わない\n${r.lines.join('\n')}`, '外れの行の欄を直してから、もう一度実行する');
}
const obj = JSON.parse(fs.readFileSync(file, 'utf8'));
const tocObj = JSON.parse(fs.readFileSync(tocFile, 'utf8'));

// 目次の見出しは、ファイルと行の範囲と名前の組で 1 つずつ数える(区切りの NUL は、3 つの値の境目を作るために使う)
const toc = [];
for (const f of tocObj['ファイル']) for (const h of f['見出し']) toc.push(`${f['パス']}\u0000${h['行の範囲']}\u0000${h['名前']}`);
const errors = [];
const unsure = [];
const seen = new Set();
obj['見出しの分け方'].forEach((r, i) => {
  const p = `見出しの分け方[${i}]`;
  if (r['分け方'] === '決まらない') unsure.push(`${p}.分け方: 決まらない(範囲か参照かが決まらない見出しがある)`);
  const key = `${r['ファイル']}\u0000${r['行の範囲']}\u0000${r['見出し']}`;
  if (!toc.includes(key)) errors.push(`${p}: 目次にない見出しである(ファイル、行の範囲、見出しを目次の行のとおりに書く)`);
  seen.add(key);
});
for (const t of toc) if (!seen.has(t)) errors.push(`見出しの分け方: 目次の見出しに 1 行がない: ${t.split('\u0000').join(' ')}`);
if (errors.length > 0) die(1, `見出しの分け方に外れが ${errors.length} 件ある\n${errors.join('\n')}`, '外れの行の欄を直してから、もう一度実行する');
if (unsure.length > 0) die(3, `分け方が決まらない見出しがある\n${unsure.join('\n')}`, '範囲か参照かが決まらない見出しの本文を確かめ、業務の資料の見出しを直してから、もう一度頼む');
process.stdout.write(`問題なし: ${file}\n`);
