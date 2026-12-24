#!/usr/bin/env node
// 目的: 値の使いみちの表(assets/値の使いみちの表.json)を読み、画面の見た目の現状調査結果の値と部品を、その表で判定する部品(当たらないセレクタの形の判定、使われ方に当たるかの判定、値のそろえ方、使いみち 1 件の判定、関係する部品の判定、値の使いみちごとの見つかり方の組み立てと、見つかり方から作る推奨なしの理由)。調べるスキルと決めるスキルが、1 字も違わない写しで持つ。reporting-repository-design-inventory の collect-inventory.mjs、add-components.mjs、check-inventory.mjs と、generating-design-decision-record の choices.mjs が読み込む
// 引数: なし(部品。実行しない)
// 読むもの: 1 つ上のフォルダの assets/値の使いみちの表.json と references/値の使いみちの表.schema.json(read-asset.mjs 経由)
// 書くもの: なし
// 終了コード: なし(読めないときは例外を投げる)
import { numberFindings } from './content-id.mjs';
import { once, readAsset } from './read-asset.mjs';

export const TABLE = once(() => readAsset('値の使いみちの表'));
export const USAGES = once(() => TABLE()['使いみち']);
export const SCALES = once(() => TABLE()['段']);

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
  // タグの名前を、クラスの名前や別のタグの名前の一部と読み違えないように、前後がセレクタの区切りの字のものだけを探す。
  return new RegExp(`(?<=^|[\\s>+~,()])(?:${types.join('|')})(?=$|[\\s:.\\[#>+~,()])`, 'i').test(String(selector ?? ''));
}

