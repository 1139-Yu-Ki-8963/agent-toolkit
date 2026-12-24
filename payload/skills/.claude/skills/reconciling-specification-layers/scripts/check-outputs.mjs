#!/usr/bin/env node
// 目的: 指摘の引用がそのファイルのその行にあることと、仕様管理のフォルダに書いた spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json が決めた形に合うかを確かめる。4 つのファイルがあること、spec.sql が spec.db の .dump と同じ文字であること、仕様管理票.html が spec.db から作り直した中身と同じで、外のファイルへの参照を持たず、表の見出しが 8 列で、上の 1 行が「要確認 <件数> 件(仕様 <件数> 件)」の形で、欄の疎通の記号が ●、−、✕、対象外、空の欄のどれかで空の欄は左の列に ✕ か対象外の欄がある欄だけで、機能の行が要確認の多い順であること、検査の指摘.sarif.json が JSON として読め、SARIF 2.1.0 の形(references/検査の指摘.schema.json に合う。shape-guard.mjs 経由の check-shape.mjs と同じ確かめ(Ajv)で、必須の欄、型、空でないこと、決まった値の選択肢、閉じた形を確かめる)で、results のうち baselineState が absent でない件数が spec.db の今の回の検査の結果の抜けの件数とずれの件数の合計と一致し、spec.db から作り直した中身と同じであること
// 引数: "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダのパス>" --code "<コードのフォルダのパス>" --tests "<テストのフォルダのパス>"
// 読むもの: <仕様管理のフォルダ> の spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json、../references/検査の指摘.schema.json、../references/検査の記録.schema.json、../references/問い合わせの中身.schema.json、../references/検査の指摘.つながり.json、指摘の引用が指す文書、コード、テスト、../assets/ledger-template.html、../assets/skill-output.css、../assets/skill-output-theme.js、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: 標準出力に JSON({"要確認の件数", "仕様の件数"})。外れたときは、標準エラーに「理由: 」(外れた箇所の一覧)と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は決めた形に合う。1 は spec.db を読めないか、版がスキルの版と違うか、spec.db に書き出しを決めていない表があるか、外れる箇所があるか、回の検査の記録か「同じ仕様か」の問い合わせの中身が形に合わないか、形を確かめる Ajv を読めない。2 は引数の誤り。5 は node:sqlite を使えない
import fs from 'node:fs';
import path from 'node:path';
import { dumpLedgerSql } from './dump-ledger-sql.mjs';
import { LedgerError, currentRunId, guard, isMain, requireSqlite } from './ledger-db.mjs';
import { renderLedgerHtml, verifyLedgerHtml } from './render-ledger-html.mjs';
import { evaluate, previousFindings } from './check-layers.mjs';
import { dropCurrentView } from './read-current-entries.mjs';
import { openSpecDb, readRunRecord } from './check-inputs.mjs';
import { buildSarif } from './write-results.mjs';
import { checkShape } from './shape-guard.mjs';
import { LINK_LIST_SCHEMA, checkLinks } from './check-links.mjs';
import { loadAjv } from './load-ajv.mjs';
import { parseArgs } from './parse-sources.mjs';

const LINK_LIST = new URL('../references/検査の指摘.つながり.json', import.meta.url);

// つながりの一覧を読み、check-links.mjs の一覧の形で確かめる。引用を 1 件も確かめないまま合格しないように、外れたら止まる
function readLinkList() {
  let lines;
  let list;
  try {
    list = JSON.parse(fs.readFileSync(LINK_LIST, 'utf8'));
    const { Ajv } = loadAjv();
    const validate = new Ajv({ strict: true, allErrors: true, discriminator: true }).compile(LINK_LIST_SCHEMA);
    lines = validate(list) ? [] : validate.errors.map((e) => `${e.instancePath || '/'}: ${e.message}`);
    if (lines.length === 0 && (list.つながり.length !== 1 || list.つながり[0].種類 !== '引用')) lines = ['/つながり: 種類が「引用」の 1 件でない'];
  } catch (e) { lines = [e.message]; }
  if (lines.length > 0) throw new LedgerError(1, `references/検査の指摘.つながり.json の形の確かめに外れた(${lines.join(' ')})`, 'スキルを入れ直し、step 1-2 からやり直して前提ツール(ajv、ajv-formats、ajv-keywords)を確かめてから、もう一度実行する');
  return list;
}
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

// つながりの一覧の欄の場所(「/」で区切った名前の並び)をたどって、値を取り出す。場所に値がなければ undefined を返す
const valueAt = (root, place) => place.split('/').slice(1).reduce((v, key) => v?.[key], root);

