#!/usr/bin/env node
// 目的: 補った版の画面の見た目の現状調査結果.json が、形のファイルとつながりの一覧に合い(共通の確かめ)、元の結果から変わっていないところと、値の回数と出どころ、内容の番号と id、判定と見つかった値、測った画面と測れなかった画面と写真が合うことと、元の結果の JSON と HTML が書き換わっていないことを確かめる
// 引数: "<結果のフォルダ>" "<元の結果のフォルダ>" "<一時フォルダのパス>" "<アプリのリポジトリ>" "<画面のパス>"...
// 読むもの: <結果のフォルダ>/画面の見た目の現状調査結果.json と 画面の写真/、引用の一覧が挙げる <アプリのリポジトリ> のファイル、<元の結果のフォルダ> の JSON と HTML、<一時フォルダのパス>/元の結果の指紋.json、references/ の 画面の見た目の現状調査結果.schema.json と 画面の見た目の現状調査結果.つながり.json(inventory-file.mjs 経由)、元の結果の指紋.schema.json(temp-json.mjs 経由)、assets/値の使いみちの表.json と references/値の使いみちの表.schema.json(usage-table.mjs 経由)
// 書くもの: なし(外れを 1 件 1 行で標準エラーに出す)
// 終了コード: 0 はすべて合う。1 は外れ。2 は呼び出しの誤りか、読めない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { numberMeasure, valueId } from './content-id.mjs';
import { INVENTORY_NAME, InventoryError, inventoryLinks, QUOTES_KEY, readInventory } from './inventory-file.mjs';
import { readTemp, TempError } from './temp-json.mjs';
import { FINDINGS_KEY } from './usage-table.mjs';

const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
// 補った版が、元の結果から変えない欄
const KEPT = ['調べた範囲', 'CSS変数', '部品', 'クラス', '組', '外部', '文書の候補', '保留', '部品のまとまり'];

// 外れの一覧を返す(形とつながりと指紋は含まない)
export function problems(next, original, dir, screens) {
  const out = [];
  const m = next.画面の測定;
  if (!m) return ['欄「画面の測定」がない。直し方: build-augmented.mjs を実行し直す'];
  for (const k of KEPT) if (JSON.stringify(next[k]) !== JSON.stringify(original[k])) out.push(`/${k} が元の結果と違う。直し方: 元の結果の値のまま写す`);
  const ids = new Set();
  for (const [kind, list] of Object.entries(next.値)) {
    const origIds = new Map((original.値[kind] ?? []).map((e) => [e.id, e]));
    const seen = new Set();
    for (const [i, e] of list.entries()) {
      const where = `/値/${kind}/${i}(${e.id})`;
      const measured = e.画面で測った ?? [];
      const total = measured.reduce((n, x) => n + x.当たった要素の数, 0);
      if (e.回数 !== e.出現.length + total) out.push(`${where} の回数 ${e.回数} が、出現の件数 ${e.出現.length} と画面で測った要素の数 ${total} の和と違う`);
      const from = e.出どころ ?? ['ファイル'];
      if (from.includes('ファイル') !== (e.出現.length > 0)) out.push(`${where} の出どころの「ファイル」と出現の有無が合わない`);
      if (from.includes('画面で測った') !== (measured.length > 0)) out.push(`${where} の出どころの「画面で測った」と画面で測った欄の有無が合わない`);
      if (e.内容の番号 !== valueId(kind, e.値)) out.push(`${where} の内容の番号が、分類と値から作った番号と違う`);
      if (ids.has(e.id)) out.push(`${where} の id が重なる`);
      ids.add(e.id);
      if (seen.has(e.内容の番号)) out.push(`${where} の内容の番号が同じ分類の中で重なる`);
      seen.add(e.内容の番号);
      const o = origIds.get(e.id);
      if (o && (o.値 !== e.値 || o.内容の番号 !== e.内容の番号 || JSON.stringify(o.出現) !== JSON.stringify(e.出現))) out.push(`${where} の元の値(値、内容の番号、出現)が書き換わっている`);
    }
    for (const o of original.値[kind] ?? []) if (!list.some((e) => e.id === o.id)) out.push(`/値/${kind} から、元の値 ${o.id} が消えた`);
  }
  const origFind = new Map(original[FINDINGS_KEY].map((f) => [f.値の使いみち.トークンの名前, f]));
  for (const f of next[FINDINGS_KEY]) {
    const o = origFind.get(f.値の使いみち.トークンの名前);
    const where = `/${FINDINGS_KEY}/${f.値の使いみち.トークンの名前}`;
    if (!o) { out.push(`${where} が元の結果にない`); continue; }
    const measuredJudge = f.判定.startsWith('画面で測った');
    if (measuredJudge && o.判定 !== '案件の中で決まっていない') out.push(`${where} の判定が「${f.判定}」だが、元の判定は「${o.判定}」である。直し方: 元が「案件の中で決まっていない」の使いみちだけを変える`);
    if (measuredJudge && !f.見つかった値.some((v) => (v.画面で測った ?? []).length > 0)) out.push(`${where} の判定が「${f.判定}」だが、画面で測った見つかった値がない`);
    if (!measuredJudge && f.判定 !== o.判定) out.push(`${where} の判定が元の結果と違う`);
  }
  if (next[FINDINGS_KEY].length !== original[FINDINGS_KEY].length) out.push(`/${FINDINGS_KEY} の件数が元の結果と違う`);
  if (JSON.stringify(numberMeasure(m)) !== JSON.stringify(m)) out.push('/画面の測定 の id か内容の番号が、中身から作った番号と違う。直し方: build-augmented.mjs を実行し直す');
  const paths = [...m.測った画面.map((s) => s.画面のパス), ...m.測れなかった画面.map((s) => s.画面のパス)];
  for (const sc of screens) {
    const n = paths.filter((p) => p === sc).length;
    if (n !== 1) out.push(`画面 ${sc} が、測った画面と測れなかった画面に合わせて ${n} 回ある(1 回であるはず)`);
  }
  for (const s of m.測った画面) {
    if (!fs.existsSync(path.join(dir, s.写真))) out.push(`${s.画面のパス} の写真 ${s.写真} がない`);
    if (s.測った要素の数 < 1) out.push(`${s.画面のパス} の測った要素の数が 0 である`);
  }
  return out;
}

