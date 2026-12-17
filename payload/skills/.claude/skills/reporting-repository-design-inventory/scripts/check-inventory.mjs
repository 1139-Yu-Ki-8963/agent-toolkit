#!/usr/bin/env node
// 目的: step 3-5 で、画面の見た目の現状調査結果.json の欄の名前、値と部品の id の形、部品の種類の属性と出どころ、回数と出現の件数、総数、ファイルごとの sha256、引用が行にあるかを確かめる
// 引数: "<プロジェクトのフォルダ>" "<結果のフォルダ>"
// 読むもの: <結果のフォルダ>/画面の見た目の現状調査結果.json と、画面の見た目の現状調査結果.json が挙げるファイル
// 書くもの: なし(合わないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は合う。1 は合わない。2 は呼び出しの誤りか、読めない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIES } from './classify-values.mjs';

const KEYS = {
  partOptional: ['仕組みのタグ', '部品と見た理由'],
  top: ['調べた範囲', '値', 'CSS変数', '部品', 'クラス', '組', '外部', '文書の候補', '保留', '部品のまとまり'],
  range: ['プロジェクトのフォルダ', '開始日時', '外したフォルダ', '画面のファイルだけ外したフォルダ', '画面のファイルの数', '部品の総数', '文書の候補の総数', 'ファイル'],
  file: ['パス', 'sha256'],
  value: ['id', '値', '書き方', '回数', '出現'],
  occurrence: ['ファイル', '行', '引用', 'プロパティ', 'セレクタ'],
  part: ['id', 'タグ', '種類の属性', 'クラス', '回数', '出現', '出どころ'],
  partOccurrence: ['ファイル', '行', '引用'],
  klass: ['回数', 'ファイルの数', '定義がある'],
  pair: ['id', '部品', '重なり', '答え', '理由'],
  external: ['読み込み', '定義のないクラス'],
  load: ['種類', '先', 'ファイル', '行', '引用', 'リポジトリの中'],
  hold: ['種類', '何が', 'ファイル', '行', '引用', 'なぜ', '人が渡すもの', '回数'],
  group: ['id', 'タグ', '回数', '変種'],
};

