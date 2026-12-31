#!/usr/bin/env node
// 目的: 値の使いみちの表(assets/値の使いみちの表.json)を読み、画面の見た目の現状調査結果の値と部品を、その表で判定する部品(当たらないセレクタの形の判定、使われ方に当たるかの判定、値のそろえ方、使いみち 1 件の判定、関係する部品の判定、値の使いみちごとの見つかり方の組み立てと、見つかり方から作る推奨なしの理由)。判定は 決まり/まとめ.sql/値の使いみちを判定する.sql が行い、ここは材料を渡して、結果を組み立てて並べる。調べるスキルと決めるスキルが、共通の 1 本を使う。reporting-repository-design-inventory の collect-inventory.mjs と、generating-design-decision-record の choices.mjs、screen-values.mjs と、共通の build-report.mjs が読み込む
// 引数: なし(部品。実行しない)
// 読むもの: 1 つ上のフォルダの assets/値の使いみちの表.json と references/値の使いみちの表.schema.json(read-asset.mjs 経由)、決まり/まとめ.sql/値の使いみちを判定する.sql
// 書くもの: なし
// 終了コード: なし(読めないときは例外を投げる)
import スキル from './スキル.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { numberFindings } from './content-id.mjs';
import { once, readAsset } from './read-asset.mjs';
import { judgeSync, SQLで変わる字, ない字, 字を替える } from './shared/確かめる.mjs';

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

// NUL の字は SQL の字の終わりになり、片方だけのサロゲートは別の字になり、U+0001 と U+0002 は 決まり/まとめ.sql/値の使いみち.sql が区切りに使うので、字にない私用領域の字に替えて渡し、戻った字で戻す。
function judge(material) {
  const { 替える, 戻す } = 字を替える(material, new RegExp(`[\\0\\u0001\\u0002]|${SQLで変わる字.source}`, 'g'));
  const sent = 替える(material);
  const rules = path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり/まとめ.sql/値の使いみちを判定する.sql');
  const out = judgeSync({ rules, inputs: { 材料: { 中身: sent } } }).出す物;
  return 戻す(out);
}
// まとめて判定するための材料を集める。形の違う入力の誤りは、ここでは投げず、元の順に読む所で投げる。
export const attempt = (f) => { try { f(); } catch { /* 読む所で投げる */ } };

// セレクタの中に、型のセレクタとして types のどれかが出るか。
export function hasType(selector, types) {
  const s = String(selector ?? '');
  // 空の型の名前や、語の字でない字を持つ型の名前は、区切りの字にも当たる。判定の SQL は区切りを分けて除くので、ここで正規表現のまま調べる。
  if (types.length === 0 || types.some((t) => !/^[\w-]+$/.test(t))) return new RegExp(`(?<=^|[\\s>+~,()])(?:${types.join('|')})(?=$|[\\s:.\\[#>+~,()])`, 'i').test(s);
  const usage = { 使われ方: [{ 型のセレクタ: [types.join('|').toLowerCase()] }] };
  return judge({ 使い: [usage], 所: [['', s]] }).当.length > 0;
}

// 候補にする形にそろえた値を、まとめて判定する。戻り値は、元の値の字から、そろえた値(候補にしない値は null)を引く関数。
export function candidateValues(kind, raws) {
  const list = [...new Set(raws)];
  const got = new Map(list.length ? judge({ 値: list.map((raw, i) => [kind, i, raw]) }).候補値 : []);
  const found = new Map(list.map((raw, i) => [raw, got.get(i) ?? null]));
  return (raw) => found.get(raw);
}
// 候補にする形にそろえた値。候補にしない値は null。
export function candidateValue(kind, raw) {
  const text = String(raw ?? '');
  return candidateValues(kind, [text])(text);
}

