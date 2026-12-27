#!/usr/bin/env node
// 目的: 画面で集めた容器ごとの項目の位置から、容器とそろえる位置ごとに基準の線を 1 本決め、線から外れた項目を、ずれ、参考、決めてほしい線に分ける部品
// 引数: なし(import して findCandidates、THRESHOLDS、positionOf を使う)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(import して使う部品)

// 1px 以下は合格、2px 以上はずれ、その間は参考(gridlines の値)。4px 以上は「見て分かる」
export const THRESHOLDS = { 合格: 1, ずれ: 2, 見て分かる: 4 };

// 位置は、画面の左上からでなく、容器の四角の端から測る。容器ごと動いたときに、線の値が変わらないようにするため
const KINDS = {
  左端: { of: (b) => b.l, from: (a) => a.l, sign: 1 },
  右端: { of: (b) => b.r, from: (a) => a.r, sign: -1 },
  左右の中心: { of: (b) => (b.l + b.r) / 2, from: (a) => (a.l + a.r) / 2, sign: 1 },
  上端: { of: (b) => b.t, from: (a) => a.t, sign: 1 },
  下端: { of: (b) => b.b, from: (a) => a.b, sign: -1 },
  上下の中心: { of: (b) => (b.t + b.b) / 2, from: (a) => (a.t + a.b) / 2, sign: 1 },
};
const round = (n) => Math.round(n * 100) / 100;

// 容器の端からの距離を、画面の上の位置に戻す(補助線を引くため)
export function positionOf(kind, value, area) {
  return KINDS[kind].from(area) + KINDS[kind].sign * value;
}

// 項目が線に乗れる位置。背景か枠を持つ項目は、中身の端と箱の端のどちらでもよい
function spots(item, kind, area) {
  const k = KINDS[kind];
  return [item.中身, item.箱].filter(Boolean).map((b) => round((k.of(b) - k.from(area)) * k.sign));
}
const nearest = (list, line) => list.reduce((a, b) => (Math.abs(b - line) < Math.abs(a - line) ? b : a));

// 線の候補を、乗る項目の多い順に並べる。同じ数のときは、中身の端が乗る数、値の小さい順
function rank(rows) {
  const values = [...new Set(rows.flatMap((r) => r.at))];
  const lines = values.map((v) => ({
    値: v,
    数: rows.filter((r) => r.at.some((x) => Math.abs(x - v) <= THRESHOLDS.合格)).length,
    中身: rows.filter((r) => Math.abs(r.at[0] - v) <= THRESHOLDS.合格).length,
    // 線を、集まりの端でなく真ん中に置くため
    離れ: rows.reduce((s, r) => { const d = Math.abs(nearest(r.at, v) - v); return s + (d <= THRESHOLDS.合格 ? d : 0); }, 0),
  }));
  // 乗る項目が多い線を先にし、同じ数のときは、行の始まりが乗る数、線からの離れの小ささ、位置の順で、毎回同じ線を先頭にする
  lines.sort((a, b) => b.数 - a.数 || b.中身 - a.中身 || a.離れ - b.離れ || a.値 - b.値);
  const out = [];
  for (const l of lines) if (out.every((o) => Math.abs(o.値 - l.値) > THRESHOLDS.合格)) out.push(l);
  return out;
}

// 1 つの容器の、そろえる組(行の始まり、列、帯)を作る
function groups(box, entry) {
  const same = (list, sel) => (list ?? []).some((x) => x.セレクタ一覧.includes(sel));
  // 上部の帯は、1 本の中心の線にそろえる(gridlines の決まり)。ほかの帯は、上端か下端でそろえてもよい
  if (box.並び === '横') return [{ 組: '帯', 項目: box.項目, 位置: same(entry.上部の帯, box.セレクタ) ? ['上下の中心'] : ['上下の中心', '上端', '下端'] }];
  const nested = box.項目.filter((i) => same(entry.入れ子, i.セレクタ));
  const rows = box.項目.filter((i) => !nested.includes(i));
  // 見出しは、線を決める行に数えず、決まった線と比べるだけにする
  const voters = rows.filter((i) => !same(entry.見出し, i.セレクタ));
  const out = [{ 組: '行の始まり', 項目: rows, 数える: voters.length >= 2 ? voters : rows, 位置: ['左端', '左右の中心'] }];
  // 同じタグで、同じ数の子を持つ行どうしだけが、同じ列を持つ
  const shapes = new Map();
  for (const i of voters) {
    const key = `${i.タグ}/${i.列.length}`;
    shapes.set(key, [...(shapes.get(key) ?? []), i]);
  }
  for (const list of shapes.values()) {
    if (list.length < 3) continue;
    const n = list[0].列.length;
    for (let c = 1; c < n; c += 1) out.push({ 組: `${c + 1} 列目`, 項目: list.map((r) => r.列[c]), 位置: c === n - 1 ? ['右端', '左端', '左右の中心'] : ['左端', '右端', '左右の中心'] });
  }
  if (nested.length > 0) out.push({ 組: '入れ子の行の始まり', 項目: nested, 位置: ['左端'], 親の列: '2 列目' });
  return out;
}

