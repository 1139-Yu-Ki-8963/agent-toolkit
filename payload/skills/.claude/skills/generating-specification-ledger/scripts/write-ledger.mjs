#!/usr/bin/env node
// 目的: 作業中の spec.db から、仕様管理のフォルダの spec.db(前の回の行を残して回を追加した DB)、spec.sql(spec.db の .dump と同じ文字)、仕様管理票.html を、最終の置き場に直接書く。印は decide-marks.mjs の固定の SQL だけで決め、AI の出力を使わない。書く前に、3 つのファイルの今の中身と書く中身を比べ、中身が同じファイルは書かず、違うファイルがあって --overwrite がないときは、書かずに終了コード 4 で終わる
// 引数: "<一時フォルダのパス>" "<仕様管理のフォルダ>" [--overwrite]
// 読むもの: <一時フォルダのパス>/spec.db、<仕様管理のフォルダ> の spec.db、spec.sql、仕様管理票.html(あるときだけ)、../assets/ledger-template.html、../assets/skill-output.css、../assets/skill-output-theme.js
// 書くもの: <仕様管理のフォルダ>/spec.db、spec.sql、仕様管理票.html(中身が違うものだけ)。一時フォルダの spec.db の entry_now と proposal_group を消す。標準出力に JSON({"書いたファイルの一覧", "変更なしの一覧"})。終了コード 4 のときは、上書きするパスを標準出力に 1 行ずつ出す。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。3 はすべて同じ中身で書かなかった。1 は作業中の spec.db か雛形を読めないか、書けないか、人の答えがまだない項目がある(印が有効のつながりで両端の指紋が今と違うもの、上流か下流のつながりがなく答えもない記載、答えを待つ候補。何も書かない)。2 は引数の誤り。4 は上書きするファイルがあり、--overwrite がない
import fs from 'node:fs';
import path from 'node:path';
import { LedgerError, guard, isMain, openLedger, openWork } from './ledger-db.mjs';
import { dumpLedgerSql } from './dump-ledger-sql.mjs';
import { renderLedgerHtml } from './render-ledger-html.mjs';
import { findOpenItems } from './check-ledger-ready.mjs';

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
// 標準出力に出すパスの区切りを、OS によらず / にそろえて、実行者が同じ文字列を受け取れるようにするため
const posix = (p) => p.split(path.sep).join('/');

export function writeLedger(tmp, outDir, overwrite) {
  const work = openWork(tmp);
  // 書き出す前の確かめ: 人の答えがない項目が 1 件でもあるときは、何も書かずに外れとして止まる
  const open = findOpenItems(work);
  if (open.length > 0) {
    work.close();
    throw new LedgerError(1, `人の答えがまだない項目がある(${open.join('。')})`, '承認の候補を集めて聞く step(step 6-1 から)に戻り、答えをもらってから、もう一度実行する');
  }
  // 作業の途中の表(今回解析した記載、案の組)は、最終の spec.db に入れない
  work.exec('DROP TABLE IF EXISTS entry_now');
  work.exec('DROP TABLE IF EXISTS proposal_group');
  const sql = dumpLedgerSql(work);
  const { html } = renderLedgerHtml(work);
  const dbFile = path.join(outDir, 'spec.db');
  const sqlFile = path.join(outDir, 'spec.sql');
  const htmlFile = path.join(outDir, '仕様管理票.html');
  let oldDump = null;
  if (fs.existsSync(dbFile)) { try { const o = openLedger(dbFile); oldDump = dumpLedgerSql(o); o.close(); } catch { oldDump = null; } }
  const same = { db: oldDump === sql, sql: read(sqlFile) === sql, html: read(htmlFile) === html };
  const exists = { db: fs.existsSync(dbFile), sql: fs.existsSync(sqlFile), html: fs.existsSync(htmlFile) };
  const over = [['db', dbFile], ['sql', sqlFile], ['html', htmlFile]].filter(([k]) => exists[k] && !same[k]).map(([, f]) => f);
  if (over.length > 0 && !overwrite) { work.close(); return { code: 4, over }; }
  const wrote = [];
  const unchanged = [];
  try {
    fs.mkdirSync(outDir, { recursive: true });
    for (const [k, f] of [['db', dbFile], ['sql', sqlFile], ['html', htmlFile]]) {
      if (same[k]) { unchanged.push(f); continue; }
      if (k === 'db') { fs.rmSync(f, { force: true }); work.prepare('VACUUM INTO ?').run(f); } else fs.writeFileSync(f, k === 'sql' ? sql : html);
      wrote.push(f);
    }
  } catch (e) {
    work.close();
    throw new LedgerError(1, `${outDir} に書けない(${String(e.message).split('\n')[0]})`, `${outDir} に書けるかを確かめてから、もう一度実行する`);
  }
  work.close();
  return { code: 0, wrote, unchanged };
}

function main() {
  const args = process.argv.slice(2);
  const overwrite = args.includes('--overwrite');
  const pos = args.filter((a) => a !== '--overwrite');
  if (pos.length !== 2 || args.some((a) => a.startsWith('--') && a !== '--overwrite')) {
    console.error('理由: 書くスクリプトの引数が、"<一時フォルダのパス>" と "<仕様管理のフォルダ>" の 2 つでない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/write-ledger.mjs" "<一時フォルダのパス>" "<仕様管理のフォルダ>" [--overwrite] の形で、もう一度実行する');
    process.exit(2);
  }
  const r = writeLedger(pos[0], pos[1], overwrite);
  if (r.code === 4) {
    console.log(r.over.map(posix).join('\n'));
    process.exit(4);
  }
  console.log(JSON.stringify({ 書いたファイルの一覧: r.wrote.map(posix), 変更なしの一覧: r.unchanged.map(posix) }));
  // 書くファイルがすべて同じ中身だったときは、終了コード 3 で、書かなかったことを呼び出した側に伝える
  if (r.wrote.length === 0) process.exitCode = 3;
  // 書くファイルがすべて同じ中身だったときは、終了コード 3 で、書かなかったことを呼び出した側に伝える
  if (r.wrote.length === 0) process.exitCode = 3;
}
if (isMain(import.meta.url)) guard(main);
