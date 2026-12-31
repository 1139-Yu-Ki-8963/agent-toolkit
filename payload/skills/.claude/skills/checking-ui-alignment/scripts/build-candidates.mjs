#!/usr/bin/env node
// 目的: 計測の結果から、2 つの幅に出た同じずれを 1 件にまとめ、px の大きい順に判定する候補を決め、参考と、確かめていない状態を分けて書く
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/計測の結果.json、references/ の形のファイルと、../references/まとめ.sql/候補のまとめ.sql、../references/まとめ.sql/見つからない要素.sql、../references/まとめ.sql/止まる条件.sql
// 書くもの: <一時フォルダ>/ずれの候補の一覧.json
// 終了コード: 0 は、判定する候補が 1 件以上ある。6 は、判定する候補が 0 件。2 は呼び出しの誤りか、読めないファイル(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { parseArgs, receive, runMain, send, sha256 } from './alignment-list.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';
import { stopOf } from './measure-screens.mjs';

export const MAX_CANDIDATES = 60;
const about = (x) => ({ セレクタ: x.セレクタ, タグ: x.タグ, クラス: x.クラス, 文字: x.文字 });
const size = (c) => (c.px === null ? 0 : Math.abs(c.px));

// 指紋は、画面の中の場所だけから作る。測った時点では、ずれを生んでいるコードの行が決まらず、幅、px、直す場所を入れると、直しかけの同じずれが別の指摘になるため
export const fingerprint = ({ 画面のパス, 開いた部品, 容器, 組, 項目 }) => sha256(['uiAlignment/v1', 画面のパス, 開いた部品 ?? '', 容器.セレクタ, 組, 項目?.セレクタ ?? ''].join('\n'));

const rulesOf = (name) => path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', name);

// 画面 1 つの測った状態から、同じ場所の候補を 1 件にまとめる
export function mergeCandidates(screen) {
  const found = new Map();
  const kinds = [];
  for (const s of screen.測った状態) {
    for (const c of s.候補) {
      const undecided = c.種類 === '決めてほしい線';
      const place = { 画面のパス: screen.パス, 開いた部品: s.開いた部品, 容器: about(c.容器), 組: c.組, 項目: undecided ? null : about(c.項目) };
      const print = fingerprint(place);
      const width = { 幅: s.幅, 位置: c.位置, 線: undecided ? null : c.線, 今の位置: undecided ? null : c.今の位置, px: undecided ? null : c.px, 根拠: undecided ? null : c.線の根拠, 合う数: undecided ? null : c.合う数, 項目の数: c.項目の数, 候補の線: c.候補の線 ?? [], 写真: c.写真 ?? null };
      const had = found.get(print);
      kinds.push({ 指紋: print, 種類: JSON.stringify(c.種類) });
      if (!had) { found.set(print, { 指紋: print, id: screen.id, ...place, 種類: c.種類, px: width.px, 幅ごと: [width] }); continue; }
      had.幅ごと.push(width);
      if (size(width) > size(had)) had.px = width.px;
    }
  }
  const prints = [...found.keys()];
  const { ずれ } = judgeSync({ rules: rulesOf('まとめ.sql/候補のまとめ.sql'), inputs: { 候補: { 中身: { 一覧: kinds.map((k) => ({ 組: prints.indexOf(k.指紋), 種類: k.種類 })) } } } }).出す物;
  for (const n of ずれ) found.get(prints[n]).種類 = 'ずれ';
  return [...found.values()];
}

// 確かめていない状態を、レポートに出す文にする
export function unseenOf(screen) {
  const out = [];
  const add = (text) => { if (!out.some((x) => x.内容 === text)) out.push({ 画面のパス: screen.パス, 内容: text }); };
  if (!screen.開けた) { add(`画面を測れなかった: ${screen.理由}`); return out; }
  for (const p of screen.開けなかった部品) add(`部品「${p.名前}」を開いた状態(幅 ${p.幅}px): ${p.理由}`);
  const lists = screen.測った状態.map((s) => s.見つからないセレクタ);
  const { 番号 } = judgeSync({ rules: rulesOf('まとめ.sql/見つからない要素.sql'), inputs: { 状態: { 中身: { 列: lists.map((l) => l.map((x) => JSON.stringify(x))) } } } }).出す物;
  for (const n of 番号) add(`記入した要素「${lists[0][n]}」が、画面に見つからない`);
  for (const s of screen.測った状態) for (const g of s.線が決まらない組) add(`容器「${g.容器}」の${g.組}(幅 ${s.幅}px): 2 つ以上の項目がそろう位置がなく、線を決められない`);
  return out;
}

export function buildCandidates(measured) {
  const all = measured.画面.filter((s) => s.開けた).flatMap(mergeCandidates);
  // 大きいずれから並べる。同じ px のときは、画面に出た順のままにする
  const asked = all.filter((c) => c.種類 !== '参考').sort((a, b) => size(b) - size(a));
  const over = asked.slice(MAX_CANDIDATES);
  const number = (list, from) => list.map((c, i) => ({ 番号: from + i, ...c }));
  const kept = number(asked.slice(0, MAX_CANDIDATES), 1);
  const unseen = measured.画面.flatMap(unseenOf);
  for (const s of measured.画面) { const n = over.filter((c) => c.id === s.id).length; if (n > 0) unseen.push({ 画面のパス: s.パス, 内容: `候補が 1 回の上限 ${MAX_CANDIDATES} 件を超えたので、px の小さい ${n} 件を判定していない` }); }
  return { 候補: kept, 参考: number(all.filter((c) => c.種類 === '参考'), kept.length + 1), 確かめていない: unseen };
}

function main() {
  const { tmp } = parseArgs(process.argv.slice(2), 'node scripts/build-candidates.mjs --tmp "<一時フォルダ>"', ['tmp']);
  const out = buildCandidates(receive('計測の結果', path.join(tmp, '計測の結果.json')));
  send('ずれの候補の一覧', path.join(tmp, 'ずれの候補の一覧.json'), out);
  console.log(`判定する候補: ${out.候補.length} 件、参考: ${out.参考.length} 件、確かめていない状態: ${out.確かめていない.length} 件`);
  return stopOf({ 場面: '候補', 数: out.候補.length }).終了 ?? 0;
}

if (直接か(import.meta.url)) runMain(main);
