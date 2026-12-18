#!/usr/bin/env node
// 目的: 画面の見た目の現状調査結果が、画面で測った値(最上位の項目「画面の測定」と、値の項目「画面で測った」)を持つときに、値の使いみちごとの候補の並べ方(画面で測った要素の数も、使われ方の場所の数に入れる)、候補の出どころの文字(「案件の css」「画面で測った(外の css)」など)、部品の使いみちごとの「画面に出た見た目」の候補(見た目の番号を付ける)を作る部品。画面の測定を持たない結果では、usage-table.mjs の rankValues と同じ並びと、出どころなし、見た目の候補なしを返す。choices.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: usage-table.mjs と、引数で渡した画面の見た目の現状調査結果
// 書くもの: なし
// 終了コード: なし(部品)
import crypto from 'node:crypto';
import { candidateValue, matchesUse, order, same, valuesOf } from './usage-table.mjs';

export const MEASURE_KEY = '画面の測定';
export const LOOK_FIELDS = ['背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み'];
export const SOURCE_FILE = '案件の css';
const SOURCE_BY_KIND = { '外の css': '画面で測った(外の css)', '案件の css': '画面で測った(案件の css)', 'style 属性': '画面で測った(style 属性)' };

// 画面の測定を持つ結果(補った版)か。
export const isMeasured = (inventory) => Boolean(inventory?.[MEASURE_KEY]);

// 画面で測った 1 件の、要素のセレクタ(タグとクラス)。使われ方の判定に、ファイルのセレクタと同じ形で渡す。
export const selectorOfMeasured = (m) => `${String(m['タグ'] ?? '')}${(m['クラス'] ?? []).map((c) => `.${c}`).join('')}`;

// 1 種類の値を、そろえた値ごとに 1 件にまとめる(usage-table.mjs の valuesOf)。まとめた値に、画面で測った 1 件ずつ(measured)と、ファイルでも見つかったか(inFile)を足す。
export function valuesWithScreen(inventory, kind) {
  const base = valuesOf(inventory, kind);
  const byKey = new Map(base.map((x) => [same(x.value), { ...x, measured: [], inFile: false }]));
  for (const v of inventory['値']?.[kind] ?? []) {
    const value = candidateValue(kind, v['値']);
    if (value === null) continue;
    const x = byKey.get(same(value));
    x.measured.push(...(v['画面で測った'] ?? []));
    if ((v['出どころ'] ?? ['ファイル']).includes('ファイル')) x.inFile = true;
  }
  return [...byKey.values()];
}

// 使いみち 1 件の、値ごとの使われ方の場所の数。ファイルの場所の数に、画面で測った要素の数(当たった要素の数)を足す。数、全体の回数(補った版の回数は、画面で測った分を含む)、値の順に並べる。
export function rankValuesWithScreen(inventory, usage) {
  return valuesWithScreen(inventory, usage['値の種類']).map((x) => {
    const hitList = x.occurrences.filter((o) => matchesUse(usage, o['プロパティ'], o['セレクタ']));
    const screenHits = x.measured.filter((m) => matchesUse(usage, m['プロパティ'], selectorOfMeasured(m)));
    const screenCount = screenHits.reduce((n, m) => n + (m['当たった要素の数'] ?? 0), 0);
    return { x, hits: hitList.length + screenCount, fileHits: hitList.length, screenHits: screenCount, hitList, first: hitList[0] ?? x.occurrences[0] ?? null };
  }).sort((a, b) => b.hits - a.hits || b.x.count - a.x.count || order(a.x.value, b.x.value));
}

// 候補の出どころの文字の並び。ファイルで見つかった値は「案件の css」、画面で測った値は、値を決めている css の種類ごとの文字。
export function sourcesOf(x) {
  const out = [];
  if (x.inFile && x.occurrences.length > 0) out.push(SOURCE_FILE);
  for (const m of x.measured ?? []) {
    const s = SOURCE_BY_KIND[m['種類']] ?? `画面で測った(${m['種類']})`;
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

// 見た目の番号。使いみち、タグ、種類の属性、クラス、見た目の 10 の欄から作るので、測った見た目が変わらなければ変わらない。
export function lookNumber(use, kind) {
  const body = JSON.stringify([use, String(kind['タグ']).toLowerCase(), kind['種類の属性'] ?? null, kind['クラス'] ?? [], ...LOOK_FIELDS.map((k) => kind['見た目']?.[k] ?? '')]);
  return `m-${crypto.createHash('sha256').update(body).digest('hex').slice(0, 16)}`;
}

// 作りの名前「タグ[type=値].クラス.クラス」。
export const lookBuild = (kind) => `${String(kind['タグ']).toLowerCase()}${kind['種類の属性'] ? `[type=${kind['種類の属性']}]` : ''}${(kind['クラス'] ?? []).map((c) => `.${c}`).join('')}`;

// 部品の使いみちごとの「画面に出た見た目」の候補。見た目の種類は、回数の多い順(同数は結果の順)に並べる。初めの選択は、回数がいちばん多い見た目。
export function looksOf(inventory) {
  return (inventory?.[MEASURE_KEY]?.['画面に出た部品'] ?? []).map((u) => {
    const options = (u['見た目の種類'] ?? []).map((k, at) => ({ k, at })).sort((a, b) => (b.k['回数'] ?? 0) - (a.k['回数'] ?? 0) || a.at - b.at).map(({ k }) => ({
      id: lookNumber(u['使いみち'], k),
      tag: String(k['タグ']).toLowerCase(),
      attr: k['種類の属性'] ?? null,
      classes: k['クラス'] ?? [],
      build: lookBuild(k),
      look: Object.fromEntries(LOOK_FIELDS.map((f) => [f, String(k['見た目']?.[f] ?? '')])),
      count: k['回数'],
      screens: k['画面のパス'] ?? [],
      css: (k['決めているcss'] ?? []).map((c) => ({ file: c['ファイル'], kind: c['種類'] })),
    }));
    return { use: u['使いみち'], std: String(u['標準のタグ']).toLowerCase(), options, initial: options[0]?.id ?? null };
  }).filter((l) => l.options.length > 0);
}
