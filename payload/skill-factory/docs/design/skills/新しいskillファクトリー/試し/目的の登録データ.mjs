#!/usr/bin/env node
// 目的: 目的、目的の絵、紹介動画の登録データ 1 枚から、目的を登録する。絵は必須、動画は任意。断るのは DB の制約とトリガー(設計担当の schema.sql)
// 引数: "<設計のフォルダ>" "<DB>" "<登録データのファイル>" "<公開する物の置き場>"(登録データがなければ、空の登録データを作る)
// 読むもの: 設計のフォルダの SQL、登録データ、置き場の動画と表紙のファイル。 書くもの: 登録データ、DB。 終了コード: 0 は登録データを作ったか登録した。1 は断った。2 は引数の誤り
import fs from 'node:fs'; import path from 'node:path';
import { blankForm, explain, insertRow, openDesign, q, readForm, rowsOf } from './行の登録データ.mjs';

const PARTS = [['goal', '目的', ['seq']], ['goal_scene_item', '絵の部品', ['goal', 'seq']], ['sf_goal_video', '紹介動画', ['goal']]];
const [design, dbFile, formFile, store] = process.argv.slice(2);
if (!store) { console.error('引数が足りない。node 目的の登録データ.mjs "<設計のフォルダ>" "<DB>" "<登録データのファイル>" "<公開する物の置き場>"'); process.exit(2); }
const db = openDesign(design, dbFile);
if (!fs.existsSync(formFile)) {
  const names = (t, c = 'name') => q(db, `SELECT ${c} v FROM ${t}`).map((r) => r.v).join(' / ') || '(まだ行がない)';
  const notes = `// 絵の部品は 1 つ以上書く。props は部品の種類と座標の JSON。紹介動画は任意で、ないときは "" のままにする\n// target: ${names('goal_target')} 。stage: ${names('goal_stage')} 。dir: ${names('publish_folder', 'dir')}\n`;
  fs.writeFileSync(formFile, notes + blankForm(db, PARTS, [])); console.log(`空の登録データを作った: ${formFile}`); process.exit(0);
}
let form; try { form = readForm(formFile); } catch (e) { console.log(`登録データを JSON として読めない: ${e.message}`); process.exit(1); }
const errors = [];
const at = (where, table, row, fn) => { try { fn(); } catch (e) { errors.push(`${where}: ${explain(db, table, row, e)}`); } };
db.exec('BEGIN');
const goals = rowsOf(form.目的); if (goals.length !== 1) errors.push('目的: 1 行だけ書く');
const goal = goals[0]?.name;
if (!errors.length) { const row = { ...goals[0], seq: q(db, 'SELECT coalesce(max(seq), 0) + 1 n FROM goal')[0].n }; at('目的[0]', 'goal', row, () => insertRow(db, 'goal', row)); }
if (!errors.length) {
  rowsOf(form.絵の部品).forEach((r, i) => { const row = { goal, seq: i + 1, ...r }; at(`絵の部品[${i}]`, 'goal_scene_item', row, () => insertRow(db, 'goal_scene_item', row)); });
  rowsOf(form.紹介動画).forEach((r, i) => { const row = { goal, ...r }; at(`紹介動画[${i}]`, 'sf_goal_video', row, () => {
    insertRow(db, 'sf_goal_video', row);
    // ファイルがあるかの事実だけを書く(大きさ。ないときは 0)。合否はビューが決める
    const d = new Date(); const p = (n) => String(n).padStart(2, '0'); const seen = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
    for (const f of [row.video, row.poster]) { const full = path.join(store, f); db.prepare('INSERT INTO sf_file_fact(path, bytes, seen_at) VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET bytes = excluded.bytes, seen_at = excluded.seen_at').run(f, fs.existsSync(full) ? fs.statSync(full).size : 0, seen); }
  }); });
}
// 確定の行を入れる。断るのはトリガー。ビューは、断られた理由のくわしい中身を表示するためだけに読む
if (!errors.length) try { db.prepare('INSERT INTO sf_goal_done(goal) VALUES(?)').run(goal); } catch (e) { errors.push(e.message, ...q(db, 'SELECT reason FROM sf_page_block WHERE goal = ?', goal).map((r) => `くわしい中身: ${r.reason}`)); }
if (errors.length) { db.exec('ROLLBACK'); console.log(`断った(DB は変えていない)。${errors.length} 件:\n${errors.map((e) => `- ${e}`).join('\n')}`); process.exit(1); }
db.exec('COMMIT'); console.log(`登録した: 目的「${goal}」(絵の部品 ${rowsOf(form.絵の部品).length} 件、紹介動画 ${rowsOf(form.紹介動画).length} 件)`);
