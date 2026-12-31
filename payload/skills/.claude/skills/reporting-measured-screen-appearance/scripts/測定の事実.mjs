#!/usr/bin/env node
// 目的: step 5-1、5-2 の決まり(決まり/まとめ.sql/補った版.sql、決まり/まとめ.sql/補った版の確かめ.sql)に渡す事実として、画面の見た目の現状調査結果.json と、一時フォルダの JSON を、形のファイルで確かめて読む。測った値の候補と、当たる値の使いみちは、決まり/まとめ.sql/測った値.sql に決めさせ、補った版に番号を付ける。決まり/まとめ.sql/補った版の確かめ.sql には、番号を付け直した画面の測定だけを渡す
// 引数: なし(部品。実行しない)。書き出す.mjs の「--事実 測定の事実.mjs」が、default の関数を呼ぶ
// 読むもの: 元の結果と補った版の 画面の見た目の現状調査結果.json と、その引用が挙げるアプリのリポジトリのファイル(inventory-file.mjs 経由)、一時フォルダの 測定の一覧.json、測定の JSON、元の結果の指紋.json(measure-screens.mjs 経由。元の結果の指紋は、決まり/まとめ.sql/補った版の確かめ.sql が読む)、assets/ の 値の使いみちの表.json と 部品の使いみちの表.json
// 書くもの: なし(書くのは決まり)
// 終了コード: なし(読めないときと形に合わないときは、理由、次にすること、終了コードを持つ誤りを投げる)
// 測定の事実(書き出す.mjs が読み込む部品)
// 2 つ以上の step が使う理由: 引数の違い
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { numberMeasure } from '../../共通/scripts/content-id.mjs';
import { INVENTORY_NAME, packInventory, readInventory } from '../../共通/scripts/inventory-file.mjs';
import { readAsset } from '../../共通/scripts/read-asset.mjs';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { readTemp } from './measure-screens.mjs';
import { FINDINGS_KEY, same, USAGES } from '../../共通/scripts/usage-table.mjs';

const judge = (sql, values, made) => judgeSync({ rules: path.join(path.dirname(fileURLToPath(import.meta.url)), sql), inputs: Object.fromEntries(Object.entries(values).map(([k, 値]) => [k, { 値 }])), made });
// NUL の字は SQL の字の終わりになり、片方だけのサロゲートは別の字になるので、字にない私用領域の字に替えて渡し、戻った字で戻す
function swapped(input) {
  const { 替える, 戻す } = 字を替える(input);
  const sent = 替える(input);
  return { sent, restore: 戻す };
}

// 元の結果(オブジェクト)と、要素まで読み込んだ測定の一覧から、補った版のオブジェクトを作る。ファイルを書かない
export function augment(original, measured, values) {
  // 値のそろえ方と、値の使いみちに当たるかは、決まり/まとめ.sql/測った値.sql が決める
  const { sent, restore } = swapped({ 元: Object.fromEntries(Object.entries(original.値).map(([k, list]) => [k, list.map((e) => ({ 値: e.値 }))])), 画面: measured.測った画面 });
  const skill = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const got = restore(judgeSync({ rules: path.join(skill, 'scripts', '決まり/まとめ.sql/測った値.sql'), inputs: { スキルのフォルダ: { 値: skill }, 元: { 中身: { 値: sent.元 } }, 画面: { 中身: sent.画面 } } }).出す物);
  const rows = got.測った値.map((r) => ({ ...r, 同: same(r.値) }));
  // 値の使いみちの表を読めないか、形に合わないときは、理由を持つ誤りを投げる(当たる値がないときは、表を見ない)
  if (rows.length) USAGES();
  const kept = new Map(got.元の値.map((r) => [JSON.stringify([r.分類, r.i]), r.値]));
  const next = judge('決まり/まとめ.sql/補った版.sql', { 動作: '補う', 一時: '-', 結果: '-', ...values }, {
    元: original,
    元の同: Object.entries(original.値).flatMap(([分類, list]) => list.map((e, i) => ({ 分類, i, 同: same(kept.get(JSON.stringify([分類, i])) ?? '') || null }))),
    見つかった同: original[FINDINGS_KEY].flatMap((f, i) => f.見つかった値.map((v, k) => ({ i, k, 同: same(v.値) }))),
    測った値: rows,
    当たる使いみち: got.当たる使いみち,
    // クラスは、内容の番号の材料の順(JavaScript の sort の順)に並べてから渡す
    画面: measured.測った画面.map((s) => ({ ...s, 要素: s.要素.map((e) => ({ ...e, クラス: [...e.クラス].sort() })) })),
    測れなかった画面: measured.測れなかった画面,
    表: readAsset('部品の使いみちの表'),
  }).出す物.補った版;
  next.画面の測定 = numberMeasure(next.画面の測定);
  return next;
}
const ACTIONS = {
  補う(values) {
    if (!judge('決まり/まとめ.sql/補うを読むか.sql', values).出す物.読む) return {};
    const { 元, 一時 } = values;
    const original = readInventory(path.join(元, INVENTORY_NAME), '測定の事実');
    const list = readTemp('測定の一覧', path.join(一時, '測定の一覧.json'));
    const screens = list.測った画面.map((s) => ({ ...s, 要素: readTemp('測定の結果', path.join(一時, s.結果ファイル)).要素, 写真ファイル: path.resolve(一時, s.写真ファイル) }));
    return { 画面: screens.map(({ 要素, ...s }) => s), 新しい調査結果: packInventory(augment(original, { ...list, 測った画面: screens }, values)) };
  },
  // 決まり/まとめ.sql/補った版の確かめ.sql が、番号を付け直す前の中身と比べる。合否は決まりが決め、ここで作れないときは、比べる相手がないので外れになる
  確かめる({ 結果 }) {
    if (!結果) return {};
    try {
      const m = JSON.parse(fs.readFileSync(path.join(結果, INVENTORY_NAME), 'utf8')).画面の測定;
      return m ? { 番号つきの測定: numberMeasure(m) } : {};
    } catch { return {}; }
  },
};

export default (values) => {
  if (!ACTIONS[values.動作] || values.余り !== undefined) return {};
  try { return ACTIONS[values.動作](values); } catch (e) {
    // 調査結果、一時フォルダの JSON、設定の JSON の誤りは、理由と次にすることを持つ
    if (e.reason) e.案内 = [e.reason, e.next, e.終了 ?? 2];
    throw e;
  }
};
