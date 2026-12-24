#!/usr/bin/env node
// 目的: 今回の答えで決めた仮を、中身のハッシュと識別と番号を付けて、決めた記録に追記した全文を、一時フォルダの書く中身のフォルダに作る(step 6-4)
// 引数: <テストケースの JSON のパス> <一時フォルダのパス> <出力先のフォルダのパス>
// 読むもの: テストケースの JSON、<一時フォルダ>/決めた値の一覧.json(読む直前に形のファイルで確かめる)、<出力先のフォルダ>/決めた記録-<工程>.json(なければ JSON があるフォルダの同名ファイル)
// 書くもの: <一時フォルダ>/書く中身/決めた記録-<工程>.json(前の行は書き換えず消さない。決め直して値が変わった仮は、後ろに行を追加する。追記が 0 件で出力先に記録があるときは書かない。書く中身のフォルダは、いつも作る)。標準出力に記録のパス、追記した件数、記録の件数、変更なし、書く一覧(書く先と一時フォルダの中のパスの組の一覧)、上書きするパスの一覧(書く先に今ある決めた記録を書き換えるときだけ、そのパス)を持つ JSON を 1 つ。環境変数 TMPDIR の下に、形を確かめる一時フォルダ(append-records-shape-<乱数>。終わる前に消す)
// 終了コード: 0 正常(書く先に今ある決めた記録を書き換えない)、3 書く先に今ある決めた記録を書き換える(標準出力は 0 のときと同じ形。上書きを聞く step へ進む)、1 読めない・形に外れる(Ajv で確かめる)・仮が節にない・書けない、2 引数の誤り

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { fail, readJson, provisionalRows, isDecided, contentHash, identifier, checkFileShape } from './hash-provisional.mjs';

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

checkFileShape('決めた値の一覧', `${tmp}/決めた値の一覧.json`);
const list = readJson(`${tmp}/決めた値の一覧.json`);
const mine = (Array.isArray(list['決めた値']) ? list['決めた値'] : []).filter((d) => d['由来'] === '今回の答え');

const rows = provisionalRows(json);
// 番号「D001」の先頭の「D」を外した数の最大を求め、次の番号をその次から振るため、slice(1) で数にする。
let maxNo = records.reduce((m, r) => Math.max(m, Number(r['番号'].slice(1))), 0);
let added = 0;
for (const d of mine) {
  const n = d['仮の番号'];
  const row = rows.find((r) => r['番号'] === n);
  if (!row) fail(`仮 ${n} が節「仮に決めた点」にない`, '答えの仮の番号を確かめる');
  if (isDecided(row)) fail(`仮 ${n} は既に決めた仮で、中身のハッシュを作れない`, '決めた仮を答えに入れない');
  const hash = contentHash(json, n);
  // 同じ (仮の番号, 中身のハッシュ) の有効な行(後ろの行)と値が同じときは、行を追加しない
  if (records.filter((r) => r['仮の番号'] === n && r['中身のハッシュ'] === hash).at(-1)?.['決めた値'] === d['決めた値']) continue;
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
const draftDir = `${tmp}/書く中身`;
const writes = [];
try {
  mkdirSync(draftDir, { recursive: true });
  if (!unchanged) {
    const draft = `${draftDir}/${fileName}`;
    writeFileSync(draft, JSON.stringify(doc, null, 2) + '\n');
    writes.push({ '書く先': recordPath, '一時フォルダの中のパス': draft });
  }
} catch (e) {
  fail(`${draftDir} に書けない(${e.code ?? e.message})`, '一時フォルダの権限を確かめてから、もう一度実行する');
}
// 書く先に決めた記録が今あり、中身を書き換えるときは、上書きするパスを出して終了コード 3 で止め、上書きを聞く step へ進める
const overwrites = writes.length > 0 && existsSync(recordPath) ? [recordPath] : [];
process.stdout.write(JSON.stringify({ '記録のパス': recordPath, '追記した件数': added, '記録の件数': records.length, '変更なし': unchanged, '書く一覧': writes, '上書きするパスの一覧': overwrites }) + '\n');
process.exit(overwrites.length > 0 ? 3 : 0);
