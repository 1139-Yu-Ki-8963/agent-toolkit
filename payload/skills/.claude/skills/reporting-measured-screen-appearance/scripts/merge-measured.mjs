#!/usr/bin/env node
// 目的: 画面で測った要素の見た目を、調べるスキルの結果の値(色、書体、文字の大きさ、文字の太さ、行の高さ、余白、角の丸み)に、出どころ「画面で測った」として追加し、値の使いみちごとの見つかり方に、案件の中で決まっていない使いみちの画面で測った値を入れて判定を直す部品
// 引数: なし(部品。実行しない)
// 読むもの: ./usage-table.mjs、./content-id.mjs、assets/値の使いみちの表.json と references/値の使いみちの表.schema.json(usage-table.mjs 経由)
// 書くもの: なし
// 終了コード: なし
import { candidateValue, MAX_FOUND_VALUES, order, same, matchesUse, UNDECIDED, USAGES } from './usage-table.mjs';
import { valueId } from './content-id.mjs';

// 測った見た目の欄 → 値の分類と css のプロパティ。余白は 4 辺の値を別々の値にする
const FACTS = [
  ['背景の色', '色', 'background-color'],
  ['文字の色', '色', 'color'],
  ['書体', '書体', 'font-family'],
  ['文字の大きさ', '文字の大きさ', 'font-size'],
  ['文字の太さ', '文字の太さ', 'font-weight'],
  ['行の高さ', '行の高さ', 'line-height'],
  ['内側の余白', '余白', 'padding'],
  ['外側の余白', '余白', 'margin'],
  ['角の丸み', '角の丸み', 'border-radius'],
];
export const MEASURED = '画面で測った';
export const MEASURED_OUTSIDE = '画面で測った(外の css)';
export const MEASURED_PROJECT = '画面で測った(案件の css)';

// 値が透明か、0 か、normal のときは、使いみちを決める材料にならないので除く
const useless = (v) => /^rgba\([^)]*,\s*0\)$/i.test(v) || /^-?0(px|em|rem)?$/.test(v) || v === 'normal' || v === 'transparent';

// 測った要素から、(分類、値、プロパティ、画面のパス、タグ、クラス、ファイル、種類)ごとの要素の数を数える
export function factsOf(screens) {
  const map = new Map();
  for (const s of screens) {
    for (const e of s.要素) {
      for (const [field, kind, prop] of FACTS) {
        const f = e.見た目[field];
        const raws = field === '内側の余白' || field === '外側の余白' ? f.値.split(' ') : field === '角の丸み' ? f.値.split(' ') : [f.値];
        for (const raw of new Set(raws)) {
          const value = candidateValue(kind, raw);
          if (value === null || useless(value)) continue;
          const css = f.css ?? { ファイル: '(ブラウザの既定か継承)', 種類: '案件の css' };
          const key = JSON.stringify([kind, same(value), prop, s.画面のパス, e.タグ, e.クラス, css.ファイル, css.種類]);
          const x = map.get(key) ?? { kind, value, prop, 画面のパス: s.画面のパス, タグ: e.タグ, クラス: e.クラス, ファイル: css.ファイル, 種類: css.種類, 当たった要素の数: 0, 既定: f.css === null };
          x.当たった要素の数 += 1;
          map.set(key, x);
        }
      }
    }
  }
  // css が見つからない(ブラウザの既定か継承)事実は、決めている css がないので、値の候補にしない
  return [...map.values()].filter((x) => !x.既定);
}

