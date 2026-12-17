#!/usr/bin/env node
// 目的: 今回の答えで決めた仮を、中身のハッシュと識別と番号を付けて、決めた記録に追記して全文を書く
// 引数: <テストケースの JSON のパス> <一時フォルダのパス> <出力先のフォルダのパス>
// 読むもの: テストケースの JSON、<一時フォルダ>/決めた値の一覧.json、<出力先のフォルダ>/決めた記録-<工程>.json(なければ JSON があるフォルダの同名ファイル)
// 書くもの: <出力先のフォルダ>/決めた記録-<工程>.json(前の行は書き換えず消さない。追記が 0 件で出力先に記録があるときは書かない)
// 終了コード: 0 正常、1 読めない・形に外れる(Ajv で確かめる)・仮が節にない、2 引数の誤り

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { fail, readJson, provisionalRows, isDecided, contentHash, identifier } from './hash-provisional.mjs';

const [jsonPath, tmp, outDir] = process.argv.slice(2);
if (!jsonPath || !tmp || !outDir) {
  fail('引数が足りない', '<テストケースの JSON> <一時フォルダ> <出力先のフォルダ> を渡す', 2);
}

const json = readJson(jsonPath);
const stage = json['工程'];
if (typeof stage !== 'string' || stage === '') fail('工程が読めない', 'テストケースの JSON の工程を確かめる');
const fileName = `決めた記録-${stage}.json`;
const recordPath = `${outDir}/${fileName}`;

// 前の記録の置き場: 出力先、なければ JSON があるフォルダ
const jsonDir = dirname(jsonPath);
let source = null;
if (existsSync(recordPath)) source = recordPath;
else if (existsSync(`${jsonDir}/${fileName}`)) source = `${jsonDir}/${fileName}`;

const SCHEMA = fileURLToPath(new URL('../references/決めた記録.schema.json', import.meta.url));

// 決めた記録の全文を、形のファイル(決めた記録.schema.json)に Ajv で合わせる。外れの行を返す(合えば空)
function shapeLines(doc) {
  const dir = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'append-records-shape-'));
  try {
    const p = join(dir, '確かめる記録.json');
    writeFileSync(p, JSON.stringify(doc));
    const r = checkShape(SCHEMA, p);
    return r.code === 0 ? [] : r.lines;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

let records = [];
if (source) {
  const prev = readJson(source);
  const lines = shapeLines(prev);
  if (lines.length > 0) {
    fail(`決めた記録の形に外れる: ${source}(${lines.join(' / ')})`, '決めた記録のファイルを確かめる');
  }
  records = prev['決めた記録'];
}

const list = readJson(`${tmp}/決めた値の一覧.json`);
const mine = (Array.isArray(list['決めた値']) ? list['決めた値'] : []).filter((d) => d['由来'] === '今回の答え');

const rows = provisionalRows(json);
let maxNo = records.reduce((m, r) => Math.max(m, Number(r['番号'].slice(1))), 0);
let added = 0;
for (const d of mine) {
  const n = d['仮の番号'];
  const row = rows.find((r) => r['番号'] === n);
  if (!row) fail(`仮 ${n} が節「仮に決めた点」にない`, '答えの仮の番号を確かめる');
  if (isDecided(row)) fail(`仮 ${n} は既に決めた仮で、中身のハッシュを作れない`, '決めた仮を答えに入れない');
  const hash = contentHash(json, n);
  // 同じ (仮の番号, 中身のハッシュ) の行は重ねない
  if (records.some((r) => r['仮の番号'] === n && r['中身のハッシュ'] === hash)) continue;
  maxNo += 1;
  if (maxNo > 999) fail('番号が D999 を超える', '決めた記録のファイルを確かめる');
  const rec = {
    '識別': identifier(n, hash),
    '番号': `D${String(maxNo).padStart(3, '0')}`,
    '仮の番号': n,
    '決めた値': d['決めた値'],
    '決めた人': d['決めた人'],
    '決めた日': d['決めた日'],
    '中身のハッシュ': hash,
  };
  records.push(rec);
  added += 1;
}

const doc = { '版': '1', '工程': stage, '決めた記録': records };
const lines = shapeLines(doc);
if (lines.length > 0) {
  fail(`書く決めた記録が形に外れる(${lines.join(' / ')})`, '決めた値の一覧.json と決めた記録のファイルを確かめる');
}
// 追記が 0 件で、出力先に記録がすでにあるときは、書き直さない
const unchanged = added === 0 && existsSync(recordPath);
if (!unchanged) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(recordPath, JSON.stringify(doc, null, 2) + '\n');
}
process.stdout.write(JSON.stringify({ '記録のパス': recordPath, '追記した件数': added, '記録の件数': records.length, '変更なし': unchanged }) + '\n');
