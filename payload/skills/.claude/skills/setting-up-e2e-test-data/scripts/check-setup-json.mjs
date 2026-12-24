#!/usr/bin/env node
// 目的: このスキルが書く 3 つの JSON(テストケースの場所.json、テストデータの計画.json、突き合わせ.json)が、決まった欄の形を満たすかを確かめる。欄の抜け、決まった欄の外の欄、空の値、決まった値の外の値を外れにする
// 引数: <place か plan か matching> "<JSON のパス>"
// 読むもの: 引数の JSON
// 書くもの: なし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: validatePlace(obj)、validatePlan(obj)、validateMatching(obj) は、外れの文字列の配列を返す(外れがなければ空の配列)。形は references/テストデータの計画と突き合わせの形.md が書く
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const STAGES = ['単体', '結合', '総合'];
export const APPROVALS = ['未承認', 'する', 'しない'];
export const KINDS = ['一致', '値を決めていない', 'できない', '不一致'];
export const HANDLING = '期待結果のまま書く';
export const BUG_CANDIDATES = ['はい', 'いいえ'];
export const LINKS = ['合う', '合わない', 'なし'];
export const HELD_KEY = '保留にした行';
export const PLAN_KEYS =['ID', '作るデータ', '作るとき', '消すとき', '消し方', '読むデータ', 'fixture'];
export const MATCH_KEYS = ['ID', '種類', '扱い', 'アプリの実際', '不具合の候補', 'つながり', '根拠'];
export const PROPOSAL_KEYS = ['ID', '元の文', '直す案', '根拠', '承認'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const blank = (v) => typeof v !== 'string' || v.trim() === '';

// 小さな部品を作る。errors に「場所: 外れの中身」を足す
function kit() {
  const errors = [];
  const err = (p, m) => errors.push(`${p}: ${m}`);
  const keys = (o, p, want) => {
    for (const k of want) if (!(k in o)) err(`${p}.${k}`, '欄がない');
    for (const k of Object.keys(o)) if (!want.includes(k)) err(`${p}.${k}`, '決まった欄の外の欄');
  };
  const text = (o, k, p) => { if (k in o && blank(o[k])) err(`${p}.${k}`, typeof o[k] === 'string' ? '空の値' : '文字列でない'); };
  const pick = (o, k, p, values) => { if (k in o && !values.includes(o[k])) err(`${p}.${k}`, `決まった値(${values.join('、')})の外: ${JSON.stringify(o[k])}`); };
  const rows = (o, k, p, want, each) => {
    if (!(k in o)) return;
    if (!Array.isArray(o[k])) { err(`${p}.${k}`, '配列でない'); return; }
    o[k].forEach((row, i) => {
      const rp = `${p}.${k}[${i}]`;
      if (!isObj(row)) { err(rp, 'オブジェクトでない'); return; }
      keys(row, rp, want);
      each(row, rp);
    });
  };
  const strings = (o, k, p, { min = 0 } = {}) => {
    if (!(k in o)) return;
    if (!Array.isArray(o[k])) { err(`${p}.${k}`, '配列でない'); return; }
    if (o[k].length < min) err(`${p}.${k}`, `${min} 件以上が要る`);
    o[k].forEach((s, i) => { if (blank(s)) err(`${p}.${k}[${i}]`, '空の値か文字列でない'); });
  };
  const unique = (list, p, what) => {
    const seen = new Set();
    for (const id of list) { if (seen.has(id)) err(p, `${what} ${id} が重複している`); seen.add(id); }
  };
  return { errors, err, keys, text, pick, rows, strings, unique };
}

export function validatePlace(obj) {
  const k = kit();
  if (!isObj(obj)) return ['(全体): オブジェクトでない'];
  k.keys(obj, '(全体)', ['テストケースの JSON']);
  k.text(obj, 'テストケースの JSON', '(全体)');
  const v = obj['テストケースの JSON'];
  if (typeof v === 'string' && v.trim() !== '' && !path.isAbsolute(v)) k.err('(全体).テストケースの JSON', `絶対パスでない: ${v}`);
  return k.errors;
}

export function validatePlan(obj) {
  const k = kit();
  if (!isObj(obj)) return ['(全体): オブジェクトでない'];
  // 欄「保留にした行」は、あってもなくてもよい
  k.keys(obj, '(全体)', ['工程', '行', '作らない理由', 'fixtureごとの作るデータ', '決めた経緯', 'アプリが書く表', ...(HELD_KEY in obj ? [HELD_KEY] : [])]);
  k.rows(obj, HELD_KEY, '(全体)', ['ID', '理由'], (row, p) => { k.text(row, 'ID', p); k.text(row, '理由', p); });
  if (Array.isArray(obj[HELD_KEY]) && Array.isArray(obj.行)) {
    const ids = obj.行.filter(isObj).map((r) => r.ID);
    obj[HELD_KEY].filter(isObj).forEach((r, i) => { if (!ids.includes(r.ID)) k.err(`(全体).${HELD_KEY}[${i}].ID`, `行にない ID: ${r.ID}`); });
    k.unique(obj[HELD_KEY].filter(isObj).map((r) => r.ID), `(全体).${HELD_KEY}`, 'ID');
  }
  k.pick(obj, '工程', '(全体)', STAGES);
  k.rows(obj, '行', '(全体)', PLAN_KEYS, (row, p) => PLAN_KEYS.forEach((n) => k.text(row, n, p)));
  if (Array.isArray(obj.行)) k.unique(obj.行.filter(isObj).map((r) => r.ID), '(全体).行', 'ID');
  k.rows(obj, '作らない理由', '(全体)', ['ID', '理由'], (row, p) => { k.text(row, 'ID', p); k.text(row, '理由', p); });
  if (Array.isArray(obj.作らない理由) && Array.isArray(obj.行)) {
    const ids = obj.行.filter(isObj).map((r) => r.ID);
    obj.作らない理由.filter(isObj).forEach((r, i) => { if (!ids.includes(r.ID)) k.err(`(全体).作らない理由[${i}].ID`, `行にない ID: ${r.ID}`); });
  }
  k.rows(obj, 'fixtureごとの作るデータ', '(全体)', ['fixture', '作るデータ'], (row, p) => { k.text(row, 'fixture', p); k.text(row, '作るデータ', p); });
  k.strings(obj, '決めた経緯', '(全体)', { min: 1 });
  k.strings(obj, 'アプリが書く表', '(全体)');
  return k.errors;
}

export function validateMatching(obj) {
  const k = kit();
  if (!isObj(obj)) return ['(全体): オブジェクトでない'];
  k.keys(obj, '(全体)', ['工程', '行', 'テストケースの修正の提案']);
  k.pick(obj, '工程', '(全体)', STAGES);
  k.rows(obj, '行', '(全体)', MATCH_KEYS, (row, p) => {
    for (const n of ['ID', '種類', '扱い', 'アプリの実際', '根拠']) k.text(row, n, p);
    if (typeof row.種類 === 'string' && row.種類.trim() !== '') {
      const parts = row.種類.split('、');
      parts.forEach((s) => { if (!KINDS.includes(s)) k.err(`${p}.種類`, `決まった値(${KINDS.join('、')}。2 つ以上は「、」で並べる)の外: ${JSON.stringify(s)}`); });
      k.unique(parts, `${p}.種類`, '種類');
    }
    k.pick(row, '扱い', p, [HANDLING]);
    k.pick(row, '不具合の候補', p, BUG_CANDIDATES);
    k.pick(row, 'つながり', p, LINKS);
  });
  if (Array.isArray(obj.行)) k.unique(obj.行.filter(isObj).map((r) => r.ID), '(全体).行', 'ID');
  k.rows(obj, 'テストケースの修正の提案', '(全体)', PROPOSAL_KEYS, (row, p) => {
    for (const n of ['ID', '元の文', '直す案', '根拠']) k.text(row, n, p);
    k.pick(row, '承認', p, APPROVALS);
  });
  return k.errors;
}

const VALIDATORS = { place: validatePlace, plan: validatePlan, matching: validateMatching };

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [kind, file, ...extra] = process.argv.slice(2);
  if (!VALIDATORS[kind] || !file || extra.length > 0) {
    console.error('使い方: node check-setup-json.mjs <place か plan か matching> "<JSON のパス>"');
    process.exit(2);
  }
  let obj;
  try { obj = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    console.error(`${file} を JSON として読めない(${e.code || e.message})`);
    process.exit(1);
  }
  const errors = VALIDATORS[kind](obj);
  if (errors.length > 0) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log(`問題なし: ${file}`);
}
