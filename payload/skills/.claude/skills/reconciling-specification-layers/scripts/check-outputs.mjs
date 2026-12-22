#!/usr/bin/env node
// 目的: 仕様管理のフォルダに書いた spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json が決めた形に合うかを確かめる。4 つのファイルがあること、spec.sql が spec.db の .dump と同じ文字であること、仕様管理票.html が spec.db から作り直した中身と同じで、外のファイルへの参照を持たず、表の見出しが 8 列で、上の 1 行が「要確認 <件数> 件(仕様 <件数> 件)」の形で、欄の疎通の記号が ●、−、✕、対象外、空の欄のどれかで空の欄は左の列に ✕ か対象外の欄がある欄だけで、機能の行が要確認の多い順であること、検査の指摘.sarif.json が JSON として読め、SARIF 2.1.0 の形(references/検査の指摘.schema.json に合う。shape-guard.mjs 経由の check-shape.mjs と同じ確かめ(Ajv)で、必須の欄、型、空でないこと、決まった値の選択肢、閉じた形を確かめる)で、results のうち baselineState が absent でない件数が spec.db の今の回の検査の結果の抜けの件数とずれの件数の合計と一致し、spec.db から作り直した中身と同じであること
// 引数: "<仕様管理のフォルダ>"
// 読むもの: <仕様管理のフォルダ> の spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json、../references/検査の指摘.schema.json、../.tools/node_modules(Ajv 一式)
// 書くもの: 標準出力に JSON({"要確認の件数", "仕様の件数"})。外れたときは、標準エラーに「理由: 」(外れた箇所の一覧)と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は決めた形に合う。1 は外れる箇所がある。2 は node:sqlite を使えない、または引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { dumpLedgerSql } from './dump-ledger-sql.mjs';
import { LedgerError, currentRunId, guard, isMain, requireSqlite } from './ledger-db.mjs';
import { renderLedgerHtml, verifyLedgerHtml } from './render-ledger-html.mjs';
import { evaluate, previousFindings, runJson } from './check-layers.mjs';
import { dropCurrentView } from './read-current-entries.mjs';
import { openSpecDb } from './check-inputs.mjs';
import { buildSarif } from './write-results.mjs';
import { checkShape } from './shape-guard.mjs';

export function checkOutputs(dir) {
  const errors = [];
  const names = ['spec.db', 'spec.sql', '仕様管理票.html', '検査の指摘.sarif.json'];
  const [dbFile, sqlFile, htmlFile, sarifFile] = names.map((n) => path.join(dir, n));
  const missing = [dbFile, sqlFile, htmlFile, sarifFile].filter((f) => !fs.existsSync(f));
  for (const f of missing) errors.push(`${f} がない`);
  if (missing.length > 0) return { errors, 要確認: 0, 仕様: 0 };
  let db;
  try { db = openSpecDb(dbFile); } catch (e) { return { errors: [`${dbFile} を開けない(${e.reason ?? e.message})`], 要確認: 0, 仕様: 0 }; }
  let needs = 0;
  let total = 0;
  try {
    if (fs.readFileSync(sqlFile, 'utf8') !== dumpLedgerSql(db)) errors.push(`${sqlFile} が、${dbFile} の .dump の文字と違う`);
    const runId = currentRunId(db);
    const stored = runId === null ? {} : runJson(db, runId).検査の結果;
    if (!stored) errors.push(`${dbFile} の今の回に、検査の結果がない`);
    const r = evaluate(db);
    const again = renderLedgerHtml(db).html;
    const sarifAgain = `${JSON.stringify(buildSarif(r.findings, previousFindings(db, runId)), null, 2)}\n`;
    dropCurrentView(db);
    const html = fs.readFileSync(htmlFile, 'utf8');
    const v = verifyLedgerHtml(html);
    errors.push(...v.errors.map((m) => `${htmlFile}: ${m}`));
    needs = v.要確認;
    total = v.仕様;
    if (again !== html) errors.push(`${htmlFile} が、${dbFile} から作り直した中身と違う`);
    let sarif = null;
    try { sarif = JSON.parse(fs.readFileSync(sarifFile, 'utf8')); } catch (e) { errors.push(`${sarifFile} を JSON として読めない(${String(e.message).split('\n')[0]})`); }
    if (sarif !== null) {
      // 書いた直後の形の確かめ。Ajv 一式が .tools/ にないときは、shape-guard.mjs が理由と次にすることを持つ誤りを投げて止まる
      errors.push(...checkShape('検査の指摘', sarif).map((m) => `${sarifFile}${m}`));
      const results = sarif?.runs?.[0]?.results;
      const current = Array.isArray(results) ? results.filter((x) => x.baselineState !== 'absent') : results;
      if (sarif.version !== '2.1.0' || !Array.isArray(results)) errors.push(`${sarifFile} が SARIF 2.1.0 の形(version と runs[0].results)でない`);
      else {
        if (stored && current.length !== stored.抜け + stored.ずれ) errors.push(`${sarifFile} の results の件数 ${current.length} が、検査の結果の抜け ${stored.抜け} 件とずれ ${stored.ずれ} 件の合計と違う(absent の結果を除いて数えた)`);
        if (current.length !== r.findings.length) errors.push(`${sarifFile} の results の件数 ${current.length} が、spec.db から決め直した抜けとずれの合計 ${r.findings.length} 件と違う`);
      }
      if (fs.readFileSync(sarifFile, 'utf8') !== sarifAgain) errors.push(`${sarifFile} が、${dbFile} から作り直した中身と違う`);
    }
  } finally { db.close(); }
  return { errors, 要確認: needs, 仕様: total };
}

function main() {
  requireSqlite();
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error('理由: 書いたファイルを確かめるスクリプトの引数が、"<仕様管理のフォルダ>" の 1 つでない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/check-outputs.mjs" "<仕様管理のフォルダ>" の形で、もう一度実行する');
    process.exit(2);
  }
  const r = checkOutputs(args[0]);
  if (r.errors.length > 0) throw new LedgerError(1, `書いたファイルが決めた形に合わない(${r.errors.join('、')})`, '外れた箇所が指すファイルを確かめ、疎通、抜け、ずれを決める step から、もう一度実行する');
  console.log(JSON.stringify({ 要確認の件数: r.要確認, 仕様の件数: r.仕様 }));
}
if (isMain(import.meta.url)) guard(main);
