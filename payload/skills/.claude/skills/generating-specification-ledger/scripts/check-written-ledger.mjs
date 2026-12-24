#!/usr/bin/env node
// 目的: 仕様管理のフォルダに書いた spec.db、spec.sql、仕様管理票.html と、あるときの 文書の読み方の設定.json が決まりに合うかを確かめる。3 つのファイルがあること、spec.sql が spec.db の .dump と同じ文字であること、仕様管理票.html が spec.db から作り直した中身と同じで、外のファイルへの参照を持たず、表の見出しが 8 列で、上の 1 行が「要確認 <件数> 件(仕様 <件数> 件)」の形で、表の外の文が題と上の 1 行だけで、欄の印が ●、−、✕、対象外、空の欄のどれかで空の欄は左の列に ✕ か対象外の欄がある欄だけで、機能の行が要確認の多い順であること
// 引数: "<仕様管理のフォルダ>"
// 読むもの: <仕様管理のフォルダ> の spec.db、spec.sql、仕様管理票.html、文書の読み方の設定.json、../references/文書の読み方の設定.schema.json、../assets/ledger-template.html、../assets/skill-output.css、../assets/skill-output-theme.js、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: 標準出力に JSON({"要確認の件数", "仕様の件数"})。外れたときは、標準エラーに「理由: 」(外れた箇所の一覧)と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は決まりに合う。1 は外れる箇所があるか、Ajv 一式を読めない。2 は引数の誤り。5 は node:sqlite を使えない
import fs from 'node:fs';
import path from 'node:path';
import { LedgerError, guard, isMain, openLedger } from './ledger-db.mjs';
import { dumpLedgerSql } from './dump-ledger-sql.mjs';
import { renderLedgerHtml, verifyLedgerHtml } from './render-ledger-html.mjs';
import { checkShape } from './shape-guard.mjs';

export function checkWritten(dir) {
  const errors = [];
  const files = ['spec.db', 'spec.sql', '仕様管理票.html'].map((n) => path.join(dir, n));
  const missing = files.filter((f) => !fs.existsSync(f));
  for (const f of missing) errors.push(`${f} がない`);
  if (missing.length > 0) return { errors, 要確認: 0, 仕様: 0 };
  const [dbFile, sqlFile, htmlFile] = files;
  let db;
  // node:sqlite を使えないのは、書いたファイルの外れではないので、終了コード 5 のまま止まる
  try { db = openLedger(dbFile); } catch (e) { if (e.code === 5) throw e; return { errors: [`${dbFile} を開けない(${e.reason ?? e.message})`], 要確認: 0, 仕様: 0 }; }
  const html = fs.readFileSync(htmlFile, 'utf8');
  if (fs.readFileSync(sqlFile, 'utf8') !== dumpLedgerSql(db)) errors.push(`${sqlFile} が、${dbFile} の .dump の文字と違う`);
  const v = verifyLedgerHtml(html);
  errors.push(...v.errors.map((m) => `${htmlFile}: ${m}`));
  // 同じ spec.db なら同じ HTML になる。作り直した HTML と比べる
  const again = renderLedgerHtml(db);
  if (again.html !== html) errors.push(`${htmlFile} が、${dbFile} から作り直した中身と違う`);
  db.close();
  // 文書の読み方の設定.json は、依頼の文か前の回の設定があるときだけ書くので、あるときだけ形を確かめる
  const setting = path.join(dir, '文書の読み方の設定.json');
  if (fs.existsSync(setting)) {
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(setting, 'utf8')); } catch (e) { errors.push(`${setting} を JSON として読めない(${String(e.message).split('\n')[0]})`); }
    if (raw !== null) errors.push(...checkShape('文書の読み方の設定', raw).map((m) => `${setting}${m}`));
  }
  return { errors, 要確認: v.要確認, 仕様: v.仕様 };
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error('理由: 書いたファイルを確かめるスクリプトの引数が、"<仕様管理のフォルダ>" の 1 つでない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/check-written-ledger.mjs" "<仕様管理のフォルダ>" の形で、もう一度実行する');
    process.exit(2);
  }
  const r = checkWritten(args[0]);
  if (r.errors.length > 0) throw new LedgerError(1, `書いたファイルが決まりに合わない(${r.errors.join('、')})`, '外れた箇所の前の step を、もう一度実行する');
  console.log(JSON.stringify({ 要確認の件数: r.要確認, 仕様の件数: r.仕様 }));
}
if (isMain(import.meta.url)) guard(main);
