#!/usr/bin/env node
// 目的: 資料の置き場(ファイルと見出し)を、見出しの単位の行の範囲にする部品。シナリオのスキルとテストケースのスキルが同じ中身で持つ
// 引数: "<シナリオの JSON のパス>" "<作業フォルダ>" [--kind <業務の資料|詳細設計>](import して使うときは引数なし)
// 読むもの: シナリオの JSON の欄「確定した置き場」と、置き場が指すファイル
// 書くもの: なし(標準出力に {情報, 種類, ファイル, 見出し, 行の範囲} の配列の JSON を出す。情報は配列)
// 終了コード: 0 は出せた。1 は、ファイルか見出しが無い置き場がある(標準エラーに全件)。2 は引数の誤りか、シナリオの JSON を読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

// 置き場 1 件を見出しの並びにする。見出しの指定が無いときは、深さ 1 と 2 の見出しの全部(見出しが無ければファイルの全部)。
// 置き場が行の範囲を持ち、同じ名前の見出しのうちその範囲のものがあるときは、その見出しだけにする(2 回引いても同じ結果にするため)
export function resolvePlace(place, root) {
  const file = path.resolve(root, place.ファイル);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return { errors: [`ファイルを読めない: ${place.ファイル}`] }; }
  const { headings, lineCount } = readHeadings(text);
  const wanted = norm(place.見出し ?? '');
  let hits;
  if (!wanted) hits = headings.filter((h) => h.深さ <= 2);
  else {
    hits = headings.filter((h) => h.名前 === wanted);
    if (!hits.length) hits = headings.filter((h) => noNumber(h.名前) === noNumber(wanted));
    if (!hits.length) return { errors: [`見出し「${wanted}」が無い: ${place.ファイル}`] };
    const same = hits.filter((h) => rangeText(h.開始, h.終わり) === place.行の範囲);
    if (same.length) hits = same;
  }
  const found = hits.length
    ? hits.map((h) => ({ 見出し: h.名前, 開始: h.開始, 終わり: h.終わり }))
    : [{ 見出し: '', 開始: 1, 終わり: Math.max(lineCount, 1) }];
  return { headings: found.map((h) => ({ ファイル: place.ファイル, 見出し: h.見出し, 行の範囲: rangeText(h.開始, h.終わり) })) };
}

// 置き場の並びを見出しの並びにする。同じ見出しは 1 件にまとめ、情報を足す。同じ種類の同じファイルで、ほかの見出しの範囲に含まれる見出しは、
// 外側の見出しにまとめる(同じ行を 2 回読まないため)。外れは全件を返す
export function placesToHeadings(places, root) {
  const out = new Map();
  const errors = [];
  for (const place of places) {
    const r = resolvePlace(place, root);
    if (r.errors) { errors.push(...r.errors); continue; }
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
  return { headings, errors: [...new Set(errors)] };
}

function main(args) {
  const usage = () => { console.error('理由: 引数が <シナリオの JSON のパス> <作業フォルダ> [--kind 業務の資料|詳細設計] の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する'); return 2; };
  const [json, root, flag, kind, ...rest] = args;
  if (!json || !root || rest.length || (flag && (flag !== '--kind' || !['業務の資料', '詳細設計'].includes(kind)))) return usage();
  let places;
  try { places = JSON.parse(fs.readFileSync(json, 'utf8'))['確定した置き場']; } catch { places = null; }
  if (!Array.isArray(places)) {
    console.error(`理由: ${json} から欄「確定した置き場」を読めない\nユーザーが次にすること: シナリオを作り直してから、もう一度実行する`);
    return 2;
  }
  const { headings, errors } = placesToHeadings(flag ? places.filter((p) => p.種類 === kind) : places, root);
  if (errors.length) {
    console.error(`理由: 確定した置き場が、今の資料と合わない\n${errors.join('\n')}\nユーザーが次にすること: シナリオを作り直してから、もう一度実行する`);
    return 1;
  }
  console.log(JSON.stringify(headings, null, 2));
  return 0;
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