// 調査結果の 1 種類の値の、そろえた値をまとめて判定する。
export function candidatesIn(inventory, kind) {
  const raws = [];
  attempt(() => { for (const v of inventory['値']?.[kind] ?? []) attempt(() => raws.push(String(v['値'] ?? ''))); });
  return candidateValues(kind, raws);
}
// 画面の見た目の現状調査結果の 1 種類の値を、そろえた値ごとに 1 件にまとめる。値の内容の番号は、まとめた値の最初の項目の「内容の番号」とする(そろえた値から作り直さない)。
export function valuesOf(inventory, kind, candidate = candidatesIn(inventory, kind)) {
  const out = new Map();
  for (const v of inventory['値']?.[kind] ?? []) {
    const value = candidate(String(v['値'] ?? ''));
    if (value === null) continue;
    const x = out.get(same(value)) ?? { value, count: 0, occurrences: [], number: v['内容の番号'] };
    x.count += v['回数'] ?? 0;
    x.occurrences.push(...(v['出現'] ?? []));
    out.set(same(value), x);
  }
  return [...out.values()];
}

// セレクタの並び(カンマで区切る)を、1 つずつのセレクタにする。括弧と角括弧の中のカンマでは区切らない。
export const splitSelectorList = (selector) => judge({ 所: [['', String(selector ?? '')]] }).並び;

// セレクタの最後の要素(最後の複合セレクタ。「>」「+」「~」と空白で区切った最後の塊)の、文字列とタグとクラスの名前。
export function lastElement(selector) {
  const s = String(selector ?? '');
  // 全体を 1 つのセレクタとして読むため、カンマを、字にない字に替えて渡す。
  const comma = ない字(s);
  const got = judge({ 所: [['', s.replaceAll(',', comma)]] }).塊;
  return got ? { ...got, text: got.text.replaceAll(comma, ',') } : { text: '', tag: '', classes: [] };
}

// 決まり/まとめ.sql/値の使いみち.sql は、当たらないセレクタの形と使われ方を 1 件ずつ読むので、この 2 つの欄だけを渡す。
const conditions = (usage, uses) => ({ 当たらないセレクタの形: usage['当たらないセレクタの形'], 使われ方: uses });

// セレクタのどこかに、状態の語が、疑似クラス(:hover)、属性([readonly])、クラスの名前に含む語(.is-selected)のどれかであるか。
export function hasState(selector, words) {
  const s = String(selector ?? '');
  const usage = { 当たらないセレクタの形: [{ どこかにある状態の語: [words.join('|').toLowerCase()] }] };
  return judge({ 使い: [usage], 所: [['', s.replaceAll(',', ない字(s))]] }).外れ === 1;
}

// 出現のプロパティとセレクタの組を、いくつもの使いみちの「使われ方」でまとめて判定する。戻り値は、使いみちの番号、プロパティ、セレクタから、当たるかを引く関数。
export function matcher(usages, pairs) {
  const places = [...new Map(pairs.map(([p, s]) => [JSON.stringify([p, s]), [p, s]])).values()];
  const hit = new Set(places.length ? judge({ 使い: usages.map((u) => conditions(u, u['使われ方'])), 所: places }).当.map((x) => JSON.stringify(x)) : []);
  return (u, property, selector) => hit.has(JSON.stringify([u, ...placeOf(property, selector)]));
}
// 判定に渡すプロパティとセレクタの字。
export const placeOf = (property, selector) => [String(property ?? '').toLowerCase(), String(selector ?? '')];

// 出現のプロパティとセレクタが、使いみちの「使われ方」に当たるか。セレクタの並びは 1 つずつ見て、「当たらないセレクタの形」に当たるセレクタを数えない。「使われ方」は、「または」で並べた条件の配列で、1 つの条件の欄は「かつ」で結ぶ。
export const matchesUse = (usage, property, selector) => matcher([usage], [placeOf(property, selector)])(0, property, selector);

