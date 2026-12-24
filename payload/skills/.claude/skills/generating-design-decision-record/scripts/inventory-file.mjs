#!/usr/bin/env node
// 目的: 画面の見た目の現状調査結果.json を読み書きする部品。書くときは、引用の文を最上位の配列「引用の一覧」に 1 回だけ置き、出現、CSS の変数、外の読み込み、保留、利用者の根拠からは、引用の id で指す。読むときは、古い形を見分け、形のファイルで確かめてから、引用の文を元の場所に戻したオブジェクトを返す。reporting-repository-design-inventory、generating-design-decision-record、generating-design-md-and-system-html、reporting-measured-screen-appearance が、1 字も違わない写しで持つ
// 引数: なし(部品。実行しない)
// 読むもの: 引数で渡した 画面の見た目の現状調査結果.json、references/ の 画面の見た目の現状調査結果.schema.json と 画面の見た目の現状調査結果.つながり.json、つながりの確かめでは、引用の一覧が挙げるプロジェクトのファイル
// 書くもの: 引数で渡した 画面の見た目の現状調査結果.json(関数 writeInventory。書いた直後に形のファイルで確かめる)
// 終了コード: なし(読めないとき、古い形のとき、形に合わないときは、InventoryError を投げる)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as runLinks } from './check-links.mjs';
import { run as runShape } from './check-shape.mjs';
import { numberQuotes } from './content-id.mjs';

const REF = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
export const INVENTORY_NAME = '画面の見た目の現状調査結果.json';
export const INVENTORY_SCHEMA = path.join(REF, '画面の見た目の現状調査結果.schema.json');
export const INVENTORY_LINKS = path.join(REF, '画面の見た目の現状調査結果.つながり.json');
export const QUOTES_KEY = '引用の一覧';
export const REMAKE = 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直す。画面で測った値も使うときは、続けて reporting-measured-screen-appearance を流す。そのあとに、もう一度依頼する。';

// kind は、読めない(read)、古い形(old)、形に合わない(shape)のどれか。lines は、外れの全件。
export class InventoryError extends Error {
  constructor(kind, reason, next, lines = [reason]) { super(reason); this.kind = kind; this.reason = reason; this.next = next; this.lines = lines; }
}

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
// 前の版の形が持たない欄の名前の一覧。今の形は、空の配列になる。
function missingFields(data) {
  if (!isObject(data)) return [];
  const listOf = (x) => (Array.isArray(x) ? x : []);
  const noNumber = (list) => list.some((x) => isObject(x) && !('id' in x && '内容の番号' in x));
  return [
    ...(QUOTES_KEY in data ? [] : [`欄「${QUOTES_KEY}」`]),
    ...(noNumber(listOf(data.調べた範囲?.ファイル)) ? ['「調べた範囲」の「ファイル」の項目の欄「id」か「内容の番号」'] : []),
    ...(noNumber(listOf(data.画面の測定?.画面に出た部品).flatMap((u) => listOf(u?.見た目の種類))) ? ['「画面に出た部品」の「見た目の種類」の項目の欄「id」か「内容の番号」'] : []),
  ];
}
// 引用の一覧か、項目の番号を持たない、前の版の形かどうか。
export const isOldForm = (data) => missingFields(data).length > 0;

// Windows でもパスの区切りを「/」にそろえるため、OS の区切りを置き換える。
const slash = (p) => p.split(path.sep).join('/');

// ファイルが古い形なら { reason, next } を、そうでなければ null を返す。読めないファイルも null を返す(形の確かめが、読めない理由を出す)。
export function oldFormStop(file) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  const missing = missingFields(data);
  if (missing.length === 0) return null;
  return { reason: `${slash(file)} は、古い形の画面の見た目の現状調査結果である(${missing.join('と、')}がない)。`, next: REMAKE };
}

