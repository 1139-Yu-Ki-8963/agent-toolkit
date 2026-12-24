#!/usr/bin/env node
// 目的: DESIGN.mdの決定の記録.json の項目(値、部品、画面に出た部品の見た目、Overview の文、出典、既にある DESIGN.md の出典、ルールの文書のトークン、規則、採らなかった決まり、入れなかった決まり)に、中身から作る番号(欄 識別)と、ほかの番号を持たない項目の通し番号(欄 番号)を付ける部品と、付いている番号が中身と合うかを確かめる部品。generating-design-decision-record と generating-design-md-and-system-html が、1 字も違わない写しで持つ
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
import crypto from 'node:crypto';

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const listOf = (x) => (Array.isArray(x) ? x : []);
// 改行や字下げが違うだけの同じ文を、同じ番号にするため、NFC に正規化し、空白の連続を 1 つの空白にし、前後を除く。
const norm = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
// 識別は、材料を改行でつないだ UTF-8 の文字列の SHA-256(16 進数)の先頭 16 桁に、接頭辞を付けた文字列。
export const makeId = (prefix, materials) => prefix + crypto.createHash('sha256').update(materials.map(norm).join('\n'), 'utf8').digest('hex').slice(0, 16);
const place = (x) => [x?.['文書の id'], x?.ファイル, x?.文];

// 材料が同じ項目が 2 件以上あるときに、2 件目から、何件目かを材料の末尾に付けて、識別を分ける関数を作る。
function idMaker(prefix) {
  const seen = new Map();
  return (materials) => {
    const key = JSON.stringify(materials.map(norm));
    const nth = (seen.get(key) ?? 0) + 1;
    seen.set(key, nth);
    return makeId(prefix, nth === 1 ? materials : [...materials, nth]);
  };
}
const serial = (letter, at) => `${letter}${String(at).padStart(3, '0')}`;

// 決定の記録の JSON の写しに、すべての番号を付けて返す。付いている番号は、付け直す。何度呼んでも同じ結果になる。
export function addRecordIds(json) {
  if (!isObject(json)) return json;
  const out = { ...json };
  // 人が読む番号(決定の番号)を持つ項目に、識別だけを付ける
  const withId = (list, prefix, materialsOf) => { const id = idMaker(prefix); return list.map((x) => { const { 識別: _old, ...rest } = x; return { 識別: id(materialsOf(x)), ...rest }; }); };
  const withSource = (list) => { const id = idMaker('s-'); return list.map((x) => { const { 識別: _old, ...rest } = x; return { 識別: id([x.場所]), ...rest }; }); };
  // 通し番号を持たない項目に、識別と番号の両方を付ける
  const withBoth = (list, id, letter, start, materialsOf) => list.map((x, i) => { const { 識別: _old, 番号: _no, ...rest } = x; return { 識別: id(materialsOf(x)), 番号: serial(letter, start + i + 1), ...rest }; });
  if (Array.isArray(json.値)) out.値 = withId(json.値, 'dv-', (d) => [d.トークンの名前]);
  if (Array.isArray(json.部品)) out.部品 = withId(json.部品, 'dp-', (d) => [d.タグ, d.まとまりの内容の番号]);
  if (Array.isArray(json.画面に出た部品の見た目)) out.画面に出た部品の見た目 = withId(json.画面に出た部品の見た目, 'dl-', (d) => [d.使いみち]);
  const project = json.プロジェクト;
  if (isObject(project) && Array.isArray(project['Overview の文'])) out.プロジェクト = { ...project, 'Overview の文': withBoth(project['Overview の文'], idMaker('o-'), 'O', 0, place) };
  if (Array.isArray(json.出典)) out.出典 = withSource(json.出典);
  const existing = json['既にある DESIGN.md'];
  if (isObject(existing) && Array.isArray(existing.出典)) out['既にある DESIGN.md'] = { ...existing, 出典: withSource(existing.出典) };
  if (Array.isArray(json.ルールの文書のトークン)) out.ルールの文書のトークン = withBoth(json.ルールの文書のトークン, idMaker('t-'), 'T', 0, (t) => [t.トークンの名前, ...place(t.出典)]);
  if (Array.isArray(json.規則)) {
    const id = idMaker('r-');
    const rejectedId = idMaker('j-');
    // 採らなかった決まりは、記録の全体で重ならないように、規則をまたいで番号を続ける
    let count = 0;
    out.規則 = json.規則.map((r) => {
      const { 識別: _old, ...rest } = r;
      const rejected = withBoth(listOf(r.採らなかった決まり), rejectedId, 'R', count, place);
      count += rejected.length;
      return { 識別: id([r.頭の語, ...place(r.出典)]), ...rest, ...('採らなかった決まり' in r ? { 採らなかった決まり: rejected } : {}) };
    });
  }
  if (Array.isArray(json.入れなかった決まり)) out.入れなかった決まり = withBoth(json.入れなかった決まり, idMaker('e-'), 'E', 0, place);
  return out;
}

