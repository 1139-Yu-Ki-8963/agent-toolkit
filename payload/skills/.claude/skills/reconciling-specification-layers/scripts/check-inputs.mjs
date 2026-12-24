#!/usr/bin/env node
// 目的: 入力のフォルダと spec.db を確かめ、文書の読み方を決める。node:sqlite を使えない版では、理由「node を 22.5 以上にする」を出して終了コード 5 で止まる。設計の文書、コード、テストのフォルダを読めないとき、spec.db を読めないか版がスキルの版(整数 2)と違うとき、spec.db に spec.sql への書き出しを決めていない表があるとき、前の回の読み方が JSON として読めないか形のファイル references/文書の読み方の設定.schema.json に合わないとき、どれかの回の検査の記録が形のファイル references/検査の記録.schema.json に合わないとき、理由と次にすることを出して終了コード 1 で止まる。文書の読み方は、spec.db の前の回の run の reading_config、既定の値の順に決める(既定の値は、文書のフォルダの下の 要件/、基本設計/、詳細設計/ と、テストのフォルダの下の unit/、integration/、e2e/、見出しの深さ 1、文書の番号の形 [A-Z]{1,4}-[0-9]{1,5})。ほかのスクリプトが、回の検査の記録(run の reading_config の欄「読んだ件数」「検査の結果」と、表 finding_record の指摘の記録)を、形のファイル references/検査の記録.schema.json で確かめて読み書きする部品と、書いたときの spec.db の中身の指紋を回の欄「書いた中身の指紋」に残し、次に書く前に今の中身と比べる部品も持つ
// 引数: "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>"
// 読むもの: 3 つのフォルダ(読めるかだけ)、<仕様管理のフォルダ>/spec.db(文書の読み方と検査の記録は run と finding_record、書き出せるかの確かめは全部の表)、../references/文書の読み方の設定.schema.json、../references/検査の記録.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(前の回の読み方と、回の検査の記録の形を確かめるあいだだけ作り、終わる前に消す)。標準出力に JSON({"確定した入力": {"spec.db のパス", "仕様管理のフォルダ", "設計の文書のフォルダのパス", "コードのフォルダのパス", "テストのフォルダのパス", "設定の出どころ", "設定"}})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。標準出力の JSON は、欄「スキルの版」も持つ
// 終了コード: 0 は確かめた。1 はフォルダか spec.db に誤りがあるか、前の回の読み方と検査の記録の形を確かめる Ajv を読めない。2 は引数の誤り。5 は node:sqlite を使えない
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LedgerError, SCHEMA_VERSION, guard, isMain, openLedger, readReadingConfig, requireSqlite } from './ledger-db.mjs';
import { dumpLedgerSql } from './dump-ledger-sql.mjs';
import { parseArgs } from './parse-sources.mjs';
import { checkShape } from './shape-guard.mjs';
import { fileQuote } from './fingerprint.mjs';

const READING_KEYS = ['版', '文書のフォルダ', 'テストのフォルダ', '見出しの深さ', '文書の番号の形'];
const SEAL_KEY = '書いた中身の指紋';
const RECORD_KEYS = ['読んだ件数', '検査の結果', '指摘の記録', SEAL_KEY];
const RESTORE = 'spec.db を、版の記録(git など)で壊れる前に戻すか、generating-specification-ledger で作り直してから、もう一度実行する';

