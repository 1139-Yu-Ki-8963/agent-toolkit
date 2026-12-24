#!/usr/bin/env node
// 目的: 準備情報の データ.db.checkColumn の列に、目印のあとに 1 万字を続けた値を持つ行を 2 行追加し、DB が受け付けるかを確かめてから消す。2 行にするのは、ほかの必須の列の一意の索引の違反も見つけるため
// 引数: "<準備情報の下書きの JSON>" "<e2e のフォルダ>"
// 読むもの: 準備情報の下書き(データ.db の kind、command、checkColumn)、テスト用の DB
// 書くもの: テスト用の DB の 2 行(終わる前に消す)。標準出力に JSON({"表", "列", "受け付けた", "理由"})
// 終了コード: 0 は 2 行とも受け付けて、消したあとの件数が前と同じ。2 は呼び出しの誤りか、DB に入れない(「理由: 」と「ユーザーが次にすること: 」の 2 行)。5 は受け付けなかったか、試していない(JSON の「理由」)
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { openTrialDb } from './open-trial-db.mjs';

const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const [infoFile, e2e, ...extra] = process.argv.slice(2);
if (!infoFile || !e2e || extra.length > 0) stop('try-long-rows.mjs の引数の形が違う。', 'node try-long-rows.mjs "<準備情報の下書きの JSON>" "<e2e のフォルダ>" の形で実行し直す。');
let info;
try { info = JSON.parse(fs.readFileSync(infoFile, 'utf8')); } catch (e) { stop(`準備情報の下書きを読めない(${e.message})。`, 'JSON のパスと書き方を確かめてから、もう一度依頼する。'); }

// 準備情報の「<表>: <列>」を、表と列に分けるため
const m = String(info?.categories?.データ?.db?.checkColumn?.value ?? '').match(/^(.+?)\s*[:：]\s*(.+)$/u);
const [table, column] = m ? [m[1], m[2]] : ['なし', 'なし'];
const finish = (ok, reason) => { console.log(JSON.stringify({ 表: table, 列: column, 受け付けた: ok ? 'はい' : 'いいえ', 理由: reason }, null, 2)); process.exitCode = ok ? 0 : 5; };

// 列の型に合う値を、行ごとに違う値で作る。一意の索引の列で、2 行がぶつからないようにするため
function valueFor(col, head, i) {
  const type = String(col.type).toLowerCase();
  // 型の名前は DB ごとに違う(bool と bit、int と numeric など)ので、名前の一部で同じ種類の型をまとめるため
  if (/bool|^bit/u.test(type)) return kindOf(info) === 'postgres' ? true : 1;
  if (/int|num|dec|real|double|float|serial|money/u.test(type)) return 900000 + i + Math.floor(Math.random() * 90000);
  if (/uuid|uniqueidentifier/u.test(type)) return crypto.randomUUID();
  if (/date|time/u.test(type)) return new Date(Date.UTC(2020, 0, 1, 0, 0, i)).toISOString().slice(0, 19).replace('T', ' ');
  const text = `${head}${i}`;
  return col.maxLength ? text.slice(-col.maxLength) : text;
}
const kindOf = (x) => x?.categories?.データ?.db?.kind?.value;

let db;
try { db = await openTrialDb(info, e2e); } catch (e) { stop(`テスト用の DB に入れない(${String(e.message).split('\n')[0]})。`, '準備情報の データ.db の接続が、このマシンで実行できるかを確かめてから、もう一度依頼する。'); }
if (!m) { db?.close(); finish(false, `データ.db.checkColumn の値が「<表>: <列>」の形でない`); }
else if (!db) finish(false, 'データ.db.kind が project で、接続の形が決まらないので、試していない(step 5-27 の準備の確かめが、同じ 1 万字の行を追加して確かめる)');
else {
  const head = `E2E-long-${randomBytes(4).toString('hex')}-`;
  let result = null;
  try {
    const { ops, conn } = db;
    const cols = ops.listColumns(conn)[table];
    if (!cols?.some((c) => c.name === column)) result = [false, `表 ${table} か列 ${column} が、テスト用の DB にない`];
    else {
      const need = cols.filter((c) => c.name !== column && !c.nullable && !c.hasDefault);
      const before = ops.countWhere(conn, table);
      const sample = ops.selectRows(conn, table)[0];
      const long = (i) => ({ [column]: `${head}${i}-${'長'.repeat(10_000)}` });
      const made = [1, 2].map((i) => ({ ...Object.fromEntries(need.map((c) => [c.name, valueFor(c, head, i)])), ...long(i) }));
      // 決まった値だけを受ける列とほかの表を指す列は、作った値を受け付けないので、今ある行の値でもう 1 回試す(主キーの列は作った値のまま)
      const copied = sample && [1, 2].map((i) => ({ ...Object.fromEntries(need.map((c) => [c.name, c.primaryKey ? valueFor(c, head, i) : sample[c.name]])), ...long(i) }));
      const whys = [];
      for (const rows of [made, copied].filter(Boolean)) {
        const { failed } = ops.insertRows(conn, table, rows);
        ops.deleteRows(conn, table, [{ [column]: { prefix: head } }]);
        if (failed.length === 0) { result = [true, 'なし']; break; }
        whys.push(...failed.map((f) => String(f.reason).split('\n')[0].slice(0, 200)));
      }
      result ??= [false, [...new Set(whys)].join('、')];
      if (ops.countWhere(conn, table) !== before) result = [false, `試した行を消したあとの件数が、前の ${before} 件と違う`];
    }
  } catch (e) {
    db.close();
    stop(`テスト用の DB で、行の追加と削除を実行できない(${String(e.message).split('\n')[0].slice(0, 200)})。`, '準備情報の データ.db の接続と権限を確かめてから、もう一度依頼する。');
  }
  db.close();
  finish(...result);
}
