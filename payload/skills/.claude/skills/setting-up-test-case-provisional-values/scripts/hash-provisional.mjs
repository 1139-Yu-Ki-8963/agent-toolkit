#!/usr/bin/env node
// 目的: 仮に決めた点の読み取りと、中身のハッシュと識別の作り方と、仮の値が入る文の探し方と、中間の JSON を形のファイルで確かめる処理を、ほかのスクリプトに 1 通りで渡す共通の部品(使う step: なし。ほかのスクリプトが import する)
// 引数: なし(関数 readJson、canonicalJson、sha256Hex、provisionalRows、isDecided、usesProvisional、usingTestCases、contentHash、identifier、valueSentence、checkFileShape、fail を export する)
// 読むもの: readJson と checkFileShape に渡されたパスのファイルと、../references/ の形のファイル
// 書くもの: なし
// 終了コード: 直接は実行しない。fail が、渡された終了コードで終わる

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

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
    // 同じ中身なら欄の並びが違っても同じハッシュにするため、キーを辞書順に並べる。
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
  // 仮-1 が仮-10 に当たらないように、番号の直後が数字でないときだけ当てる。
  const re = new RegExp(`仮-${n}(?![0-9])`);
  return texts.some((t) => re.test(t));
}

// 仮 n を使うテストケース(ID 順)
export function usingTestCases(json, n) {
  const tcs = Array.isArray(json['テストケース']) ? json['テストケース'] : [];
  return tcs
    .filter((tc) => usesProvisional(tc, n))
    // 入力の並びによらず、ハッシュと値が入る文を同じにするため、ID の小さい順に並べる。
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

// 中間の JSON を、references/<形の名前>.schema.json で確かめ、外れたら止まる(書いた直後と読む直前に呼ぶ)
export function checkFileShape(shapeName, jsonPath) {
  const schema = fileURLToPath(new URL(`../references/${shapeName}.schema.json`, import.meta.url));
  const r = checkShape(schema, jsonPath);
  if (r.code !== 0) {
    fail(`${jsonPath} が形のファイル ${shapeName}.schema.json に外れる(${r.lines.join(' / ')})`, '外れた箇所のファイルを作った step を、もう一度実行する', 1);
  }
}

// 仮 n の値が入る文: 仮 n を使うテストケースのうち ID の最も小さいものから順に、前提条件、準備、手順、期待結果の順で、最初に見つかった「仮-<n>」を含む文。
// 文がなく、開始する画面の URL が空で仮の番号に n があるときは、値が URL に入る旨。どちらもないときは、値が文に入らない旨
export function valueSentence(json, n) {
  // 仮-1 が仮-10 に当たらないように、番号の直後が数字でないときだけ当てる。
  const re = new RegExp(`仮-${n}(?![0-9])`);
  const tcs = usingTestCases(json, n);
  for (const tc of tcs) {
    const pre = [];
    collectStrings(tc['前提条件'] || {}, pre);
    const steps = Array.isArray(tc['手順']) ? tc['手順'] : [];
    const places = [
      ['前提条件', pre],
      ['準備', typeof tc['準備'] === 'string' ? [tc['準備']] : []],
      ['手順', steps.map((s) => s['手順']).filter((t) => typeof t === 'string')],
      ['期待結果', steps.map((s) => s['期待結果']).filter((t) => typeof t === 'string')],
    ];
    for (const [field, texts] of places) {
      const hit = texts.find((t) => re.test(t));
      if (hit !== undefined) return `${tc['ID']} の ${field}「${hit}」`;
    }
  }
  for (const tc of tcs) {
    const screen = tc['前提条件'] && tc['前提条件']['開始する画面'];
    if (screen && screen['URL'] === '' && Array.isArray(screen['仮の番号']) && screen['仮の番号'].includes(n)) {
      return `${tc['ID']} の 開始する画面の URL(値がそのまま URL になる)`;
    }
  }
  return 'なし(前提条件の仮の番号だけで使われ、値は文に入らない)';
}