// SARIF の結果 1 件を、番号、ファイル、行、引用にする。どの欄がファイル、行、引用かは、つながりの一覧 link から読む。欄「引用の番号」を持つ結果の引用は、その番号の結果が持つ文にする。配列がないときの外れは、形の確かめが出す
function quotesOfSarif(sarif, link) {
  const results = valueAt(sarif, link.配列);
  if (!Array.isArray(results)) return [];
  const texts = new Map(results.map((r) => [r?.properties?.番号, valueAt(r, link.引用の欄)]));
  return results.map((r) => {
    const from = r?.properties?.引用の番号;
    return { 番号: r?.properties?.番号, absent: r?.baselineState === 'absent', from, file: valueAt(r, link.ファイルの欄), line: valueAt(r, link.行の欄), quote: from === undefined ? valueAt(r, link.引用の欄) : texts.get(from) };
  });
}

// 指摘の引用が、そのファイルのその行にあるかを確かめる
function checkQuotes(findings, sarif, folders) {
  const list = readLinkList();
  const errors = [];
  const [link] = list.つながり;
  const all = quotesOfSarif(sarif, link);
  for (const q of all) if (q.from !== undefined && !q.quote) errors.push(`指摘 ${q.番号} の欄「引用の番号」が指す ${q.from} が、引用の文を持たない`);
  // 前の回だけの結果(absent)は、引用の行が今のファイルにないので除く
  const quotes = new Map(all.filter((q) => !q.absent).map((q) => [q.番号, q]));
  for (const x of findings) {
    // 今の文書にない仕様の指摘と、「同じ仕様か」の問い合わせ中の仕様の指摘と、場所か引用を持たない指摘は、突き合わせる行がないので除く
    if (x.不在 || !x.file || !x.line || norm(x.quote ?? '') === '') continue;
    const f = quotes.get(x.番号);
    // つながりの一覧の場所が SARIF の欄と合わないときに、引用を確かめないまま合格しないように、値がなければ外れにする
    if (typeof f?.file !== 'string' || f.file === '' || !f.line || norm(f.quote ?? '') === '') { errors.push(`指摘 ${x.番号} のファイル、行、引用のどれかが、検査の指摘.sarif.json の、つながりの一覧の場所にない`); continue; }
    // ファイルのパスは「指定されたフォルダの名前/中の相対パス」の形なので、先頭の名前が合うフォルダの親を、パスの起点にする
    const bases = folders.filter((d) => f.file.startsWith(`${path.basename(d)}/`)).map((d) => path.dirname(path.resolve(d)));
    const base = bases.find((b) => fs.existsSync(path.join(b, f.file)));
    if (!base) { errors.push(`指摘 ${f.番号} のファイル ${f.file} が、指定されたフォルダにない`); continue; }
    // 改行の形(CRLF と LF)が違っても、指摘の行の番号で同じ行を取り出すために、どちらの改行でも分ける
    const line = fs.readFileSync(path.join(base, f.file), 'utf8').split(/\r?\n/)[f.line - 1] ?? '';
    // check-links.mjs は項目の直下の欄だけを読むので、一覧の欄の場所の文字列を、そのまま欄の名前にした 1 段の項目にして渡す
    const items = quotePieces(f.quote, line).map((q) => ({ [link.ファイルの欄]: f.file, [link.行の欄]: f.line, [link.引用の欄]: q }));
    errors.push(...checkLinks(list, { runs: [{ results: items }] }, base).map((m) => `指摘 ${f.番号} の引用(${m})`));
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
    const stored = runId === null ? {} : readRunRecord(db, runId).検査の結果;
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
    let sarif;
    try { sarif = JSON.parse(fs.readFileSync(sarifFile, 'utf8')); } catch (e) { errors.push(`${sarifFile} を JSON として読めない(${String(e.message).split('\n')[0]})`); }
    if (sarif !== undefined) {
      // 書いた直後の形の確かめ。Ajv 一式が .tools/ にないときは、shape-guard.mjs が理由と次にすることを持つ誤りを投げて止まる
      const shape = checkShape('検査の指摘', sarif);
      errors.push(...shape.map((m) => `${sarifFile}${m}`));
      // 形に外れた欄をたどって途中で落ちないように、引用は、形に合うときだけ確かめる
      if (shape.length === 0) errors.push(...checkQuotes(r.findings, sarif, folders));
      const results = sarif?.runs?.[0]?.results;
      const current = Array.isArray(results) ? results.filter((x) => x?.baselineState !== 'absent') : results;
      if (sarif?.version !== '2.1.0' || !Array.isArray(results)) errors.push(`${sarifFile} が SARIF 2.1.0 の形(version と runs[0].results)でない`);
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
