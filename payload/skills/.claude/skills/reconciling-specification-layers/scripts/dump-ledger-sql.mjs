#!/usr/bin/env node
// 目的: spec.db の中身から、sqlite3 の `.dump` と同じ形の文字を作る部品。同じ spec.db なら、同じ文字になる。表の定義、行(rowid の順)、索引の順に並べ、制御文字を持つ文は unistr で書く
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: 引数の DB の sqlite_master と、決まった表の全行
// 書くもの: なし(文字を返す)
// 終了コード: 0 は正常。部品を呼ぶスクリプトが、書き出しを決めていない表が spec.db にあるときに 1 で終わる
import { LedgerError, isMain } from './ledger-db.mjs';

// 表ごとの固定の文。知らない表が DB にあるときは、書き出さずに止まる
const DUMP_SQL = {
  // どの表も、sqlite3 の .dump と同じ並びにするため、行を入れた順(rowid)に並べる
  db_meta: 'SELECT * FROM db_meta ORDER BY rowid',
  run: 'SELECT * FROM run ORDER BY rowid',
  feature: 'SELECT * FROM feature ORDER BY rowid',
  requirement: 'SELECT * FROM requirement ORDER BY rowid',
  basic_design: 'SELECT * FROM basic_design ORDER BY rowid',
  detailed_design: 'SELECT * FROM detailed_design ORDER BY rowid',
  code_symbol: 'SELECT * FROM code_symbol ORDER BY rowid',
  test_case: 'SELECT * FROM test_case ORDER BY rowid',
  source_file: 'SELECT * FROM source_file ORDER BY rowid',
  entry_version: 'SELECT * FROM entry_version ORDER BY rowid',
  req_basic_link: 'SELECT * FROM req_basic_link ORDER BY rowid',
  basic_detail_link: 'SELECT * FROM basic_detail_link ORDER BY rowid',
  detail_code_link: 'SELECT * FROM detail_code_link ORDER BY rowid',
  test_link: 'SELECT * FROM test_link ORDER BY rowid',
  approval: 'SELECT * FROM approval ORDER BY rowid',
  no_downstream: 'SELECT * FROM no_downstream ORDER BY rowid',
  no_upstream: 'SELECT * FROM no_upstream ORDER BY rowid',
  pending: 'SELECT * FROM pending ORDER BY rowid',
  entry_now: 'SELECT * FROM entry_now ORDER BY rowid',
  proposal_group: 'SELECT * FROM proposal_group ORDER BY rowid',
  finding_record: 'SELECT * FROM finding_record ORDER BY rowid',
};

// 値 1 つを SQL の文字にする。0x00 から 0x1f の制御文字を持つ文は unistr('...\uXXXX') とし、逆斜線は 2 つにする(sqlite3 の .dump と同じ)
export function quoteValue(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  const s = String(v);
  // eslint-disable-next-line no-control-regex -- 制御文字を見つけるために範囲で書く
  if (/[\u0000-\u001f]/.test(s)) {
    // unistr の文字列の中では「'」と「\」が特別な意味を持つので 2 つ重ね、制御文字は \u と 4 桁の 16 進数で書く
    const body = s.replace(/'/g, "''").replace(/\\/g, '\\\\').replace(/[\u0000-\u001f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    return `unistr('${body}')`;
  }
  // 値の中の「'」で SQL の文字列が終わらないように、「'」を 2 つ重ねる
  return `'${s.replace(/'/g, "''")}'`;
}

export function dumpLedgerSql(db) {
  const out = ['PRAGMA foreign_keys=OFF;', 'BEGIN TRANSACTION;'];
  // 表と索引の定義も、.dump と同じ並びにするため、作った順(rowid)に並べる
  const masters = db.prepare('SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY rowid').all();
  for (const m of masters) {
    if (m.type !== 'table') continue;
    if (!Object.hasOwn(DUMP_SQL, m.name)) throw new LedgerError(1, `spec.db に、書き出しを決めていない表 ${m.name} がある`, 'この spec.db を作ったスキルの版に合わせてから、もう一度実行する');
    out.push(`${m.sql};`);
    // 出力するのは、.dump と同じ文字の spec.sql の行である。この行は DB へ流さない文字列で、表の名前 m.name は、上の行で DUMP_SQL にある固定の名前だけを通しているので、外から入る値を含まない。値は quoteValue が SQL の値の文字にする
    for (const row of db.prepare(DUMP_SQL[m.name]).all()) out.push(['INSERT INTO ', m.name, ' VALUES(', Object.values(row).map(quoteValue).join(','), ');'].join(''));
  }
  for (const m of masters) if (m.type !== 'table') out.push(`${m.sql};`);
  out.push('COMMIT;');
  return `${out.join('\n')}\n`;
}

if (isMain(import.meta.url)) process.exit(0);