// ファイル、行、引用を持つ場所のすべてに fn を当てた写しを返す。引用の一覧の並びを決めるので、補った版だけが持つ画面の測定を、最後に回る。
function mapPlaces(inv, fn) {
  const out = { ...inv };
  out.値 = Object.fromEntries(Object.entries(inv.値).map(([k, list]) => [k, list.map((e) => ({ ...e, 出現: e.出現.map(fn) }))]));
  out.CSS変数 = inv.CSS変数.map(fn);
  out.部品 = inv.部品.map((p) => ({ ...p, 出現: p.出現.map(fn) }));
  out.外部 = { ...inv.外部, 読み込み: inv.外部.読み込み.map(fn) };
  out.保留 = inv.保留.map((h) => fn(h, true));
  if (inv.画面の測定) out.画面の測定 = { ...inv.画面の測定, 測った画面: inv.画面の測定.測った画面.map((s) => ({ ...s, 利用者: { ...s.利用者, 根拠: s.利用者.根拠 && fn(s.利用者.根拠) } })) };
  return out;
}

// 引用の文を引用の一覧に移した、ファイルに書く形を返す。複数の行にわたる引用は、1 行を 1 件にし、空の行は入れない。保留は、引用がない項目もファイルと行を示すので、ファイルと行を残す(読めないファイルの保留は、行が 0 で、引用の番号が空の配列)。
export function packInventory(inv) {
  const quotes = [];
  const indexOf = new Map();
  const add = (ファイル, 行, 引用) => {
    const key = JSON.stringify([ファイル, 行, 引用]);
    if (!indexOf.has(key)) { indexOf.set(key, quotes.length); quotes.push({ ファイル, 行, 引用 }); }
    return `Q${String(indexOf.get(key) + 1).padStart(3, '0')}`;
  };
  const { [QUOTES_KEY]: _old, ...body } = inv;
  const out = mapPlaces(body, (o, keepPlace) => {
    const { ファイル, 行, 引用, ...rest } = o;
    // 引用が 2 行以上のときは、つながりの確かめが 1 行ずつ見られるように、行ごとの引用に分ける。
    // 字下げの有無だけが違う引用を同じ 1 件にするため、行の前後の空白を除く。
    const ids = String(引用).split(/\r?\n/).flatMap((text, i) => (text.trim() === '' ? [] : [add(ファイル, 行 + i, text.trim())]));
    return keepPlace === true ? { ...rest, ファイル, 行, 引用の番号: ids } : { ...rest, 引用の番号: ids };
  });
  out[QUOTES_KEY] = numberQuotes(quotes);
  return out;
}

// 引用の番号が、引用の一覧のどの id にもないか、同じファイルの続いた行を指さない場所の一覧。
export function referenceProblems(data) {
  const byId = new Map(data[QUOTES_KEY].map((q) => [q.id, q]));
  const out = [];
  const used = new Set();
  mapPlaces(data, (o, keepPlace) => {
    const list = o.引用の番号.map((id) => { used.add(id); return byId.get(id); });
    const at = `引用の番号 ${o.引用の番号.join('、')}`;
    if (list.some((q) => q === undefined)) out.push(`${at} が、${QUOTES_KEY}の id にない`);
    else if (list.some((q, i) => i > 0 && (q.ファイル !== list[0].ファイル || q.行 <= list[i - 1].行))) out.push(`${at} が、同じファイルの行の順に並ばない`);
    else if (keepPlace === true && list.length > 0 && (list[0].ファイル !== o.ファイル || list[0].行 !== o.行)) out.push(`${at} のファイルと行が、保留 ${o.何が} のファイルと行と違う`);
    return o;
  });
  for (const id of byId.keys()) if (!used.has(id)) out.push(`${QUOTES_KEY}の ${id} を、どの項目も指さない`);
  if (byId.size !== data[QUOTES_KEY].length) out.push(`${QUOTES_KEY}の id が重なる`);
  return out;
}

