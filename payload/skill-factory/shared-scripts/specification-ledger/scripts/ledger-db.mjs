#!/usr/bin/env node
// 目的: 仕様の DB(sqlite のファイル spec.db)を作り、開き、版を確かめ、仕様の番号を採番し、文書の読み方の設定を読む部品。ほかのスクリプトが import して使う
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: 開く spec.db、文書の読み方の設定のファイル(readReadingConfig に渡されたとき)
// 書くもの: createLedger が作る spec.db(既にあるファイルは消してから作る)。公開する関数に渡された、開いた spec.db の entry_now と proposal_group の表の作成(ensureWorkTables)、run(addRun)、db_meta(nextSpecNo)、requirement と basic_design と detailed_design(insertSpec、updateSpec、setSpecStatus)、req_basic_link と basic_detail_link と detail_code_link と test_link の列 state(setSpecStatus)、entry_version(addEntryVersion)、feature(featureId)
// 終了コード: 0 は正常。部品を呼ぶスクリプトが、止まる理由ごとに 1(入力の誤り)か 5(node:sqlite を使えない)で終わる
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// node:sqlite の読み込み時に出る実験の機能の警告だけを出さない。ほかの警告は、そのまま出す。環境変数 SPEC_LEDGER_NO_SQLITE=1 は、node:sqlite を使えない版のふりをするテスト用の目印
let sqlite = null;
if (process.env.SPEC_LEDGER_NO_SQLITE !== '1') {
  const original = process.emitWarning;
  process.emitWarning = (w, ...rest) => {
    const message = typeof w === 'string' ? w : (w && w.message) || '';
    // node:sqlite を読み込むときの実験機能の警告は、利用者の操作を変えないので出さない
    if (/SQLite/.test(message)) return undefined;
    return original.call(process, w, ...rest);
  };
  try { sqlite = await import('node:sqlite'); } catch { sqlite = null; } finally { process.emitWarning = original; }
}
export const sqliteAvailable = sqlite !== null;
export const SCHEMA_VERSION = 2;
export const LAYERS = ['要件', '基本設計', '詳細設計'];
export const TEST_LEVELS = ['単体', '結合', '総合'];
// 仕様の番号の形。番号は振り直さず、使い回さない
export const SPEC = {
  要件: { prefix: 'REQ', width: 4, key: 'next_REQ' },
  基本設計: { prefix: 'BD', width: 4, key: 'next_BD' },
  詳細設計: { prefix: 'DD', width: 5, key: 'next_DD' },
};
// 仕様の番号は、工程を表す接頭辞と、桁をそろえた数字の形とし、文書の独自の番号と取り違えないようにする
export const SPEC_NO_PATTERN = /^(REQ-[0-9]{4,}|BD-[0-9]{4,}|DD-[0-9]{5,})$/;

// 止まる理由を持つ誤り。code は 1(入力の誤り)か 5(node:sqlite を使えない)
export class LedgerError extends Error {
  constructor(code, reason, next) {
    super(reason);
    this.code = code;
    this.reason = reason;
    this.next = next;
  }
}
// 標準エラーに「理由: 」と「ユーザーが次にすること: 」を出して終わる
export function exitWith(e) {
  console.error(`理由: ${e.reason}`);
  console.error(`ユーザーが次にすること: ${e.next}`);
  process.exit(e.code);
}
// スクリプトの本体を包み、止まる理由を 2 行で出す。LedgerError でない誤りは、終了コード 1 にする
export function guard(fn) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof LedgerError) exitWith(e);
    exitWith(new LedgerError(1, `想定していない誤り(${String(e?.message ?? e).split('\n')[0]})`, '理由の文を確かめてから、もう一度実行する'));
  }
}
export function requireSqlite() {
  if (!sqliteAvailable) {
    throw new LedgerError(5, 'node を 22.5 以上にする(この node は node:sqlite を使えない)', 'node を 22.5 以上にしてから、もう一度実行する');
  }
}

