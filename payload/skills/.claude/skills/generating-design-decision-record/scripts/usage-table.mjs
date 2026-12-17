#!/usr/bin/env node
// 目的: 値の使いみちの表(assets/値の使いみちの表.json)を読み、画面の見た目の現状調査結果の値と部品を、その表で判定する部品(使われ方に当たるかの判定、値のそろえ方、使いみち 1 件の判定、関係する部品の判定、値の使いみちごとの見つかり方の組み立てと、見つかり方から作る推奨なしの理由)。調べるスキルと決めるスキルが、1 字も違わない写しで持つ。reporting-repository-design-inventory の collect-inventory.mjs、add-components.mjs、check-inventory.mjs と、generating-design-decision-record の choices.mjs が読み込む
// 引数: なし(部品。実行しない)
// 読むもの: 1 つ上のフォルダの assets/値の使いみちの表.json
// 書くもの: なし
// 終了コード: なし(読めないときは例外を投げる)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TABLE_PATH = path.join(HERE, '..', 'assets', '値の使いみちの表.json');
export const TABLE = JSON.parse(fs.readFileSync(TABLE_PATH, 'utf8'));
export const USAGES = TABLE['使いみち'];
export const SCALES = TABLE['段'];

export const FINDINGS_KEY = '値の使いみちごとの見つかり方';
export const DECIDED = '案件の中で決まっている';
export const UNDECIDED = '案件の中で決まっていない';
export const OUTSIDE_GUESS = '外の仕組みの CSS(画面が読み込む部品の仕組みの CSS)で決まると見られる';
export const UNUSED_GUESS = 'この案件の画面では、この使いみちの値を使っていないと見られる';
export const SPLIT_GUESS = '案件の中の値が、1 つに決まらないと見られる';
export const REQUEST = '外の CSS のファイルか、画面の URL を渡す';
export const MAX_FOUND_VALUES = 5;
export const MAX_FOUND_PLACES = 5;

export const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// 値は、空白と大文字小文字を除いて同じなら同じ値とする。
export const same = (v) => String(v).toLowerCase().replace(/\s+/g, '');

// セレクタの中に、型のセレクタとして types のどれかが出るか。
export function hasType(selector, types) {
  return new RegExp(`(?<=^|[\\s>+~,()])(?:${types.join('|')})(?=$|[\\s:.\\[#>+~,()])`, 'i').test(String(selector ?? ''));
}

