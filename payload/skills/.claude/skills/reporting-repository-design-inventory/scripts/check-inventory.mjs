#!/usr/bin/env node
// 目的: step 3-10 で、画面の見た目の現状調査結果.json が、形のファイルとつながりの一覧に合い(共通の確かめのスクリプトで確かめる)、そのほかに、ファイルごとの sha256、値と部品と保留の引用が行にあること、id と内容の番号が重ならず中身と合うこと、回数が出現の件数と合うこと、総数、組とまとまりが部品の id を指すこと、出どころと部品と見た理由の対応が合うかと、値の使いみちごとの見つかり方が計算し直した結果と合うかを確かめる
// 引数: "<プロジェクトのフォルダ>" "<結果のフォルダ>"
// 読むもの: <結果のフォルダ>/画面の見た目の現状調査結果.json、画面の見た目の現状調査結果.json が挙げるファイル、references/画面の見た目の現状調査結果.schema.json とつながり.json
// 書くもの: なし(合わないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は合う。1 は合わない。2 は呼び出しの誤りか、読めない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIES } from './classify-values.mjs';
import { groupId, partId, valueId, VERSION } from './content-id.mjs';
import { run as checkShape } from './check-shape.mjs';
import { run as checkLinks } from './check-links.mjs';
import { buildFindings, FINDINGS_KEY } from './usage-table.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, '..', 'references');
export const INVENTORY_SCHEMA = path.join(REF, '画面の見た目の現状調査結果.schema.json');
export const INVENTORY_LINKS = path.join(REF, '画面の見た目の現状調査結果.つながり.json');

const decode = (buf) => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('shift_jis').decode(buf); }
};