// ---- 表の定義(固定の文) ----
const SCHEMA_SQL = [
  'CREATE TABLE db_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)',
  'CREATE TABLE run(run_id INTEGER PRIMARY KEY, ran_at TEXT NOT NULL, reading_config TEXT NOT NULL)',
  'CREATE TABLE feature(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE)',
  'CREATE TABLE requirement(spec_no TEXT PRIMARY KEY, doc_no TEXT, status TEXT NOT NULL, created_run INTEGER NOT NULL, feature INTEGER, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT)',
  'CREATE TABLE basic_design(spec_no TEXT PRIMARY KEY, doc_no TEXT, status TEXT NOT NULL, created_run INTEGER NOT NULL, feature INTEGER, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT)',
  'CREATE TABLE detailed_design(spec_no TEXT PRIMARY KEY, doc_no TEXT, status TEXT NOT NULL, created_run INTEGER NOT NULL, feature INTEGER, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT)',
  'CREATE TABLE code_symbol(sym_key TEXT PRIMARY KEY, file TEXT NOT NULL, line INTEGER, name TEXT, fp TEXT, ref_raw TEXT, ref_no TEXT)',
  'CREATE TABLE test_case(test_key TEXT PRIMARY KEY, level TEXT NOT NULL, file TEXT NOT NULL, line INTEGER, name TEXT, fp TEXT, ref_raw TEXT, ref_no TEXT)',
  'CREATE TABLE source_file(path TEXT NOT NULL, layer TEXT NOT NULL, status TEXT NOT NULL, lines INTEGER NOT NULL, reason TEXT, PRIMARY KEY(path, layer))',
  'CREATE TABLE entry_version(spec_no TEXT NOT NULL, run_id INTEGER NOT NULL, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT, PRIMARY KEY(spec_no, run_id))',
  "CREATE TABLE req_basic_link(req TEXT NOT NULL, bd TEXT NOT NULL, req_fp TEXT, bd_fp TEXT, origin TEXT NOT NULL, approval_id INTEGER, state TEXT NOT NULL DEFAULT '有効')",
  "CREATE TABLE basic_detail_link(bd TEXT NOT NULL, dd TEXT NOT NULL, bd_fp TEXT, dd_fp TEXT, origin TEXT NOT NULL, approval_id INTEGER, state TEXT NOT NULL DEFAULT '有効')",
  "CREATE TABLE detail_code_link(dd TEXT NOT NULL, sym_key TEXT NOT NULL, dd_fp TEXT, sym_fp TEXT, origin TEXT NOT NULL, approval_id INTEGER, state TEXT NOT NULL DEFAULT '有効')",
  "CREATE TABLE test_link(spec_no TEXT NOT NULL, level TEXT NOT NULL, test_key TEXT NOT NULL, spec_fp TEXT, test_fp TEXT, origin TEXT NOT NULL, approval_id INTEGER, state TEXT NOT NULL DEFAULT '有効')",
  'CREATE TABLE approval(approval_id INTEGER PRIMARY KEY, kind TEXT NOT NULL, approved_by TEXT, approved_at TEXT, answer_text TEXT, content_hash TEXT NOT NULL, subject TEXT)',
  'CREATE TABLE no_downstream(no TEXT NOT NULL, layer TEXT NOT NULL, fp_at_approval TEXT, approved_by TEXT, approved_at TEXT, approval_id INTEGER)',
  'CREATE TABLE no_upstream(no TEXT NOT NULL, layer TEXT NOT NULL, fp_at_approval TEXT, approved_by TEXT, approved_at TEXT, approval_id INTEGER)',
  'CREATE TABLE pending(pending_id INTEGER PRIMARY KEY, kind TEXT NOT NULL, col TEXT, req TEXT, up_no TEXT, down_no TEXT, question TEXT, detail TEXT)',
  'CREATE INDEX i_requirement_feature ON requirement(feature)',
  'CREATE INDEX i_requirement_fp ON requirement(fp)',
  'CREATE INDEX i_basic_design_fp ON basic_design(fp)',
  'CREATE INDEX i_detailed_design_fp ON detailed_design(fp)',
  'CREATE INDEX i_req_basic_link_req ON req_basic_link(req)',
  'CREATE INDEX i_req_basic_link_bd ON req_basic_link(bd)',
  'CREATE INDEX i_basic_detail_link_bd ON basic_detail_link(bd)',
  'CREATE INDEX i_basic_detail_link_dd ON basic_detail_link(dd)',
  'CREATE INDEX i_detail_code_link_dd ON detail_code_link(dd)',
  'CREATE INDEX i_detail_code_link_sym ON detail_code_link(sym_key)',
  'CREATE INDEX i_test_case_ref ON test_case(ref_no, level)',
  'CREATE INDEX i_test_link_spec ON test_link(spec_no, level)',
  'CREATE INDEX i_no_downstream ON no_downstream(no, layer)',
  'CREATE INDEX i_no_upstream ON no_upstream(no, layer)',
  'CREATE INDEX i_pending_req ON pending(req, col)',
  'CREATE INDEX i_source_file_layer ON source_file(layer)',
];