// 候補にする形にそろえた値。候補にしない値は null。
export function candidateValue(kind, raw) {
  let v = String(raw ?? '').trim();
  if (/var\(|calc\(|#\{|\$/i.test(v)) return null;
  if (kind === '書体') v = v.replace(/["']/g, '');
  if (['文字の大きさ', '角の丸み', '余白'].includes(kind) && !/^-?(\d+(\.\d+)?|\.\d+)(px|em|rem)$/i.test(v)) return null;
  // 色は、#RRGGBB、#RGB、rgb()、rgba()、hsl()、hsla() の形だけを候補にする。inherit、currentColor、transparent、色の名前は候補にしない。
  if (kind === '色' && !/^(#[0-9a-f]{3}|#[0-9a-f]{6}|(rgb|hsl)a?\([^()]*\))$/i.test(v)) return null;
  // 行の高さは、数だけの値と px、em、rem の値だけを候補にする。% と normal は候補にしない。
  if (kind === '行の高さ' && !/^-?(\d+(\.\d+)?|\.\d+)(px|em|rem)?$/i.test(v)) return null;
  if (kind === '文字の太さ') {
    v = { normal: '400', bold: '700' }[v.toLowerCase()] ?? v;
    if (!/^[1-9]00$/.test(v)) return null;
  }
  return v || null;
}

// 画面の見た目の現状調査結果の 1 種類の値を、そろえた値ごとに 1 件にまとめる。値の内容の番号は、まとめた値の最初の項目の「内容の番号」とする(そろえた値から作り直さない)。
export function valuesOf(inventory, kind) {
  const out = new Map();
  for (const v of inventory['値']?.[kind] ?? []) {
    const value = candidateValue(kind, v['値']);
    if (value === null) continue;
    const x = out.get(same(value)) ?? { value, count: 0, occurrences: [], number: v['内容の番号'] };
    x.count += v['回数'] ?? 0;
    x.occurrences.push(...(v['出現'] ?? []));
    out.set(same(value), x);
  }
  return [...out.values()];
}

// 出現のプロパティとセレクタが、使いみちの「使われ方」に当たるか。「使われ方」は、「または」で並べた条件の配列で、1 つの条件の欄は「かつ」で結ぶ。
export function matchesUse(usage, property, selector) {
  const p = String(property ?? '').toLowerCase();
  const s = String(selector ?? '');
  return usage['使われ方'].some((c) => Object.keys(c).length > 0
    && (c['プロパティが等しい'] === undefined || c['プロパティが等しい'].includes(p))
    && (c['プロパティの頭'] === undefined || c['プロパティの頭'].some((x) => p.startsWith(x)))
    && (c['型のセレクタ'] === undefined || hasType(s, c['型のセレクタ']))
    && (c['セレクタの文字の並び'] === undefined || new RegExp(c['セレクタの文字の並び'], 'i').test(s)));
}

// 使いみち 1 件の、値ごとの使われ方の場所。使われ方の場所の数、全体の回数、値の順に並べる。
export function rankValues(inventory, usage) {
  return valuesOf(inventory, usage['値の種類']).map((x) => {
    const hitList = x.occurrences.filter((o) => matchesUse(usage, o['プロパティ'], o['セレクタ']));
    return { x, hits: hitList.length, hitList, first: hitList[0] ?? x.occurrences[0] };
  }).sort((a, b) => b.hits - a.hits || b.x.count - a.x.count || order(a.x.value, b.x.value));
}

// 使いみち 1 件の判定。使われ方の場所が 2 か所以上の値があり、その数が 2 番目の値より多いときだけ、案件の中で決まっている。
export const isDecided = (ranked) => Boolean(ranked[0] && ranked[0].hits >= 2 && ranked[0].hits > (ranked[1]?.hits ?? 0));

// 段の値。回数の多い値を、段の名前の数だけ取り、小さい順に並べる。
const size = (v) => parseFloat(v) * (/px$/i.test(v) ? 1 : 16);
export function pickScale(inventory, scale) {
  return valuesOf(inventory, scale['値の種類'])
    .sort((a, b) => b.count - a.count || size(a.value) - size(b.value))
    .slice(0, scale['段の名前'].length)
    .sort((a, b) => size(a.value) - size(b.value));
}
// 段の判定。値が段の名前の数だけそろい、すべての値が 2 か所以上にあるときだけ、案件の中で決まっている。
export const isScaleDecided = (scale, picked) => picked.length === scale['段の名前'].length && picked.every((x) => x.count >= 2);

// 部品の作りの名前「タグ[type=値].クラス.クラス」。
export const partName = (p) => `${p['タグ']}${p['種類の属性'] ? `[type=${p['種類の属性']}]` : ''}${(p['クラス'] ?? []).map((c) => `.${c}`).join('')}`;

// 部品が、使いみちの「関係する部品」に当たるか。「関係する部品」は、タグ、種類の属性、クラスの名前に含む語を「または」で結ぶ。
export function isRelated(usage, part) {
  const lower = (x) => String(x ?? '').toLowerCase();
  return usage['関係する部品'].some((r) => (r['タグ'] ?? []).some((t) => lower(t) === lower(part['タグ']))
    || (part['種類の属性'] != null && (r['種類の属性'] ?? []).some((a) => lower(a) === lower(part['種類の属性'])))
    || (r['クラスの名前に含む語'] ?? []).some((w) => (part['クラス'] ?? []).some((c) => lower(c).includes(lower(w)))));
}

// 値の使いみちごとの見つかり方。値の使いみちの表の 11 件ごとに 1 件。
export function buildFindings(inventory) {
  const missing = new Set(inventory['外部']?.['定義のないクラス'] ?? []);
  return USAGES.map((usage) => {
    const ranked = rankValues(inventory, usage);
    const decided = isDecided(ranked);
    const found = ranked.filter((c) => c.hits > 0).slice(0, MAX_FOUND_VALUES).map((c) => ({
      値: c.x.value,
      場所の数: c.hits,
      場所: c.hitList.slice(0, MAX_FOUND_PLACES).map((o) => ({ ファイル: o['ファイル'], 行: o['行'], セレクタ: o['セレクタ'] })),
    }));
    const related = (inventory['部品'] ?? []).filter((p) => isRelated(usage, p))
      .map((p) => ({ 部品: partName(p), 回数: p['回数'], 定義がリポジトリにないクラス: (p['クラス'] ?? []).filter((c) => missing.has(c)) }))
      .sort((a, b) => b['回数'] - a['回数'] || order(a['部品'], b['部品']));
    let guess = null;
    if (!decided) {
      if (related.some((r) => r['定義がリポジトリにないクラス'].length > 0)) guess = OUTSIDE_GUESS;
      else if (related.length === 0 && found.length === 0) guess = UNUSED_GUESS;
      else guess = SPLIT_GUESS;
    }
    return {
      値の使いみち: { 説明: usage['説明'], トークンの名前: usage['トークンの名前'] },
      判定: decided ? DECIDED : UNDECIDED,
      見つかった値: found,
      関係する部品: related,
      見立て: guess,
      人にしてほしいこと: decided ? null : REQUEST,
    };
  });
}

// 推奨なしの理由(使いみち)。調査の結果の「値の使いみちごとの見つかり方」の、その使いみちの判定と見立てを写す。
export function reasonOfUsage(usage, finding) {
  const top = finding['見つかった値'][0];
  const head = !top || top['場所の数'] < 2
    ? `この使いみちらしい使われ方(${usage['使われ方の呼び名']})が 2 か所以上ある値がない`
    : `この使いみちらしい使われ方(${usage['使われ方の呼び名']})の場所の数が、1 番多い値と 2 番目の値で同じ`;
  return `${head}。${finding['見立て']}(調査の結果の「${FINDINGS_KEY}」)`;
}

// 推奨なしの理由(段)。
export function reasonOfScale(scale, picked) {
  const n = scale['段の名前'].length;
  if (picked.length < n) return `${scale['説明']}に当てる値が、段の名前の数(${n} つ)そろわない(候補にできる値は ${picked.length} 種類)`;
  return `${scale['説明']}に当てる値のうち、2 か所未満にしかない値がある(${picked.filter((x) => x.count < 2).map((x) => x.value).join('、')})`;
}
