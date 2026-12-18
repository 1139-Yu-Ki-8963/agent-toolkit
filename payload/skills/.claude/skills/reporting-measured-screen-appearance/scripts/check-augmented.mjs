#!/usr/bin/env node
// 目的: 補った版の画面の見た目の現状調査結果.json が、形のファイルとつながりの一覧に合い(共通の確かめ)、元の結果から変わっていないところと、値の回数と出どころ、内容の番号と id、判定と見つかった値、測った画面と測れなかった画面と写真が合うことと、元の結果の JSON と HTML が書き換わっていないことを確かめる
// 引数: "<結果のフォルダ>" "<元の結果のフォルダ>" "<一時フォルダのパス>" "<アプリのリポジトリ>" "<画面のパス>"...
// 読むもの: <結果のフォルダ>/画面の見た目の現状調査結果.json と 画面の写真/、<元の結果のフォルダ> の JSON と HTML、<一時フォルダのパス>/元の結果の指紋.json
// 書くもの: なし(外れを 1 件 1 行で標準エラーに出す)
// 終了コード: 0 はすべて合う。1 は外れ。2 は呼び出しの誤りか、読めない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkLinks } from './check-links.mjs';
import { run as checkShape } from './check-shape.mjs';
import { valueId } from './content-id.mjs';
import { FINDINGS_KEY } from './usage-table.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REFS = path.join(HERE, '..', 'references');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const JSON_NAME = '画面の見た目の現状調査結果.json';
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

// 一時フォルダの JSON を、形のファイル(references/)で確かめる。外れたときは、外れの行を持つ Error を投げる
function mustFit(schemaName, file) {
  const r = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', `${schemaName}.schema.json`), file);
  if (r.code !== 0) throw new Error(`${path.basename(file)} が形のファイル ${schemaName}.schema.json に合わない(${r.lines.slice(0, 3).join('、')})`);
}

function main(argv) {
  const [dir, orig, temp, project, ...screens] = argv;
  if (!dir || !orig || !temp || !project) { process.stderr.write('引数が足りない。node check-augmented.mjs "<結果のフォルダ>" "<元の結果のフォルダ>" "<一時フォルダのパス>" "<アプリのリポジトリ>" "<画面のパス>"... の形で実行してください。\n'); return 2; }
  const out = [];
  let next;
  let original;
  try { next = JSON.parse(fs.readFileSync(path.join(dir, JSON_NAME), 'utf8')); original = JSON.parse(fs.readFileSync(path.join(orig, JSON_NAME), 'utf8')); } catch (e) { process.stderr.write(`読めない: ${String(e.message).split('\n')[0]}。直し方: 結果のフォルダと元の結果のフォルダのパスを確かめる\n`); return 2; }
  const shape = checkShape(path.join(REFS, '画面の見た目の現状調査結果.schema.json'), path.join(dir, JSON_NAME));
  out.push(...shape.lines);
  const links = checkLinks(path.join(REFS, '画面の見た目の現状調査結果.つながり.json'), path.join(dir, JSON_NAME), project);
  out.push(...(links.lines ?? []));
  out.push(...problems(next, original, dir, screens));
  try {
    mustFit('元の結果の指紋', path.join(temp, '元の結果の指紋.json'));
    const fp = JSON.parse(fs.readFileSync(path.join(temp, '元の結果の指紋.json'), 'utf8'));
    if (sha(path.join(orig, JSON_NAME)) !== fp.json) out.push('元の結果の JSON が書き換わっている。直し方: 元の結果のフォルダには書かない');
    const h = path.join(orig, '画面の見た目の現状調査結果.html');
    if (fp.html !== null && (!fs.existsSync(h) || sha(h) !== fp.html)) out.push('元の結果の HTML が書き換わっている。直し方: 元の結果のフォルダには書かない');
  } catch (e) { process.stderr.write(`読めない: 元の結果の指紋.json(${String(e.message).split('\n')[0]})。直し方: step 3-1 を行い直す\n`); return 2; }
  if (path.resolve(dir) === path.resolve(orig)) out.push('結果のフォルダが元の結果のフォルダと同じである。直し方: 新しい日時のフォルダに書く');
  for (const l of out) process.stderr.write(`${l}\n`);
  if (out.length) process.stderr.write('理由: 補った版が確かめに外れた(上の行)。\nユーザーが次にすること: 上の行の直し方に沿って、step 5-1 を行い直す。\n');
  return out.length ? 1 : 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