// 作業の途中の表(今回解析した記載、案の組)。最終の spec.db には入れず、前の回の spec.db を写して使うときに作り直す
const WORK_SQL = [
  'CREATE TABLE IF NOT EXISTS entry_now(entry_id INTEGER PRIMARY KEY, layer TEXT NOT NULL, doc TEXT, line INTEGER, heading TEXT, feature_name TEXT, text TEXT, fp TEXT, doc_no TEXT, spec_no TEXT)',
  'CREATE TABLE IF NOT EXISTS proposal_group(group_no INTEGER NOT NULL, pair TEXT NOT NULL, feature TEXT, up_layer TEXT NOT NULL, down_layer TEXT NOT NULL, side TEXT NOT NULL, item_key TEXT NOT NULL, place TEXT, text TEXT, fp TEXT)',
  'CREATE INDEX IF NOT EXISTS i_entry_now_layer ON entry_now(layer)',
  'CREATE INDEX IF NOT EXISTS i_proposal_group ON proposal_group(group_no, side)',
];
export function ensureWorkTables(db) {
  for (const sql of WORK_SQL) db.exec(sql);
}

export function createLedger(file) {
  requireSqlite();
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.rmSync(file, { force: true });
  const db = new sqlite.DatabaseSync(file);
  db.exec('PRAGMA synchronous=OFF');
  db.exec('BEGIN');
  for (const sql of SCHEMA_SQL) db.exec(sql);
  ensureWorkTables(db);
  const put = db.prepare('INSERT INTO db_meta(key, value) VALUES(?, ?)');
  put.run('schema_version', String(SCHEMA_VERSION));
  for (const l of LAYERS) put.run(SPEC[l].key, '1');
  db.exec('COMMIT');
  return db;
}

// 既にある spec.db を開き、版がスキルの版と同じかを確かめる。違うときと、sqlite のファイルでないときは、止まる理由を投げる
export function openLedger(file) {
  requireSqlite();
  if (!fs.existsSync(file)) throw new LedgerError(1, `${file} がない`, 'spec.db のパスを確かめてから、もう一度実行する');
  let db;
  try {
    db = new sqlite.DatabaseSync(file);
    db.exec('PRAGMA synchronous=OFF');
    const row = db.prepare("SELECT value FROM db_meta WHERE key = 'schema_version'").get();
    if (!row) throw new Error('版がない');
    if (String(row.value) !== String(SCHEMA_VERSION)) {
      db.close();
      throw new LedgerError(1, `${file} の版(schema_version ${row.value})が、スキルの版(${SCHEMA_VERSION})と違う`, `この spec.db を作ったスキルの版に合わせるか、別の仕様管理のフォルダを指定してから、もう一度実行する`);
    }
    return db;
  } catch (e) {
    if (e instanceof LedgerError) throw e;
    try { db?.close(); } catch { /* 開けなかった DB は閉じなくてよい */ }
    throw new LedgerError(1, `${file} を spec.db として開けない(${String(e.message).split('\n')[0]})`, 'spec.db のパスと中身を確かめてから、もう一度実行する');
  }
}

