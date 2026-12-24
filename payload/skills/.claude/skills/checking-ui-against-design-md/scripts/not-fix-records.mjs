#!/usr/bin/env node
// 目的: 直さないと決めた箇所の一覧.json(記録と場所の決まらない記録を持つ)を、共通の確かめ(check-shape.mjs)で確かめて読み、fingerprint.mjs の compare に渡す 2 種類の記録をまとめた一時ファイルを作り、今の回で当たらなくなった記録を決め、一覧から消す。fingerprint.mjs の compare は、欄「記録」と、名前が fileQuote/v1 の指紋しか読まないので、場所の決まらない記録を扱う部分と、指紋の名前をそろえる部分(comparePrint)をこの部品が持つ。ほかのスクリプトが読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: 直さないと決めた箇所の一覧.json、references/直さないと決めた箇所の一覧.schema.json、記録のファイル(引用が今もあるかを見るとき)
// 書くもの: compareInput が書く一時ファイル、writeRecords が書く直さないと決めた箇所の一覧.json
// 終了コード: なし(読めないときは Error を投げる)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { fingerprintHash, relUri, squash } from './list-sarif.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SHAPE_FILE = path.join(HERE, '..', 'references', '直さないと決めた箇所の一覧.schema.json');

export const emptyRecords = () => ({ 記録: [], 場所の決まらない記録: [] });

// 一覧を読む。ファイルがないときと空のときは 0 件とする。形に合わないときは、外れの行を持つ Error を投げる
export function readRecords(file, shape = SHAPE_FILE) {
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').trim() === '') return emptyRecords();
  const r = checkShape(shape, file);
  if (r.code !== 0) {
    const e = new Error(`${file} が直さないと決めた箇所の一覧の形に合わない(${r.lines.join(' / ')})`);
    e.lines = r.lines;
    throw e;
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export const allRecords = (rec) => [...rec.記録, ...rec.場所の決まらない記録];

// compare に渡す一時ファイルの中だけで使う指紋。compare は fileQuote/v1 の名前だけを読み、前の版の一覧と記録は、どの作り方の指紋も fileQuote/v1 の名前で持つので、名前をそろえる
export const comparePrint = (fp) => `fileQuote/v1:${fingerprintHash(fp)}`;

// fingerprint.mjs の compare の 3 つ目の引数に渡す一時ファイルを書く(記録の配列に、2 種類の記録を並べる)
export function compareInput(rec, file) {
  fs.writeFileSync(file, JSON.stringify({ 記録: allRecords(rec).map((r) => ({ 指紋: comparePrint(r.指紋), 理由: r.理由, 決めた日: r.決めた日 })) }));
  return file;
}

// 今の回の指摘に指紋が当たらなかった記録(candidates)のうち、場所がなくなっているものを返す。場所の決まらない記録(画面の場所)は、レビュアーが確かめるので、消さない。ファイルを持つ記録は、今回突き合わせたファイルなら引用が今もあるかを見て、突き合わせていないファイルなら、ファイルがあるかを見る
export function goneRecords(rec, candidates, { root, checked, readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } } }) {
  const candidate = new Set(candidates.map((c) => fingerprintHash(c.指紋)));
  const out = [];
  for (const r of rec.記録) {
    if (!candidate.has(fingerprintHash(r.指紋))) continue;
    const rel = relUri(r.ファイル, root);
    const text = readText(path.isAbsolute(rel) ? rel : path.join(root, rel));
    if (text === null || (checked.has(rel) && !squash(text).includes(squash(r.引用)))) out.push(r);
  }
  return out;
}

// 指紋の一覧に当たる記録を、一覧から除いた新しい中身を返す
export function withoutFingerprints(rec, fingerprints) {
  const gone = new Set(fingerprints);
  return { 記録: rec.記録.filter((r) => !gone.has(r.指紋)), 場所の決まらない記録: rec.場所の決まらない記録.filter((r) => !gone.has(r.指紋)) };
}

// 一覧を書く。書いたあとに、共通の確かめで読み直す。外れたときは Error を投げる
export function writeRecords(file, rec, shape = SHAPE_FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(rec, null, 2)}\n`);
  const r = checkShape(shape, file);
  if (r.code !== 0) throw new Error(`${file} が直さないと決めた箇所の一覧の形に合わない(${r.lines.join(' / ')})`);
}
