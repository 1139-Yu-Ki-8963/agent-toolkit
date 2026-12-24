#!/usr/bin/env node
// 目的: 仕分け.json と 記録.json が、このファイルの validateSort と validateRecordFile が決める形を満たすかを確かめる。欄の抜け、決まった欄の外の欄、空の値、決まった値の外の値を外れにする
// 引数: <仕分けか記録> "<JSON のパス>"(1 つ目の引数が「仕分け」のときは仕分け.json を、「記録」のときは記録.json を確かめる)
// 読むもの: 引数の JSON、「記録」のときは references/記録.schema.json と Ajv 一式
// 書くもの: なし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし、1 は外れがあるか、JSON を読めない、2 は引数の誤り
// export: validateSort(obj) と validateRecordFile(obj) は、外れの文字列の配列を返す(外れがなければ空の配列)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { formErrors } from './form-errors.mjs';
import { SORT_COLS, SORT_KEYS, validateRecord } from './test-cases.mjs';

const STAGES = ['単体', '結合', '総合'];
const KINDS = ['コードの誤り', '準備の不足', '時々落ちる', 'アプリの不具合', '保留(テストケースの修正の提案)', '保留(設計書への質問)'];
const FIXED = ['コードの誤り', '準備の不足', '時々落ちる'];
// 4 点の点検の欄が、4 つの項目と結果を決まった順と言葉で書いた形かを確かめるため
const FOUR = /^操作する人 (通った|外れた|見ていない)、事前データと場面 (通った|外れた|見ていない)、手順のとおり (通った|外れた|見ていない)、確かめる文 (通った|外れた|見ていない)$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function validateSort(obj) {
  const errors = [];
  if (!isObj(obj)) return ['仕分けがオブジェクトでない'];
  for (const k of ['工程', SORT_KEYS.rows]) if (!(k in obj)) errors.push(`${k}: 欄がない`);
  for (const k of Object.keys(obj)) if (k !== '工程' && k !== SORT_KEYS.rows) errors.push(`${k}: 決まった欄の外の欄`);
  if ('工程' in obj && !STAGES.includes(obj.工程)) errors.push(`工程: 決まった値(${STAGES.join('、')})の外: ${JSON.stringify(obj.工程)}`);
  if (!(SORT_KEYS.rows in obj)) return errors;
  if (!Array.isArray(obj[SORT_KEYS.rows])) return [...errors, `${SORT_KEYS.rows}: 配列でない`];
  obj[SORT_KEYS.rows].forEach((r, i) => {
    const p = `${SORT_KEYS.rows}[${i}]`;
    if (!isObj(r)) { errors.push(`${p}: オブジェクトでない`); return; }
    for (const c of SORT_COLS) {
      if (!(c in r)) errors.push(`${p}.${c}: 欄がない`);
      else if (typeof r[c] !== 'string' || r[c].trim() === '') errors.push(`${p}.${c}: 空の値か文字列でない`);
    }
    for (const k of Object.keys(r)) if (!SORT_COLS.includes(k)) errors.push(`${p}.${k}: 決まった欄の外の欄`);
    // ID が TC-<番号> の形かを確かめるため
    if (typeof r.ID === 'string' && !/^TC-\d+$/.test(r.ID)) errors.push(`${p}.ID: 形が TC-<番号> でない: ${JSON.stringify(r.ID)}`);
    if (typeof r.分類 === 'string' && r.分類 !== '' && !KINDS.includes(r.分類)) errors.push(`${p}.分類: 決まった値(${KINDS.join('、')})の外: ${JSON.stringify(r.分類)}`);
    if (KINDS.includes(r.分類) && typeof r.直したか === 'string' && r.直したか !== (FIXED.includes(r.分類) ? 'はい' : '不要')) errors.push(`${p}.直したか: 分類が ${r.分類} なので「${FIXED.includes(r.分類) ? 'はい' : '不要'}」のはずが ${JSON.stringify(r.直したか)}`);
    if (typeof r['4 点の点検'] === 'string' && r['4 点の点検'] !== '' && r['4 点の点検'] !== 'なし' && !FOUR.test(r['4 点の点検'])) errors.push(`${p}.4 点の点検: 決まった形の外: ${JSON.stringify(r['4 点の点検'])}`);
    const v = r['判定(はいの数/人数)'];
    if (typeof v === 'string' && v !== '' && v !== 'なし') {
      // 「はいの数/人数」の形の字から、2 つの数を取り出すため
      const m = v.match(/^(\d+)\/(\d+)$/);
      if (!m || Number(m[1]) > Number(m[2])) errors.push(`${p}.判定(はいの数/人数): 「なし」か「<はいの数>/<人数>」の形の外: ${JSON.stringify(v)}`);
    }
  });
  return errors;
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
