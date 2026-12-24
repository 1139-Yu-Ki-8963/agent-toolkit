#!/usr/bin/env node
// 目的: 聞いた組ごとの使う人の答えの文を、組の順に 1 つにまとめ、前の回の決定と合わせて、決めた値の一覧を一時フォルダに書く。組で聞いた仮のうち、答えの文に番号の行がない仮は、今は決めない仮にする。同じ仮は、あとの組の答えの値を使う(聞き直し)。決め直す仮(材料に前の決定がある仮)は、前の値と違う値の答えがあるときだけ今回の答えにして前の値を添え、ほかは前の回の決定のままにする
// 引数: <一時フォルダのパス> <決めた人の名前> [--日 YYYY-MM-DD]
// 読むもの: <一時フォルダ>/聞いた組の一覧.json(あるとき)、<一時フォルダ>/使う人の答えの文-<組の番号>.txt(聞いた組ごと)、<一時フォルダ>/仮ごとの材料の一覧.json と <一時フォルダ>/使える決定の一覧.json(読む直前に ../references/ の形のファイルで確かめる)
// 書くもの: <一時フォルダ>/決めた値の一覧.json(形は ../references/決めた値の一覧.schema.json。書く前に確かめる)。環境変数 TMPDIR の下に、形を確かめる一時フォルダ(make-decisions-shape-<乱数>。終わる前に消す)
// 終了コード: 0 正常、1 一時フォルダの一覧が読めない・書く一覧が形に外れる(Ajv で確かめる)、2 引数の誤り、5 答えの文が読めない・聞く仮があるのに聞いた組がない・仮の番号の行も「すべて今は決めない」の行もない答えの文がある・材料にない番号がある

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { checkFileShape, fail, readJson } from './hash-provisional.mjs';

const args = process.argv.slice(2);
let dateOpt = null;
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--日') {
    dateOpt = args[++i];
    // 決めた日に不正な日付が入る前に止めるため、YYYY-MM-DD の形の値だけを通す。
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOpt || '')) fail('--日 の値が YYYY-MM-DD の形でない', '--日 2026-01-31 の形で渡す', 2);
  } else pos.push(args[i]);
}
const [tmp, nameArg, ...extra] = pos;
if (!tmp || nameArg === undefined || extra.length > 0) {
  fail('引数が足りないか、多い', '<一時フォルダ> <決めた人の名前> [--日 YYYY-MM-DD] の形で渡す', 2);
}

function today() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const day = dateOpt || today();

const materialsFile = `${tmp}/仮ごとの材料の一覧.json`;
if (existsSync(materialsFile)) checkFileShape('仮ごとの材料の一覧', materialsFile);
const materials = existsSync(materialsFile) ? readJson(materialsFile)['材料'] || [] : [];
checkFileShape('使える決定の一覧', `${tmp}/使える決定の一覧.json`);
const carried = readJson(`${tmp}/使える決定の一覧.json`)['使える決定'] || [];
const need = new Set(materials.map((m) => m['仮の番号']));
const askedFile = `${tmp}/聞いた組の一覧.json`;
if (existsSync(askedFile)) checkFileShape('聞いた組の一覧', askedFile);
const groups = existsSync(askedFile) ? readJson(askedFile)['聞いた組'] : [];

const NG = (reason) => fail(reason, '答えを書き直してもらい、もう一度実行する(答えの形は、質問の文の末尾の説明のとおり)', 5);

// 前後の空白と全角空白だけ削る(String.prototype.trim は全角空白も削る)
const clean = (s) => s.trim();

const decided = new Map(); // 仮の番号 -> 値
const skipped = new Set();
let who = '';

