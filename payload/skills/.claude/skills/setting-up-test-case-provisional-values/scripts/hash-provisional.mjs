#!/usr/bin/env node
// 目的: 仮に決めた点の読み取りと、中身のハッシュと識別の作り方を、read-test-cases、select-carried-decisions、make-materials、append-records、make-new-version に 1 通りで渡す共通の部品(使う step: なし。ほかのスクリプトが import する)
// 引数: なし(関数 readJson、canonicalJson、sha256Hex、provisionalRows、isDecided、usesProvisional、usingTestCases、contentHash、identifier、fail を export する)
// 読むもの: readJson に渡されたパスのファイルだけ
// 書くもの: なし
// 終了コード: 直接は実行しない。fail が、渡された終了コードで終わる

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const DECIDED_PREFIX = '決めた: ';

// 失敗を標準エラーの 2 行で伝えて終わる
export function fail(reason, next, code = 1) {
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`);
  process.exit(code);
}

export function readJson(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (e) {
    fail(`ファイルを読めない: ${path}`, 'パスを確かめて、もう一度実行する');
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    fail(`JSON として読めない: ${path}`, 'ファイルの中身を確かめる');
  }
}

// キーを辞書順にそろえた JSON 文字列
export function canonicalJson(value) {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortKeys(v[k]);
    return out;
  }
  return v;
}

export function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

// 節「仮に決めた点」の全行
export function provisionalRows(json) {
  const rows = json && json['節'] && json['節']['仮に決めた点'];
  if (!Array.isArray(rows)) {
    fail('節「仮に決めた点」が配列でない', 'テストケースの JSON の形を確かめる');
  }
  return rows;
}

// 「決めた: 」で始まる行だけが決めた仮
export function isDecided(row) {
  return typeof row['仮に決めた中身'] === 'string' && row['仮に決めた中身'].startsWith(DECIDED_PREFIX);
}

function collectStrings(v, out) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => collectStrings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => collectStrings(x, out));
}

// テストケースが仮 n を使うか(前提条件の仮の番号の配列か、語「仮-<n>」)
export function usesProvisional(tc, n) {
  const pre = tc['前提条件'] || {};
  for (const key of ['実施する利用者', '開始する画面', '事前のデータ']) {
    const nums = pre[key] && pre[key]['仮の番号'];
    if (Array.isArray(nums) && nums.includes(n)) return true;
  }
  const texts = [];
  collectStrings(pre, texts);
  if (typeof tc['準備'] === 'string') texts.push(tc['準備']);
  for (const step of Array.isArray(tc['手順']) ? tc['手順'] : []) {
    if (typeof step['手順'] === 'string') texts.push(step['手順']);
    if (typeof step['期待結果'] === 'string') texts.push(step['期待結果']);
  }
  const re = new RegExp(`仮-${n}(?![0-9])`);
  return texts.some((t) => re.test(t));
}

// 仮 n を使うテストケース(ID 順)
export function usingTestCases(json, n) {
  const tcs = Array.isArray(json['テストケース']) ? json['テストケース'] : [];
  return tcs
    .filter((tc) => usesProvisional(tc, n))
    .sort((a, b) => (a['ID'] < b['ID'] ? -1 : a['ID'] > b['ID'] ? 1 : 0));
}

// 中身のハッシュ。仮 n が節にない、または決めた仮のときは null
export function contentHash(json, n) {
  const row = provisionalRows(json).find((r) => r['番号'] === n);
  if (!row || isDecided(row)) return null;
  const obj = {
    '節の行': {
      '番号': row['番号'],
      'テストベースのどこが読めなかったか': row['テストベースのどこが読めなかったか'],
      '仮に決めた中身': row['仮に決めた中身'],
      '確かめる相手': row['確かめる相手'],
    },
    'テストケース': usingTestCases(json, n).map((tc) => ({
      'ID': tc['ID'],
      '前提条件': tc['前提条件'],
      '準備': tc['準備'],
      '手順': tc['手順'],
    })),
  };
  return sha256Hex(canonicalJson(obj));
}

// 識別(先頭 16 字)
export function identifier(n, hash) {
  return sha256Hex(canonicalJson({ '仮の番号': n, '中身のハッシュ': hash })).slice(0, 16);
}
