#!/usr/bin/env node
// 目的: 仕分け.json と 記録.json が、このファイルの validateSort と validateRecordFile が決める形を満たすかを確かめる。欄の抜け、決まった欄の外の欄、空の値、決まった値の外の値を外れにする
// 引数: <仕分けか記録> "<JSON のパス>"(1 つ目の引数が「仕分け」のときは仕分け.json を、「記録」のときは記録.json を確かめる)
// 読むもの: 引数の JSON、「記録」のときは references/記録.schema.json と Ajv 一式。合否の決まりの shared/仕分け.sql
// 書くもの: なし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし、1 は外れがあるか、JSON を読めない、2 は引数の誤り
// export: validateSort(obj) と validateRecordFile(obj) は、外れの文字列の配列を返す(外れがなければ空の配列)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from './shared/確かめる.mjs';
import { formErrors } from './form-errors.mjs';
import { SORT_COLS, SORT_KEYS, validateRecord } from './test-cases.mjs';

const STAGES = ['単体', '結合', '総合'];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// 仕分けの合否は shared/仕分け.sql が決める
const RULES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shared', '仕分け.sql');

export function validateSort(obj) {
  const inputs = { 中身: { 中身: obj }, 定数: { 中身: { 行: SORT_KEYS.rows, 列: SORT_COLS } } };
  return judgeSync({ rules: RULES, inputs }).問題.map((p) => p.場所);
}

export function validateRecordFile(obj) {
  const errors = validateRecord(obj);
  if (isObj(obj)) {
    for (const k of ['工程', '節']) if (!(k in obj)) errors.push(`${k}: 欄がない`);
    for (const k of Object.keys(obj)) if (k !== '工程' && k !== '節') errors.push(`${k}: 決まった欄の外の欄`);
    // 工程を持たない準備の記録(info/記録.json)のために、記録だけは工程「なし」を許す
    const recordStages = [...STAGES, 'なし'];
    if ('工程' in obj && !recordStages.includes(obj.工程)) errors.push(`工程: 決まった値(${recordStages.join('、')})の外: ${JSON.stringify(obj.工程)}`);
  }
  return errors;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [kind, file, ...extra] = process.argv.slice(2);
  if (!['仕分け', '記録'].includes(kind) || !file || extra.length > 0) {
    console.error('呼び出しの誤り: 引数の数か、1 つ目の語が違う。直し方: node check-sort-record-json.mjs <仕分けか記録> "<JSON のパス>" の形で実行し直す');
    process.exit(2);
  }
  let obj;
  try { obj = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(`${file} を JSON として読めない(${e.code ?? e.message})。直し方: パスと、JSON の書き方を確かめて、もう一度実行する`); process.exit(1); }
  const errors = kind === '仕分け' ? validateSort(obj) : validateRecordFile(obj);
  // 記録の形は、形のファイルでも確かめる(中身の外れと同じ箇所を 2 回出さないように、中身の外れがないときだけ)
  if (kind === '記録' && errors.length === 0) errors.push(...formErrors('記録', obj));
  if (errors.length > 0) { for (const m of errors) console.error(m); process.exit(1); }
  console.log(`問題なし: ${file}`);
}