// 使いみち 1 件の、値ごとの使われ方の場所。使われ方の場所の数、全体の回数、値の順に並べる。
export function rankValues(inventory, usage, { candidate, matches } = {}) {
  const values = valuesOf(inventory, usage['値の種類'], candidate);
  const pairs = [];
  if (!matches) for (const x of values) for (const o of x.occurrences) attempt(() => pairs.push(placeOf(o['プロパティ'], o['セレクタ'])));
  const found = matches ?? matcher([usage], pairs);
  return values.map((x) => {
    const hitList = x.occurrences.filter((o) => found(0, o['プロパティ'], o['セレクタ']));
    return { x, hits: hitList.length, hitList, first: hitList[0] ?? x.occurrences[0] };
    // 使われ方の場所の数の多い順に並べ、数が同じ値も、いつも同じ順にする。
  }).sort((a, b) => b.hits - a.hits || b.x.count - a.x.count || order(a.x.value, b.x.value));
}

// 使った値の行([使いみちの番号, 順位, 場所の数])。決まっているかは、上の 2 件で決まる。
const topRows = (u, ranked) => [ranked[0], ranked[1]].flatMap((r, i) => (r ? [[u, i + 1, r.hits ?? null]] : []));
// 使いみち 1 件の判定。使われ方の場所が 2 か所以上の値があり、その数が 2 番目の値より多いときだけ、案件の中で決まっている。
export const isDecided = (ranked) => judge({ 使い: [{}], 使った: topRows(0, ranked) }).判定[0][1] === 1;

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
export const isScaleDecided = (scale, picked) => judge({ 段: { 名前の数: scale['段の名前'].length, 数: picked.map((x) => Number(x.count)) } }).段 === 1;

// 部品の作りの名前「タグ[type=値].クラス.クラス」。
export const partName = (p) => `${p['タグ']}${p['種類の属性'] ? `[type=${p['種類の属性']}]` : ''}${(p['クラス'] ?? []).map((c) => `.${c}`).join('')}`;

// 部品を、いくつもの使いみちの「関係する部品」でまとめて判定する。戻り値は、使いみちの番号と部品の番号から、関係しないときは undefined、関係するときは定義がリポジトリにないクラスを引く関数。
export function relater(usages, parts, missing = []) {
  const rows = parts.map((p) => {
    let row = null;
    attempt(() => { row = { タグ: String(p['タグ'] ?? ''), 種類の属性: p['種類の属性'] == null ? null : String(p['種類の属性']), クラス: Array.isArray(p['クラス']) ? p['クラス'] : [] }; });
    return row;
  });
  const material = { 使い: usages.map((u) => ({ 関係する部品: u['関係する部品'] })), 部品: rows, 定義なし: [...missing] };
  const got = new Map(judge(material).関係.map(([u, i, ない]) => [`${u} ${i}`, ない]));
  // material は、見立ての判定に同じ部品を渡すために持つ。
  return Object.assign((u, i) => got.get(`${u} ${i}`), { material });
}
// 形の違う部品は、元と同じ順に読んで、同じ誤りを投げる。クラスが配列でない部品は、タグか種類の属性で当たらず、クラスの語で調べるときに、ここで誤りになる。
function relatedIn(usage, part, found) {
  usage['関係する部品'].some(() => false);
  if (part === null || part === undefined) usage['関係する部品'].some((r) => (r['タグ'] ?? []).some(() => part['タグ']) || part['種類の属性']);
  else if (found === undefined && !Array.isArray(part['クラス']) && usage['関係する部品'].some((r) => (r['クラスの名前に含む語'] ?? []).length > 0)) (part['クラス'] ?? []).some(() => false);
  return found !== undefined;
}
// 部品が、使いみちの「関係する部品」に当たるか。「関係する部品」は、タグ、種類の属性、クラスの名前に含む語を「または」で結ぶ。
export const isRelated = (usage, part) => relatedIn(usage, part, relater([usage], [part])(0, 0));