// 補った版の引用の一覧が、元の結果の引用の一覧を、同じ順のまま先頭に持つかを確かめる。
export function quoteProblems(nextFile, originalFile) {
  const list = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))[QUOTES_KEY];
  const before = list(originalFile);
  return JSON.stringify(list(nextFile).slice(0, before.length)) === JSON.stringify(before) ? [] : [`/${QUOTES_KEY} の先頭が、元の結果の引用の一覧と違う。直し方: build-augmented.mjs を実行し直す`];
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const [dir, orig, temp, project, ...screens] = argv;
  if (!dir || !orig || !temp || !project) return stop(2, 'check-augmented.mjs の引数が足りない。', 'node "<SKILL.md があるフォルダ>/scripts/check-augmented.mjs" "<結果のフォルダ>" "<元の結果のフォルダ>" "<一時フォルダのパス>" "<アプリのリポジトリ>" "<画面のパス>"... の形で、もう一度実行する。');
  const out = [];
  const nextFile = path.join(dir, INVENTORY_NAME);
  const originalFile = path.join(orig, INVENTORY_NAME);
  try {
    const original = readInventory(originalFile);
    const next = readInventory(nextFile);
    out.push(...inventoryLinks(nextFile, project).lines, ...quoteProblems(nextFile, originalFile), ...problems(next, original, dir, screens));
  } catch (e) {
    if (!(e instanceof InventoryError)) throw e;
    if (e.kind === 'read') return stop(2, e.reason, e.next);
    out.push(e.reason, ...e.lines);
  }
  try {
    const fp = readTemp('元の結果の指紋', path.join(temp, '元の結果の指紋.json'));
    if (sha(path.join(orig, INVENTORY_NAME)) !== fp.json) out.push('元の結果の JSON が書き換わっている。直し方: 元の結果のフォルダには書かない');
    const h = path.join(orig, '画面の見た目の現状調査結果.html');
    if (fp.html !== null && (!fs.existsSync(h) || sha(h) !== fp.html)) out.push('元の結果の HTML が書き換わっている。直し方: 元の結果のフォルダには書かない');
  } catch (e) {
    if (e instanceof TempError) return stop(2, e.reason, e.next);
    return stop(2, `元の結果のフォルダ ${orig} を読めない(${String(e.message).split('\n')[0]})。`, '元の結果のフォルダに 画面の見た目の現状調査結果.json があるかを確かめてから、もう一度依頼する。');
  }
  if (path.resolve(dir) === path.resolve(orig)) out.push('結果のフォルダが元の結果のフォルダと同じである。直し方: 新しい日時のフォルダに書く');
  for (const l of out) process.stderr.write(`${l}\n`);
  return out.length ? stop(1, `補った版が確かめに外れた(${out.length} 件。上の行)。`, '上の行が挙げる欄を確かめてから、もう一度依頼する。補った版は、新しい日時のフォルダに作り直される。') : 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
