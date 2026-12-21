#!/usr/bin/env node
// 目的: 入力の資料の見出しを情報の項目で対応づけた対応表が、形と決まりに合うかを確かめ、通ったときは、項目ごとの結果の表を出し、見出しの分け方と情報の項目の記録を書く。
// 引数: "<一時フォルダのパス>" "<工程(結合か総合)>" "<目次の JSON のパス>"
// 読むもの: <一時フォルダのパス>/情報の項目の対応表.json(形は references/情報の項目の対応表の形.schema.json)、<一時フォルダのパス>/候補の見出し.json(list-headings.mjs が書く)、目次の JSON、references/シナリオに要る情報の項目.json、対応表と目次が指す入力の資料のファイル
// 書くもの: 通ったときだけ、<一時フォルダのパス>/見出しの分け方.json(形は references/見出しの分け方の形.schema.json。目次のすべての見出しに、範囲か参照を付ける)と、<一時フォルダのパス>/情報の項目の記録.json(欄 情報の項目の対応 と 情報の項目の指摘)。標準出力に、項目ごとの結果を出す
// 終了コード: 0 は通った。1 は外れがある(標準エラーに、欄の場所と直し方)。2 は引数の誤りか、読めないファイルがある。3 は、無いときの扱いが「止める」の項目が満たされないか、止める条件に当たる(標準エラーに、理由と次にすること)。判定の順は、1. 対応表の形、見出し、項目の名前、決め手になった文(外れは 1)、2. 止める判定(3)、3. 満たさない項目の指摘(外れは 1)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, '..', 'references');
const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [dir, stage, tocFile] = process.argv.slice(2);
if (process.argv.length !== 5 || !dir || !['結合', '総合'].includes(stage) || !tocFile) die(2, '引数が、node check-info-items.mjs <一時フォルダのパス> <結合か総合> <目次の JSON のパス> の形でない', '引数をこの形にそろえて、もう一度実行する');
const readJson = (p, what) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return die(2, `${what} ${p} を JSON として読めない(${e.code || e.message})`, '前の step が書いた結果の JSON があるかを確かめてから、もう一度実行する'); } };

const tablePath = path.join(dir, '情報の項目の対応表.json');
const shape = checkShape(path.join(REF, '情報の項目の対応表の形.schema.json'), tablePath);
if (shape.code === 2) die(2, `${tablePath} を読めない`, '情報の項目の対応表を書いてから、もう一度実行する');
if (shape.code !== 0) die(1, `対応表が形のファイル 情報の項目の対応表の形.schema.json に合わない\n${shape.lines.join('\n')}`, '外れの行の欄を直してから、もう一度実行する');
const table = readJson(tablePath, '対応表');
const cand = readJson(path.join(dir, '候補の見出し.json'), '候補の見出し')['候補の見出し'];
const toc = readJson(tocFile, '目次');
const defs = readJson(path.join(REF, 'シナリオに要る情報の項目.json'), '情報の項目の定義')[stage];
const byName = new Map(defs['項目'].map((d) => [d['項目'], d]));

const fileCache = new Map();
const fileText = (f) => { if (!fileCache.has(f)) { try { fileCache.set(f, fs.readFileSync(f, 'utf8')); } catch (e) { fileCache.set(f, null); } } return fileCache.get(f); };
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const errors = [];
const candKeys = new Set(cand.map((c) => `${c['ファイル']}\u0000${c['見出し']}\u0000${c['行の範囲']}`));

// 満たす項目ごとの出どころの見出し
const sources = new Map(defs['項目'].map((d) => [d['項目'], []]));
table['対応'].forEach((r, i) => {
  const p = `対応[${i}]`;
  if (!candKeys.has(`${r['ファイル']}\u0000${r['見出し']}\u0000${r['行の範囲']}`)) errors.push(`${p}: 対応の見出しが、候補の見出しに無い(ファイル、見出し、行の範囲を、候補の見出しの行のとおりに書く)`);
  for (const name of r['満たす項目']) {
    if (!byName.has(name)) errors.push(`${p}.満たす項目: 「${name}」が、${stage}の項目の名前に無い(references/シナリオに要る情報の項目.md の表の項目のとおりに書く)`);
    else sources.get(name).push({ ファイル: r['ファイル'], 見出し: r['見出し'] });
  }
  const text = fileText(r['ファイル']);
  if (text === null) errors.push(`${p}.ファイル: ${r['ファイル']} を読めない`);
  else if (!text.includes(r['決め手になった文']) && !norm(text).includes(norm(r['決め手になった文']))) errors.push(`${p}.決め手になった文: ${r['ファイル']} の本文に無い(本文の文を 1 字も変えずに書く)`);
});

