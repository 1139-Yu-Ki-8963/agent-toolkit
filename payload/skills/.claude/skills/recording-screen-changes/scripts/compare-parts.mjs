#!/usr/bin/env node
// 目的: 作業の前と後の部品の一覧を比べて、変わった部品(その部品だけが動いた位置の変更を含む)、消えた部品、増えた部品の一覧と、位置か大きさだけがつられて変わった部品の一覧を作る。
// 引数: なし(record-screens.mjs が import して使う)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(import して使うので、単独では実行しない)

const label = (p) => (p.名前 ? `${p.種類}「${p.名前}」` : p.種類);

// 前の部品の番号から、後の部品の番号を引く表を作る。確かな手掛かりから順に、同じ手掛かりを持つ部品を文書の順に組にする。
export function pairParts(before, after) {
  const pairs = new Map();
  const used = new Set();
  const passes = [
    (p) => p.目印 && `${p.種類}|${p.目印}`,
    (p) => `${p.種類}|${p.道筋}|${p.名前}`,
    (p) => p.名前 && `${p.種類}|${p.名前}`,
    (p) => `${p.種類}|${p.道筋}`,
  ];
  for (const key of passes) {
    const waiting = new Map();
    after.forEach((p, i) => { const k = !used.has(i) && key(p); if (k) waiting.set(k, [...(waiting.get(k) ?? []), i]); });
    before.forEach((p, i) => {
      const k = !pairs.has(i) && key(p);
      const j = k && waiting.get(k)?.shift();
      if (j !== undefined && j !== false && j !== null && j !== '') { pairs.set(i, j); used.add(j); }
    });
  }
  return pairs;
}

const differs = (a, b) => Math.abs(a - b) >= 1;
const round = (v) => Math.round(v);
// 4 つの値を持つ項目は、変わった辺か角だけを、場所の名前を付けて出す。4 つが同じ値から同じ値へ変わったときは、1 行のままにする。
const SIDES = {
  内側の余白: ['上の内側の余白', '右の内側の余白', '下の内側の余白', '左の内側の余白'],
  角丸: ['左上の角丸', '右上の角丸', '右下の角丸', '左下の角丸'],
  枠の線: ['上の枠の線', '右の枠の線', '下の枠の線', '左の枠の線'],
};
const four = (t) => { const v = t.split(' '); return v.length === 4 ? v : Array(4).fill(t); };
// 枠の線は「太さ(1 つか 4 つ) 色」か「なし」。辺ごとの「太さ 色」か「なし」にする。
const lines = (t) => {
  if (t === 'なし') return Array(4).fill(t);
  const m = /^([\d.]+(?: [\d.]+){3}|[\d.]+) (.+)$/.exec(t);
  return m && four(m[1]).map((width) => (Number(width) ? `${width} ${m[2]}` : 'なし'));
};
function changed(key, a, b) {
  const one = [{ 項目: key, 前: a, 後: b }];
  if (!SIDES[key]) return one;
  const [x, y] = [a, b].map(key === '枠の線' ? lines : four);
  if (!x || !y || [x, y].every((v) => v.every((s) => s === v[0]))) return one;
  return SIDES[key].map((name, n) => ({ 項目: name, 前: x[n], 後: y[n] })).filter((c) => c.前 !== c.後);
}
// いちばん近い、地の色か枠を持つ祖先(囲み)の番号。
const boxOf = (list, i) => { let p = list[i].親; while (p !== null && !list[p].箱) p = list[p].親; return p; };
const inside = (list, i, of) => { for (let p = list[i].親; p !== null; p = list[p].親) if (p === of) return true; return false; };
// 場所の 4 つの値(左、上、幅、高さ)の先頭 n 個のどれかが違う。
const shifted = (a, b, n = 4) => a.場所.slice(0, n).some((v, k) => differs(v, b.場所[k]));