// 前の版が欄 fp と fpTarget、指紋で書いた指摘の記録を、作り方の版を名前に持つ今の欄に直す。欄 fp が 16 桁の 16 進の記録は、引用の指紋を今の作り方で作り直す(引用が同じ指摘を、変わった指摘と取り違えないため)。前の版の記録は、指す欄かつながりを持たないので、欄 target を null にする
export function currentFinding(old) {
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
export function readRunRecords(db, runIds) {
  const bad = (runId, what) => new LedgerError(1, `spec.db の回 ${runId} の検査の記録が形に合わない(${what})`, RESTORE);
  const get = db.prepare('SELECT reading_config FROM run WHERE run_id = ?');
  // 書いたときの指摘の並びのまま返すために、行を入れた順に並べる
  const findings = hasFindingTable(db) ? db.prepare('SELECT no, target_fp, quote_fp, target, rule, file, line, quote, message FROM finding_record WHERE run_id = ? ORDER BY rowid') : null;
  const records = new Map();
  for (const runId of runIds) {
    let raw;
    try { raw = JSON.parse(get.get(runId).reading_config); } catch { throw bad(runId, 'JSON として読めない'); }
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw bad(runId, '全体が組でない');
    const picked = Object.fromEntries(RECORD_KEYS.filter((k) => Object.hasOwn(raw, k)).map((k) => [k, raw[k]]));
    const rows = findings?.all(runId) ?? [];
    if (rows.length > 0) picked.指摘の記録 = rows.map((r) => ({ 番号: r.no, 'fileQuoteTarget/v1': r.target_fp, 'fileQuote/v1': r.quote_fp, target: r.target, rule: r.rule, file: r.file, line: r.line, quote: r.quote, message: r.message }));
    if (Object.keys(picked).length > 0) records.set(runId, currentRecord(picked));
  }
  if (records.size === 0) return records;
  // 回が増えても待ち時間が延びないように、全部の回の記録を 1 つの一覧にして、1 回で確かめる
  const lines = checkShape('検査の記録', [...records.values()]);
  if (lines.length > 0) {
    // 外れの文は「/<一覧の中の位置>/<欄>: 」で始まるので、位置を取り出して、ユーザーに見せる回の番号に直す
    const at = Number(/^\/([0-9]+)/.exec(lines[0])?.[1] ?? 0);
    // 一覧の中の位置は spec.db にない番号なので、外れの文の先頭から除く
    throw bad([...records.keys()][at], lines.filter((x) => x.startsWith(`/${at}/`) || x.startsWith(`/${at}:`)).map((x) => x.replace(/^\/[0-9]+/, '')).join(' ') || lines.join(' '));
  }
  return records;
}
// run の 1 行の検査の記録。検査の欄を持たない回は空の組
export const readRunRecord = (db, runId) => readRunRecords(db, [runId]).get(runId) ?? {};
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
export function requireUnchanged(db, runId, specDb) {
  // 比べるだけでファイルが変わらないように、指紋を作るあいだの変更を取引ごと戻す
  db.exec('BEGIN');
  let now;
  try { now = contentSeal(db, runId); } finally { db.exec('ROLLBACK'); }
  const written = readRunRecord(db, runId)[SEAL_KEY];
  if (written === undefined) throw new LedgerError(1, `${specDb} の今の回が、欄「${SEAL_KEY}」を持たない(前の版のスキルが書いた回か、ほかの作業が欄を消した回)`, 'もう一度スキルを実行し、step 3-1(今の文書、コード、テストの読み直し)からやり直す');
  if (written !== now) throw new LedgerError(1, `${specDb} の中身が、今の回を書いたあとに変わった`, 'ほかの作業が spec.db を変えていないかを確かめ、残したい変更があれば写しをとってから、もう一度実行する');
}
// run の 1 行の reading_config に検査の欄を書き足し、書いた直後に読み直して形を確かめる。findings を渡すと、その回の指摘の記録の表の行も同じ取引で書き直す。形に合わないときは、書く前に戻して止まる
export function writeRunRecord(db, runId, added, findings) {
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
    const bad = (what) => new LedgerError(1, `spec.db の回 ${row.run_id} の文書の読み方が形に合わない(${what})`, RESTORE);
    let raw;
    try { raw = JSON.parse(row.reading_config); } catch { throw bad('JSON として読めない'); }
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw bad('全体が組でない');
    const picked = Object.fromEntries(READING_KEYS.filter((k) => Object.hasOwn(raw, k)).map((k) => [k, raw[k]]));
    if (Object.keys(picked).length === 0) continue;
    const lines = checkShape('文書の読み方の設定', picked);
    if (lines.length > 0) throw bad(lines.join(' '));
    const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'reading-'));
    try {
      const f = path.join(dir, 'reading.json');
      fs.writeFileSync(f, JSON.stringify(picked));
      return readReadingConfig(f);
    } catch (e) {
      if (!(e instanceof LedgerError)) throw e;
      // 理由の文は一時のファイルのパスを含むので、ユーザーが直せる spec.db の回を言う理由に言い換え、括弧の中の外れの内容だけを残す
      throw bad(/が形に合わない\((.*)\)$/.exec(e.reason)?.[1] ?? e.reason);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  return null;
}

// 文書の読み方を、前の回、既定の値の順に決める。step 2-3 と step 3-1 が同じ関数を呼ぶ
export function resolveReading(db) {
  const prev = db ? readPreviousRun(db) : null;
  if (prev) return { reading: prev, source: '前の回' };
  return { reading: readReadingConfig(null), source: '既定の値' };
}

// spec.db を開く。版がスキルの版と違うときは、版を言う理由で止める
export function openSpecDb(specDb) {
  let readable = false;
  try { readable = fs.statSync(specDb).isFile(); } catch { readable = false; }
  if (!readable) throw new LedgerError(1, `${specDb} を読めない`, 'generating-specification-ledger で spec.db を作ってから、もう一度実行する');
  try {
    return openLedger(specDb);
  } catch (e) {
    if (!(e instanceof LedgerError)) throw e;
    // 版の違いだけは、理由の文から 2 つの版を取り出して、「spec.db の版 X がスキルの版 Y と違う」と言う理由で止めるために、この文の形で探す
    const m = /版\(schema_version (.+?)\)が、スキルの版\((.+?)\)と違う/.exec(e.reason);
    if (m) throw new LedgerError(1, `spec.db の版 ${m[1]} がスキルの版 ${m[2]} と違う`, 'spec.db の版に合うスキルの版を入れてから、もう一度実行する');
    throw new LedgerError(1, `${specDb} を読めない(${e.reason})`, 'generating-specification-ledger で spec.db を作ってから、もう一度実行する');
  }
}

function main() {
  requireSqlite();
  const a = parseArgs(process.argv.slice(2), ['--docs', '--code', '--tests']);
  if (!a || a.pos.length !== 1 || !a.named['--docs'] || !a.named['--code'] || !a.named['--tests']) {
    console.error('理由: 入力を確かめるスクリプトの引数が、"<仕様管理のフォルダ>" と --docs、--code、--tests の組でない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/check-inputs.mjs" "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" の形で、もう一度実行する');
    process.exit(2);
  }
  const readable = (d) => { try { return fs.statSync(d).isDirectory() && (fs.readdirSync(d), true); } catch { return false; } };
  for (const [name, dir] of [['設計の文書', a.named['--docs']], ['コード', a.named['--code']], ['テスト', a.named['--tests']]]) {
    if (!readable(dir)) throw new LedgerError(1, `${name}のフォルダ ${dir} を読めない`, `${name}のフォルダのパスを確かめてから、もう一度実行する`);
  }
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
if (isMain(import.meta.url)) guard(main);