export function problems(project, inv) {
  const out = [];
  // optional の欄は、あってもなくてもよい。
  const keys = (obj, names, where, optional = []) => {
    const have = Object.keys(obj ?? {});
    if (names.some((n) => !have.includes(n)) || have.some((h) => !names.includes(h) && !optional.includes(h))) out.push(`${where} の欄が ${names.join('、')}${optional.length ? `(追加してよい欄: ${optional.join('、')})` : ''} と違う`);
  };
  keys(inv, KEYS.top, '画面の見た目の現状調査結果.json');
  if (out.length) return out;
  const range = inv.調べた範囲;
  keys(range, KEYS.range, '調べた範囲');
  const texts = new Map();
  for (const f of range.ファイル ?? []) {
    keys(f, KEYS.file, `調べた範囲のファイル ${f.パス}`);
    const full = path.join(project, String(f.パス));
    if (!fs.existsSync(full)) { out.push(`ファイル ${f.パス} がない`); continue; }
    const buf = fs.readFileSync(full);
    if (crypto.createHash('sha256').update(buf).digest('hex') !== f.sha256) out.push(`ファイル ${f.パス} の sha256 が違う`);
  }
  const listed = new Set((range.ファイル ?? []).map((f) => f.パス));
  const quoted = (o, where) => {
    if (!listed.has(o.ファイル)) { out.push(`${where} のファイル ${o.ファイル} が調べた範囲にない`); return; }
    if (!texts.has(o.ファイル)) {
      const buf = fs.readFileSync(path.join(project, o.ファイル));
      let t;
      try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('shift_jis').decode(buf); }
      texts.set(o.ファイル, t.split(/\r?\n/));
    }
    const lines = texts.get(o.ファイル);
    const want = String(o.引用).split(/\r?\n/);
    if (!(o.行 >= 1) || !want.every((w, i) => (lines[o.行 - 1 + i] ?? '').includes(w))) out.push(`${where} の引用が ${o.ファイル}:${o.行} にない`);
  };
  keys(inv.値, CATEGORIES, '値');
  const valueIds = new Set();
  for (const c of CATEGORIES) {
    for (const e of inv.値[c] ?? []) {
      keys(e, KEYS.value, `値の ${c} の ${e.値}`);
      if (!/^V\d{3,}$/.test(e.id) || valueIds.has(e.id)) out.push(`値の ${c} の ${e.値} の id ${e.id} の形が違うか重なる`);
      valueIds.add(e.id);
      if (e.回数 !== e.出現?.length) out.push(`値の ${c} の ${e.値} の回数が出現の件数と違う`);
      for (const o of e.出現 ?? []) { keys(o, KEYS.occurrence, `値の ${c} の ${e.値} の出現`); quoted(o, `値の ${c} の ${e.値}`); }
    }
  }
  const ids = new Set();
  for (const p of inv.部品) {
    keys(p, KEYS.part, `部品 ${p.id}`, KEYS.partOptional);
    if (p.種類の属性 !== null && typeof p.種類の属性 !== 'string') out.push(`部品 ${p.id} の種類の属性が、文字列でも null でもない`);
    if (!['スクリプトが集めた', '実行者が見つけ人が認めた'].includes(p.出どころ)) out.push(`部品 ${p.id} の出どころが、2 つの値のどちらでもない`);
    if ((p.出どころ === '実行者が見つけ人が認めた') !== (p.部品と見た理由 !== undefined)) out.push(`部品 ${p.id} の部品と見た理由が、出どころと合わない(実行者が見つけ人が認めた部品だけが持つ)`);
    if (!/^C\d{3,}$/.test(p.id) || ids.has(p.id)) out.push(`部品の id ${p.id} の形が違うか重なる`);
    ids.add(p.id);
    if (p.回数 !== p.出現?.length) out.push(`部品 ${p.id} の回数が出現の件数と違う`);
    for (const o of p.出現 ?? []) { keys(o, KEYS.partOccurrence, `部品 ${p.id} の出現`); quoted(o, `部品 ${p.id}`); }
  }
  const members = [];
  for (const g of inv.部品のまとまり) {
    keys(g, KEYS.group, `部品のまとまり ${g.id}`);
    if (!/^G\d{3,}$/.test(g.id)) out.push(`部品のまとまりの id ${g.id} の形が違う`);
    members.push(...g.変種);
  }
  if (members.length !== ids.size || members.some((m) => !ids.has(m))) out.push('部品のまとまりの変種が、部品の id と 1 回ずつ対応しない');
  for (const [name, c] of Object.entries(inv.クラス)) {
    keys(c, KEYS.klass, `クラス ${name}`);
    if (typeof c.定義がある !== 'boolean') out.push(`クラス ${name} の定義があるが真偽でない`);
  }
  for (const p of inv.組) {
    keys(p, KEYS.pair, `組 ${p.id}`);
    if (!p.部品?.every((x) => ids.has(x))) out.push(`組 ${p.id} の部品の id がない`);
  }
  keys(inv.外部, KEYS.external, '外部');
  for (const l of inv.外部.読み込み ?? []) {
    keys(l, KEYS.load, `外部の読み込み ${l.先}`);
    if (!['stylesheet', 'script', 'import'].includes(l.種類)) out.push(`外部の読み込み ${l.先} の種類が違う`);
  }
  for (const h of inv.保留) keys(h, KEYS.hold, `保留 ${h.何が}`);
  if (range.部品の総数 !== inv.部品.length) out.push('部品の総数が部品の件数と違う');
  if (range.文書の候補の総数 !== inv.文書の候補.length) out.push('文書の候補の総数が文書の候補の件数と違う');
  return out;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a)) return stop(2, 'check-inventory.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-inventory.mjs" "<プロジェクトのフォルダ>" "<結果のフォルダ>" の形で、もう一度実行する。');
  try {
    const inv = JSON.parse(fs.readFileSync(path.join(argv[1], '画面の見た目の現状調査結果.json'), 'utf8'));
    const bad = problems(path.resolve(argv[0]), inv);
    if (bad.length) return stop(1, `画面の見た目の現状調査結果.json が形かプロジェクトの中身と合わない(${bad.slice(0, 5).join('、')}${bad.length > 5 ? `ほか ${bad.length - 5} 件` : ''})。`, '調べている間にファイルを変えていないかを確かめてから、もう一度依頼する。');
    console.log('画面の見た目の現状調査結果.json は形とプロジェクトの中身に合う');
    return 0;
  } catch (e) {
    return stop(2, `check-inventory.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの 画面の見た目の現状調査結果.json を確かめてから、もう一度依頼する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