// 値の要素(分類ごと)に、画面で測った値を追加する。元の値は書き換えず、新しい値の配列を返す
export function mergeValues(values, facts) {
  const out = Object.fromEntries(Object.entries(values).map(([k, list]) => [k, list.map((e) => ({ ...e }))]));
  let maxId = 0;
  for (const list of Object.values(out)) for (const e of list) maxId = Math.max(maxId, Number(e.id.slice(1)));
  const byKind = new Map();
  for (const f of facts) {
    const m = byKind.get(f.kind) ?? new Map();
    const x = m.get(same(f.value)) ?? { value: f.value, items: [] };
    x.items.push({ 画面のパス: f.画面のパス, タグ: f.タグ, クラス: f.クラス, プロパティ: f.prop, 当たった要素の数: f.当たった要素の数, ファイル: f.ファイル, 種類: f.種類 });
    m.set(same(f.value), x);
    byKind.set(f.kind, m);
  }
  for (const [kind, m] of byKind) {
    const list = out[kind];
    const fresh = [];
    for (const x of m.values()) {
      const total = x.items.reduce((n, i) => n + i.当たった要素の数, 0);
      const hit = list.find((e) => candidateValue(kind, e.値) !== null && same(candidateValue(kind, e.値)) === same(x.value));
      if (hit) {
        hit.出どころ = ['ファイル', MEASURED];
        hit.画面で測った = x.items;
        hit.回数 += total;
      } else {
        fresh.push({ value: x.value, total, items: x.items });
      }
    }
    // 多く測った値から番号を付ける。同じ数の値は、値の文字の順にして、番号が実行のたびに変わらないようにする
    fresh.sort((a, b) => b.total - a.total || order(a.value, b.value));
    for (const f of fresh) {
      maxId += 1;
      list.push({ id: `V${String(maxId).padStart(3, '0')}`, 内容の番号: valueId(kind, f.value), 値: f.value, 書き方: f.value, 回数: f.total, 出現: [], 出どころ: [MEASURED], 画面で測った: f.items });
    }
  }
  return out;
}

// 値の使いみちごとの見つかり方。元が「案件の中で決まっていない」で、画面で測った値が見つかる使いみちを、判定「画面で測った(…)」にし、見つかった値に追加する
export function mergeFindings(findings, facts) {
  return findings.map((f) => {
    if (f.判定 !== UNDECIDED) return f;
    const usage = USAGES().find((u) => u.トークンの名前 === f.値の使いみち.トークンの名前);
    if (!usage) return f;
    const hits = new Map();
    for (const x of facts.filter((y) => y.kind === usage.値の種類)) {
      if (!matchesUse(usage, x.prop, `${x.タグ}${x.クラス.map((c) => `.${c}`).join('')}`)) continue;
      const h = hits.get(same(x.value)) ?? { value: x.value, count: 0, items: [] };
      h.count += x.当たった要素の数;
      h.items.push({ 画面のパス: x.画面のパス, タグ: x.タグ, クラス: x.クラス, 当たった要素の数: x.当たった要素の数, ファイル: x.ファイル, 種類: x.種類 });
      hits.set(same(x.value), h);
    }
    // 見つかった値は件数に上限があるので、多く測った値から残す。同じ数の値は、値の文字の順にする
    const ranked = [...hits.values()].sort((a, b) => b.count - a.count || order(a.value, b.value)).slice(0, MAX_FOUND_VALUES);
    if (ranked.length === 0) return f;
    const found = f.見つかった値.map((v) => ({ ...v }));
    for (const r of ranked) {
      const same1 = found.find((v) => same(v.値) === same(r.value));
      if (same1) { same1.出どころ = ['ファイル', MEASURED]; same1.画面で測った = r.items; same1.場所の数 += r.count; } else found.push({ 値: r.value, 場所の数: r.count, 場所: [], 出どころ: [MEASURED], 画面で測った: r.items });
    }
    // ファイルから見つかった値と測った値を合わせたあとも、場所の数の多い順にそろえる
    found.sort((a, b) => b.場所の数 - a.場所の数 || order(a.値, b.値));
    // 判定は、いちばん多い画面で測った値の、当たった要素の数が多い側の css(外の css が同数なら外)で決める
    const top = ranked[0];
    const outside = top.items.filter((i) => i.種類 === '外の css').reduce((n, i) => n + i.当たった要素の数, 0);
    const project = top.items.filter((i) => i.種類 !== '外の css').reduce((n, i) => n + i.当たった要素の数, 0);
    return { ...f, 判定: outside >= project ? MEASURED_OUTSIDE : MEASURED_PROJECT, 見つかった値: found };
  });
}