// 番号を付ける項目を、記録の中の順に、場所の名前と一緒に並べた配列。
function itemsOf(json) {
  const list = (name, items) => listOf(items).map((x, i) => [`${name} の ${i + 1} 件目`, x]);
  return [
    ...list('値', json.値),
    ...list('部品', json.部品),
    ...list('画面に出た部品の見た目', json.画面に出た部品の見た目),
    ...list('Overview の文', json.プロジェクト?.['Overview の文']),
    ...list('出典', json.出典),
    ...list('既にある DESIGN.md の出典', json['既にある DESIGN.md']?.出典),
    ...list('ルールの文書のトークン', json.ルールの文書のトークン),
    ...listOf(json.規則).flatMap((r, i) => [[`規則 の ${i + 1} 件目`, r], ...list(`規則 の ${i + 1} 件目の採らなかった決まり`, r?.採らなかった決まり)]),
    ...list('入れなかった決まり', json.入れなかった決まり),
  ];
}

// 前の版の記録が持たない、Overview の文とトークンの出典の欄「行」を、行が分からないこと(null)で補う。
function fillLines(json) {
  const line = (x) => (isObject(x) && !('行' in x) ? { ...x, 行: null } : x);
  const out = { ...json };
  if (isObject(json.プロジェクト) && Array.isArray(json.プロジェクト['Overview の文'])) out.プロジェクト = { ...json.プロジェクト, 'Overview の文': json.プロジェクト['Overview の文'].map(line) };
  if (Array.isArray(json.ルールの文書のトークン)) out.ルールの文書のトークン = json.ルールの文書のトークン.map((t) => (isObject(t) ? { ...t, 出典: line(t.出典) } : t));
  return out;
}

// 識別をどの項目も持たない前の版の記録に、番号と行の欄を付けて返す。前の版の記録から、人の決定を引き継ぐために使う。1 件でも識別を持つ記録は、そのまま返す(番号が抜けた項目は、形のファイルが外れにする)。
export const fillRecordIds = (json) => (isObject(json) && itemsOf(json).every(([, x]) => isObject(x) && !('識別' in x)) ? addRecordIds(fillLines(json)) : json);

// 付いている番号が、中身から作った番号と違う項目の一覧。識別を持たない前の版の項目は、確かめない。
export function recordIdProblems(json) {
  if (!isObject(json)) return [];
  const want = itemsOf(addRecordIds(json));
  return itemsOf(json).flatMap(([where, x], i) => {
    if (!isObject(x) || !('識別' in x)) return [];
    const right = want[i][1];
    if (x.識別 !== right.識別) return [`${where}の識別が、中身から作った識別 ${right.識別} と違う`];
    return x.番号 === right.番号 ? [] : [`${where}の番号が、並びの順の番号 ${right.番号} と違う`];
  });
}
