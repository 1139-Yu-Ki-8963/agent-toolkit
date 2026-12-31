#!/usr/bin/env node
// 目的: 仕様台帳を検査する手順の動作を、第 1 引数の名前で呼び分ける 1 本
// 引数: <動作の名前> のあとに、動作ごとの引数(各部の「引数」の行)
// 読むもの: 動作ごと(各部の「読むもの」の行)
// 書くもの: 動作ごと(各部の「書くもの」の行)
// 終了コード: 各部の「終了コード」の行。第 1 引数が動作の名前でないときは 2。どの部も、前提ツール(Ajv 一式)を読めないときは 127(本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く)
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LedgerError, SCHEMA_VERSION, guard, openLedger, readReadingConfig, requireSqlite, dumpLedgerSql, parseArgs, LAYERS, addRun, allSpecs, ensureWorkTables, parseSources, inquiryOf, matchEntries, COLS, absentCols, decideMarks, summarize, currentRunId, fingerprint, normText, renderLedgerHtml, verifyLedgerHtml, indexLayer } from '../../共通/scripts/台帳の部品.mjs';
import { fileQuote } from '../../共通/scripts/fingerprint.mjs';
import { linkListSchema, judgeSync, loadAjv } from '../../共通/scripts/shared/確かめる.mjs';
import { fileURLToPath } from 'node:url';

export * from '../../共通/scripts/台帳の部品.mjs';
import { guard as __guard, parseSourcesMain as __parseSourcesMain } from '../../共通/scripts/台帳の部品.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 動作を選ぶ, 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';
import { SARIFの版 } from '../../共通/scripts/shared/決まった値.mjs';