// ファイルの形から、引用の文を元の場所に戻した形を返す。
export function expandInventory(data) {
  const byId = new Map(data[QUOTES_KEY].map((q) => [q.id, q]));
  const { [QUOTES_KEY]: _list, ...body } = data;
  return mapPlaces(body, (o) => {
    const { 引用の番号: ids, ...rest } = o;
    const list = ids.map((id) => byId.get(id));
    if (list.length === 0) return { ...rest, 引用: '' };
    const lines = [];
    for (const q of list) {
      while (lines.length < q.行 - list[0].行) lines.push('');
      lines.push(q.引用);
    }
    return { ...rest, ファイル: list[0].ファイル, 行: list[0].行, 引用: lines.join('\n') };
  });
}

// 古い形か、形のファイルか、引用の番号に外れるときは、InventoryError を投げる。通るときは、引用の文を元の場所に戻した形を返す。
export function readInventory(file) {
  const old = oldFormStop(file);
  if (old) throw new InventoryError('old', old.reason, old.next);
  const shape = runShape(INVENTORY_SCHEMA, file);
  if (shape.code === 2) throw new InventoryError('read', `${slash(file)} を確かめられない(${shape.lines.slice(0, 3).join('、')})。`, REMAKE, shape.lines);
  if (shape.code !== 0) throw new InventoryError('shape', `${slash(file)} が形のファイルに合わない(${shape.lines.slice(0, 3).join('、')})。`, REMAKE, shape.lines);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bad = referenceProblems(data);
  if (bad.length > 0) throw new InventoryError('shape', `${slash(file)} の引用の番号が、引用の一覧と合わない(${bad.slice(0, 3).join('、')})。`, REMAKE, bad);
  return expandInventory(data);
}

// 引用の文を元の場所に持つ inv を、ファイルの形にして書き、書いた直後に形のファイルで確かめる。外れたときは InventoryError を投げる。
export function writeInventory(file, inv) {
  fs.writeFileSync(file, `${JSON.stringify(packInventory(inv), null, 2)}\n`);
  const shape = runShape(INVENTORY_SCHEMA, file);
  if (shape.code !== 0) throw new InventoryError(shape.code === 2 ? 'read' : 'shape', `書いた ${slash(file)} が形のファイルに合わない(${shape.lines.slice(0, 3).join('、')})。`, shape.code === 2 ? '前提ツール Ajv があるかを確かめてから、もう一度実行する。' : '外れの行が挙げる欄の値を、その値の元の JSON で直してから、もう一度実行する。');
}

// UTF-8 でないファイルは、調べるスキルと同じく Shift_JIS として読む。
const decode = (buf) => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('shift_jis').decode(buf); }
};

// 引用の一覧の引用が、プロジェクトのそのファイルのその行にあるかを、つながりの一覧で確かめる。{ code, lines } を返す。
export function inventoryLinks(file, project) {
  const r = runLinks(INVENTORY_LINKS, file, project);
  if (r.code !== 1) return r;
  // 共通の確かめは UTF-8 だけを読むので、引用がないとした行を、Shift_JIS でも読んで見直す。
  const list = JSON.parse(fs.readFileSync(file, 'utf8'))[QUOTES_KEY];
  const texts = new Map();
  const lines = r.lines.filter((l) => {
    // 共通の確かめが出す外れの行のうち、「/引用の一覧/<何番目か>/引用: 」で始まる行だけを見直す。
    const m = /^\/引用の一覧\/(\d+)\/引用: /.exec(l);
    if (!m) return true;
    const q = list[Number(m[1])];
    // 行の終わりに \r を残さないために、\r\n と \n の両方で分ける。
    if (!texts.has(q.ファイル)) texts.set(q.ファイル, decode(fs.readFileSync(path.resolve(project, q.ファイル))).split(/\r?\n/));
    return !(texts.get(q.ファイル)[q.行 - 1] ?? '').includes(q.引用);
  });
  return { code: lines.length ? 1 : 0, lines };
}