// 値の使いみちごとの見つかり方。値の使いみちの表の 11 件ごとに 1 件。1 件ごとに、通し番号と内容の番号を付ける。
export function buildFindings(inventory) {
  const missing = new Set(inventory['外部']?.['定義のないクラス'] ?? []);
  const usages = USAGES();
  // 値のそろえ方、使われ方、関係する部品は、全部の使いみちの分をまとめて判定する。
  const candidates = new Map([...new Set(usages.map((u) => u['値の種類']))].map((kind) => [kind, candidatesIn(inventory, kind)]));
  const pairs = [];
  for (const [kind, candidate] of candidates) attempt(() => {
    for (const v of inventory['値']?.[kind] ?? []) attempt(() => {
      if (candidate(String(v['値'] ?? '')) === null) return;
      for (const o of v['出現'] ?? []) attempt(() => pairs.push(placeOf(o['プロパティ'], o['セレクタ'])));
    });
  });
  const matches = matcher(usages, pairs);
  const parts = [];
  attempt(() => parts.push(...(inventory['部品'] ?? [])));
  const relation = relater(usages, parts, missing);
  const drafts = usages.map((usage, u) => {
    const ranked = rankValues(inventory, usage, { candidate: candidates.get(usage['値の種類']), matches: (_, p, s) => matches(u, p, s) });
    const found = ranked.filter((c) => c.hits > 0).slice(0, MAX_FOUND_VALUES).map((c) => ({
      値: c.x.value,
      場所の数: c.hits,
      場所: c.hitList.slice(0, MAX_FOUND_PLACES).map((o) => ({ ファイル: o['ファイル'], 行: o['行'], セレクタ: o['セレクタ'] })),
    }));
    let at = -1;
    const related = (inventory['部品'] ?? []).filter((p) => { at += 1; return relatedIn(usage, p, relation(u, at)); })
      .map((p) => ({ 部品: partName(p), 回数: p['回数'], 定義がリポジトリにないクラス: (p['クラス'] ?? []).filter((c) => missing.has(c)) }))
      // 回数の多い順に並べ、回数が同じ部品も、いつも同じ順にする。
      .sort((a, b) => b['回数'] - a['回数'] || order(a['部品'], b['部品']));
    return { usage, ranked, found, related };
  });
  // 決まっているかと見立ては、使いみちごとの上の 2 件の場所の数、見つかった値の有無、関係する部品から決まる。
  const verdicts = judge({ ...relation.material, 使った: drafts.flatMap((d, u) => topRows(u, d.ranked)) });
  return numberFindings(drafts.map(({ usage, found, related }, u) => {
    const [, decided, 判定, 見立て, 人にしてほしいこと] = verdicts.判定[u];
    return {
      値の使いみち: { 説明: usage['説明'], トークンの名前: usage['トークンの名前'] },
      判定,
      見つかった値: found,
      関係する部品: related,
      見立て,
      人にしてほしいこと,
    };
  }));
}

// 推奨なしの理由(使いみち)。調査の結果の「値の使いみちごとの見つかり方」の、その使いみちの判定と見立てを写す。
export function reasonOfUsage(usage, finding) {
  const top = finding['見つかった値'][0];
  return judge({ 理由: { 使いみち: { 有: Boolean(top), 数: top ? Number(top['場所の数']) : null, 呼び名: `${usage['使われ方の呼び名']}`, 見立て: `${finding['見立て']}`, 項目: FINDINGS_KEY } } }).理由;
}

// 推奨なしの理由(調査の結果の判定が「画面で測った(…)」のとき)。そうでないときは null。top は、画面で測った要素を入れた 1 番多い値の場所の数。
export const reasonOfMeasured = (usage, finding, top) => judge({ 理由: { 測った: { 数: top, 呼び名: String(usage['使われ方の呼び名']), 判定: String(finding?.['判定'] ?? ''), 項目: FINDINGS_KEY } } }).理由;

// 推奨なしの理由(段)。
export function reasonOfScale(scale, picked) {
  const n = scale['段の名前'].length;
  return judge({ 理由: { 段: { 名前の数: n, 説明: `${scale['説明']}`, 値: picked.map((x) => [[x.value].join(), Number(x.count)]) } } }).理由;
}
