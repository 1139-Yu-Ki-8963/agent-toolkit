#!/usr/bin/env node
// 目的: 画面の見た目の現状調査結果.json を読み書きする部品。書くときは、引用の文を最上位の配列「引用の一覧」に 1 回だけ置き、出現、CSS の変数、外の読み込み、保留、利用者の根拠からは、引用の id で指す。読むときは、古い形を見分け、形のファイルで確かめてから、引用の文を元の場所に戻したオブジェクトを返す。reporting-repository-design-inventory、generating-design-decision-record、generating-design-md-and-system-html、reporting-measured-screen-appearance が、1 字も違わない写しで持つ
// 引数: なし(部品。実行しない)
// 読むもの: 引数で渡した 画面の見た目の現状調査結果.json、references/ の 画面の見た目の現状調査結果.schema.json と 画面の見た目の現状調査結果.つながり.json、つながりの確かめでは、引用の一覧が挙げるプロジェクトのファイル
// 書くもの: 引数で渡した 画面の見た目の現状調査結果.json(関数 writeInventory。書いた直後に形のファイルで確かめる)
// 終了コード: なし(読めないとき、古い形のとき、形に合わないときは、InventoryError を投げる)
import スキル from './スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runLinks, 字を替える } from './shared/確かめる.mjs';
import { runShape } from './shared/確かめる.mjs';
import { numberQuotes } from './content-id.mjs';
import { judgeSync } from './shared/確かめる.mjs';

const REF = path.join(スキル.dir(), 'references');
export const INVENTORY_NAME = '画面の見た目の現状調査結果.json';
export const INVENTORY_SCHEMA = スキル.part(path.join(REF, '画面の見た目の現状調査結果.schema.json'));
export const INVENTORY_LINKS = スキル.part(path.join(REF, '画面の見た目の現状調査結果.つながり.json'));
export const QUOTES_KEY = '引用の一覧';
export const REMAKE = 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直す。画面で測った値も使うときは、続けて reporting-measured-screen-appearance を流す。そのあとに、もう一度依頼する。';

// kind は、読めない(read)、古い形(old)、形に合わない(shape)のどれか。終了 は、呼んだスクリプトの終了コード。lines は、外れの全件。
export class InventoryError extends Error {
  constructor({ kind, reason, next, 終了 }, lines = [reason]) { super(reason); this.kind = kind; this.reason = reason; this.next = next; this.終了 = 終了; this.lines = lines; }
}

// 外れの計算と合否は 共通/scripts/決まり/まとめ.sql/調査結果の引用の確かめ.sql が持つ
const ask = (inputs) => judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/調査結果の引用の確かめ.sql', import.meta.url)), inputs }).出す物;
// 前の版の形が持たない欄の名前の一覧。今の形は、空の配列になる。
const missingFields = (data) => ask({ データ: { 中身: data } }).欄;
// 引用の一覧か、項目の番号を持たない、前の版の形かどうか。
export const isOldForm = (data) => missingFields(data).length > 0;

// 読み書きで止めるかと、止める理由、種類、次にすることは、決まり 共通/scripts/決まり/まとめ.sql/調査結果の読み書きの止まり.sql が決める。止めないときは undefined を返す。NUL と片方だけのサロゲートは、SQL を通すと欠けるので、私用領域の字に替えて渡し、戻す
function stopOf(材料) {
  const { 替える, 戻す: restore } = 字を替える(材料);
  const sent = 替える(材料);
  const [p] = judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/調査結果の読み書きの止まり.sql', import.meta.url)), inputs: { 材料: { 中身: sent } } }).問題;
  if (!p) return undefined;
  return { kind: p.場所, reason: restore(p.理由), next: restore(p.直し方), 終了: p.終了 };
}

// Windows でもパスの区切りを「/」にそろえるため、OS の区切りを置き換える。
const slash = (p) => p.split(path.sep).join('/');

// ファイルが古い形なら { reason, next } を、そうでなければ null を返す。読めないファイルも null を返す(形の確かめが、読めない理由を出す)。
export function oldFormStop(file) {
  const stop = oldStop(file);
  return stop ? { reason: stop.reason, next: stop.next } : null;
}

// oldFormStop の中身。呼び元 は、終了コードを SQL が決めるための事実
function oldStop(file, 呼び元) {
  let data;
  // 読めたかを事実として渡し、止めるかは SQL が決める
  let 読めた = true;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { 読めた = false; }
  return stopOf({ 段: '古い形', 道: 読めた ? slash(file) : '', 作り直し: REMAKE, 読めた, 呼び元, 行: 読めた ? missingFields(data) : [] });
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
export const referenceProblems = (data) => ask({ データ: { 中身: data }, 引用も: { 値: '1' } }).外れ;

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
export function readInventory(file, 呼び元) {
  const old = oldStop(file, 呼び元);
  if (old) throw new InventoryError(old);
  const shape = runShape(INVENTORY_SCHEMA, file);
  const unfit = stopOf({ 段: '形', 道: slash(file), 作り直し: REMAKE, 呼び元, コード: shape.code, 行: shape.lines.slice(0, 3) });
  if (unfit) throw new InventoryError(unfit, shape.lines);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bad = referenceProblems(data);
  const broken = stopOf({ 段: '引用', 道: slash(file), 作り直し: REMAKE, 呼び元, 行: bad.slice(0, 3) });
  if (broken) throw new InventoryError(broken, bad);
  return expandInventory(data);
}

// 引用の文を元の場所に持つ inv を、ファイルの形にして書き、書いた直後に形のファイルで確かめる。外れたときは InventoryError を投げる。
export function writeInventory(file, inv) {
  fs.writeFileSync(file, `${JSON.stringify(packInventory(inv), null, 2)}\n`);
  const shape = runShape(INVENTORY_SCHEMA, file);
  const stop = stopOf({ 段: '書いた', 道: slash(file), コード: shape.code, 行: shape.lines.slice(0, 3) });
  if (stop) throw new InventoryError(stop);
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
  // 見直す行は SQL が選ぶ。外れの行と同じ並びで、引用の一覧の何番目かか null が返る。ファイル名は、字が変わらないように SQL を通さずに読む。
  const at = ask({ 外れの行: { 中身: r.lines } }).見直す;
  const texts = new Map();
  // SQL の instr が includes と同じに比べるように、字を 1 符号単位ずつ「4 桁の 16 進,」にして渡す(NUL で切れず、片方だけのサロゲートも変わらない)。
  const units = (s) => s.split('').map((c) => `${c.charCodeAt(0).toString(16).padStart(4, '0')},`).join('');
  const found = r.lines.map((l, i) => {
    if (at[i] === null) return {};
    const q = list[at[i]];
    // 行の終わりに \r を残さないために、\r\n と \n の両方で分ける。
    if (!texts.has(q.ファイル)) texts.set(q.ファイル, decode(fs.readFileSync(path.resolve(project, q.ファイル))).split(/\r?\n/));
    // 引用がない欄や文字列でない値も、includes と同じ字にする。
    return { 引用: units(`${q.引用}`), 行の文: units(texts.get(q.ファイル)[q.行 - 1] ?? '') };
  });
  const { 残る: kept, 終了: code } = ask({ 行: { 中身: found } });
  return { code, lines: kept.map((i) => r.lines[i]) };
}