export function compareParts(before, after) {
  const pairs = pairParts(before, after);
  const back = new Map([...pairs].map(([i, j]) => [j, i]));
  const found = [];
  const follow = [];
  // 中の部品が変わったか、増えたか、消えた囲みを、後の部品の番号で持つ。
  const touched = new Set();
  const touch = (list, i, toAfter) => { for (let p = list[i].親; p !== null; p = list[p].親) { const j = toAfter(p); if (j !== undefined) touched.add(j); } };
  const sized = [];
  // その部品だけが動いた: 囲みも、同じ囲みの中の隣の部品も、位置と大きさが変わらず、増減もない。
  // 地の色も枠もない祖先の大きさは、中の文字につられて変わるので、位置だけを見る。
  const alone = (i, j) => {
    for (let p = after[j].親; p !== null; p = after[p].親) {
      const q = back.get(p);
      if (q === undefined || shifted(before[q], after[p], after[p].箱 ? 4 : 2)) return false;
      if (after[p].箱) break;
    }
    const box = boxOf(after, j);
    const boxBefore = (k) => { const p = boxOf(before, k); return p === null ? null : pairs.get(p); };
    if (boxBefore(i) !== box) return false;
    if (before.some((p, k) => !pairs.has(k) && boxBefore(k) === box)) return false;
    return !after.some((p, k) => k !== j && boxOf(after, k) === box && !inside(after, k, j) && !inside(after, j, k) && (!back.has(k) || shifted(before[back.get(k)], p)));
  };
  for (const [i, j] of pairs) {
    const a = before[i];
    const b = after[j];
    const own = [];
    for (const k of Object.keys(b.値)) if (k in a.値 && a.値[k] !== b.値[k]) own.push(...changed(k, String(a.値[k]) || 'なし', String(b.値[k]) || 'なし'));
    const size = a.箱 && b.箱 ? [['幅', 2], ['高さ', 3]].filter(([, n]) => differs(a.場所[n], b.場所[n])).map(([k, n]) => ({ 項目: k, 前: String(round(a.場所[n])), 後: String(round(b.場所[n])) })) : [];
    const moved = differs(a.場所[0], b.場所[0]) || differs(a.場所[1], b.場所[1]);
    if (own.length) { found.push({ 種類: '変わった', part: b, 変更: [...size, ...own], 場所: { 前: a.場所, 後: b.場所 } }); touch(after, j, (p) => p); }
    else if (size.length || moved) sized.push({ i, j, a, b, size });
  }
  // 囲みごと増えたか消えたときは、いちばん外の部品だけを一覧に入れる。
  after.forEach((p, j) => {
    if (back.has(j)) return;
    touch(after, j, (q) => q);
    if (p.親 === null || back.has(p.親)) found.push({ 種類: '増えた', part: p, 変更: [], 場所: { 前: null, 後: p.場所 } });
  });
  before.forEach((p, i) => {
    if (pairs.has(i)) return;
    touch(before, i, (q) => pairs.get(q));
    if (p.親 === null || pairs.has(p.親)) found.push({ 種類: '消えた', part: p, 変更: [], 場所: { 前: p.場所, 後: null } });
  });
  // 大きさだけが変わった部品は、中の部品につられたときは「つられて変わった」に、そうでないときは一覧に入れる。
  // 内側の部品から見て、外の囲みへ伝える。位置だけが動いた部品は、その部品だけが動いたときに、位置の変更として一覧に入れる。
  for (const s of sized.sort((x, y) => y.j - x.j)) {
    if (s.size.length && !touched.has(s.j)) {
      found.push({ 種類: '変わった', part: s.b, 変更: s.size, 場所: { 前: s.a.場所, 後: s.b.場所 } });
      touch(after, s.j, (p) => p);
    } else if (!s.size.length && alone(s.i, s.j)) {
      const 変更 = ['左の位置', '上の位置'].flatMap((項目, n) => (differs(s.a.場所[n], s.b.場所[n]) ? [{ 項目, 前: String(round(s.a.場所[n])), 後: String(round(s.b.場所[n])) }] : []));
      found.push({ 種類: '変わった', part: s.b, 変更, 場所: { 前: s.a.場所, 後: s.b.場所 } });
    } else follow.push({ 部品: label(s.b), order: s.j });
  }
  // 番号は、画面の上から、左からの順に付ける。
  const spot = (f) => f.場所.後 ?? f.場所.前;
  found.sort((x, y) => spot(x)[1] - spot(y)[1] || spot(x)[0] - spot(y)[0]);
  // 種類と変更の中身が同じ部品は、1 つの行にまとめる。文字が変わった部品は、部品ごとに 1 行とする。
  const groups = new Map();
  for (const f of found) {
    const key = JSON.stringify([f.種類, f.part.種類, f.変更, f.変更.length ? '' : f.part.道筋.replace(/\d+$/, '')]);
    if (!groups.has(key)) groups.set(key, { 番号: groups.size + 1, 種類: f.種類, 部品: label(f.part), 変更: f.変更, 場所: [] });
    groups.get(key).場所.push(f.場所);
  }
  return { 一覧: [...groups.values()], つられて変わった部品: follow.sort((x, y) => x.order - y.order).map((f) => f.部品) };
}