const met = (name) => sources.get(name).length > 0;
// 判定の順: 1. 対応表の形、見出し、項目の名前、決め手になった文(外れは終了コード 1)。2. 止める判定(終了コード 3)。3. 満たさない項目の指摘(外れは終了コード 1)
if (errors.length > 0) die(1, `対応表に外れが ${errors.length} 件ある\n${errors.join('\n')}`, '外れの行の欄を直してから、もう一度実行する');
// 止めるか
const stops = [];
for (const d of defs['項目']) if (d['無いときの扱い'] === '止める' && !met(d['項目'])) stops.push(`「${d['項目']}」が、どの見出しにも満たされない`);
const allOf = defs['どれも無いとき止める項目'] || [];
if (allOf.length > 0 && allOf.every((n) => !met(n))) stops.push(`${defs['止める条件'].replace(/。$/, '')}(${allOf.map((n) => `「${n}」`).join('、')})`);
if (stops.length > 0) die(3, `シナリオに要る情報が入力の資料にない(${stops.join(' / ')})`, '入力の資料にこの項目を書き足すか、項目を持つ資料を入力に加えてから、もう一度頼む');

const notes = new Map();
table['満たさない項目の指摘'].forEach((f, i) => {
  const p = `満たさない項目の指摘[${i}]`;
  const d = byName.get(f['項目']);
  if (!d) errors.push(`${p}.項目: 「${f['項目']}」が、${stage}の項目の名前に無い`);
  else if (met(f['項目']) || d['無いときの扱い'] !== '足りない箇所') errors.push(`${p}: 「${f['項目']}」は、${met(f['項目']) ? '満たされている' : '無いときの扱いが「' + d['無いときの扱い'] + '」'}ので、指摘を書かない(指摘は、無いときの扱いが足りない箇所で、満たされない項目だけに書く)`);
  else notes.set(f['項目'], f);
  const text = fileText(f['ファイル']);
  if (text === null) errors.push(`${p}.ファイル: ${f['ファイル']} が、読めないか、入力の資料に無い`);
  else {
    const ls = text.split(/\r?\n/);
    if (f['行'] > ls.length || ls[f['行'] - 1].trim() === '') errors.push(`${p}.行: ${f['ファイル']} の ${f['行']} 行が、空か、ファイルの行の数(${ls.length})の外`);
  }
  for (const k of ['問題', '直し方の案', '影響']) if (!/。$/.test(f[k])) errors.push(`${p}.${k}: 末尾が「。」でない`);
});
for (const d of defs['項目']) if (!met(d['項目']) && d['無いときの扱い'] === '足りない箇所' && !notes.has(d['項目'])) errors.push(`満たさない項目の指摘: 「${d['項目']}」が満たされないのに、指摘が無い(無いときの扱いが足りない箇所の項目は、指摘を 1 件書く)`);
if (errors.length > 0) die(1, `対応表に外れが ${errors.length} 件ある\n${errors.join('\n')}`, '外れの行の欄を直してから、もう一度実行する');

// 結果の表(項目ごとに、満たす、出どころの見出しの数、無いときの扱い)
const out = defs['項目'].map((d) => `**${d['項目']}**\n- 満たす: ${met(d['項目']) ? 'はい' : 'いいえ'}\n- 出どころの見出しの数: ${sources.get(d['項目']).length}\n- 無いときの扱い: ${d['無いときの扱い']}`);
process.stdout.write(out.join('\n\n') + '\n');

// 見出しの分け方: 目次のすべての見出しに、範囲か参照を付ける
const symbolOnly = (l) => !/[\p{L}\p{N}]/u.test(l);
const rows = [];
for (const f of toc['ファイル']) {
  const text = fileText(f['パス']);
  const lines = text === null ? [] : text.split(/\r?\n/);
  let upper = null;
  for (const h of f['見出し']) {
    const own = table['対応'].find((r) => r['ファイル'] === f['パス'] && r['見出し'] === h['名前'] && r['行の範囲'] === h['行の範囲']);
    let row;
    if (h['深さ'] >= 3 && upper) row = { ...upper, 見出し: h['名前'], 行の範囲: h['行の範囲'] };
    else if (own) row = { ファイル: f['パス'], 見出し: h['名前'], 行の範囲: h['行の範囲'], 分け方: '範囲', 決め手になった文: own['決め手になった文'] };
    else {
      const [a, b] = h['行の範囲'].split('-').map(Number);
      // 見出しの行(「#」で始まる行)も、本文の行に数えない
      const body = lines.slice(a, (b || a)).find((l) => !symbolOnly(l) && !/^\s*#/.test(l));
      row = { ファイル: f['パス'], 見出し: h['名前'], 行の範囲: h['行の範囲'], 分け方: '参照', 決め手になった文: body ? body.trim() : h['名前'] };
    }
    rows.push(row);
    if (h['深さ'] <= 2) upper = row;
  }
}
fs.writeFileSync(path.join(dir, '見出しの分け方.json'), JSON.stringify({ 確かめる範囲: table['確かめる範囲'], 見出しの分け方: rows.map((r) => ({ ファイル: r['ファイル'], 見出し: r['見出し'], 行の範囲: r['行の範囲'], 分け方: r['分け方'], 決め手になった文: r['決め手になった文'] })) }, null, 2) + '\n');
// 情報の項目の記録
const record = {
  情報の項目の対応: defs['項目'].map((d) => ({ 項目: d['項目'], 満たす: met(d['項目']) ? 'はい' : 'いいえ', 区分: d['出どころの区分'], 出どころ: sources.get(d['項目']) })),
  情報の項目の指摘: [...notes.values()],
};
fs.writeFileSync(path.join(dir, '情報の項目の記録.json'), JSON.stringify(record, null, 2) + '\n');
