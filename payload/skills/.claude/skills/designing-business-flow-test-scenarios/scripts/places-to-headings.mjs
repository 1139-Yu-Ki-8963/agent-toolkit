#!/usr/bin/env node
// 目的: 資料の置き場(ファイルと見出し)を、見出しの単位の行の範囲にする部品。決まり/まとめ.sql/split-bundles.sql の事実と、行の表の決まり(決まり/まとめ.sql/check-rows.sql)の記録の先の道も渡す
// 引数: "<シナリオの JSON のパス>" "<作業フォルダ>" [--kind <業務の資料|詳細設計>](import して使うときは引数なし)
// 読むもの: シナリオの JSON の欄「確定した置き場」と、置き場が指すファイル
// 書くもの: なし(標準出力に {情報, 種類, ファイル, 見出し, 行の範囲} の配列の JSON を出す。情報は配列)
// 終了コード: 0 は出せた。1 は、ファイルか見出しが無い置き場がある(標準エラーに全件)。2 は引数の誤りか、シナリオの JSON を読めない
// default の関数は、書き出す.mjs の --事実 が呼び、<一時フォルダ>/置き場.json の置き場(テストケースで読む情報を除く)を見出しの並びにして返す
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const norm = (s) => s.normalize('NFC').trim();
// 引用の見出しは番号を省いて書かれることがあるので、頭の章の番号を除いて比べるため
const noNumber = (s) => norm(s).replace(/^\d+(?:[.-]\d+)*[.)]?\s+/, '');

// 見出しを、ファイルの順に {深さ, 名前, 開始, 終わり} で返す。コードの囲みの中の「#」は見出しにしない
export function readHeadings(text) {
  // BOM と Windows の改行を持つファイルでも、行の番号と見出しの字が変わらないようにするため
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  const headings = [];
  let fence = null;
  lines.forEach((line, i) => {
    // コードの囲みは、同じ記号で、開いたときと同じ長さ以上の行だけで閉じるので、記号の並びを取り出すため
    const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (mark) {
      if (!fence) fence = mark;
      else if (mark[0] === fence[0] && mark.length >= fence.length) fence = null;
      return;
    }
    // 見出しの後ろに # を付ける書き方でも、名前だけを取り出すため
    const m = fence ? null : line.match(/^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/);
    if (m) headings.push({ 深さ: m[1].length, 名前: norm(m[2]), 開始: i + 1 });
  });
  headings.forEach((h, i) => {
    const next = headings.slice(i + 1).find((n) => n.深さ <= h.深さ);
    h.終わり = next ? next.開始 - 1 : lines.length;
  });
  return { headings, lineCount: lines.length };
}

const rangeText = (a, b) => (a === b ? `${a}` : `${a}-${b}`);
const bounds = (r) => { const [a, b] = r.split('-').map(Number); return [a, b ?? a]; };

const RULES = path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり/まとめ.sql/置き場の外れ.sql');
// 置き場の外れは、決まり/まとめ.sql/置き場の外れ.sql が決める。{外れ: 文の並び, 止まり: {終了, 文} か null} を返す。
// NUL と片方だけのサロゲートは SQL を通すと字が変わるため、どの事実にもない私用領域の字に替えて渡し、戻った字を元に戻す
function judgePlaces(facts) {
  const all = facts.map((f) => f.ファイル + f.見出し).join('');
  const { 替える: send, 戻す } = 字を替える(all);
  const sent = facts.map((f) => ({ ...f, ファイル: send(f.ファイル), 見出し: send(f.見出し) }));
  const got = judgeSync({ rules: RULES, inputs: { 置き場: { 中身: sent } } }).出す物;
  return 戻す(got);
}

// 置き場 1 件の、外れを決めるための事実と、見出しの並び(合う見出しが無いときは空)を返す。見出しの指定が無いときは、深さ 1 と 2 の見出しの全部(見出しが無ければファイルの全部)。
// 置き場が行の範囲を持ち、同じ名前の見出しのうちその範囲のものがあるときは、その見出しだけにする(2 回引いても同じ結果にするため)
function readPlace(place, root) {
  const file = path.resolve(root, place.ファイル);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return { 事実: { ファイル: place.ファイル, 見出し: '', 読めたか: false, 名前が合う見出しの数: 0, 番号を省いて合う数: 0 }, headings: [] }; }
  const { headings, lineCount } = readHeadings(text);
  const wanted = norm(place.見出し ?? '');
  const byName = headings.filter((h) => h.名前 === wanted);
  const byNoNumber = headings.filter((h) => noNumber(h.名前) === noNumber(wanted));
  const 事実 = { ファイル: place.ファイル, 見出し: wanted, 読めたか: true, 名前が合う見出しの数: byName.length, 番号を省いて合う数: byNoNumber.length };
  let hits;
  if (!wanted) hits = headings.filter((h) => h.深さ <= 2);
  else {
    hits = byName.length ? byName : byNoNumber;
    const same = hits.filter((h) => rangeText(h.開始, h.終わり) === place.行の範囲);
    if (same.length) hits = same;
  }
  const found = hits.length || wanted
    ? hits.map((h) => ({ 見出し: h.名前, 開始: h.開始, 終わり: h.終わり }))
    : [{ 見出し: '', 開始: 1, 終わり: Math.max(lineCount, 1) }];
  return { 事実, headings: found.map((h) => ({ ファイル: place.ファイル, 見出し: h.見出し, 行の範囲: rangeText(h.開始, h.終わり) })) };
}

