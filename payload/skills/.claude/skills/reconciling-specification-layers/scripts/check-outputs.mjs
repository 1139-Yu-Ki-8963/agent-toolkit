#!/usr/bin/env node
// 目的: 指摘の引用がそのファイルのその行にあることと、仕様管理のフォルダに書いた spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json が決めた形に合うかを確かめる。4 つのファイルがあること、spec.sql が spec.db の .dump と同じ文字であること、仕様管理票.html が spec.db から作り直した中身と同じで、外のファイルへの参照を持たず、表の見出しが 8 列で、上の 1 行が「要確認 <件数> 件(仕様 <件数> 件)」の形で、欄の疎通の記号が ●、−、✕、対象外、空の欄のどれかで空の欄は左の列に ✕ か対象外の欄がある欄だけで、機能の行が要確認の多い順であること、検査の指摘.sarif.json が JSON として読め、SARIF 2.1.0 の形(references/検査の指摘.schema.json に合う。shape-guard.mjs 経由の check-shape.mjs と同じ確かめ(Ajv)で、必須の欄、型、空でないこと、決まった値の選択肢、閉じた形を確かめる)で、results のうち baselineState が absent でない件数が spec.db の今の回の検査の結果の抜けの件数とずれの件数の合計と一致し、spec.db から作り直した中身と同じであること
// 引数: "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダのパス>" --code "<コードのフォルダのパス>" --tests "<テストのフォルダのパス>"
// 読むもの: <仕様管理のフォルダ> の spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json、../references/検査の指摘.schema.json、../references/検査の指摘.つながり.json、指摘の引用が指す文書、コード、テスト、../assets/ledger-template.html、../assets/skill-output.css、../assets/skill-output-theme.js、../.tools/node_modules(Ajv 一式)
// 書くもの: 標準出力に JSON({"要確認の件数", "仕様の件数"})。外れたときは、標準エラーに「理由: 」(外れた箇所の一覧)と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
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
import { checkLinks } from './check-links.mjs';
import { parseArgs } from './parse-sources.mjs';

const LINK_LIST = new URL('../references/検査の指摘.つながり.json', import.meta.url);
// 引用とファイルの行が、空白の数と種類(タブなど)の違いで不一致にならないように、続く空白を 1 つにして前後の空白を除く
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

// 指摘の引用を、ファイルの 1 行と突き合わせる形にする。表の行はセルごと、続きの行がある箇条書きは先頭の行の文にする
function quotePieces(quote, line) {
  if (line.trim().startsWith('|')) return quote.split(' | ').filter((c) => norm(c) !== '');
  if (norm(line).includes(norm(quote))) return [quote];
  // 続きの行がある箇条書きは引用が先頭の行より長くなるので、行頭の記号と番号を除いた本文を取り出す
  const li = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line);
  if (li && norm(li[1]) !== '' && norm(quote).startsWith(norm(li[1]))) return [li[1]];
  return [quote];
}

// 指摘の引用が、そのファイルのその行にあるかを確かめる。ファイルのパスは「指定されたフォルダの名前/中の相対パス」の形で持つ
// つながりの一覧の欄「引用の元」が指す SARIF の欄を読み、結果 1 件を番号、ファイル、行、引用にする
function quotesOfSarif(list, sarif) {
  const at = (v, pointer) => pointer.slice(1).split('/').reduce((x, k) => x?.[k], v);
  const m = list.引用の元;
  // 前の回だけの結果(absent)は、引用の行が今のファイルにない
  return (at(sarif, m.配列) ?? []).filter((r) => r.baselineState !== 'absent').map((r) => ({ 番号: at(r, m.番号の欄), file: at(r, m.ファイルの欄), line: at(r, m.行の欄), quote: at(r, m.引用の欄) }));
}

function checkQuotes(findings, sarif, folders) {
  const list = JSON.parse(fs.readFileSync(LINK_LIST, 'utf8'));
  const errors = [];
  const absent = new Set(findings.filter((f) => f.不在).map((f) => f.番号));
  for (const f of quotesOfSarif(list, sarif)) {
    if (absent.has(f.番号) || !findings.some((x) => x.番号 === f.番号) || !f.file || !f.line || norm(f.quote ?? '') === '') continue;
    const bases = folders.filter((d) => f.file.startsWith(`${path.basename(d)}/`)).map((d) => path.dirname(path.resolve(d)));
    const base = bases.find((b) => fs.existsSync(path.join(b, f.file)));
    if (!base) { errors.push(`指摘 ${f.番号} のファイル ${f.file} が、指定されたフォルダにない`); continue; }
    const line = fs.readFileSync(path.join(base, f.file), 'utf8').split(/\r?\n/)[f.line - 1] ?? '';
    const items = quotePieces(f.quote, line).map((q) => ({ ファイル: f.file, 行: f.line, 引用: q }));
    errors.push(...checkLinks(list, { 引用: items }, base).map((m) => `指摘 ${f.番号} の引用(${m})`));
  }
  return errors;
}

export function checkOutputs(dir, folders) {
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
      errors.push(...checkQuotes(r.findings, sarif, folders));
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
  const a = parseArgs(args, ['--docs', '--code', '--tests']);
  if (!a || a.pos.length !== 1 || !a.named['--docs'] || !a.named['--code'] || !a.named['--tests']) {
    console.error('理由: 書いたファイルを確かめるスクリプトの引数が、"<仕様管理のフォルダ>" と --docs、--code、--tests の 3 つのフォルダでない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/check-outputs.mjs" "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダのパス>" --code "<コードのフォルダのパス>" --tests "<テストのフォルダのパス>" の形で、もう一度実行する');
    process.exit(2);
  }
  const r = checkOutputs(a.pos[0], [a.named['--docs'], a.named['--code'], a.named['--tests']]);
  if (r.errors.length > 0) throw new LedgerError(1, `書いたファイルが決めた形に合わない(${r.errors.join('、')})`, '外れた箇所が指すファイルを確かめ、疎通、抜け、ずれを決める step から、もう一度実行する');
  console.log(JSON.stringify({ 要確認の件数: r.要確認, 仕様の件数: r.仕様 }));
}
if (isMain(import.meta.url)) guard(main);
