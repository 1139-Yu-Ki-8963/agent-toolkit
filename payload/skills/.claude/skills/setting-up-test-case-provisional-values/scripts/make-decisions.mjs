#!/usr/bin/env node
// 目的: 使う人の答え(答えの文か、HTML が保存した JSON)と前の回の決定から、決めた値の一覧を一時フォルダに書く
// 引数: <一時フォルダのパス> <決めた人の名前> <答えのファイルのパス(.json は保存した JSON、それ以外は答えの文。聞く仮がないときは「なし」)> [--日 YYYY-MM-DD]
// 読むもの: <一時フォルダ>/仮ごとの材料の一覧.json、<一時フォルダ>/使える決定の一覧.json、答えのファイル
// 書くもの: <一時フォルダ>/決めた値の一覧.json
// 終了コード: 0 正常、1 一時フォルダの一覧が読めない・書く一覧が形に外れる(Ajv で確かめる)、2 引数の誤り、5 答えが読めない・全仮に答えがない・材料にない番号がある

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { fail, readJson } from './hash-provisional.mjs';

const args = process.argv.slice(2);
let dateOpt = null;
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--日') {
    dateOpt = args[++i];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOpt || '')) fail('--日 の値が YYYY-MM-DD の形でない', '--日 2026-01-31 の形で渡す', 2);
  } else pos.push(args[i]);
}
const [tmp, nameArg, answerPath] = pos;
if (!tmp || nameArg === undefined || !answerPath) {
  fail('引数が足りない', '<一時フォルダ> <決めた人の名前> <答えのファイル> を渡す', 2);
}

function today() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const day = dateOpt || today();

const materialsFile = `${tmp}/仮ごとの材料の一覧.json`;
const materials = existsSync(materialsFile) ? readJson(materialsFile)['材料'] || [] : [];
const carried = readJson(`${tmp}/使える決定の一覧.json`)['使える決定'] || [];
const need = new Set(materials.map((m) => m['仮の番号']));

const NG = (reason) => fail(reason, '答えを書き直してもらい、もう一度実行する(答えの形は、質問の文の末尾の説明のとおり)', 5);

// 前後の空白と全角空白だけ削る(String.prototype.trim は全角空白も削る)
const clean = (s) => s.trim();

const decided = new Map(); // 仮の番号 -> 値
const skipped = new Set();
let who = '';

if (answerPath === 'なし') {
  if (need.size > 0) NG('聞く仮があるのに、答えのファイルが「なし」である');
} else if (answerPath.endsWith('.json')) {
  let a;
  try {
    a = JSON.parse(readFileSync(answerPath, 'utf8'));
  } catch (e) {
    NG(`保存した JSON を読めない: ${answerPath}`);
  }
  if (!a || typeof a !== 'object') NG('保存した JSON がオブジェクトでない');
  for (const d of Array.isArray(a['決めた値']) ? a['決めた値'] : []) {
    if (!Number.isInteger(d['仮の番号']) || typeof d['決めた値'] !== 'string') NG('保存した JSON の決めた値の形が違う');
    const v = clean(d['決めた値']);
    if (v === '') continue;
    decided.set(d['仮の番号'], v);
  }
  for (const n of Array.isArray(a['今は決めない']) ? a['今は決めない'] : []) {
    if (!Number.isInteger(n)) NG('保存した JSON の今は決めないの形が違う');
    skipped.add(n);
  }
  if (typeof a['決めた人'] === 'string') who = clean(a['決めた人']);
} else {
  let text;
  try {
    text = readFileSync(answerPath, 'utf8');
  } catch (e) {
    NG(`答えの文を読めない: ${answerPath}`);
  }
  let all = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw);
    if (line === '') continue;
    if (line === 'すべて今は決めない') { all = true; continue; }
    let m = line.match(/^決めた人\s*[:：]\s*(.*)$/);
    if (m) { who = clean(m[1]); continue; }
    m = line.match(/^(?:仮-)?([0-9]+)\s*[:：]\s*(.*)$/);
    if (!m) continue;
    const n = Number(m[1]);
    const v = clean(m[2]);
    if (v === '') continue;
    if (v === '今は決めない') { skipped.add(n); decided.delete(n); } else { decided.set(n, v); skipped.delete(n); }
  }
  if (all) for (const n of need) if (!decided.has(n)) skipped.add(n);
}

for (const n of [...decided.keys(), ...skipped]) {
  if (!need.has(n)) NG(`答えの仮 ${n} が、聞いた仮にない`);
}
for (const n of need) {
  if (!decided.has(n) && !skipped.has(n)) NG(`仮 ${n} に答えがない`);
}

const person = who !== '' ? who : (clean(nameArg) !== '' ? clean(nameArg) : '名乗りなし');
const values = [];
for (const n of [...decided.keys()].sort((a, b) => a - b)) {
  values.push({ '仮の番号': n, '決めた値': decided.get(n), '決めた人': person, '決めた日': day, '由来': '今回の答え' });
}
for (const c of carried) {
  values.push({
    '仮の番号': c['仮の番号'], '決めた値': c['決めた値'], '決めた人': c['決めた人'], '決めた日': c['決めた日'], '由来': '前の回の決定',
  });
}
values.sort((a, b) => a['仮の番号'] - b['仮の番号']);

const doc = { '版': '1', '決めた値': values, '今は決めない': [...skipped].sort((a, b) => a - b) };
const shapeDir = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'make-decisions-shape-'));
try {
  const checkFile = join(shapeDir, '確かめる一覧.json');
  writeFileSync(checkFile, JSON.stringify(doc));
  const shape = checkShape(fileURLToPath(new URL('../references/決めた値の一覧.schema.json', import.meta.url)), checkFile);
  if (shape.code !== 0) {
    fail(`書く決めた値の一覧が形に外れる(${shape.lines.join(' / ')})`, '答えと使える決定の一覧.json を確かめる');
  }
} finally {
  rmSync(shapeDir, { recursive: true, force: true });
}
writeFileSync(`${tmp}/決めた値の一覧.json`, JSON.stringify(doc, null, 2) + '\n');
process.stdout.write(JSON.stringify({
  '決めた件数': decided.size, '今は決めない件数': skipped.size, '前の回の決定の件数': carried.length,
}) + '\n');
