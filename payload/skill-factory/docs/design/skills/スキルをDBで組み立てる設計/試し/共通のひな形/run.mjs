#!/usr/bin/env node
// 目的: スキルを使うときの、共通の部品。決まりの SQL(表、制約、ビュー)を読み、入力の JSON を表に登録し、制約に外れた行を集め、外れがないときだけ、問い合わせ(ビュー)の結果をファイルに書く。
// 引数: "<決まりの SQL のパス>" "<一時フォルダのパス>"
// 読むもの: <決まりの SQL>、<一時フォルダ> の、決まりの SQL の表 input_file が挙げるファイル
// 書くもの: <一時フォルダ> の、決まりの SQL の「書く:<ファイルの名前>」のビューが決めるファイル。DB は、メモリの中に作り、終わると消える
// 終了コード: 0 は書いた。1 は、制約か決まりに外れた行がある(外れを、標準エラー出力に出す)
// この部品は、親のセッションの試し(v12/run.mjs)の写しである。頭の説明だけを直した
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function run(rules, dir) {
  const db = new DatabaseSync(':memory:'), all = (q) => db.prepare(q).all(), bad = [];
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE raw(file TEXT PRIMARY KEY, body TEXT NOT NULL) STRICT');
  db.exec(rules);
  for (const { file } of all('SELECT file FROM input_file')) db.prepare('INSERT INTO raw VALUES(?,?)').run(file, fs.readFileSync(path.join(dir, file), 'utf8'));
  // 1 行ずつ登録する。外れた行があっても続け、外れを全部集める
  for (const { target } of all('SELECT target FROM step ORDER BY ord')) {
    const cols = all(`SELECT name FROM pragma_table_info('読む:${target}')`).map((c) => `"${c.name}"`).join();
    all(`SELECT * FROM "読む:${target}"`).forEach((row, i) => { try { db.exec(`INSERT INTO "${target}"(${cols}) SELECT * FROM "読む:${target}" LIMIT 1 OFFSET ${i}`); } catch (e) { bad.push(`${target} ${JSON.stringify(row)}: ${e.message}`); } });
  }
  bad.push(...all('SELECT line FROM ng').map((r) => r.line));
  // 外れがないときだけ、「書く:<ファイルの名前>」の問い合わせの結果を書く
  if (!bad.length) for (const { name } of all("SELECT name FROM sqlite_schema WHERE type='view' AND name GLOB '書く:*'")) fs.writeFileSync(path.join(dir, name.slice(3)), JSON.stringify(JSON.parse(all(`SELECT * FROM "${name}"`)[0].body), null, 2) + '\n');
  return bad;
}
if (process.argv[1]?.endsWith('run.mjs')) { const bad = run(fs.readFileSync(process.argv[2], 'utf8'), process.argv[3]); bad.forEach((x) => console.error(x)); process.exit(bad.length ? 1 : 0); }
