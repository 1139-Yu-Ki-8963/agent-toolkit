#!/usr/bin/env node
// 目的: 仕様のトレーサビリティの記載、今の記載、つながり、承認の記録、下流に無いと承認したもの、上流に無いと承認したもの、変わったかもしれない組、変わったかもしれない見出しの古いキーと新しいキーを、プログラムが動いている間だけあるメモリの上の DB(node に組み込みの node:sqlite)に読み込む。DB をファイルに残さない
// 引数: "<入力の JSON のパス>"(この部品を直接実行するときだけ。DB に入った行数を標準出力に出す)
// 読むもの: 入力の JSON(仕様のトレーサビリティの記載、今の記載、つながり、承認、下流に無いと承認したもの、上流に無いと承認したもの、変わったかもしれない組、変わったかもしれない見出し)
// 書くもの: なし
// 終了コード: 0 は読み込めた。2 は node:sqlite を使えない版の node か、引数の誤り、入力を読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const LAYER_NO = { 要件: 1, 基本設計: 2, 詳細設計: 3 };

// node:sqlite を使えない版(22.13 より前)の node では、理由を出して終了コード 2 で止まる(版を入れ直す手順は持たない)
async function importSqlite() {
  const prev = process.listeners('warning');
  process.removeAllListeners('warning');
  // 組み込みの DB が出す「実験的」の警告は、結果に関係しないので出さない
  process.on('warning', (w) => { if (w.name !== 'ExperimentalWarning') console.error(String(w)); });
  try {
    return await import('node:sqlite');
  } catch {
    for (const l of prev) process.on('warning', l);
    console.error(`理由: この node(${process.version})は、組み込みの DB(node:sqlite)を使えない。ユーザーが次にすること: node を 22.13 以上にしてから、もう一度実行する`);
    process.exit(2);
  }
}

const sqlite = await importSqlite();

const TABLES = `
CREATE TABLE ledger_entries(key TEXT PRIMARY KEY, number TEXT, layer TEXT, layer_no INTEGER, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT, non_spec INTEGER);
CREATE TABLE current_entries(key TEXT PRIMARY KEY, number TEXT, layer TEXT, layer_no INTEGER, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT, non_spec INTEGER);
CREATE TABLE links(id TEXT PRIMARY KEY, up_key TEXT, down_key TEXT, origin TEXT, up_fp TEXT, down_fp TEXT);
CREATE TABLE approvals(id TEXT PRIMARY KEY, kind TEXT, up_key TEXT, down_key TEXT, up_fp TEXT, down_fp TEXT);
CREATE TABLE no_downstream(id TEXT PRIMARY KEY, up_key TEXT, up_fp TEXT);
CREATE TABLE no_upstream(id TEXT PRIMARY KEY, down_key TEXT, down_fp TEXT);
CREATE TABLE changed_pairs(old_key TEXT, new_key TEXT);
CREATE TABLE changed_head_keys(side TEXT, key TEXT);
`;

const entryRow = (e) => [e.キー, e.文書の番号 ?? null, e.工程, LAYER_NO[e.工程], e.文書, e.行, e.見出しの道筋 ?? '', e.中身, e.中身の指紋, e.仕様でない ? 1 : 0];

// 入力: { 仕様のトレーサビリティの記載, 今の記載, つながり, 承認, 下流に無いと承認したもの, 上流に無いと承認したもの, 変わったかもしれない組, 変わったかもしれない見出し }。DB はメモリの上にだけある
export function openLedgerDb(input) {
  const db = new sqlite.DatabaseSync(':memory:');
  db.exec(TABLES);
  // 表ごとに固定の文を持ち、文を組み立てない
  const ins = (sql, rows) => {
    const st = db.prepare(sql);
    for (const r of rows) st.run(...r);
  };
  const q10 = '(?,?,?,?,?,?,?,?,?,?)';
  ins(`INSERT INTO ledger_entries VALUES ${q10}`, (input.仕様のトレーサビリティの記載 ?? []).map(entryRow));
  ins(`INSERT INTO current_entries VALUES ${q10}`, (input.今の記載 ?? []).map(entryRow));
  ins('INSERT INTO links VALUES (?,?,?,?,?,?)', (input.つながり ?? []).map((l) => [l.識別, l.上流のキー, l.下流のキー, l.出どころ, l.上流の指紋, l.下流の指紋]));
  ins('INSERT INTO approvals VALUES (?,?,?,?,?,?)', (input.承認 ?? []).map((a) => [a.識別, a.種類, a.上流のキー, a.下流のキー ?? null, a.上流の指紋, a.下流の指紋 ?? null]));
  ins('INSERT INTO no_downstream VALUES (?,?,?)', (input.下流に無いと承認したもの ?? []).map((n) => [n.識別, n.上流のキー, n.上流の指紋]));
  ins('INSERT INTO no_upstream VALUES (?,?,?)', (input.上流に無いと承認したもの ?? []).map((n) => [n.識別, n.下流のキー, n.下流の指紋]));
  ins('INSERT INTO changed_pairs VALUES (?,?)', (input.変わったかもしれない組 ?? []).map((p) => [p.旧キー, p.新キー]));
  // 見出しの古いキー(side が old)と新しいキー(side が new)を、1 キー 1 行にする
  ins('INSERT INTO changed_head_keys VALUES (?,?)', (input.変わったかもしれない見出し ?? []).flatMap((h) => [...h.旧キー.map((k) => ['old', k]), ...h.新キー.map((k) => ['new', k])]));
  return db;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) {
    console.error('理由: 引数が足りない。ユーザーが次にすること: node scripts/load-ledger-db.mjs "<入力の JSON のパス>" の形で実行する');
    process.exit(2);
  }
  let input;
  try { input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); } catch (e) {
    console.error(`理由: 入力 ${process.argv[2]} を読めない(${e.message})。ユーザーが次にすること: パスと JSON の書き方を確かめる`);
    process.exit(2);
  }
  const db = openLedgerDb(input);
  const counts = {};
  const countSql = { ledger_entries: 'SELECT count(*) AS n FROM ledger_entries', current_entries: 'SELECT count(*) AS n FROM current_entries', links: 'SELECT count(*) AS n FROM links', approvals: 'SELECT count(*) AS n FROM approvals', no_downstream: 'SELECT count(*) AS n FROM no_downstream', no_upstream: 'SELECT count(*) AS n FROM no_upstream', changed_pairs: 'SELECT count(*) AS n FROM changed_pairs', changed_head_keys: 'SELECT count(*) AS n FROM changed_head_keys' };
  for (const [t, sql] of Object.entries(countSql)) counts[t] = db.prepare(sql).get().n;
  console.log(JSON.stringify(counts));
  db.close();
}