// 置き場 1 件を見出しの並びにする。外れのときは { errors }、ほかは { headings } を返す
export function resolvePlace(place, root) {
  const { 事実, headings } = readPlace(place, root);
  const errors = judgePlaces([事実]).外れ;
  return errors.length ? { errors } : { headings };
}

// 置き場の並びを見出しの並びにする。同じ見出しは 1 件にまとめ、情報を足す。同じ種類の同じファイルで、ほかの見出しの範囲に含まれる見出しは、
// 外側の見出しにまとめる(同じ行を 2 回読まないため)。外れは全件を返す
function gatherHeadings(places, root) {
  const out = new Map();
  const facts = [];
  for (const place of places) {
    const r = readPlace(place, root);
    facts.push(r.事実);
    for (const h of r.headings) {
      const key = JSON.stringify([place.種類, h.ファイル, h.行の範囲]);
      if (!out.has(key)) out.set(key, { 情報: [], 種類: place.種類, ...h });
      const info = out.get(key).情報;
      for (const name of [place.情報].flat()) if (name && !info.includes(name)) info.push(name);
    }
  }
  const all = [...out.values()];
  const outer = (h) => {
    const [a, b] = bounds(h.行の範囲);
    return all.find((o) => o !== h && o.種類 === h.種類 && o.ファイル === h.ファイル && bounds(o.行の範囲)[0] <= a && b <= bounds(o.行の範囲)[1]);
  };
  const headings = [];
  for (const h of all) {
    let top = h;
    for (let up = outer(top); up; up = outer(top)) top = up;
    if (top === h) { headings.push(h); continue; }
    for (const name of h.情報) if (!top.情報.includes(name)) top.情報.push(name);
  }
  const { 外れ, 止まり } = judgePlaces(facts);
  return { headings, errors: 外れ, 止まり };
}

export function placesToHeadings(places, root) {
  const { headings, errors } = gatherHeadings(places, root);
  return { headings, errors };
}

// 決まり/まとめ.sql/split-bundles.sql の事実。置き場.json を読めないときは、理由だけを返す
export default (値) => {
  // 行の表の決まりには、記録の先の道だけを渡す(束の一覧、行の表、資料は、決まりが読む)
  if (値.部分 !== undefined) return 値.一時 ? { 記録の先: process.env.SKILL_ROW_CHECK_LOG || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.tools', '行の表の確かめの記録.jsonl') } : {};
  if (!値.一時 || !値.作業) return {};
  let places;
  try {
    const got = JSON.parse(fs.readFileSync(path.join(値.一時, '置き場.json'), 'utf8'));
    places = got['確定した置き場'].filter((p) => !got['テストケースで読む情報']?.includes(p['情報']));
  } catch (e) { return { 読めない: String(e.code || e.message) }; }
  return { 見出しの結果: placesToHeadings(places, 値.作業) };
};

function main(args) {
  const usage = () => { console.error(止まる文('引数が <シナリオの JSON のパス> <作業フォルダ> [--kind 業務の資料|詳細設計] の形でない', '引数をこの形にそろえて、もう一度実行する')); return 2; };
  const [json, root, flag, kind, ...rest] = args;
  if (!json || !root || rest.length || (flag && (flag !== '--kind' || !['業務の資料', '詳細設計'].includes(kind)))) return usage();
  let places;
  try { places = JSON.parse(fs.readFileSync(json, 'utf8'))['確定した置き場']; } catch { places = null; }
  // 欄の値が並びでないときに止めるかは、まとめ.sql/置き場の読み.sql が決める
  const type = places === null ? 'null' : Array.isArray(places) ? 'array' : typeof places;
  const [bad] = judgeSync({ rules: path.join(path.dirname(RULES), '置き場の読み.sql'), inputs: { 読み: { 中身: { 道: json, 型: type } } } }).問題;
  if (bad) {
    console.error(止まる文(bad.理由, bad.直し方));
    return bad.終了;
  }
  const { headings, 止まり } = gatherHeadings(flag ? places.filter((p) => p.種類 === kind) : places, root);
  if (止まり) {
    console.error(止まり.文);
    return 止まり.終了;
  }
  console.log(JSON.stringify(headings, null, 2));
  return 0;
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) process.exit(main(process.argv.slice(2)));
