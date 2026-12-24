#!/usr/bin/env node
// 目的: 準備情報の JSON の項目(欄「プロジェクトが持つ部品」の件と、categories の一覧の、id を持つ行)に、欄「識別」と欄「番号」を補う
// 引数: なし(関数 numberItems を import して使う)
// 読むもの: なし(準備情報の値は、呼ぶスクリプトが渡す)
// 書くもの: なし(補った準備情報の値を返す)
// 終了コード: なし(直接は実行しない)
// 識別は、項目の置き場と、項目を見分ける値(部品は file、行は id)から作るので、同じ項目なら何度作り直しても同じになる。番号は、人が読む通し番号(部品は B001 から、行は J001 から)で、前に振った番号を保ち、ない項目には、いちばん大きい番号の次を振る。
import crypto from 'node:crypto';

export const PARTS = 'プロジェクトが持つ部品';

// 同じ値の書き方の違い(続いた空白、Windows の区切り)で識別が変わらないように、決まった形にそろえる
const tidy = (s) => String(s).replace(/\s+/gu, ' ').replace(/\\/gu, '/').trim();
export const identify = (place, key) => crypto.createHash('sha256').update(`${place}\n${tidy(key)}`).digest('hex').slice(0, 12);

// 準備情報の値から、番号を持つ項目の並びを、置き場、見分ける値の欄、番号の頭の字とともに集める
function listsOf(data) {
  const out = [];
  if (Array.isArray(data?.[PARTS])) out.push({ place: PARTS, key: 'file', head: 'B', rows: data[PARTS] });
  for (const [cat, body] of Object.entries(data?.categories ?? {})) {
    if (!body || typeof body !== 'object') continue;
    for (const [name, rows] of Object.entries(body)) if (Array.isArray(rows)) out.push({ place: `${cat}.${name}`, key: 'id', head: 'J', rows });
  }
  return out;
}

// data の項目に識別と番号を補った、新しい値を返す。previous は、今あるファイルの値(ないときは null)で、同じ識別の項目の番号を引き継ぐ
export function numberItems(data, previous = null) {
  const copy = structuredClone(data);
  // 番号は、頭の字と 3 桁以上の数の形だけを、前に振った番号とみなす
  const numberOf = (v, head) => { const m = /^([BJ])(\d{3,})$/u.exec(String(v ?? '')); return m && m[1] === head ? Number(m[2]) : 0; };
  const kept = new Map();
  const max = { B: 0, J: 0 };
  const eachRow = (value, f) => { for (const l of listsOf(value)) for (const row of l.rows) if (row && typeof row === 'object' && typeof row[l.key] === 'string') f(row, l); };
  for (const value of [previous, copy]) {
    if (!value) continue;
    eachRow(value, (row, l) => {
      const n = numberOf(row.番号, l.head);
      if (!n) return;
      max[l.head] = Math.max(max[l.head], n);
      const name = identify(l.place, row[l.key]);
      if (!kept.has(name)) kept.set(name, n);
    });
  }
  const used = new Set();
  // 前に振った番号を先にすべて決めてから、残りに新しい番号を振る。先に振ると、後ろの項目が持つ番号と重なるため
  const rest = [];
  eachRow(copy, (row, l) => {
    delete row.識別; delete row.番号;
    row.識別 = identify(l.place, row[l.key]);
    const n = kept.get(row.識別);
    if (n && !used.has(`${l.head}${n}`)) { used.add(`${l.head}${n}`); row.番号 = `${l.head}${String(n).padStart(3, '0')}`; } else rest.push([row, l]);
  });
  for (const [row, l] of rest) row.番号 = `${l.head}${String(++max[l.head]).padStart(3, '0')}`;
  return copy;
}