function lineOf(box, g, entry, saved, neighbours) {
  const key = (p) => `${box.セレクタ}|${g.組}|${p}`;
  for (const p of g.位置) if (saved?.has(key(p))) return { ...saved.get(key(p)), 位置: p };
  for (const d of entry.DESIGNの線 ?? []) if (d.容器の一覧.includes(box.セレクタ) && d.組 === g.組) return { 位置: d.位置, 値: d.px, 根拠: 'DESIGN.md が決めた線', 合う数: null };
  const voters = g.数える ?? g.項目;
  const ranked = g.位置.map((p) => ({ 位置: p, 線: rank(voters.map((i) => ({ at: spots(i, p, box.四角) }))) }));
  // 同じ数のときは、g.位置 の先の位置を使う
  const best = ranked.reduce((a, b) => (b.線[0].数 > a.線[0].数 ? b : a));
  const top = best.線[0];
  const near = neighbours.get(`${box.親}|${g.組}|${best.位置}`) ?? [];
  const tied = best.線.filter((l) => l.数 === top.数 && l.数 >= 2);
  const shared = tied.find((l) => near.some((v) => Math.abs(v.画面 - positionOf(best.位置, l.値, box.四角)) <= THRESHOLDS.合格 && v.容器 !== box.セレクタ));
  if (shared) return { 位置: best.位置, 値: shared.値, 根拠: '隣の容器と共有する線', 合う数: shared.数 };
  if (top.数 * 2 > voters.length) return { 位置: best.位置, 値: top.値, 根拠: '半分を超える項目が乗る線', 合う数: top.数 };
  return { 位置: best.位置, 値: null, 候補の線: best.線.filter((l) => l.数 >= 2).slice(0, 3).map((l) => ({ px: l.値, 項目の数: l.数 })) };
}

// boxes は collect の結果、entry はその画面の画面の部品の記入(セレクタを、画面の要素の一覧に直したもの)、saved は前の一覧の線(調べ直しのときだけ)
export function findCandidates(boxes, entry = {}, saved = null) {
  const lines = [];
  const found = [];
  const undecided = [];
  const neighbours = new Map();
  for (const pass of [1, 2]) {
    // 1 回目は、半分を超える項目で決まる線だけを集め、2 回目に、隣の容器の線として使う
    lines.length = 0; found.length = 0; undecided.length = 0;
    for (const box of boxes) {
      const own = new Map();
      for (const g of groups(box, entry)) {
        if (g.項目.length < 2) continue;
        let line;
        if (g.親の列 && own.has(g.親の列)) line = { 位置: '左端', 値: own.get(g.親の列), 根拠: '親の行の 2 列目の線(1 列分の字下げ)', 合う数: null };
        else line = lineOf(box, g, entry, saved, pass === 1 ? new Map() : neighbours);
        const where = { 容器: box, 組: g.組, 位置: line.位置, 項目の数: g.項目.length };
        if (line.値 === null) {
          if (line.候補の線.length >= 2) found.push({ ...where, 種類: '決めてほしい線', 候補の線: line.候補の線, 項目の一覧: g.項目.map((i) => ({ 項目: i, 今の位置: spots(i, line.位置, box.四角)[0] })) });
          else undecided.push({ 容器: box.セレクタ, 組: g.組 });
          continue;
        }
        if (line.位置 === '左端') own.set(g.組, line.値);
        if (pass === 1) {
          const key = `${box.親}|${g.組}|${line.位置}`;
          neighbours.set(key, [...(neighbours.get(key) ?? []), { 容器: box.セレクタ, 画面: positionOf(line.位置, line.値, box.四角) }]);
        }
        lines.push({ 容器: box.セレクタ, 組: g.組, 位置: line.位置, 値: line.値, 根拠: line.根拠, 合う数: line.合う数, 項目の数: g.項目.length });
        for (const i of g.項目) {
          const now = nearest(spots(i, line.位置, box.四角), line.値);
          const off = round(now - line.値);
          if (Math.abs(off) <= THRESHOLDS.合格) continue;
          found.push({ ...where, 種類: Math.abs(off) >= THRESHOLDS.ずれ ? 'ずれ' : '参考', 線: line.値, 線の根拠: line.根拠, 合う数: line.合う数, 項目: i, 今の位置: now, px: off });
        }
      }
    }
  }
  return { 線: lines, 候補: found, 線が決まらない組: undecided };
}
