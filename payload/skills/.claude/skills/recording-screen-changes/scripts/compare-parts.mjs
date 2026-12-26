#!/usr/bin/env node
// 目的: 作業の前と後の部品の一覧を比べて、変わった部品、消えた部品、増えた部品の一覧と、位置か大きさだけがつられて変わった部品の一覧を作る。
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

export function compareParts(before, after) {
  const pairs = pairParts(before, after);
  const back = new Map([...pairs].map(([i, j]) => [j, i]));
  const found = [];
  const follow = [];
  // 中の部品が変わったか、増えたか、消えた囲みを、後の部品の番号で持つ。
  const touched = new Set();
  const touch = (list, i, toAfter) => { for (let p = list[i].親; p !== null; p = list[p].親) { const j = toAfter(p); if (j !== undefined) touched.add(j); } };
  const sized = [];
  for (const [i, j] of pairs) {
    const a = before[i];
    const b = after[j];
    const own = [];
    for (const k of Object.keys(b.値)) if (k in a.値 && a.値[k] !== b.値[k]) own.push({ 項目: k, 前: String(a.値[k]) || 'なし', 後: String(b.値[k]) || 'なし' });
    const size = a.箱 && b.箱 ? [['幅', 2], ['高さ', 3]].filter(([, n]) => differs(a.場所[n], b.場所[n])).map(([k, n]) => ({ 項目: k, 前: String(round(a.場所[n])), 後: String(round(b.場所[n])) })) : [];
    const moved = differs(a.場所[0], b.場所[0]) || differs(a.場所[1], b.場所[1]);
    if (own.length) { found.push({ 種類: '変わった', part: b, 変更: [...size, ...own], 場所: { 前: a.場所, 後: b.場所 } }); touch(after, j, (p) => p); }
    else if (size.length || moved) sized.push({ j, a, b, size, moved });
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
  // 内側の部品から見て、外の囲みへ伝える。
  for (const s of sized.sort((x, y) => y.j - x.j)) {
    if (s.size.length && !touched.has(s.j)) {
      found.push({ 種類: '変わった', part: s.b, 変更: s.size, 場所: { 前: s.a.場所, 後: s.b.場所 } });
      touch(after, s.j, (p) => p);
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