if (groups.length === 0 && need.size > 0) NG('聞く仮があるのに、聞いた組がない');
for (const group of groups) {
  const answerPath = `${tmp}/使う人の答えの文-${group['組の番号']}.txt`;
  let text;
  try {
    text = readFileSync(answerPath, 'utf8');
  } catch (e) {
    NG(`答えの文を読めない: ${answerPath}`);
  }
  let all = false;
  const lines = new Map(); // この答えの文の、仮の番号 -> 値(今は決めないを含む)
  // 使う人の答えの文が、改行の字が違う環境で書かれても行ごとに読むため、CRLF と LF の両方で分ける。
  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw);
    if (line === '') continue;
    if (line === 'すべて今は決めない') { all = true; continue; }
    // 答えの行の「決めた人:」は、全角のコロンで書かれても読むため、半角と全角の両方を受ける。
    let m = line.match(/^決めた人\s*[:：]\s*(.*)$/);
    if (m) { who = clean(m[1]); continue; }
    // 答えの行の「仮-<番号>:」は、「仮-」を省いた書き方でも読むため、「仮-」を任意にする。
    m = line.match(/^(?:仮-)?([0-9]+)\s*[:：]\s*(.*)$/);
    if (!m) continue;
    const v = clean(m[2]);
    if (v === '') continue;
    lines.set(Number(m[1]), v);
  }
  if (lines.size === 0 && !all) NG(`答えの文に、仮の番号の行も「すべて今は決めない」の行もない: ${answerPath}`);
  // この組で聞いた仮は、答えの文に番号の行がなければ、今は決めない仮になる。前の組の答えの値は使わず、この組の答えの値を使う
  for (const n of group['仮の番号']) if (!lines.has(n)) lines.set(n, '今は決めない');
  for (const [n, v] of lines) {
    if (v === '今は決めない') { skipped.add(n); decided.delete(n); } else { decided.set(n, v); skipped.delete(n); }
  }
}

for (const n of [...decided.keys(), ...skipped]) {
  if (!need.has(n)) NG(`答えの仮 ${n} が、聞いた仮にない`);
}
// どの組でも聞かなかった仮は、今は決めない仮になる
for (const n of need) if (!decided.has(n)) skipped.add(n);
// 決め直す仮は、今は決めないと番号の行なしと前と同じ値の答えでは、前の回の決定のままにする
const previous = new Map(materials.filter((m) => m['前の決定']).map((m) => [m['仮の番号'], m['前の決定']['決めた値']]));
for (const [n, value] of previous) {
  skipped.delete(n);
  if (decided.get(n) === value) decided.delete(n);
}
const kept = carried.filter((c) => !decided.has(c['仮の番号']));

const person = who !== '' ? who : (clean(nameArg) !== '' ? clean(nameArg) : '名乗りなし');
const values = [];
// 仮の番号は、数として小さい順に並べるため、数の差で並べ替える。
for (const n of [...decided.keys()].sort((a, b) => a - b)) {
  values.push({ '仮の番号': n, '決めた値': decided.get(n), '決めた人': person, '決めた日': day, '由来': '今回の答え', ...(previous.has(n) ? { '前の値': previous.get(n) } : {}) });
}
for (const c of kept) {
  values.push({
    '仮の番号': c['仮の番号'], '決めた値': c['決めた値'], '決めた人': c['決めた人'], '決めた日': c['決めた日'], '由来': '前の回の決定',
  });
}
// 前の回の決定を足したあとも、仮の番号の小さい順に並べ直すため、数の差で並べ替える。
values.sort((a, b) => a['仮の番号'] - b['仮の番号']);

// 今は決めない仮の番号を、数として小さい順に並べるため、数の差で並べ替える。
const doc = { '版': '1', '決めた値': values, '今は決めない': [...skipped].sort((a, b) => a - b) };
const shapeDir = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'make-decisions-shape-'));
let shape;
try {
  const checkFile = join(shapeDir, '確かめる一覧.json');
  writeFileSync(checkFile, JSON.stringify(doc));
  shape = checkShape(fileURLToPath(new URL('../references/決めた値の一覧.schema.json', import.meta.url)), checkFile);
} finally {
  rmSync(shapeDir, { recursive: true, force: true });
}
if (shape.code !== 0) {
  fail(`書く決めた値の一覧が形に外れる(${shape.lines.join(' / ')})`, '答えと使える決定の一覧.json を確かめる');
}
writeFileSync(`${tmp}/決めた値の一覧.json`, JSON.stringify(doc, null, 2) + '\n');
process.stdout.write(JSON.stringify({
  '決めた件数': decided.size, '今は決めない件数': skipped.size, '前の回の決定の件数': kept.length,
}) + '\n');