// ---- 文の指紋と重なり ----
// 空白の並び(改行、タブ、連続した空白)を、空白 1 つにそろえ、前後の空白を除く。文の指紋が、空白の違いで変わらないようにするため
export const normText = (s) => String(s).replace(/\s+/g, ' ').trim();
// 空白をそろえた中身の SHA-256 の先頭 16 字
export const fingerprint = (s) => crypto.createHash('sha256').update(normText(s)).digest('hex').slice(0, 16);
// 字の並びの重なり: 2 字の並びの集合の Dice 係数(0 から 1)。2 字未満の文は、同じ文だけ 1 とする
export function overlapRatio(a, b) {
  const x = normText(a);
  const y = normText(b);
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const grams = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1); } return m; };
  const gx = grams(x);
  const gy = grams(y);
  let common = 0;
  for (const [g, n] of gx) common += Math.min(n, gy.get(g) ?? 0);
  return (2 * common) / ((x.length - 1) + (y.length - 1));
}
// 承認した中身のハッシュ(承認の記録に持つ)。両端の指紋と種類の並びから作る
export const contentHash = (...parts) => crypto.createHash('sha256').update(parts.map((p) => String(p ?? '')).join('\u0001')).digest('hex').slice(0, 16);

// ---- 回と採番 ----
export function nowIso() {
  return process.env.SPEC_LEDGER_NOW || new Date().toISOString();
}
export function addRun(db, readingJson) {
  return Number(db.prepare('INSERT INTO run(ran_at, reading_config) VALUES(?, ?)').run(nowIso(), readingJson).lastInsertRowid);
}
export function currentRunId(db) {
  const row = db.prepare('SELECT MAX(run_id) AS id FROM run').get();
  return row && row.id !== null ? Number(row.id) : null;
}
export function formatNo(layer, n) {
  return `${SPEC[layer].prefix}-${String(n).padStart(SPEC[layer].width, '0')}`;
}
// 次の仕様の番号を振る。番号は増える一方で、消えた仕様の番号も使い回さない
export function nextSpecNo(db, layer) {
  const row = db.prepare('SELECT value FROM db_meta WHERE key = ?').get(SPEC[layer].key);
  const n = Number(row.value);
  db.prepare('UPDATE db_meta SET value = ? WHERE key = ?').run(String(n + 1), SPEC[layer].key);
  return formatNo(layer, n);
}