// 候補にする形にそろえた値。候補にしない値は null。
export function candidateValue(kind, raw) {
  let v = String(raw ?? '').trim();
  // 変数の参照と計算の式は、値が 1 つに決まらないので、候補にしない。
  if (/var\(|calc\(|#\{|\$/i.test(v)) return null;
  // 引用符の有無だけが違う書体を、同じ値にするため、引用符を除く。
  if (kind === '書体') v = v.replace(/["']/g, '');
  // 長さの値は、DESIGN.md の形が認める単位(px、em、rem)の数だけを候補にする。
  if (['文字の大きさ', '角の丸み', '余白'].includes(kind) && !/^-?(\d+(\.\d+)?|\.\d+)(px|em|rem)$/i.test(v)) return null;
  // 色は、#RRGGBB、#RGB、rgb()、rgba()、hsl()、hsla() の形だけを候補にする。inherit、currentColor、transparent、色の名前は候補にしない。
  if (kind === '色' && !/^(#[0-9a-f]{3}|#[0-9a-f]{6}|(rgb|hsl)a?\([^()]*\))$/i.test(v)) return null;
  // 行の高さは、数だけの値と px、em、rem の値だけを候補にする。% と normal は候補にしない。
  if (kind === '行の高さ' && !/^-?(\d+(\.\d+)?|\.\d+)(px|em|rem)?$/i.test(v)) return null;
  if (kind === '文字の太さ') {
    // css では、normal は 400、bold は 700 と同じ太さなので、同じ値として数えるために数にそろえる
    v = { normal: '400', bold: '700' }[v.toLowerCase()] ?? v;
    // 文字の太さは、100 から 900 までの 100 ごとの数だけを候補にする。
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

// セレクタの並び(カンマで区切る)を、1 つずつのセレクタにする。括弧と角括弧の中のカンマでは区切らない。
export function splitSelectorList(selector) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of String(selector ?? '')) {
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter((x) => x !== '');
}

// セレクタの最後の要素(最後の複合セレクタ。「>」「+」「~」と空白で区切った最後の塊)の、文字列とタグとクラスの名前。
export function lastElement(selector) {
  let depth = 0;
  let cur = '';
  let last = '';
  for (const ch of String(selector ?? '').trim()) {
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    // 括弧の外の、空白と結合子(>、+、~)で、セレクタの塊を区切る。
    if (depth === 0 && /[\s>+~]/.test(ch)) { if (cur !== '') last = cur; cur = ''; } else cur += ch;
  }
  if (cur !== '') last = cur;
  // 括弧の中(:not(.a) など)と属性の中の字を、タグとクラスの名前と読み違えないように除く。
  const bare = last.replace(/\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, '');
  // タグは塊の頭の名前、クラスは「.」に続く名前。
  return { text: last, tag: (bare.match(/^[a-zA-Z][\w-]*/)?.[0] ?? '').toLowerCase(), classes: [...bare.matchAll(/\.([\w-]+)/g)].map((m) => m[1].toLowerCase()) };
}

// セレクタのどこかに、状態の語が、疑似クラス(:hover)、属性([readonly])、クラスの名前に含む語(.is-selected)のどれかであるか。
export const hasState = (selector, words) => new RegExp(`(?::|\\[|\\.[\\w-]*)(?:${words.join('|')})`, 'i').test(String(selector ?? ''));

// 1 つのセレクタが、使いみちの「当たらないセレクタの形」のどれかに当たるか。「当たらないセレクタの形」は、「または」で並べた条件の配列で、1 つの条件は 1 つの欄だけを持つ。
export function isExcludedSelector(usage, selector) {
  const last = lastElement(selector);
  return (usage['当たらないセレクタの形'] ?? []).some((e) => (e['最後の要素のタグ'] !== undefined && e['最後の要素のタグ'].includes(last.tag))
    || (e['どこかにある状態の語'] !== undefined && hasState(selector, e['どこかにある状態の語']))
    || (e['最後の要素のクラスの名前に含む語'] !== undefined && e['最後の要素のクラスの名前に含む語'].some((w) => last.classes.some((c) => c.includes(w.toLowerCase()))))
    // セレクタの文字の並びは、値の使いみちの表が正規表現の文字列で持つ。セレクタの大文字と小文字は区別しない。
    || (e['セレクタの文字の並び'] !== undefined && new RegExp(e['セレクタの文字の並び'], 'i').test(String(selector ?? ''))));
}

// 出現のプロパティとセレクタが、使いみちの「使われ方」に当たるか。セレクタの並びは 1 つずつ見て、「当たらないセレクタの形」に当たるセレクタを数えない。「使われ方」は、「または」で並べた条件の配列で、1 つの条件の欄は「かつ」で結ぶ。
export function matchesUse(usage, property, selector) {
  const p = String(property ?? '').toLowerCase();
  return splitSelectorList(selector).some((s) => {
    if (isExcludedSelector(usage, s)) return false;
    const last = lastElement(s);
    return usage['使われ方'].some((c) => Object.keys(c).length > 0
      && (c['プロパティが等しい'] === undefined || c['プロパティが等しい'].includes(p))
      && (c['プロパティの頭'] === undefined || c['プロパティの頭'].some((x) => p.startsWith(x)))
      && (c['型のセレクタ'] === undefined || hasType(s, c['型のセレクタ']))
      && (c['最後の要素の型のセレクタ'] === undefined || c['最後の要素の型のセレクタ'].includes(last.tag))
      // セレクタの文字の並びと最後の要素の文字の並びは、値の使いみちの表が正規表現の文字列で持つ。大文字と小文字は区別しない。
      && (c['セレクタの文字の並び'] === undefined || new RegExp(c['セレクタの文字の並び'], 'i').test(s))
      && (c['最後の要素の文字の並び'] === undefined || new RegExp(c['最後の要素の文字の並び'], 'i').test(last.text)));
  });
}

// 使いみち 1 件の、値ごとの使われ方の場所。使われ方の場所の数、全体の回数、値の順に並べる。
export function rankValues(inventory, usage) {
  return valuesOf(inventory, usage['値の種類']).map((x) => {
    const hitList = x.occurrences.filter((o) => matchesUse(usage, o['プロパティ'], o['セレクタ']));
    return { x, hits: hitList.length, hitList, first: hitList[0] ?? x.occurrences[0] };
    // 使われ方の場所の数の多い順に並べ、数が同じ値も、いつも同じ順にする。
  }).sort((a, b) => b.hits - a.hits || b.x.count - a.x.count || order(a.x.value, b.x.value));
}

// 使いみち 1 件の判定。使われ方の場所が 2 か所以上の値があり、その数が 2 番目の値より多いときだけ、案件の中で決まっている。
export const isDecided = (ranked) => Boolean(ranked[0] && ranked[0].hits >= 2 && ranked[0].hits > (ranked[1]?.hits ?? 0));

// 段の値。回数の多い値を、段の名前の数だけ取り、小さい順に並べる。
// 段の値の大きさを比べるため、px のほかの単位は、1em を 16px とみなした数にする。
const size = (v) => parseFloat(v) * (/px$/i.test(v) ? 1 : 16);
export function pickScale(inventory, scale) {
  return valuesOf(inventory, scale['値の種類'])
    // 回数の多い順に取る。
    .sort((a, b) => b.count - a.count || size(a.value) - size(b.value))
    .slice(0, scale['段の名前'].length)
    // 段の名前(sm から)に当てるため、小さい順にする。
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

// 値の使いみちごとの見つかり方。値の使いみちの表の 11 件ごとに 1 件。1 件ごとに、通し番号と内容の番号を付ける。
export function buildFindings(inventory) {
  const missing = new Set(inventory['外部']?.['定義のないクラス'] ?? []);
  return numberFindings(USAGES().map((usage) => {
    const ranked = rankValues(inventory, usage);
    const decided = isDecided(ranked);
    const found = ranked.filter((c) => c.hits > 0).slice(0, MAX_FOUND_VALUES).map((c) => ({
      値: c.x.value,
      場所の数: c.hits,
      場所: c.hitList.slice(0, MAX_FOUND_PLACES).map((o) => ({ ファイル: o['ファイル'], 行: o['行'], セレクタ: o['セレクタ'] })),
    }));
    const related = (inventory['部品'] ?? []).filter((p) => isRelated(usage, p))
      .map((p) => ({ 部品: partName(p), 回数: p['回数'], 定義がリポジトリにないクラス: (p['クラス'] ?? []).filter((c) => missing.has(c)) }))
      // 回数の多い順に並べ、回数が同じ部品も、いつも同じ順にする。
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
  }));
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
