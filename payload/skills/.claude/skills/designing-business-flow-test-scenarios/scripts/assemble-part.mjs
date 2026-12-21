#!/usr/bin/env node
// 目的: AI が決めた結果の JSON を、write-scenarios-json.js が読む部分の JSON 1 つに束ねる。部分の番号が 1 のときは、見出しの分け方と確かめる範囲(と、情報の項目の記録.json があるときは、情報の項目の対応と指摘)から、2 以上のときは、その束の流れの候補の目録、シナリオの案、覆うべきものの案から作る。
// 引数: "<一時フォルダのパス>" "<部分の番号(1 以上の整数)>"
// 読むもの: references/部分の形.schema.json、部分の番号が 1 のときは <一時フォルダのパス>/見出しの分け方.json、2 以上のときは <一時フォルダのパス>/束-<番号>-候補.json、束-<番号>-シナリオ.json、束-<番号>-覆うべきもの.json
// 書くもの: <一時フォルダのパス>/シナリオの部分-<部分の番号>.json(書いた直後に、形のファイルで確かめる)。標準出力に、書いたパスを 1 行出す
// 終了コード: 0 は書けた。1 は読めないか、シナリオの覆うか足りない箇所の対象が、覆うべきものの key にないか、書いた JSON が形のファイルに合わない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [dir, nStr] = process.argv.slice(2);
const n = Number(nStr);
if (process.argv.length !== 4 || !dir || !Number.isInteger(n) || n < 1) die(2, '引数が、node assemble-part.mjs <一時フォルダのパス> <部分の番号> の形でない', '引数をこの形にそろえて、もう一度実行する');
const read = (name) => { try { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (e) { return die(1, `${name} を JSON として読めない(${e.code || e.message})`, '前の step の結果の JSON があるかを確かめてから、もう一度実行する'); } };
let part;
if (n === 1) {
  const s = read('見出しの分け方.json');
  // 行の範囲は束を切るためだけの欄で、出力の JSON の見出しの分け方には入れない
  part = { 確かめる範囲: s['確かめる範囲'], 見出しの分け方: s['見出しの分け方'].map(({ 行の範囲, ...rest }) => rest) };
  // 情報の項目の記録.json(check-info-items.mjs が書く)があるときは、情報の項目の対応と指摘を、部分の JSON に入れる
  if (fs.existsSync(path.join(dir, '情報の項目の記録.json'))) {
    const rec = read('情報の項目の記録.json');
    part['情報の項目の対応'] = rec['情報の項目の対応'] || [];
    part['情報の項目の指摘'] = rec['情報の項目の指摘'] || [];
  }
} else {
  const cand = read(`束-${n}-候補.json`);
  const sc = read(`束-${n}-シナリオ.json`);
  const cov = read(`束-${n}-覆うべきもの.json`);
  const keys = new Set(cov['覆うべきもの'].map((r) => r['key']));
  const bad = [];
  for (const s of sc['シナリオ']) for (const k of s['覆う']) if (!keys.has(k)) bad.push(`シナリオ ${s['名前']} の覆う: ${k}`);
  for (const r of (cov['足りない箇所'] || [])) if (!keys.has(r['対象'])) bad.push(`足りない箇所の対象: ${r['対象']}`);
  if (bad.length > 0) die(1, `覆うべきものの key にない key がある(${bad.join(' / ')})`, '束-' + n + '-シナリオ.json か 束-' + n + '-覆うべきもの.json の key をそろえて直してから、もう一度実行する');
  part = { 読んだ範囲: cand['読んだ範囲'], 覆うべきもの: cov['覆うべきもの'], シナリオ: sc['シナリオ'], 仮に決めた点: sc['仮に決めた点'] || [], 足りない箇所: cov['足りない箇所'] || [] };
}
const out = path.join(dir, `シナリオの部分-${n}.json`);
fs.writeFileSync(out, JSON.stringify(part, null, 2) + '\n');
const shape = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '部分の形.schema.json'), out);
if (shape.code !== 0) die(shape.code === 2 ? 2 : 1, `書いた ${out} が形のファイル 部分の形.schema.json に合わない\n${shape.lines.join('\n')}`, '結果の JSON の外れの欄を直してから、もう一度実行する');
process.stdout.write(`${out}\n`);