// 合否は scripts/決まり/ の SQL が決める。外れは、SQL が書いた理由、次にすること、終了コードのまま止まる
const SKILL = fileURLToPath(new URL('..', import.meta.url));
function judge(name, inputs) {
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(SKILL, 'scripts', '決まり', `${name}.sql`), inputs });
  // 記録の確かめの理由は、NUL と片方だけのサロゲートを「U+E000 と 16 進 4 字」で持つので、元の字に戻す
  if (p) throw new LedgerError(p.終了, name === '記録の確かめ' ? p.理由.replace(/\uE000([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) : p.理由, p.直し方);
  return 出す物;
}

// ======== check-inputs
// 目的: 入力のフォルダと spec.db を確かめ、文書の読み方を決める。node:sqlite を使えない版では、理由「node を 22.5 以上にする」を出して終了コード 5 で止まる。設計の文書、コード、テストのフォルダを読めないとき、spec.db を読めないか版がスキルの版(整数 2)と違うとき、spec.db に spec.sql への書き出しを決めていない表があるとき、前の回の読み方が JSON として読めないか形のファイル ../共通/references/文書の読み方の設定.schema.json に合わないとき、どれかの回の検査の記録が形のファイル references/検査の記録.schema.json に合わないとき、理由と次にすることを出して終了コード 1 で止まる。文書の読み方は、spec.db の前の回の run の reading_config、既定の値の順に決める(既定の値は、文書のフォルダの下の 要件/、基本設計/、詳細設計/ と、テストのフォルダの下の unit/、integration/、e2e/、見出しの深さ 1、文書の番号の形 [A-Z]{1,4}-[0-9]{1,5})。ほかのスクリプトが、回の検査の記録(run の reading_config の欄「読んだ件数」「検査の結果」と、表 finding_record の指摘の記録)を、形のファイル references/検査の記録.schema.json で確かめて読み書きする部品と、書いたときの spec.db の中身の指紋を回の欄「書いた中身の指紋」に残し、次に書く前に今の中身と比べる部品も持つ
// 引数: "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>"
// 読むもの: 3 つのフォルダ(読めるかだけ)、<仕様管理のフォルダ>/spec.db(文書の読み方と検査の記録は run と finding_record、書き出せるかの確かめは全部の表)、../../共通/references/文書の読み方の設定.schema.json、../references/検査の記録.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(前の回の読み方の欄を確かめるあいだだけ作り、終わる前に消す)。標準出力に JSON({"確定した入力": {"spec.db のパス", "仕様管理のフォルダ", "設計の文書のフォルダのパス", "コードのフォルダのパス", "テストのフォルダのパス", "設定の出どころ", "設定"}})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。標準出力の JSON は、欄「スキルの版」も持つ
// 終了コード: 0 は確かめた。1 はフォルダか spec.db に誤りがある。2 は引数の誤り。5 は node:sqlite を使えない
const READING_KEYS = ['版', '文書のフォルダ', 'テストのフォルダ', '見出しの深さ', '文書の番号の形'];
const SEAL_KEY = '書いた中身の指紋';
const RECORD_KEYS = ['読んだ件数', '検査の結果', '指摘の記録', SEAL_KEY];

// 前の版が欄 fp と fpTarget、指紋で書いた指摘の記録を、作り方の版を名前に持つ今の欄に直す。欄 fp が 16 桁の 16 進の記録は、引用の指紋を今の作り方で作り直す(引用が同じ指摘を、変わった指摘と取り違えないため)。前の版の記録は、指す欄かつながりを持たないので、欄 target を null にする
function currentFinding(old) {
  if (old === null || typeof old !== 'object' || !Object.hasOwn(old, 'fp')) return old;
  const { fp, fpTarget, ...rest } = old;
  let quote = old.quote;
  let now = fp;
  // 前の版の引用の指紋は 16 桁の 16 進で、今の指紋は先頭に fileQuote/v1: を持つので、この形で見分ける
  if (/^[0-9a-f]{16}$/.test(fp ?? '')) {
    // 前の版の記録のコードの引用は、工程の名前を先頭に持つので、文書でないファイルのずれだけ、名前を外す
    const code = old.rule === 'spec-drift' && !/\.(md|markdown|txt)$/i.test(old.file ?? '');
    // 引用がファイルの行にある名前だけになるように、先頭の工程の名前と空白を除く
    quote = code ? String(old.quote ?? '').replace(/^(関数|単体テスト|結合テスト|総合テスト) /, '') : old.quote;
    now = fileQuote(old.file, quote);
  }
  return { ...rest, file: old.file || null, line: old.line ?? null, quote: quote || null, 'fileQuoteTarget/v1': fpTarget, 'fileQuote/v1': now, target: null };
}
function currentRecord(picked) {
  const out = { ...picked };
  const r = picked.検査の結果;
  // 前の版が書いた欄「指紋」は、今の形のファイルが受け付けないので、作り方の版を名前に持つ欄 fileQuoteTarget/v1 に置き換える
  if (r !== null && typeof r === 'object' && Object.hasOwn(r, '指紋')) {
    const { 指紋, ...rest } = r;
    out.検査の結果 = { ...rest, 'fileQuoteTarget/v1': 指紋 };
  }
  if (Array.isArray(picked.指摘の記録)) out.指摘の記録 = picked.指摘の記録.map(currentFinding);
  return out;
}

// 指摘 1 件ごとの記録の表。引用の文を JSON で持つのを 検査の指摘.sarif.json だけにするために、記録は run の JSON でなく表に持つ。前の版の spec.db にはこの表がないので、書くときに作る。番号や指紋の形は、readRunRecords が形のファイルで確かめる
const FINDING_TABLE = 'CREATE TABLE IF NOT EXISTS finding_record(run_id INTEGER NOT NULL, no TEXT NOT NULL, target_fp TEXT NOT NULL, quote_fp TEXT NOT NULL, target TEXT NOT NULL, rule TEXT NOT NULL, file TEXT, line INTEGER, quote TEXT, message TEXT NOT NULL)';
const FINDING_INDEX = 'CREATE INDEX IF NOT EXISTS i_finding_record_run ON finding_record(run_id)';
const hasFindingTable = (db) => db.prepare("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'finding_record'").get() !== undefined;
// 回ごとの検査の記録を、形のファイルで確かめて、回の番号ごとの Map で返す。欄「読んだ件数」と「検査の結果」は run の reading_config から、欄「指摘の記録」は表 finding_record から読む(表に行がない回では、前の版が reading_config に書いた記録を読む)。検査の欄を持たない回は入れない。読めない回と形に合わない回では、前の回の指摘を失ったまま進まないように止まる
// JSON の組でなければ null
function parseObject(text) {
  try {
    const raw = JSON.parse(text);
    return raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  } catch { return null; }
}
function readRunRecords(db, runIds) {
  const get = db.prepare('SELECT reading_config FROM run WHERE run_id = ?');
  // 書いたときの指摘の並びのまま返すために、行を入れた順に並べる
  const findings = hasFindingTable(db) ? db.prepare('SELECT no, target_fp, quote_fp, target, rule, file, line, quote, message FROM finding_record WHERE run_id = ? ORDER BY rowid') : null;
  const records = new Map();
  const texts = [];
  for (const runId of runIds) {
    const text = get.get(runId).reading_config;
    // 決まりが JSON.parse と同じ読み方で見るように、NULL と BLOB も、JSON.parse が受け取るのと同じ字にして渡す
    texts.push({ id: runId, 文: String(text) });
    const raw = parseObject(text);
    // 読めない回より後の回は読まない(止まる理由は決まりが書く)
    if (!raw) break;
    const picked = Object.fromEntries(RECORD_KEYS.filter((k) => Object.hasOwn(raw, k)).map((k) => [k, raw[k]]));
    const rows = findings?.all(runId) ?? [];
    if (rows.length > 0) picked.指摘の記録 = rows.map((r) => ({ 番号: r.no, 'fileQuoteTarget/v1': r.target_fp, 'fileQuote/v1': r.quote_fp, target: r.target, rule: r.rule, file: r.file, line: r.line, quote: r.quote, message: r.message }));
    if (Object.keys(picked).length > 0) records.set(runId, currentRecord(picked));
  }
  // 回が増えても待ち時間が延びないように、全部の回の記録を 1 つの一覧にして、1 回で確かめる
  const value = records.size === 0 ? null : JSON.stringify([...records.values()]);
  judge('記録の確かめ', { 検査の記録: { 中身: { 回: texts, 記録の回: [...records.keys()], 値: value } } });
  return records;
}
// run の 1 行の検査の記録。検査の欄を持たない回は空の組
const readRunRecord = (db, runId) => readRunRecords(db, [runId]).get(runId) ?? {};
// spec.db の全部の表の中身から作る指紋。欄「書いた中身の指紋」自身を中身に入れると、書いた値と比べられないので、その回の欄を一時に外して作り、外した行を元に戻す
function contentSeal(db, runId) {
  db.exec('SAVEPOINT content_seal');
  try {
    const { [SEAL_KEY]: _, ...rest } = JSON.parse(db.prepare('SELECT reading_config FROM run WHERE run_id = ?').get(runId).reading_config);
    db.prepare('UPDATE run SET reading_config = ? WHERE run_id = ?').run(JSON.stringify(rest), runId);
    return crypto.createHash('sha256').update(dumpLedgerSql(db)).digest('hex');
  } finally { db.exec('ROLLBACK TO content_seal'); db.exec('RELEASE content_seal'); }
}
// spec.db の今の中身が、このスキルが最後に書いた中身と同じかを確かめる。違うときは、ほかの人の変更を聞かずに消さないように、書かずに止まる
function requireUnchanged(db, runId, specDb) {
  // 比べるだけでファイルが変わらないように、指紋を作るあいだの変更を取引ごと戻す
  db.exec('BEGIN');
  let now;
  try { now = contentSeal(db, runId); } finally { db.exec('ROLLBACK'); }
  const written = readRunRecord(db, runId)[SEAL_KEY];
  judge('入力の確かめ', { 封: { 中身: { 道: specDb, 書いた: written, 今: now } } });
}
// run の 1 行の reading_config に検査の欄を書き足し、書いた直後に読み直して形を確かめる。findings を渡すと、その回の指摘の記録の表の行も同じ取引で書き直す。形に合わないときは、書く前に戻して止まる
function writeRunRecord(db, runId, added, findings) {
  db.exec('BEGIN');
  try {
    if (findings) {
      db.exec(FINDING_TABLE);
      db.exec(FINDING_INDEX);
      db.prepare('DELETE FROM finding_record WHERE run_id = ?').run(runId);
      const put = db.prepare('INSERT INTO finding_record(run_id, no, target_fp, quote_fp, target, rule, file, line, quote, message) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const f of findings) put.run(runId, f.番号, f['fileQuoteTarget/v1'], f['fileQuote/v1'], f.target, f.rule, f.file, f.line, f.quote, f.message);
    }
    const raw = JSON.parse(db.prepare('SELECT reading_config FROM run WHERE run_id = ?').get(runId).reading_config);
    // 前の版が書いた回を決め直すときに、古い記録を読まないように、run の JSON の記録を除く
    if (findings) delete raw.指摘の記録;
    db.prepare('UPDATE run SET reading_config = ? WHERE run_id = ?').run(JSON.stringify({ ...raw, ...added }), runId);
    // 次に書く前に、今の中身が最後に書いた中身と同じかを比べられるように、書いた中身の指紋を残す
    const written = JSON.parse(db.prepare('SELECT reading_config FROM run WHERE run_id = ?').get(runId).reading_config);
    db.prepare('UPDATE run SET reading_config = ? WHERE run_id = ?').run(JSON.stringify({ ...written, [SEAL_KEY]: contentSeal(db, runId) }), runId);
    readRunRecord(db, runId);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// 読み方の欄を持つ最後の回の reading_config(検査の追記を除いた読み方の欄)を、形のファイルと、設定のファイルと同じ確かめに通す。違うフォルダの読み方で検査を進めないように、読めない回と形に合わない回では、古い回や既定の値に進まずに止まる
function readPreviousRun(db) {
  // 読み方の欄を持つ最後の回で止められるように、新しい回から順に見る
  for (const row of db.prepare('SELECT run_id, reading_config FROM run ORDER BY run_id DESC').all()) {
    const raw = parseObject(row.reading_config);
    const picked = raw && Object.fromEntries(READING_KEYS.filter((k) => Object.hasOwn(raw, k)).map((k) => [k, raw[k]]));
    if (picked && Object.keys(picked).length === 0) continue;
    const facts = { id: row.run_id, 文: String(row.reading_config) };
    judge('記録の確かめ', { 前の回: { 中身: { ...facts, 値: picked ? JSON.stringify(picked) : null } } });
    let reading;
    if (picked) {
      const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'reading-'));
      try {
        const f = path.join(dir, 'reading.json');
        fs.writeFileSync(f, JSON.stringify(picked));
        reading = readReadingConfig(f);
      } catch (e) {
        if (!(e instanceof LedgerError)) throw e;
        judge('記録の確かめ', { 前の回: { 中身: { ...facts, 誤り: e.reason } } });
      } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    }
    return reading;
  }
  return null;
}

// 文書の読み方を、前の回、既定の値の順に決める。step 2-3 と step 3-1 が同じ関数を呼ぶ
function resolveReading(db) {
  const prev = db ? readPreviousRun(db) : null;
  if (prev) return { reading: prev, source: '前の回' };
  return { reading: readReadingConfig(null), source: '既定の値' };
}

// spec.db を開く。読めないときと、版がスキルの版と違うときは、決まりが理由を決めて止める
function openSpecDb(specDb) {
  const facts = { 道: specDb, ある: fs.statSync(specDb, { throwIfNoEntry: false })?.isFile() ?? false, スキルの版: SCHEMA_VERSION };
  let db;
  try { if (facts.ある) db = openLedger(specDb); } catch (e) {
    if (!(e instanceof LedgerError)) throw e;
    facts.誤り = e.reason;
  }
  if (!db) judge('入力の確かめ', { 台帳: { 中身: facts } });
  return db;
}

function checkInputsMain() {
  requireSqlite();
  const a = parseArgs(process.argv.slice(2), ['--docs', '--code', '--tests']);
  const readable = (d) => { try { fs.readdirSync(d); return true; } catch { return false; } };
  judge('入力の確かめ', { 引数: { 中身: a && { ...a, 読める: ['--docs', '--code', '--tests'].map((k) => readable(a.named[k])) } } });
  const specDir = a.pos[0];
  const specDb = path.join(specDir, 'spec.db');
  const db = openSpecDb(specDb);
  let resolved;
  try {
    // 今の回を足したあとの spec.sql の書き出しで止まらないように、書き出しを決めていない表がないことを、ここで確かめる(書き出した文字は使わない)
    dumpLedgerSql(db);
    resolved = resolveReading(db);
    // spec.db に今の回を足す前に止まれるように、全部の回の検査の記録も、ここで確かめる。形に合わない回が 2 つ以上あるときに、いつも同じ回を理由に出すために、回の番号の順に並べる
    readRunRecords(db, db.prepare('SELECT run_id FROM run ORDER BY run_id').all().map((r) => r.run_id));
  } finally { db.close(); }
  console.log(JSON.stringify({
    確定した入力: {
      'spec.db のパス': specDb,
      仕様管理のフォルダ: specDir,
      設計の文書のフォルダのパス: a.named['--docs'],
      コードのフォルダのパス: a.named['--code'],
      テストのフォルダのパス: a.named['--tests'],
      設定の出どころ: resolved.source,
      設定: resolved.reading,
      スキルの版: SCHEMA_VERSION,
    },
  }));
}

// ======== read-current-entries
// 目的: 今の設計の文書(.md、.markdown、.txt)、コード(JavaScript と TypeScript の関数)、テスト(JavaScript と TypeScript のテストケース)を読み直し、spec.db に今の回を追加する。前の回の行を残して run に 1 行を足し、code_symbol、test_case、source_file を今の読み直しの結果にし、今の記載を entry_now に書く。新しい番号を振らず、requirement、basic_design、detailed_design の行を変えない。コードの関数の直前のコメント `// @impl DD-00001`、単体テストの名前の `[DD-00001]`、結合テストの名前の基本設計の番号、総合テストの名前の要件の番号と、文書の中の上流の番号を読み、番号でつないだつながり(origin が「番号」)を作り直す(人が承認したつながりは変えない)。今の回の読んだ件数は run の reading_config(JSON)の欄「読んだ件数」に書く。今の回は 1 つの取引として spec.db と同じフォルダの一時のファイルに作り、成功したときだけ spec.db と置き換える。結び付けは、仕様管理票を作るスキルの番号の振りと同じ決め方(文の指紋が同じなら同じ番号、文書の番号が同じで文の重なりが 0.5 以上なら引き継ぎ、決まらない形は「同じ仕様か」の問い合わせとして pending に書く)で行い、結び付かない記載は、番号のない新しい記載として entry_now に残す。承認を変えない。探す範囲は、設計の文書のフォルダの下の .md、.markdown、.txt のファイルと、コードとテストのフォルダの下の .js、.jsx、.mjs、.cjs、.ts、.tsx のファイルで、どれも全階層とし、node_modules/、.git/、.tools/ と、名前が「.」で始まるファイルとフォルダを除く。設計の文書の要件の記載が 0 件のときは spec.db を変えずに止まり、コードとテストが 0 件のときは 0 件のまま続ける
// 引数: "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--overwrite]
// 読むもの: <仕様管理のフォルダ>/spec.db、設計の文書、コード、テストのフォルダの下のファイル、../../共通/references/文書の読み方の設定.schema.json、../references/検査の記録.schema.json、../references/問い合わせの中身.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <仕様管理のフォルダ>/spec.db(今の回を足したもの)。途中の一時のファイル <仕様管理のフォルダ>/.spec.db.<プロセスの番号>.work(終わる前に消す)。環境変数 TMPDIR の下に、前の回の読み方の欄を確かめる一時のファイルを作り、終わる前に消す。標準出力に JSON({"今の回": {"回の番号", "工程ごとの読んだ件数", "読めなかった資料の件数"}})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は今の回を書いた。1 は spec.db を読めないか、版がスキルの版と違うか、要件の記載が 0 件か、フォルダを読めないか、spec.db に今の回を書けないか、spec.db に書き出しを決めていない表があるか、前の回の読み方か今の回の検査の記録か「同じ仕様か」の問い合わせの中身が形に合わない。2 は引数の誤り。5 は node:sqlite を使えない。4 は spec.db があり、--overwrite がない(書かずに、上書きするパスを標準出力に出す)
// ---- 今の文書と結び付けた仕様の見え方(一時の表) ----
// requirement、basic_design、detailed_design と同じ名前の temp の表を作り、今の文書の中身(結び付いた記載)に置き換えて見せる。疎通の記号を決める固定の SQL と HTML の組み立ては、同じ名前の表を読むので、temp の表があるあいだは、今の文書と比べた結果になる。main の表は変えない
const VIEW_DDL = [
  'CREATE TEMP TABLE requirement(spec_no TEXT PRIMARY KEY, doc_no TEXT, status TEXT NOT NULL, created_run INTEGER NOT NULL, feature INTEGER, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT)',
  'CREATE TEMP TABLE basic_design(spec_no TEXT PRIMARY KEY, doc_no TEXT, status TEXT NOT NULL, created_run INTEGER NOT NULL, feature INTEGER, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT)',
  'CREATE TEMP TABLE detailed_design(spec_no TEXT PRIMARY KEY, doc_no TEXT, status TEXT NOT NULL, created_run INTEGER NOT NULL, feature INTEGER, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT)',
];
const VIEW_FILL = [
  `INSERT INTO temp.requirement SELECT r.spec_no, CASE WHEN e.entry_id IS NOT NULL THEN e.doc_no ELSE r.doc_no END,
     CASE WHEN r.status <> '有効' THEN r.status WHEN e.entry_id IS NOT NULL OR p.up_no IS NOT NULL THEN '有効' ELSE '削除' END,
     r.created_run, r.feature,
     CASE WHEN e.entry_id IS NOT NULL THEN e.doc ELSE r.doc END, CASE WHEN e.entry_id IS NOT NULL THEN e.line ELSE r.line END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.heading ELSE r.heading END, CASE WHEN e.entry_id IS NOT NULL THEN e.text ELSE r.text END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.fp ELSE r.fp END
   FROM main.requirement r LEFT JOIN main.entry_now e ON e.layer = '要件' AND e.spec_no = r.spec_no
   LEFT JOIN (SELECT DISTINCT json_extract(j.value, '$.spec_no') AS up_no FROM main.pending q, json_each(q.detail, '$.prev') j WHERE q.kind = '同じ仕様か') p ON p.up_no = r.spec_no`,
  `INSERT INTO temp.basic_design SELECT r.spec_no, CASE WHEN e.entry_id IS NOT NULL THEN e.doc_no ELSE r.doc_no END,
     CASE WHEN r.status <> '有効' THEN r.status WHEN e.entry_id IS NOT NULL OR p.up_no IS NOT NULL THEN '有効' ELSE '削除' END,
     r.created_run, r.feature,
     CASE WHEN e.entry_id IS NOT NULL THEN e.doc ELSE r.doc END, CASE WHEN e.entry_id IS NOT NULL THEN e.line ELSE r.line END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.heading ELSE r.heading END, CASE WHEN e.entry_id IS NOT NULL THEN e.text ELSE r.text END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.fp ELSE r.fp END
   FROM main.basic_design r LEFT JOIN main.entry_now e ON e.layer = '基本設計' AND e.spec_no = r.spec_no
   LEFT JOIN (SELECT DISTINCT json_extract(j.value, '$.spec_no') AS up_no FROM main.pending q, json_each(q.detail, '$.prev') j WHERE q.kind = '同じ仕様か') p ON p.up_no = r.spec_no`,
  `INSERT INTO temp.detailed_design SELECT r.spec_no, CASE WHEN e.entry_id IS NOT NULL THEN e.doc_no ELSE r.doc_no END,
     CASE WHEN r.status <> '有効' THEN r.status WHEN e.entry_id IS NOT NULL OR p.up_no IS NOT NULL THEN '有効' ELSE '削除' END,
     r.created_run, r.feature,
     CASE WHEN e.entry_id IS NOT NULL THEN e.doc ELSE r.doc END, CASE WHEN e.entry_id IS NOT NULL THEN e.line ELSE r.line END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.heading ELSE r.heading END, CASE WHEN e.entry_id IS NOT NULL THEN e.text ELSE r.text END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.fp ELSE r.fp END
   FROM main.detailed_design r LEFT JOIN main.entry_now e ON e.layer = '詳細設計' AND e.spec_no = r.spec_no
   LEFT JOIN (SELECT DISTINCT json_extract(j.value, '$.spec_no') AS up_no FROM main.pending q, json_each(q.detail, '$.prev') j WHERE q.kind = '同じ仕様か') p ON p.up_no = r.spec_no`,
];
const VIEW_DROP = ['DROP TABLE IF EXISTS temp.requirement', 'DROP TABLE IF EXISTS temp.basic_design', 'DROP TABLE IF EXISTS temp.detailed_design'];

function dropCurrentView(db) {
  for (const sql of VIEW_DROP) db.exec(sql);
}
// entry_now の結び付き(spec_no)と pending の問い合わせから、今の文書と比べた仕様の見え方を作る。結び付いた仕様は今の中身で「有効」、問い合わせ中の仕様は前の回の中身のまま「有効」、そのどちらでもない有効だった仕様は「削除」(文書から消えた仕様)にする
function createCurrentView(db) {
  dropCurrentView(db);
  for (const sql of VIEW_DDL) db.exec(sql);
  for (const sql of VIEW_FILL) db.exec(sql);
}

// ---- 今の記載と仕様の結び付け ----
// 仕様がつながる要件の番号(問い合わせ中の疎通の記号を、その要件の行に付けるため)。なければ null
function reqOfSpec(db, layer, no) {
  if (layer === '要件') return no;
  if (layer === '基本設計') return db.prepare("SELECT req FROM req_basic_link WHERE bd = ? AND state = '有効' LIMIT 1").get(no)?.req ?? null;
  return db.prepare("SELECT l.req AS req FROM basic_detail_link y JOIN req_basic_link l ON l.bd = y.bd AND l.state = '有効' WHERE y.dd = ? AND y.state = '有効' LIMIT 1").get(no)?.req ?? null;
}

// 「同じ仕様か」の問い合わせの中身(pending の欄 detail)を、形のファイルで確かめ、指す仕様と今の記載が spec.db にあることを確かめて、pending_id ごとの Map で返す。書いた直後と、読む直前に呼ぶ。外れたまま進むと、指摘の場所を取り違えるので、止まる
function readInquiries(db) {
  // 外れの文が言う並びの位置を、いつも同じ行に直せるように、番号の順に並べる
  const rows = db.prepare("SELECT pending_id, detail FROM pending WHERE kind = '同じ仕様か' ORDER BY pending_id").all();
  if (rows.length === 0) return new Map();
  const list = rows.map((r) => { try { return JSON.parse(r.detail); } catch { return undefined; } });
  // 問い合わせが増えても待ち時間が延びないように、全部の中身を 1 つの一覧にして、1 回で確かめる
  const value = list.includes(undefined) ? null : JSON.stringify(list);
  judge('記録の確かめ', { 問い合わせ: { 中身: {
    行: rows.map((r) => ({ id: r.pending_id, 文: String(r.detail) })),
    値: value,
    仕様: Object.fromEntries(LAYERS.map((l) => [l, allSpecs(db, l).map((x) => x.spec_no)])),
    記載: db.prepare('SELECT entry_id, layer FROM entry_now').all(),
  } } });
  return new Map(rows.map((r, i) => [r.pending_id, list[i]]));
}

// 結び付けの決め方(文の指紋、文書の番号と文の重なり、同じ仕様かの問い合わせ)は、仕様管理票を作るスキルの番号の振りと同じ、match-entries.mjs の 1 つの処理が決める。ここでは、結び付いた記載に前の番号を書き、問い合わせる組を pending に書くだけで、新しい番号を振らず、仕様の表を変えない
function matchCurrent(db) {
  const count = { 引き継いだ件数: 0, 変わったかもしれない組の件数: 0, 今の文書にない仕様の件数: 0, 番号のない新しい記載の件数: 0 };
  const setNo = db.prepare('UPDATE entry_now SET spec_no = ? WHERE entry_id = ?');
  const addPending = db.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('同じ仕様か', ?, ?, ?, NULL, ?, ?)");
  db.exec('BEGIN');
  try {
    db.exec("DELETE FROM pending WHERE kind = '同じ仕様か'");
    db.exec('UPDATE entry_now SET spec_no = NULL');
    for (const layer of LAYERS) {
      // 同じ文書から毎回同じ結び付けになるように、読み取った順に並べる
      const cur = db.prepare('SELECT entry_id, doc, line, heading, text, fp, doc_no FROM entry_now WHERE layer = ? ORDER BY entry_id').all(layer);
      const prevs = allSpecs(db, layer).filter((x) => x.status === '有効');
      const m = matchEntries(prevs, cur);
      for (const { cur: c, prev: p } of m.carries) { setNo.run(p.spec_no, c.entry_id); count.引き継いだ件数++; }
      for (const q of m.inquiries) {
        const { question } = inquiryOf(layer, q.form, q.prevs, q.curs);
        // 同じ文を 2 か所に持って食い違わないように、文は写さず、元の表の行を番号で指す
        const detail = { layer, form: q.form, prev: q.prevs.map((p) => ({ spec_no: p.spec_no })), cur: q.curs.map((c) => ({ entry_id: c.entry_id })) };
        addPending.run(layer === '要件' ? '基本設計' : layer, reqOfSpec(db, layer, q.prevs[0].spec_no), q.prevs[0].spec_no, question, JSON.stringify(detail));
        count.変わったかもしれない組の件数++;
      }
      count.今の文書にない仕様の件数 += m.gone.length;
      count.番号のない新しい記載の件数 += m.fresh.length;
    }
    readInquiries(db);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return count;
}

// ---- 番号でつなぐ ----
const PAIR_NAMES = ['要件と基本設計', '基本設計と詳細設計', '詳細設計とコード', '詳細設計と単体テスト', '基本設計と結合テスト', '要件と総合テスト'];
const TEST_UP = { 単体: '詳細設計', 結合: '基本設計', 総合: '要件' };
// 文書が独自に付けた番号(例: FEAT-12)もつながりに数えるために、スキルの番号(例: DD-00001)だけに絞らず、英字 1 から 4 字、ハイフン、数字 1 から 6 字の形を広く拾い、仕様の番号か文書の番号にあるものだけを使う
const REF_TOKEN = /[A-Za-z]{1,4}-[0-9]{1,6}/g;
// 今の文書の仕様(createCurrentView の後は今の中身)と、今のコード、テストに書かれた番号から、origin が「番号」のつながりを作り直す。人が承認したつながり(origin が「承認」)は残し、同じ組を番号で重ねてつながない
function linkByNumber(db, form) {
  // 前後が英数字の文字列を番号と取り違えないように、否定の先読みと後読みで番号の語だけを拾う
  const tokenRe = new RegExp(`(?<![A-Za-z0-9-])(?:REQ-[0-9]{4,}|BD-[0-9]{4,}|DD-[0-9]{5,}|${form})(?![0-9])`, 'g');
  const count = Object.fromEntries(PAIR_NAMES.map((n) => [n, 0]));
  db.exec('BEGIN');
  try {
    db.exec("DELETE FROM req_basic_link WHERE origin = '番号' AND state = '有効'");
    db.exec("DELETE FROM basic_detail_link WHERE origin = '番号' AND state = '有効'");
    db.exec("DELETE FROM detail_code_link WHERE origin = '番号' AND state = '有効'");
    db.exec("DELETE FROM test_link WHERE origin = '番号' AND state = '有効'");
    db.exec('UPDATE code_symbol SET ref_no = NULL');
    db.exec('UPDATE test_case SET ref_no = NULL');
    const req = indexLayer(db, '要件');
    const bd = indexLayer(db, '基本設計');
    const dd = indexLayer(db, '詳細設計');
    const docLinks = (down, up, insertSql, existingSql, label) => {
      const ins = db.prepare(insertSql);
      const seen = new Set(db.prepare(existingSql).all().map((r) => `${r.a}\u0000${r.b}`));
      for (const d of down.rows) {
        const own = d.doc_no;
        let first = true;
        // 1 つの文が 2 つ以上の仕様を参照することがあるので、文の中の番号の語を全部拾う
        for (const m of String(d.text ?? '').matchAll(tokenRe)) {
          // 文の先頭(区切りの記号 1 文字の後ろまで)にある自分の番号は、ほかの仕様への参照でないので飛ばす
          if (first && own && m[0] === own && m.index <= 1) { first = false; continue; }
          first = false;
          const u = up.resolve(m[0]);
          if (!u || seen.has(`${u.spec_no}\u0000${d.spec_no}`)) continue;
          seen.add(`${u.spec_no}\u0000${d.spec_no}`);
          ins.run(u.spec_no, d.spec_no, u.fp, d.fp);
          count[label]++;
        }
      }
    };
    docLinks(bd, req, "INSERT INTO req_basic_link(req, bd, req_fp, bd_fp, origin, approval_id) VALUES(?, ?, ?, ?, '番号', NULL)", 'SELECT req AS a, bd AS b FROM req_basic_link', '要件と基本設計');
    docLinks(dd, bd, "INSERT INTO basic_detail_link(bd, dd, bd_fp, dd_fp, origin, approval_id) VALUES(?, ?, ?, ?, '番号', NULL)", 'SELECT bd AS a, dd AS b FROM basic_detail_link', '基本設計と詳細設計');
    const seenCode = new Set(db.prepare('SELECT dd, sym_key FROM detail_code_link').all().map((r) => `${r.dd}\u0000${r.sym_key}`));
    const insCode = db.prepare("INSERT INTO detail_code_link(dd, sym_key, dd_fp, sym_fp, origin, approval_id) VALUES(?, ?, ?, ?, '番号', NULL)");
    const setSym = db.prepare('UPDATE code_symbol SET ref_no = ? WHERE sym_key = ?');
    for (const s of db.prepare('SELECT sym_key, fp, ref_raw FROM code_symbol WHERE ref_raw IS NOT NULL').all()) {
      const done = new Set();
      // 1 つのコメントが 2 つ以上の番号を持つことがあるので、番号の語を全部拾う
      for (const token of s.ref_raw.match(REF_TOKEN) ?? []) {
        const u = dd.resolve(token);
        if (!u || done.has(u.spec_no)) continue;
        if (done.size === 0) setSym.run(u.spec_no, s.sym_key);
        done.add(u.spec_no);
        if (seenCode.has(`${u.spec_no}\u0000${s.sym_key}`)) continue;
        insCode.run(u.spec_no, s.sym_key, u.fp, s.fp);
        count.詳細設計とコード++;
      }
    }
    const layers = { 詳細設計: dd, 基本設計: bd, 要件: req };
    const levelLabel = { 単体: '詳細設計と単体テスト', 結合: '基本設計と結合テスト', 総合: '要件と総合テスト' };
    const seenTest = new Set(db.prepare('SELECT spec_no, test_key FROM test_link').all().map((r) => `${r.spec_no}\u0000${r.test_key}`));
    const setTest = db.prepare('UPDATE test_case SET ref_no = ? WHERE test_key = ?');
    const insTest = db.prepare("INSERT INTO test_link(spec_no, level, test_key, spec_fp, test_fp, origin, approval_id) VALUES(?, ?, ?, ?, ?, '番号', NULL)");
    for (const t of db.prepare('SELECT test_key, level, fp, ref_raw FROM test_case WHERE ref_raw IS NOT NULL').all()) {
      const idx = layers[TEST_UP[t.level]];
      const done = new Set();
      // 1 つのテストの名前が 2 つ以上の番号を持つことがあるので、番号の語を全部拾う
      for (const token of t.ref_raw.match(REF_TOKEN) ?? []) {
        const u = idx.resolve(token);
        if (!u || done.has(u.spec_no)) continue;
        if (done.size === 0) setTest.run(u.spec_no, t.test_key);
        else if (!seenTest.has(`${u.spec_no}\u0000${t.test_key}`)) insTest.run(u.spec_no, t.level, t.test_key, u.fp, t.fp);
        done.add(u.spec_no);
        count[levelLabel[t.level]]++;
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return count;
}

// ---- 今の回を書く ----
function readCurrent(db, { docsDir, codeDir, testsDir, reading }) {
  ensureWorkTables(db);
  dropCurrentView(db);
  const runId = addRun(db, JSON.stringify(reading));
  const parsed = parseSources(db, { docsDir: path.resolve(docsDir), codeDir: path.resolve(codeDir), testsDir: path.resolve(testsDir), reading });
  const matched = matchCurrent(db);
  createCurrentView(db);
  const links = linkByNumber(db, reading.文書の番号の形);
  dropCurrentView(db);
  const byLayer = Object.fromEntries(db.prepare('SELECT layer, COUNT(*) AS n FROM entry_now GROUP BY layer').all().map((x) => [x.layer, Number(x.n)]));
  const byLevel = Object.fromEntries(db.prepare('SELECT level, COUNT(*) AS n FROM test_case GROUP BY level').all().map((x) => [x.level, Number(x.n)]));
  const read = {
    要件: byLayer.要件 ?? 0,
    基本設計: byLayer.基本設計 ?? 0,
    詳細設計: byLayer.詳細設計 ?? 0,
    コード: Number(db.prepare('SELECT COUNT(*) AS n FROM code_symbol').get().n),
    単体テスト: byLevel.単体 ?? 0,
    結合テスト: byLevel.結合 ?? 0,
    総合テスト: byLevel.総合 ?? 0,
    読めなかった資料: parsed.unreadable,
  };
  writeRunRecord(db, runId, { 読んだ件数: read });
  return { 回の番号: runId, 工程ごとの読んだ件数: read, 読めなかった資料の件数: parsed.unreadable, 要件の記載の件数: parsed.requirements, 結び付け: matched, つないだ件数: links };
}

// 使う人の確認(--overwrite)がないときに、書かずに出すパス(決まり/止まる条件.sql が決める)
const overwriteStop = (overwrite, files) => judge('止まる条件', { 事実: { 中身: { 段: '上書き', 上書き: overwrite, 違うファイル: files } } }).止める;

function readCurrentEntriesMain() {
  requireSqlite();
  const argv = process.argv.slice(2);
  const overwrite = argv.includes('--overwrite');
  const a = parseArgs(argv.filter((x) => x !== '--overwrite'), ['--docs', '--code', '--tests']);
  if (!a || a.pos.length !== 1 || !a.named['--docs'] || !a.named['--code'] || !a.named['--tests']) {
    console.error(止まる文('今の文書、コード、テストを読み直すスクリプトの引数が、"<仕様管理のフォルダ>" と --docs、--code、--tests の組でない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳の検査.mjs" read-current-entries "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--overwrite] の形で、もう一度実行する'));
    process.exit(2);
  }
  const specDir = a.pos[0];
  const specDb = path.join(specDir, 'spec.db');
  const readable = (d) => { try { return fs.statSync(d).isDirectory() && (fs.readdirSync(d), true); } catch { return false; } };
  for (const [name, dir] of [['設計の文書', a.named['--docs']], ['コード', a.named['--code']], ['テスト', a.named['--tests']]]) {
    if (!readable(dir)) throw new LedgerError(1, `今の文書、コード、テストを読めない(${dir})`, `${name}のフォルダのパスを確かめてから、もう一度実行する`);
  }
  // 今の回を追加すると spec.db の中身が必ず変わるので、使う人の確認(--overwrite)がないときは、書かずに上書きするパスを出す
  const stop = overwriteStop(overwrite, fs.existsSync(specDb) ? [specDb] : []);
  if (stop.length > 0) {
    console.log(stop.join('\n'));
    process.exitCode = 4;
    return;
  }
  const first = openSpecDb(specDb);
  let reading;
  try { reading = resolveReading(first).reading; } finally { first.close(); }
  const work = path.join(specDir, `.spec.db.${process.pid}.work`);
  const cleanup = () => { for (const f of [work, `${work}-journal`]) fs.rmSync(f, { force: true }); };
  const cannotWrite = (e) => new LedgerError(1, `spec.db に今の回を書けない(${specDb}。${String(e.message).split('\n')[0]})`, 'フォルダと spec.db の権限と空き容量を確かめてから、もう一度実行する');
  let result;
  try {
    try { fs.copyFileSync(specDb, work); } catch (e) { throw cannotWrite(e); }
    const db = openLedger(work);
    try {
      result = readCurrent(db, { docsDir: a.named['--docs'], codeDir: a.named['--code'], testsDir: a.named['--tests'], reading });
    } finally { db.close(); }
    judge('止まる条件', { 事実: { 中身: { 段: '要件の記載', 件数: result.要件の記載の件数, 文書: a.named['--docs'] } } });
    try { fs.renameSync(work, specDb); } catch (e) { throw cannotWrite(e); }
  } finally { cleanup(); }
  console.log(JSON.stringify({ 今の回: { 回の番号: result.回の番号, 工程ごとの読んだ件数: result.工程ごとの読んだ件数, 読めなかった資料の件数: result.読めなかった資料の件数 } }));
}

// ======== check-layers
// 目的: spec.db の今の回について、疎通、抜け、ずれを固定の SQL だけで決め、結果を run の reading_config(JSON)の欄「検査の結果」に、指摘 1 件ごとの番号、指紋、指す欄かつながり、規則、ファイル、行、引用、文を表 finding_record に書く(次の回が、なくなった指摘を前の回の中身で報告に出すために使う)。番号は、人が読む通し番号 F001 から(3 桁以上)で、前の回に、指紋 fileQuoteTarget/v1(ファイル、引用、指す欄から作る)が同じ指摘か、指す欄かつながりが同じ指摘があれば前の回の番号を引き継ぎ、なければ、前の回までの最大の番号の次の番号にする(振り直さず、使い回さない)。疎通の記号は decide-marks.mjs の固定の SQL で要件 1 件の 6 列(基本設計、詳細設計、コード、単体テスト、結合テスト、総合テスト)ごとに決める。抜けは、抜けが始まった列でだけ数え(上流の列の抜けでたどれない欄は数えない)、要件が今の文書から消えた孤立は、要件 1 件を抜け 1 件に数える。ずれは、承認したときの両端の指紋が今の中身と違うつながり 1 つと、同じ仕様かの問い合わせ中 1 件をそれぞれ 1 件に数える。読んだファイルが 1 本もない工程(対象外)は、抜けにもずれにも数えない(「同じ仕様か」の問い合わせは数える)。AI の出力を読む箇所を持たない。書く前に、spec.db の今の中身が、最後に書いた中身と同じかを比べ、違うときは書かずに終了コード 1 で止まる。指摘の指紋は、fingerprint.mjs がファイルと空白をそろえた引用から作る fileQuote/v1 と、指す欄かつながりを足した fileQuoteTarget/v1 の 2 つで、規則の番号を入れない
// 引数: "<仕様管理のフォルダ>"
// 読むもの: <仕様管理のフォルダ>/spec.db(今の回を足したもの)、../references/検査の記録.schema.json、../references/問い合わせの中身.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <仕様管理のフォルダ>/spec.db の run の reading_config(今の回の行の欄「検査の結果」)と、表 finding_record の今の回の行(表がないときは作る)。環境変数 TMPDIR の下に、回の検査の記録と、「同じ仕様か」の問い合わせの中身の形を確かめる一時のファイルを作り、終わる前に消す。標準出力に JSON({"検査の結果": {"要確認の件数", "仕様の件数", "抜けの件数", "ずれの件数"}})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は決めて書いた(抜けとずれが 0 件のときも 0)。1 は spec.db を読めないか、版がスキルの版と違うか、spec.db に今の回がないか、spec.db の中身が今の回を書いたあとに変わったか、spec.db に書き出しを決めていない表があるか、回の検査の記録か「同じ仕様か」の問い合わせの中身が形に合わないか、結果を書けない。2 は引数の誤り。5 は node:sqlite を使えない
// spec.db の記録と検査の指摘に書く、指紋の欄の名前。作り方の版を名前に持つ(作り方を変えたら、新しい名前にする)
const QUOTE_KEY = 'fileQuote/v1';
const TARGET_KEY = 'fileQuoteTarget/v1';
const RULES = {
  'spec-gap': { kind: '抜け', level: 'error', text: '仕様につながる記載が、今の設計の文書、コード、テストにない' },
  'spec-orphan': { kind: '抜け', level: 'error', text: '仕様の記載が、今の設計の文書から消えた(孤立)' },
  'spec-drift': { kind: 'ずれ', level: 'warning', text: '承認したあとに、つながりの端の中身が変わった' },
  'spec-pending': { kind: 'ずれ', level: 'warning', text: '同じ仕様かが決まっていない(問い合わせ中)' },
};
const GAP_TEXT = {
  基本設計: (r) => `${r} につながる基本設計がない(基本設計の記載がないか、今の文書にない)`,
  詳細設計: (r) => `${r} の基本設計につながる詳細設計がない`,
  コード: (r) => `${r} の詳細設計につながる関数がない`,
  単体テスト: (r) => `${r} の詳細設計の番号を持つ単体テストがない`,
  結合テスト: (r) => `${r} の基本設計の番号を持つ結合テストがない`,
  総合テスト: (r) => `${r} の番号を持つ総合テストがない`,
};
const cut = (s) => (String(s ?? '').length > 80 ? `${String(s).slice(0, 80)}…` : String(s ?? ''));

// 固定の SQL。つながりの 1 つごとに、両端の状態と指紋を読む。どれをずれにするかは、決まり/指摘の条件.sql が決める。同じ spec.db から毎回同じ順で出るように、両端の番号の順に並べる
// node:sqlite は字を NUL の字の手前で切って返すので、決まりに渡して比べる値は、型と全部のバイトを 16 進にした字で読む(NULL は NULL のまま)
const exact = (v) => `CASE WHEN ${v} IS NOT NULL THEN typeof(${v}) || ':' || hex(${v}) END`;
const testSql = (level, table) => `SELECT k.spec_no AS a, k.test_key AS b, d.doc AS adoc, d.line AS aline, d.text AS atext, t.file AS bdoc, t.line AS bline, t.name AS bname, (t.test_key IS NOT NULL) AS has, ${exact('k.state')} AS st, ${exact('d.status')} AS ast, ${exact("'有効'")} AS bst, ${exact('k.spec_fp')} AS afp, ${exact('d.fp')} AS anow, ${exact('k.test_fp')} AS bfp, ${exact('t.fp')} AS bnow,
    EXISTS(SELECT 1 FROM test_case x WHERE x.ref_no = k.spec_no AND x.level = k.level) AS ref
    FROM test_link k JOIN ${table} d ON d.spec_no = k.spec_no LEFT JOIN test_case t ON t.test_key = k.test_key
    WHERE k.level = '${level}' ORDER BY k.spec_no, k.test_key`;
const DRIFT_SQL = {
  reqBasic: `SELECT l.req AS a, l.bd AS b, r.doc AS adoc, r.line AS aline, r.text AS atext, b.doc AS bdoc, b.line AS bline, b.text AS btext, 1 AS has, ${exact('l.state')} AS st, ${exact('r.status')} AS ast, ${exact('b.status')} AS bst, ${exact('l.req_fp')} AS afp, ${exact('r.fp')} AS anow, ${exact('l.bd_fp')} AS bfp, ${exact('b.fp')} AS bnow, 0 AS ref
    FROM req_basic_link l JOIN requirement r ON r.spec_no = l.req JOIN basic_design b ON b.spec_no = l.bd ORDER BY l.req, l.bd`,
  basicDetail: `SELECT l.bd AS a, l.dd AS b, r.doc AS adoc, r.line AS aline, r.text AS atext, b.doc AS bdoc, b.line AS bline, b.text AS btext, 1 AS has, ${exact('l.state')} AS st, ${exact('r.status')} AS ast, ${exact('b.status')} AS bst, ${exact('l.bd_fp')} AS afp, ${exact('r.fp')} AS anow, ${exact('l.dd_fp')} AS bfp, ${exact('b.fp')} AS bnow, 0 AS ref
    FROM basic_detail_link l JOIN basic_design r ON r.spec_no = l.bd JOIN detailed_design b ON b.spec_no = l.dd ORDER BY l.bd, l.dd`,
  code: `SELECT c.dd AS a, c.sym_key AS b, d.doc AS adoc, d.line AS aline, d.text AS atext, s.file AS bdoc, s.line AS bline, s.name AS bname, (s.sym_key IS NOT NULL) AS has, ${exact('c.state')} AS st, ${exact('d.status')} AS ast, ${exact("'有効'")} AS bst, ${exact('c.dd_fp')} AS afp, ${exact('d.fp')} AS anow, ${exact('c.sym_fp')} AS bfp, ${exact('s.fp')} AS bnow, 0 AS ref
    FROM detail_code_link c JOIN detailed_design d ON d.spec_no = c.dd LEFT JOIN code_symbol s ON s.sym_key = c.sym_key ORDER BY c.dd, c.sym_key`,
  unit: testSql('単体', 'detailed_design'),
  integ: testSql('結合', 'basic_design'),
  e2e: testSql('総合', 'requirement'),
};
const WHERE_SPEC = {
  REQ: 'SELECT doc, line, text FROM requirement WHERE spec_no = ?',
  BD: 'SELECT doc, line, text FROM basic_design WHERE spec_no = ?',
  DD: 'SELECT doc, line, text FROM detailed_design WHERE spec_no = ?',
};
// 全部の問い合わせを要件の状態と一緒に、同じ spec.db から毎回同じ順で出るように並べる。どれを指摘にするかは、決まり/指摘の条件.sql が決める
const PENDING_SQL = `SELECT p.pending_id AS id, p.kind AS kind, ${exact('p.kind')} AS kind_all, p.col AS col, p.req AS req, p.up_no AS up_no, p.down_no AS down_no, p.question AS question, ${exact('r.status')} AS req_status FROM pending p LEFT JOIN requirement r ON r.spec_no = p.req ORDER BY p.pending_id`;

// createCurrentView の後の db と、readInquiries が返した問い合わせの中身から、抜けとずれの指摘の一覧を返す(並びは、ファイル、行、指す欄の順)
function collectFindings(db, marks, inquiries) {
  const out = [];
  // 同じ spec.db から毎回同じ順で指摘を作るために、仕様の番号の順に見る
  const reqs = db.prepare('SELECT spec_no, status, doc, line, text FROM requirement ORDER BY spec_no').all();
  // 「同じ仕様か」の問い合わせ中の仕様は、前の回の文と行のまま見えていて、その文は今のファイルにない
  const asked = [...inquiries.values()].flatMap((d) => d.prev.map((p) => p.spec_no));
  const absent = absentCols(db);
  const pending = db.prepare(PENDING_SQL).all();
  const entryAt = db.prepare('SELECT doc, line, text FROM entry_now WHERE entry_id = ?');
  // 指摘の場所にする今の記載は、「同じ仕様か」の問い合わせの欄 cur の 1 件目
  const curs = pending.map((p) => (inquiries.has(p.id) ? entryAt.get(inquiries.get(p.id).cur[0].entry_id) : null));
  const links = [[DRIFT_SQL.reqBasic, '要件', '基本設計', false], [DRIFT_SQL.basicDetail, '基本設計', '詳細設計', false], [DRIFT_SQL.code, '詳細設計', '関数', true], [DRIFT_SQL.unit, '詳細設計', '単体テスト', true], [DRIFT_SQL.integ, '基本設計', '結合テスト', true], [DRIFT_SQL.e2e, '要件', '総合テスト', true]];
  const rows = links.map(([sql]) => db.prepare(sql).all());
  // どれを指摘にするかと、引用の確かめの対象から外すか(不在)は、決まり/指摘の条件.sql が決める
  const keep = judge('指摘の条件', { 事実: { 中身: {
    仕様: reqs.map((q) => ({ 番: q.spec_no, 状態: q.status, 記号: marks.get(q.spec_no) ?? [] })),
    問い中: asked,
    対象外: [...absent],
    問い合わせ: pending.map((p, n) => ({ 種: p.kind, 種の全部: p.kind_all, 列: p.col, 要件の状態: p.req_status, 記載: Boolean(curs[n]), 仕様: p.up_no ?? p.req })),
    つながり: links.map(([, a, b]) => [a, b]),
    端: rows.map((list) => list.map((x) => ({ 状態: x.st, 上状態: x.ast, 下状態: x.bst, 元指紋: x.afp, 元今: x.anow, 先指紋: x.bfp, 先今: x.bnow, 相手: x.has, 試験: x.ref, 文書: Boolean(x.bdoc), a: x.a, b: x.b }))),
  } } });
  reqs.forEach((q, n) => {
    const 不在 = Boolean(keep.仕様[n].不在);
    if (keep.仕様[n].孤立) {
      out.push({ rule: 'spec-orphan', 不在,file: q.doc ?? '', line: q.line, quote: q.text ?? '', target: `${q.spec_no}:孤立`, message: `${q.spec_no} は、今の設計の文書にない(文書から消えた仕様)` });
      return;
    }
    for (const i of keep.仕様[n].抜け) {
      out.push({ rule: 'spec-gap', 不在,file: q.doc ?? '', line: q.line, quote: q.text ?? '', target: `${q.spec_no}:${COLS[i]}`, message: GAP_TEXT[COLS[i]](q.spec_no) });
    }
  });
  for (const [n, p] of pending.entries()) {
    if (!keep.問い合わせ[n].指摘) continue;
    // 指摘の場所は、「同じ仕様か」では、今の文書の記載(問い合わせの欄 cur の 1 件目)、それ以外では、問い合わせ中の仕様の場所とする
    const cur = curs[n];
    const loc = WHERE_SPEC[String(p.up_no).split('-')[0]] ? db.prepare(WHERE_SPEC[String(p.up_no).split('-')[0]]).get(p.up_no) : null;
    const at = cur ?? loc ?? reqs.find((x) => x.spec_no === p.req) ?? { doc: '', line: null, text: '' };
    const 不在 = Boolean(keep.問い合わせ[n].不在);
    // 同じ上流の仕様に「つながりの案」が 2 件以上あっても、1 件ずつ見分けて番号が重ならないように、欄 target に下流の番号も入れる
    const subject = p.req ?? p.up_no ?? '';
    out.push({ rule: 'spec-pending', 不在, file: at.doc ?? '', line: at.line, quote: at.text ?? '', target: `${subject}:${p.col ?? ''}:${p.up_no ?? ''}:${p.kind}${p.down_no ? `:${p.down_no}` : ''}`, message: `${subject} の${p.col ?? ''}に、同じ仕様かの問い合わせ中(${p.kind})がある: ${cut(p.question)}` });
  }
  const drift = ([, aLabel, bLabel, isCode], g) => {
    for (const [i, x] of rows[g].entries()) {
      const hit = keep.端[g][i];
      if (!hit) continue;
      const useB = hit.下 === 1;
      const file = useB ? x.bdoc : x.adoc;
      const line = useB ? x.bline : x.aline;
      // コードとテストの引用は、その行にある名前にする
      const quote = useB ? (isCode ? x.bname : x.btext ?? x.bname ?? '') : x.atext;
      // 指摘を前の回と結び付ける指紋は、前の版の記録と合うように、工程の名前を付けた文字から作り続ける
      const quoteTarget = useB && isCode ? `${bLabel} ${x.bname}` : undefined;
      const what = hit.何 === '消えた' ? `${bLabel}が今にない` : hit.何 === '下' ? `${bLabel}の中身が変わった` : `${aLabel}の中身が変わった`;
      out.push({ rule: 'spec-drift', 不在: Boolean(hit.不在),file: file ?? '', line, quote: quote ?? '', quoteTarget, target: `${x.a}→${x.b}`, message: `${x.a} と ${x.b} のつながりが、承認したときと違う(${what})` });
    }
  };
  links.forEach((l, n) => { if (keep.つながり[n]) drift(l, n); });
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  // 同じ spec.db なら指摘の並びと番号が毎回同じになるように、ファイル、行、指す欄、規則の順に並べる
  out.sort((x, y) => cmp(x.file, y.file) || (x.line ?? 0) - (y.line ?? 0) || cmp(x.target, y.target) || cmp(x.rule, y.rule));
  for (const f of out) {
    f.fp = fileQuote(f.file, f.quote);
    f.fpTarget = fingerprint(`${f.file}\u0000${normText(f.quoteTarget ?? f.quote)}\u0000${f.target}`);
  }
  return out;
}

// 今の回の検査: temp の表で今の文書と比べ、疎通の記号、指摘、4 つの件数を返す。呼ぶ側が dropCurrentView を呼ぶまで、temp の表は残る
function evaluate(db) {
  const inquiries = readInquiries(db);
  createCurrentView(db);
  const marks = decideMarks(db);
  const findings = collectFindings(db, marks, inquiries);
  numberFindings(db, currentRunId(db) ?? Number.MAX_SAFE_INTEGER, findings);
  const s = summarize(marks);
  const gaps = findings.filter((f) => RULES[f.rule].kind === '抜け').length;
  return { marks, findings, 要確認: s.要確認, 仕様: s.仕様, 抜け: gaps, ずれ: findings.length - gaps };
}

// 今の回より前の回のうち、検査の結果を持つ最後の回の指摘の記録。キーは fpTarget、値は指摘の記録(検査の結果に指紋だけがあり、記録がない指摘の値は null)。なければ null
function previousFindings(db, runId) {
  // 検査の結果を持つ最後の回で止められるように、新しい回から順に見る
  const ids = db.prepare('SELECT run_id FROM run WHERE run_id < ? ORDER BY run_id DESC').all(runId).map((r) => r.run_id);
  for (const j of readRunRecords(db, ids).values()) {
    if (!j.検査の結果) continue;
    const prev = new Map(j.検査の結果[TARGET_KEY].map((t) => [t, null]));
    for (const { [TARGET_KEY]: fpTarget, [QUOTE_KEY]: fp, ...x } of j.指摘の記録 ?? []) prev.set(fpTarget, { ...x, fpTarget, fp });
    return prev;
  }
  return null;
}

// 今の回の指摘と、前の回の指摘の記録を結び付ける。返す Map は、キーが今の回の指摘、値が前の回の記録(指紋だけの記録は null)で、前の回にない指摘は入らない。
// 先に fpTarget が同じ指摘を結び付ける。文書の引用が変わると fpTarget も変わるので、残りは、引用を含まない欄 target(指す欄かつながり)が同じ指摘を結び付け、同じ抜けが「なくなった」と「新しい」の 2 件に分かれないようにする
function matchPrevious(findings, prev) {
  const pairs = new Map();
  if (prev === null) return pairs;
  // 番号が重ならないように、前の回の 1 件は 1 回だけ結び付ける
  const seen = new Set();
  for (const f of findings) {
    if (!prev.has(f.fpTarget) || seen.has(f.fpTarget)) continue;
    seen.add(f.fpTarget);
    pairs.set(f, prev.get(f.fpTarget));
  }
  const used = new Set(pairs.values());
  const rest = new Map();
  for (const old of prev.values()) {
    if (!old?.target || used.has(old)) continue;
    if (!rest.has(old.target)) rest.set(old.target, []);
    rest.get(old.target).push(old);
  }
  for (const f of findings) {
    const old = pairs.has(f) ? undefined : rest.get(f.target)?.shift();
    if (old) pairs.set(f, old);
  }
  return pairs;
}

// 指摘 1 件ごとに、人が読む通し番号 F<3 桁以上の番号>(F001 から)を付ける。matchPrevious が前の回の指摘と結び付けた指摘は前の回の番号を引き継ぎ、ほかは、今の回より前のすべての回の記録の最大の番号の次の番号にする(番号は振り直さず、使い回さない)
function numberFindings(db, runId, findings) {
  // 消えた指摘の番号を、あとの回で別の指摘に使わないために、前の回だけでなく、今の回より前のすべての回の記録(表と、前の版が run の JSON に書いた記録)から最大を取る
  let max = 0;
  const ids = db.prepare('SELECT run_id FROM run WHERE run_id < ?').all(runId).map((r) => r.run_id);
  for (const record of readRunRecords(db, ids).values()) {
    for (const x of record.指摘の記録 ?? []) {
      // 人が読む通し番号 F001 から、数の部分だけを取り出して最大を決める
      const m = /^F([0-9]{3,})$/.exec(String(x.番号 ?? ''));
      if (m) max = Math.max(max, Number(m[1]));
    }
  }
  const pairs = matchPrevious(findings, previousFindings(db, runId));
  for (const f of findings) {
    f.番号 = pairs.get(f)?.番号 ?? `F${String(++max).padStart(3, '0')}`;
  }
}

function checkLayersMain() {
  requireSqlite();
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error(止まる文('疎通、抜け、ずれを決めるスクリプトの引数が、"<仕様管理のフォルダ>" の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳の検査.mjs" check-layers "<仕様管理のフォルダ>" の形で、もう一度実行する'));
    process.exit(2);
  }
  const specDb = path.join(args[0], 'spec.db');
  const db = openSpecDb(specDb);
  const runId = currentRunId(db);
  let read;
  try { read = runId === null ? undefined : readRunRecord(db, runId).読んだ件数; } catch (e) { db.close(); throw e; }
  try { judge('止まる条件', { 事実: { 中身: { 段: '今の回', 道: specDb, ある: read !== undefined } } }); } catch (e) { db.close(); throw e; }
  let r;
  try {
    requireUnchanged(db, runId, specDb);
    r = evaluate(db);
    // 同じ指摘の組なら記録の中身が同じになるように、重なりを除いて文字の順に並べる
    const result = { 要確認: r.要確認, 仕様: r.仕様, 抜け: r.抜け, ずれ: r.ずれ, [TARGET_KEY]: [...new Set(r.findings.map((f) => f.fpTarget))].sort() };
    dropCurrentView(db);
    const records = r.findings.map((f) => ({ 番号: f.番号, [TARGET_KEY]: f.fpTarget, [QUOTE_KEY]: f.fp, target: f.target, rule: f.rule, file: f.file || null, line: f.line ?? null, quote: f.quote || null, message: f.message }));
    writeRunRecord(db, runId, { 検査の結果: result }, records);
  } catch (e) {
    if (e instanceof LedgerError) throw e;
    throw new LedgerError(1, `疎通の記号を決める SQL の結果を spec.db の回のテーブルに書けない(${specDb}。${String(e.message).split('\n')[0]})`, 'spec.db の権限と空き容量を確かめてから、もう一度実行する');
  } finally { db.close(); }
  console.log(JSON.stringify({ 検査の結果: { 要確認の件数: r.要確認, 仕様の件数: r.仕様, 抜けの件数: r.抜け, ずれの件数: r.ずれ } }));
}

// ======== write-results
// 目的: (--verify のときは、指摘の引用と、書いた 4 つのファイルが決めた形に合うかを確かめ、件数の JSON を出す。引数は --verify "<仕様管理のフォルダ>" --docs --code --tests) spec.db の今の回から、spec.sql(spec.db の .dump と同じ文字)、仕様管理票.html、検査の指摘.sarif.json を、仕様管理のフォルダに直接書く。仕様管理票は、今の文書と比べた疎通の記号を decide-marks.mjs の固定の SQL で決めて組み立て、検査の指摘は SARIF 2.1.0 の形で、抜けとずれの 1 件につき results の 1 件(抜けとずれが 0 件のときは results が空の 1 ファイル)を書き、results の properties の欄「番号」に、人が読む通し番号 F001 から(check-layers.mjs が付ける)を持つ。指紋は partialFingerprints の fileQuote/v1(ファイルと空白をそろえた引用)と fileQuoteTarget/v1(指す欄かつながりを足したもの)に持ち、前の回との状態は baselineState に持つ(前の回にない指摘は new、前の回と同じ欄かつながりを指し、引用か規則か文が違う指摘は updated、どれも同じ指摘は unchanged、前の回にあり今の回にない指摘は absent で、前の回の記録の中身を results の最後に足す)。同じ引用の文は、results の最初の 1 件だけが snippet に持ち、ほかの結果は、その番号を properties の欄「引用の番号」に持つ。書く前に、3 つのファイルの今の中身と書く中身を比べ、中身が同じファイルは書かず、中身が違うファイルがあって --overwrite がないときは、何も書かずに終了コード 4 で終わる。日時と乱数を書かないので、同じ spec.db なら同じ中身になる
// 引数: "<仕様管理のフォルダ>" [--overwrite]
// 読むもの: <仕様管理のフォルダ>/spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json(あるときだけ)、../../共通/assets/ledger-template.html、../../共通/assets/skill-output.css、../../共通/assets/skill-output-theme.js、../references/検査の記録.schema.json、../references/問い合わせの中身.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <仕様管理のフォルダ>/spec.sql、仕様管理票.html、検査の指摘.sarif.json(中身が違うか、ないものだけ)。環境変数 TMPDIR の下に、回の検査の記録と、「同じ仕様か」の問い合わせの中身の形を確かめる一時のファイルを作り、終わる前に消す。標準出力に JSON({"書いたファイルの一覧", "変更なしのパスの一覧"})。終了コード 4 のときは、上書きするパスを標準出力に 1 行ずつ出す。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。3 は 3 つとも中身が同じで書かなかった。4 は中身の違うファイルがあり、--overwrite がない。1 は spec.db を読めないか、版がスキルの版と違うか、spec.db に書き出しを決めていない表があるか、spec.db に検査の結果がないか、回の検査の記録か「同じ仕様か」の問い合わせの中身が形に合わないか、書けない。2 は引数の誤り。5 は node:sqlite を使えない
const TOOL_NAME = 'reconciling-specification-layers';
// 指摘 1 件を SARIF の結果 1 件にする
const toResult = (f, state) => ({
  ruleId: f.rule,
  level: RULES[f.rule]?.level ?? 'note',
  message: { text: f.message },
  locations: f.file ? [{ physicalLocation: { artifactLocation: { uri: f.file }, region: f.line ? { startLine: f.line, ...(f.quote ? { snippet: { text: f.quote } } : {}) } : undefined } }] : [],
  partialFingerprints: { [QUOTE_KEY]: f.fp, [TARGET_KEY]: f.fpTarget },
  baselineState: state,
  // 人が読む通し番号 F001 から
  properties: { 番号: f.番号 },
});
// 同じ引用の文を 1 か所だけに持つために、文を持つ最初の結果を残し、あとの結果からは snippet を除いて、文を持つ結果の番号を欄「引用の番号」に入れる
function shareQuotes(results) {
  const holder = new Map();
  for (const r of results) {
    const region = r.locations[0]?.physicalLocation.region;
    if (!region?.snippet) continue;
    const { text } = region.snippet;
    if (!holder.has(text)) { holder.set(text, r.properties.番号); continue; }
    delete region.snippet;
    r.properties.引用の番号 = holder.get(text);
  }
}
// 検査の指摘(SARIF 2.1.0)を組み立てる。prev は、前の回の指摘の記録(キーは fpTarget。なければ null)。
// 前の回と比べた状態は、check-layers.mjs の matchPrevious の結び付けで決める。前の回にない指摘が new、結び付いた前の回の記録と引用の指紋 fp か規則か文が違う指摘が updated、どれも同じ指摘が unchanged、
// 前の回にあり今の回にない指摘が absent(前の回の記録の中身で、results の最後に足す)
function buildSarif(findings, prev) {
  const pairs = matchPrevious(findings, prev);
  const results = findings.map((f) => {
    const old = pairs.get(f);
    const changed = old && (old.fp !== f.fp || old.rule !== f.rule || old.message !== f.message);
    return toResult(f, !pairs.has(f) ? 'new' : changed ? 'updated' : 'unchanged');
  });
  if (prev !== null) {
    const matched = new Set(pairs.values());
    // 今の回にない指摘のうち、中身を持つ記録だけを結果にする(指紋だけを持つ古い回の指摘は、規則と引用が分からないので足せない)
    // 同じ spec.db なら同じ並びの SARIF になるように、absent の結果を fpTarget の文字の順に並べる(Map の並びは記録を読んだ順で、回ごとに変わり得る)
    for (const [target, old] of [...prev.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (old && !matched.has(old)) results.push(toResult({ ...old, fpTarget: target }, 'absent'));
    }
  }
  shareQuotes(results);
  const rules = Object.entries(RULES).map(([id, r]) => ({ id, name: id, shortDescription: { text: r.text }, properties: { 種類: r.kind } }));
  return { version: SARIFの版, runs: [{ tool: { driver: { name: TOOL_NAME, rules } }, results }] };
}

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
// Windows の区切り(\)を / にそろえて、標準出力のパスの区切りを OS によらず / にする
const posix = (p) => p.split(path.sep).join('/');

// ---- --verify: 書いたファイルの確かめ。合否は 決まり/書いたファイル.sql が決める。ここは、spec.db から作り直した字と、つながりの一覧の形の外れを集める
function linkListFacts() {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(SKILL, 'references/検査の指摘.つながり.json'), 'utf8'));
    const { Ajv } = loadAjv();
    const validate = new Ajv({ strict: true, allErrors: true, discriminator: true }).compile(linkListSchema());
    return { 一覧: list, 一覧の外れ: validate(list) ? [] : validate.errors.map((e) => `${e.instancePath || '/'}: ${e.message}`) };
  } catch (e) { return { 一覧の外れ: [e.message] }; }
}
function writtenFacts(dir) {
  const files = ['spec.db', 'spec.sql', '仕様管理票.html', '検査の指摘.sarif.json'].map((n) => path.join(dir, n));
  if (!files.every((f) => fs.existsSync(f))) return { 事実: { 中身: {} } };
  let db;
  try { db = openSpecDb(files[0]); } catch (e) { return { 事実: { 中身: { 開けない: e.reason ?? e.message } } }; }
  try {
    const dump = dumpLedgerSql(db);
    const runId = currentRunId(db);
    const stored = runId === null ? {} : readRunRecord(db, runId).検査の結果;
    const { findings } = evaluate(db);
    const html = renderLedgerHtml(db).html;
    const sarif = `${JSON.stringify(buildSarif(findings, previousFindings(db, runId)), null, 2)}\n`;
    dropCurrentView(db);
    const v = verifyLedgerHtml(fs.readFileSync(files[2], 'utf8'));
    let broken;
    try { JSON.parse(fs.readFileSync(files[3], 'utf8')); } catch (e) { broken = String(e.message).split('\n')[0]; }
    return { dump: { 値: dump }, 票: { 値: html }, sarif: { 値: sarif }, 指摘: { 中身: findings }, 事実: { 中身: { 票の外れ: v.errors, 要確認: v.要確認, 仕様: v.仕様, 記録: stored ?? null, 'sarif の誤り': broken, ...linkListFacts() } } };
  } finally { db.close(); }
}

function verifyMain(args) {
  requireSqlite();
  const a = parseArgs(args, ['--docs', '--code', '--tests']);
  const out = judge('書いたファイル', { 引数: { 中身: a }, スキルのフォルダ: { 値: SKILL }, ...(a && [a.pos[0], a.named['--docs'], a.named['--code'], a.named['--tests']].every(Boolean) ? writtenFacts(a.pos[0]) : { 事実: { 中身: {} } }) });
  console.log(JSON.stringify(out.表示[0]));
}

function writeResultsMain() {
  if (process.argv[2] === '--verify') return verifyMain(process.argv.slice(3));
  requireSqlite();
  const args = process.argv.slice(2);
  const overwrite = args.includes('--overwrite');
  const pos = args.filter((a) => a !== '--overwrite');
  if (pos.length !== 1 || args.some((a) => a.startsWith('--') && a !== '--overwrite')) {
    console.error(止まる文('書くスクリプトの引数が、"<仕様管理のフォルダ>" の 1 つと、任意の --overwrite の組でない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳の検査.mjs" write-results "<仕様管理のフォルダ>" [--overwrite] の形で、もう一度実行する'));
    process.exit(2);
  }
  const dir = pos[0];
  const specDb = path.join(dir, 'spec.db');
  const db = openSpecDb(specDb);
  let sql;
  let html;
  let sarif;
  try {
    const runId = currentRunId(db);
    judge('止まる条件', { 事実: { 中身: { 段: '検査の結果', 道: specDb, ある: runId !== null && readRunRecord(db, runId).検査の結果 !== undefined } } });
    const r = evaluate(db);
    html = renderLedgerHtml(db).html;
    sarif = `${JSON.stringify(buildSarif(r.findings, previousFindings(db, runId)), null, 2)}\n`;
    dropCurrentView(db);
    sql = dumpLedgerSql(db);
  } finally { db.close(); }
  const targets = [['spec.sql', sql], ['仕様管理票.html', html], ['検査の指摘.sarif.json', sarif]].map(([name, text]) => ({ name, text, file: path.join(dir, name) }));
  const over = targets.filter((t) => fs.existsSync(t.file) && read(t.file) !== t.text);
  const stop = overwriteStop(overwrite, over.map((t) => posix(t.file)));
  if (stop.length > 0) {
    console.log(stop.join('\n'));
    process.exit(4);
  }
  const wrote = [];
  const unchanged = [];
  for (const t of targets) {
    if (read(t.file) === t.text) { unchanged.push(posix(t.file)); continue; }
    try { fs.writeFileSync(t.file, t.text); } catch (e) { throw new LedgerError(1, `${posix(t.file)} を書けない(${String(e.message).split('\n')[0]})`, '書くフォルダの権限と空き容量を確かめてから、もう一度実行する'); }
    wrote.push(posix(t.file));
  }
  console.log(JSON.stringify({ 書いたファイルの一覧: wrote, 変更なしのパスの一覧: unchanged }));
  process.exit(wrote.length === 0 ? 3 : 0);
}

export { currentFinding, readRunRecords, readRunRecord, requireUnchanged, writeRunRecord, resolveReading, openSpecDb, dropCurrentView, createCurrentView, readInquiries, matchCurrent, linkByNumber, readCurrent, QUOTE_KEY, TARGET_KEY, RULES, collectFindings, evaluate, previousFindings, matchPrevious, numberFindings, TOOL_NAME, buildSarif };

// ======== 動作の名前(第 1 引数)ごとに、もとの 1 本の働きを呼ぶ。動作の名前を除いた引数を、各部が process.argv から読む
const 動作 = {
  'check-inputs': () => guard(checkInputsMain),
  'read-current-entries': () => guard(readCurrentEntriesMain),
  'check-layers': () => guard(checkLayersMain),
  'write-results': () => guard(writeResultsMain),
  'parse-sources': () => __guard(__parseSourcesMain),
};
if (直接か(import.meta.url)) {
  await 動作を選ぶ(動作);
}