// ---- 工程ごとの仕様の表(固定の文) ----
const SPEC_SQL = {
  要件: {
    // 同じ spec.db なら、いつも同じ順で返すため、仕様の番号の順に並べる
    all: 'SELECT spec_no, doc_no, status, created_run, feature, doc, line, heading, text, fp FROM requirement ORDER BY spec_no',
    get: 'SELECT spec_no, doc_no, status, created_run, feature, doc, line, heading, text, fp FROM requirement WHERE spec_no = ?',
    insert: 'INSERT INTO requirement(spec_no, doc_no, status, created_run, feature, doc, line, heading, text, fp) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    update: "UPDATE requirement SET doc_no = ?, status = '有効', feature = ?, doc = ?, line = ?, heading = ?, text = ?, fp = ? WHERE spec_no = ?",
    status: 'UPDATE requirement SET status = ? WHERE spec_no = ?',
  },
  基本設計: {
    // 同じ spec.db なら、いつも同じ順で返すため、仕様の番号の順に並べる
    all: 'SELECT spec_no, doc_no, status, created_run, feature, doc, line, heading, text, fp FROM basic_design ORDER BY spec_no',
    get: 'SELECT spec_no, doc_no, status, created_run, feature, doc, line, heading, text, fp FROM basic_design WHERE spec_no = ?',
    insert: 'INSERT INTO basic_design(spec_no, doc_no, status, created_run, feature, doc, line, heading, text, fp) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    update: "UPDATE basic_design SET doc_no = ?, status = '有効', feature = ?, doc = ?, line = ?, heading = ?, text = ?, fp = ? WHERE spec_no = ?",
    status: 'UPDATE basic_design SET status = ? WHERE spec_no = ?',
  },
  詳細設計: {
    // 同じ spec.db なら、いつも同じ順で返すため、仕様の番号の順に並べる
    all: 'SELECT spec_no, doc_no, status, created_run, feature, doc, line, heading, text, fp FROM detailed_design ORDER BY spec_no',
    get: 'SELECT spec_no, doc_no, status, created_run, feature, doc, line, heading, text, fp FROM detailed_design WHERE spec_no = ?',
    insert: 'INSERT INTO detailed_design(spec_no, doc_no, status, created_run, feature, doc, line, heading, text, fp) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    update: "UPDATE detailed_design SET doc_no = ?, status = '有効', feature = ?, doc = ?, line = ?, heading = ?, text = ?, fp = ? WHERE spec_no = ?",
    status: 'UPDATE detailed_design SET status = ? WHERE spec_no = ?',
  },
};
export const allSpecs = (db, layer) => db.prepare(SPEC_SQL[layer].all).all();
export const getSpec = (db, layer, no) => db.prepare(SPEC_SQL[layer].get).get(no);
export const insertSpec = (db, layer, no, e, runId) => db.prepare(SPEC_SQL[layer].insert).run(no, e.doc_no ?? null, '有効', runId, e.feature ?? null, e.doc, e.line, e.heading, e.text, e.fp);
export const updateSpec = (db, layer, no, e) => db.prepare(SPEC_SQL[layer].update).run(e.doc_no ?? null, e.feature ?? null, e.doc, e.line, e.heading, e.text, e.fp, no);
// つながりの表の列 state の値。端の仕様が「削除」になったつながりは、行を消さずに(承認の履歴を残すため)、この値にする
export const LINK_STATE = { 有効: '有効', 端の仕様を削除: '端の仕様を削除' };
// つながりの表ごとの、仕様の番号を持つ端の列。同じ番号が、どの表のどの端にも現れ得るので、6 つの端のすべてを見る
const LINK_ENDS = [['req_basic_link', 'req'], ['req_basic_link', 'bd'], ['basic_detail_link', 'bd'], ['basic_detail_link', 'dd'], ['detail_code_link', 'dd'], ['test_link', 'spec_no']];
// 仕様の状態を変える。状態を「削除」にしたときは、同じ処理の中で、その仕様を端に持つつながりの state を「端の仕様を削除」にする(行は消さない)
export function setSpecStatus(db, layer, no, status) {
  db.prepare(SPEC_SQL[layer].status).run(status, no);
  if (status !== '削除') return;
  for (const [table, col] of LINK_ENDS) db.prepare(`UPDATE ${table} SET state = ? WHERE ${col} = ? AND state = ?`).run(LINK_STATE.端の仕様を削除, no, LINK_STATE.有効);
}
export function addEntryVersion(db, runId, no, e) {
  db.prepare('INSERT OR REPLACE INTO entry_version(spec_no, run_id, doc, line, heading, text, fp) VALUES(?, ?, ?, ?, ?, ?, ?)').run(no, runId, e.doc, e.line, e.heading, e.text, e.fp);
}
// 機能の名前から機能の番号を返す。なければ作る
export function featureId(db, name) {
  const row = db.prepare('SELECT id FROM feature WHERE name = ?').get(name);
  if (row) return Number(row.id);
  return Number(db.prepare('INSERT INTO feature(name) VALUES(?)').run(name).lastInsertRowid);
}
// 工程の名前(仕様の番号の頭の語)から、工程を返す。番号に当たらないときは null
export function layerOfNo(no) {
  // 番号の頭の語だけで工程が決まるので、後ろの数字は見ない
  const m = /^(REQ|BD|DD)-/.exec(String(no));
  if (!m) return null;
  return LAYERS.find((l) => SPEC[l].prefix === m[1]) ?? null;
}