// 形とつながりの一覧では書けない確かめ。形(欄、型、id と内容の番号の書式)は、形のファイルが確かめる。
export function problems(project, inv) {
  const out = [];
  const range = inv.調べた範囲;
  const texts = new Map();
  for (const f of range.ファイル) {
    const full = path.join(project, f.パス);
    if (!fs.existsSync(full)) { out.push(`ファイル ${f.パス} がない`); continue; }
    if (crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex') !== f.sha256) out.push(`ファイル ${f.パス} の sha256 が違う`);
  }
  const listed = new Set(range.ファイル.map((f) => f.パス));
  // 引用は、複数の行にわたってよい(開始タグが 2 行以上のとき)。引用の各行が、行から続く行に含まれる。
  const quoteOk = (o) => {
    if (!listed.has(o.ファイル)) return false;
    if (!texts.has(o.ファイル)) { try { texts.set(o.ファイル, decode(fs.readFileSync(path.join(project, o.ファイル))).split(/\r?\n/)); } catch { return false; } }
    const lines = texts.get(o.ファイル);
    return o.行 >= 1 && String(o.引用).split(/\r?\n/).every((w, i) => (lines[o.行 - 1 + i] ?? '').includes(w));
  };
  const quoted = (o, where) => {
    if (!listed.has(o.ファイル)) out.push(`${where} のファイル ${o.ファイル} が調べた範囲にない`);
    else if (!quoteOk(o)) out.push(`${where} の引用が ${o.ファイル}:${o.行} にない`);
  };
  const seen = new Map();
  const unique = (kind, value, where) => {
    const key = `${kind}\n${value}`;
    if (seen.has(key)) out.push(`${where} の ${kind} ${value} が、${seen.get(key)} と重なる`);
    else seen.set(key, where);
  };
  for (const c of CATEGORIES) {
    for (const e of inv.値[c]) {
      const where = `値の ${c} の ${e.値}`;
      unique('id', e.id, where);
      unique('内容の番号', e.内容の番号, where);
      if (e.内容の番号 !== valueId(c, e.値)) out.push(`${where} の内容の番号が、分類と値から作った番号と違う`);
      if (e.回数 !== e.出現.length) out.push(`${where} の回数が出現の件数と違う`);
      for (const o of e.出現) quoted(o, where);
    }
  }
  const ids = new Set();
  const contentOf = new Map();
  for (const p of inv.部品) {
    const where = `部品 ${p.id}`;
    unique('id', p.id, where);
    unique('内容の番号', p.内容の番号, where);
    ids.add(p.id);
    contentOf.set(p.id, p.内容の番号);
    if (p.内容の番号 !== partId(p)) out.push(`${where} の内容の番号が、タグと種類の属性とクラスから作った番号と違う`);
    if ((p.出どころ === '実行者が見つけ人が認めた') !== (p.部品と見た理由 !== undefined)) out.push(`${where} の部品と見た理由が、出どころと合わない(実行者が見つけ人が認めた部品だけが持つ)`);
    if (p.回数 !== p.出現.length) out.push(`${where} の回数が出現の件数と違う`);
    for (const o of p.出現) quoted(o, where);
  }
  const members = [];
  for (const g of inv.部品のまとまり) {
    const where = `部品のまとまり ${g.id}`;
    unique('id', g.id, where);
    unique('内容の番号', g.内容の番号, where);
    if (g.変種.every((m) => ids.has(m)) && g.内容の番号 !== groupId(g.変種.map((m) => contentOf.get(m)))) out.push(`${where} の内容の番号が、変種の部品の内容の番号から作った番号と違う`);
    members.push(...g.変種);
  }
  if (members.length !== ids.size || members.some((m) => !ids.has(m))) out.push('部品のまとまりの変種が、部品の id と 1 回ずつ対応しない');
  for (const p of inv.組) {
    unique('id', p.id, `組 ${p.id}`);
    if (!p.部品.every((x) => ids.has(x))) out.push(`組 ${p.id} の部品の id がない`);
  }
  for (const h of inv.保留) if (h.行 >= 1) quoted(h, `保留 ${h.何が}`);
  if (range.内容の番号の作り方 !== VERSION) out.push(`内容の番号の作り方が ${VERSION} でない`);
  if (range.部品の総数 !== inv.部品.length) out.push('部品の総数が部品の件数と違う');
  if (range.文書の候補の総数 !== inv.文書の候補.length) out.push('文書の候補の総数が文書の候補の件数と違う');
  if (JSON.stringify(inv[FINDINGS_KEY]) !== JSON.stringify(buildFindings(inv))) out.push(`${FINDINGS_KEY}が、値と部品から値の使いみちの表で計算し直した結果と違う`);
  return out;
}

// 形、つながり、そのほかの確かめの全件を返す。形が外れたときは、形の外れだけを返す。
export function checkAll(project, resultsDir) {
  const file = path.join(resultsDir, '画面の見た目の現状調査結果.json');
  const shape = checkShape(INVENTORY_SCHEMA, file);
  if (shape.code !== 0) return { code: shape.code === 2 ? 2 : 1, lines: shape.lines };
  const inv = JSON.parse(fs.readFileSync(file, 'utf8'));
  const links = checkLinks(INVENTORY_LINKS, file, project);
  if (links.code === 2) return { code: 2, lines: links.lines };
  // 共通の確かめのスクリプトは、引用を 1 行の UTF-8 の文として確かめる。複数の行にわたる引用と Shift_JIS のファイルは、problems と同じ確かめで見直す。
  const own = [];
  const listed = new Set(inv.調べた範囲.ファイル.map((f) => f.パス));
  const lineLists = new Map();
  const keep = links.lines.filter((l) => {
    const m = /^(\/CSS変数|\/外部\/読み込み)\/(\d+)\/引用: .*行に引用がない/.exec(l);
    if (!m) return true;
    const item = (m[1] === '/CSS変数' ? inv.CSS変数 : inv.外部.読み込み)[Number(m[2])];
    if (!listed.has(item.ファイル)) return true;
    if (!lineLists.has(item.ファイル)) lineLists.set(item.ファイル, decode(fs.readFileSync(path.join(project, item.ファイル))).split(/\r?\n/));
    const lines = lineLists.get(item.ファイル);
    return !String(item.引用).split(/\r?\n/).every((w, i) => (lines[item.行 - 1 + i] ?? '').includes(w));
  });
  own.push(...keep, ...problems(project, inv));
  return { code: own.length ? 1 : 0, lines: own };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a)) return stop(2, 'check-inventory.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-inventory.mjs" "<プロジェクトのフォルダ>" "<結果のフォルダ>" の形で、もう一度実行する。');
  try {
    const r = checkAll(path.resolve(argv[0]), argv[1]);
    if (r.code === 2) return stop(2, `画面の見た目の現状調査結果.json を確かめられない(${r.lines.slice(0, 3).join('、')})。`, '結果のフォルダの 画面の見た目の現状調査結果.json と前提ツール Ajv を確かめてから、もう一度依頼する。');
    if (r.code === 1) return stop(1, `画面の見た目の現状調査結果.json が形かプロジェクトの中身と合わない(${r.lines.slice(0, 5).join('、')}${r.lines.length > 5 ? `ほか ${r.lines.length - 5} 件` : ''})。`, '調べている間にファイルを変えていないかを確かめてから、もう一度依頼する。');
    console.log('画面の見た目の現状調査結果.json は形とプロジェクトの中身に合う');
    return 0;
  } catch (e) {
    return stop(2, `check-inventory.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの 画面の見た目の現状調査結果.json を確かめてから、もう一度依頼する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
