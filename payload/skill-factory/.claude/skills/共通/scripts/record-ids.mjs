#!/usr/bin/env node
// 目的: DESIGN.mdの決定の記録.json の項目(値、部品、画面に出た部品の見た目、Overview の文、出典、既にある DESIGN.md の出典、ルールの文書のトークン、規則、採らなかった決まり、入れなかった決まり)に、中身から作る番号(欄 識別)と、ほかの番号を持たない項目の通し番号(欄 番号)を付ける部品と、付いている番号が中身と合うかを確かめる部品。generating-design-decision-record と generating-design-md-and-system-html が、1 字も違わない写しで持つ
// 引数: なし(部品。実行しない)
// 読むもの: 共通/scripts/決まり/まとめ.sql/記録に番号を付ける.sql(番号の付け方と外れは、この決まりが決める)
// 書くもの: なし
// 終了コード: なし
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { judgeSync } from './shared/確かめる.mjs';

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
// 改行や字下げが違うだけの同じ文を、同じ番号にするため、NFC に正規化し、空白の連続を 1 つの空白にし、前後を除く。
const norm = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
// 識別は、材料を改行でつないだ UTF-8 の文字列の SHA-256(16 進数)の先頭 16 桁に、接頭辞を付けた文字列。
export const makeId = (prefix, materials) => prefix + crypto.createHash('sha256').update(materials.map(norm).join('\n'), 'utf8').digest('hex').slice(0, 16);
// 記録の JSON を 共通/scripts/決まり/まとめ.sql/記録に番号を付ける.sql に渡した結果。組でない値は、そのまま返す
const RULES = fileURLToPath(new URL('./決まり/まとめ.sql/記録に番号を付ける.sql', import.meta.url));
// 守る は、欄の名前と値の NUL と片方だけのサロゲートを、番号の材料と文で元の字のままにするため
const numbered = (json, more) => judgeSync({ rules: RULES, inputs: { 記録の字: { 値: JSON.stringify(json) ?? 'null' }, ...more }, 守る: ['記録の字'] }).出す物;

// 番号を付けられない記録(null の項目など)は、TypeError を投げる
const stop = (r) => { if (r.止まる !== undefined) throw new TypeError(r.止まる); return r; };
// 組でない項目(字、数、配列)は、元の値を番号の欄の後ろに広げる
const LISTS = [['値'], ['部品'], ['画面に出た部品の見た目'], ['プロジェクト', 'Overview の文'], ['出典'], ['既にある DESIGN.md', '出典'], ['ルールの文書のトークン'], ['規則'], ['入れなかった決まり']];
const spread = (out, from) => (Array.isArray(from) ? from.forEach((x, i) => { if (!isObject(x)) out[i] = { ...out[i], ...x }; }) : undefined);
const withValues = (out, json) => {
  for (const keys of LISTS) spread(keys.reduce((o, k) => o?.[k], out), keys.reduce((o, k) => o?.[k], json));
  if (Array.isArray(json.規則)) json.規則.forEach((r, i) => spread(out.規則[i].採らなかった決まり, r?.採らなかった決まり));
  return out;
};

// 決定の記録の JSON の写しに、すべての番号を付けて返す。付いている番号は、付け直す。何度呼んでも同じ結果になる。
export const addRecordIds = (json) => (isObject(json) ? withValues(stop(numbered(json, { 行を補わない: { 値: '1' } })).番号を付けた記録, json) : json);
// 識別をどの項目も持たない前の版の記録に、番号と行の欄を付けて返す。前の版の記録から、人の決定を引き継ぐために使う。1 件でも識別を持つ記録は、そのまま返す。
export const fillRecordIds = (json) => { const r = isObject(json) ? numbered(json) : {}; return r.古い ? stop(r).番号を付けた記録 : json; };
// 付いている番号が、中身から作った番号と違う項目の一覧。識別を持たない前の版の項目は、確かめない。組でない記録を外れ 0 件とするのも、決まり/まとめ.sql/記録に番号を付ける.sql が決める。
export const recordIdProblems = (json) => stop(numbered(json)).番号の外れ;