// ---- 文書の読み方の設定 ----
export const DEFAULT_READING = {
  版: '1',
  文書のフォルダ: { 要件: '要件', 基本設計: '基本設計', 詳細設計: '詳細設計' },
  テストのフォルダ: { 単体: 'unit', 結合: 'integration', 総合: 'e2e' },
  見出しの深さ: 1,
  文書の番号の形: '[A-Z]{1,4}-[0-9]{1,5}',
};
const READING_KEYS = ['版', '文書のフォルダ', 'テストのフォルダ', '見出しの深さ', '文書の番号の形'];
// 設定のファイルを読み、欄ごとに既定の値を置き換えた読み方を返す。パスが null のときは、既定の値を返す。形が違うときは、止まる理由を投げる
export function readReadingConfig(file) {
  if (file === null || file === undefined) return structuredClone(DEFAULT_READING);
  const bad = (what) => new LedgerError(1, `文書の読み方の設定 ${file} が形に合わない(${what})`, '依頼の文で文書の読み方を指定して、もう一度実行する');
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new LedgerError(1, `文書の読み方の設定 ${file} を JSON として読めない(${String(e.message).split('\n')[0]})`, '依頼の文で文書の読み方を指定して、もう一度実行する'); }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw bad('全体が組でない');
  for (const k of Object.keys(raw)) if (!READING_KEYS.includes(k)) throw bad(`欄「${k}」は、決めた欄にない`);
  if (raw.版 !== undefined && raw.版 !== '1') throw bad('欄「版」が "1" でない');
  const out = structuredClone(DEFAULT_READING);
  const folders = (key, names) => {
    if (raw[key] === undefined) return;
    const v = raw[key];
    if (v === null || typeof v !== 'object' || Array.isArray(v)) throw bad(`欄「${key}」が組でない`);
    for (const [k, x] of Object.entries(v)) {
      if (!names.includes(k)) throw bad(`欄「${key}」の「${k}」は、決めた名前(${names.join('、')})にない`);
      // 設定のフォルダの名前が、絶対パスや「..」で仕様管理のフォルダの外を指さないようにするため(区切りは / と \ の両方を見る)
      if (typeof x !== 'string' || x === '' || path.isAbsolute(x) || x.split(/[\\/]/).includes('..')) throw bad(`欄「${key}」の「${k}」が、空でない相対のフォルダの名前でない`);
      out[key][k] = x;
    }
  };
  folders('文書のフォルダ', LAYERS);
  folders('テストのフォルダ', TEST_LEVELS);
  if (raw.見出しの深さ !== undefined) {
    if (!Number.isInteger(raw.見出しの深さ) || raw.見出しの深さ < 1 || raw.見出しの深さ > 6) throw bad('欄「見出しの深さ」が 1 から 6 の整数でない');
    out.見出しの深さ = raw.見出しの深さ;
  }
  if (raw.文書の番号の形 !== undefined) {
    if (typeof raw.文書の番号の形 !== 'string' || raw.文書の番号の形 === '') throw bad('欄「文書の番号の形」が空でない文でない');
    // 使う人が書いた形が正規表現として読めるかを、文書を読む前に確かめる
    try { new RegExp(raw.文書の番号の形); } catch { throw bad('欄「文書の番号の形」が正規表現として読めない'); }
    out.文書の番号の形 = raw.文書の番号の形;
  }
  return out;
}

// 作業中の spec.db(一時フォルダの spec.db)のパスと、開く関数
export const workDbPath = (tmp) => path.join(tmp, 'spec.db');
export function openWork(tmp) {
  const file = workDbPath(tmp);
  if (!fs.existsSync(file)) throw new LedgerError(1, `作業中の spec.db ${file} がない`, '先の step(文書、コード、テストの解析)を行ってから、もう一度実行する');
  return openLedger(file);
}
// 承認した人の名前。環境変数 SPEC_LEDGER_APPROVER があればその値、なければ OS のユーザー名
export function approverName() {
  if (process.env.SPEC_LEDGER_APPROVER) return process.env.SPEC_LEDGER_APPROVER;
  try { return os.userInfo().username || '利用者'; } catch { return '利用者'; }
}
export const today = () => nowIso().slice(0, 10);

export function isMain(metaUrl) {
  try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(metaUrl)); } catch { return false; }
}
