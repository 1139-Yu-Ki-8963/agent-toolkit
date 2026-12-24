#!/usr/bin/env node
// 目的: 画面で測った要素を、部品の使いみちの表(assets/部品の使いみちの表.json)で 9 つの部品の使いみちに分け、使いみちごとに、タグとクラスと見た目が同じ要素を 1 件にまとめて、回数の多い順の見た目の種類にする部品
// 引数: なし(部品。実行しない)
// 読むもの: 1 つ上のフォルダの assets/部品の使いみちの表.json と references/部品の使いみちの表.schema.json(read-asset.mjs 経由)
// 書くもの: なし
// 終了コード: なし(読めないとき、形に合わないとき、Ajv を読めないときは、read-asset.mjs の AssetError を投げる)
import { once, readAsset } from './read-asset.mjs';

export const ROLE_TABLE = once(() => readAsset('部品の使いみちの表').使いみち);
// 結果の JSON の欄の順(作るスキルの見本の画面の部品の並びと同じ)
export const ROLE_ORDER = ['画面の題名', 'ボタン', '入力欄', '選択欄', 'メッセージの欄', '一覧の表', '一覧の見出しのセル', '一覧のセル', 'ページ送りのリンク'];
export const APPEARANCE = ['背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み'];

const has = (words, text) => words.some((w) => String(text).toLowerCase().includes(w));
// 要素 1 つが、1 つの条件に当たるか。条件の中の欄は「かつ」で結ぶ
function matchesCondition(c, e) {
  const tag = e.タグ.toLowerCase();
  if (c.タグ !== undefined && !c.タグ.includes(tag)) return false;
  if (c.種類の属性 !== undefined && !c.種類の属性.includes(String(e.種類の属性 ?? '').toLowerCase())) return false;
  if (c.クラスに含む語 !== undefined && !e.クラス.some((k) => has(c.クラスに含む語, k))) return false;
  if (c.独自のタグ名に含む語 !== undefined && !(e.独自のタグ && has(c.独自のタグ名に含む語, tag))) return false;
  // 「th」のような短い語は、含むかどうかだけでは別の語の一部にも当たるので、表が正規表現で書いた区切りの位置で比べる
  if (c.独自のタグ名の正規表現 !== undefined && !(e.独自のタグ && new RegExp(c.独自のタグ名の正規表現, 'i').test(tag))) return false;
  return true;
}

// 要素 1 つの部品の使いみち。当たらないときは null
export function roleOf(e) {
  const hit = ROLE_TABLE().find((r) => r.条件.some((c) => matchesCondition(c, e)));
  return hit ? hit.使いみち : null;
}

// 測った画面ごとの要素の一覧(画面のパスと要素の配列)を、結果の JSON の欄「画面に出た部品」にする
export function groupParts(screens) {
  const byRole = new Map();
  for (const s of screens) {
    for (const e of s.要素) {
      const role = roleOf(e);
      if (role === null) continue;
      const look = Object.fromEntries(APPEARANCE.map((k) => [k, e.見た目[k].値]));
      // クラスを書いた順が違っても、同じ見た目の要素を 1 件にまとめるため、クラスを並べ替えて鍵にする
      const key = JSON.stringify([e.タグ, [...e.クラス].sort(), e.種類の属性, look]);
      const roleMap = byRole.get(role) ?? new Map();
      // 要素が出た順で結果が変わらないように、クラスを並べ替えて持つ
      const x = roleMap.get(key) ?? { タグ: e.タグ, クラス: [...e.クラス].sort(), 種類の属性: e.種類の属性 ?? null, 見た目: look, 回数: 0, 画面のパス: new Set(), css: new Map() };
      x.回数 += 1;
      x.画面のパス.add(s.画面のパス);
      for (const k of APPEARANCE) {
        const c = e.見た目[k].css;
        if (c) x.css.set(`${c.種類}\n${c.ファイル}`, { ファイル: c.ファイル, 種類: c.種類 });
      }
      roleMap.set(key, x);
      byRole.set(role, roleMap);
    }
  }
  const std = Object.fromEntries(ROLE_TABLE().map((r) => [r.使いみち, r.標準のタグ]));
  return ROLE_ORDER.filter((r) => byRole.has(r)).map((r) => ({
    使いみち: r,
    標準のタグ: std[r],
    見た目の種類: [...byRole.get(r).values()]
      // 多く使われている見た目から見せる。同じ回数の件は、見た目の文字の順にして、実行のたびに順が変わらないようにする
      .sort((a, b) => b.回数 - a.回数 || (JSON.stringify(a.見た目) < JSON.stringify(b.見た目) ? -1 : 1))
      // 画面のパスと css は、測った順に依らずに同じ並びにする
      .map((x) => ({ タグ: x.タグ, クラス: x.クラス, 種類の属性: x.種類の属性, 見た目: x.見た目, 回数: x.回数, 画面のパス: [...x.画面のパス].sort(), 決めているcss: [...x.css.values()].sort((a, b) => (a.種類 + a.ファイル < b.種類 + b.ファイル ? -1 : 1)) })),
  }));
}
