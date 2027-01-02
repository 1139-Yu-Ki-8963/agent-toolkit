#!/usr/bin/env node
// 目的: 仕様台帳の 2 スキルが読み込む部品(spec.db の表と読み書き、形の確かめ、要確認の表示、記載の対応、.dump の文字、設計の文書とコードとテストの解析、仕様管理票の HTML)
// 引数: なし(import して使う)
// 終了コード: なし(import して使う)
import スキル from './スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync, openSqlite, runShape as run } from './shared/確かめる.mjs';
import { 止まる文 } from './shared/止まる文.mjs';
import { 参照化 } from './shared/決まった値.mjs';

// ======== ledger-db
// 目的: 仕様の DB(sqlite のファイル spec.db)を作り、開き、版を確かめ、仕様の番号を採番し、文書の読み方の設定を読む部品。ほかのスクリプトが import して使う
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: 開く spec.db、文書の読み方の設定のファイル(readReadingConfig に渡されたとき)
// 書くもの: createLedger が作る spec.db(既にあるファイルは消してから作る)。公開する関数に渡された、開いた spec.db の entry_now と proposal_group の表の作成(ensureWorkTables)、run(addRun)、db_meta(nextSpecNo)、requirement と basic_design と detailed_design(insertSpec、updateSpec、setSpecStatus)、req_basic_link と basic_detail_link と detail_code_link と test_link の列 state(setSpecStatus)、entry_version(addEntryVersion)、feature(featureId)
// 終了コード: 0 は正常。部品を呼ぶスクリプトが、止まる理由ごとに 1(入力の誤り)か 5(node:sqlite を使えない)で終わる
// node:sqlite の読み込み時に出る実験の機能の警告だけを出さない。ほかの警告は、そのまま出す。環境変数 SPEC_LEDGER_NO_SQLITE=1 は、node:sqlite を使えない版のふりをするテスト用の設定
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
const sqliteAvailable = sqlite !== null;
const SCHEMA_VERSION = 2;
const LAYERS = ['要件', '基本設計', '詳細設計'];
const TEST_LEVELS = ['単体', '結合', '総合'];
// 仕様の番号の形。番号は振り直さず、使い回さない
const SPEC = {
  要件: { prefix: 'REQ', width: 4, key: 'next_REQ' },
  基本設計: { prefix: 'BD', width: 4, key: 'next_BD' },
  詳細設計: { prefix: 'DD', width: 5, key: 'next_DD' },
};
// 仕様の番号は、工程を表す接頭辞と、桁をそろえた数字の形とし、文書の独自の番号と取り違えないようにする
const SPEC_NO_PATTERN = /^(REQ-[0-9]{4,}|BD-[0-9]{4,}|DD-[0-9]{5,})$/;

// 止まる理由を持つ誤り。code は 1(入力の誤り)か 5(node:sqlite を使えない)
class LedgerError extends Error {
  constructor(code, reason, next) {
    super(reason);
    this.code = code;
    this.reason = reason;
    this.next = next;
  }
}
// 標準エラーに「理由: 」と「ユーザーが次にすること: 」を出して終わる
function exitWith(e) {
  console.error(止まる文(e.reason, e.next));
  process.exit(e.code);
}
// スクリプトの本体を包み、止まる理由を 2 行で出す。LedgerError でない誤りは、終了コード 1 にする
function guard(fn) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof LedgerError) exitWith(e);
    exitWith(new LedgerError(1, `想定していない誤り(${String(e?.message ?? e).split('\n')[0]})`, '理由の文を確かめてから、もう一度実行する'));
  }
}
function requireSqlite() {
  if (!sqliteAvailable) {
    throw new LedgerError(5, 'node を 22.5 以上にする(この node は node:sqlite を使えない)', '中止せずに、AI が、../共通/references/前提ツールの入れ方.md の章「聞いて入れる」を、「入れるツール」を node として行い(入れてよいかを 1 回だけ聞き、入れるなら AI が入れる)、止まったコマンドを実行し直して続ける');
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
function ensureWorkTables(db) {
  for (const sql of WORK_SQL) db.exec(sql);
}

function createLedger(file) {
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
// ここでは開いて事実を集めるだけで、合否と文は 決まり/まとめ.sql/台帳を開く確かめ.sql が決める
function openLedger(file) {
  requireSqlite();
  // NUL と片方だけのサロゲートが SQL で変わらないように、JSON の字の中身の書き方で渡し、理由の文を読み戻す
  const escaped = (s) => JSON.stringify(String(s)).slice(1, -1);
  const exists = fs.existsSync(file);
  const facts = { 道: escaped(file), あるか: exists ? '1' : '0', 版の正: String(SCHEMA_VERSION) };
  let db;
  // ないパスは開かない(開くと空のファイルができる)
  if (exists) {
    try {
      db = new sqlite.DatabaseSync(file);
      db.exec('PRAGMA synchronous=OFF');
      const row = db.prepare("SELECT value FROM db_meta WHERE key = 'schema_version'").get();
      if (row) facts.版 = escaped(row.value);
    } catch (e) {
      facts.誤り = escaped(String(e.message).split('\n')[0]);
    }
  }
  const here = path.dirname(fileURLToPath(import.meta.url));
  // base を決めて渡すのは、作業フォルダが消えていても開けるようにするため
  const { 問題: [p] } = judgeSync({ rules: path.join(here, '決まり/まとめ.sql/台帳を開く確かめ.sql'), base: here, inputs: Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, { 値: v }])) });
  if (p) {
    try { db?.close(); } catch { /* 開けなかった DB は閉じなくてよい */ }
    throw new LedgerError(p.終了, JSON.parse(`"${p.理由}"`), p.直し方);
  }
  return db;
}

// ---- 文の指紋と重なり ----
// 空白の並び(改行、タブ、連続した空白)を、空白 1 つにそろえ、前後の空白を除く。文の指紋が、空白の違いで変わらないようにするため
const normText = (s) => String(s).replace(/\s+/g, ' ').trim();
// 空白をそろえた中身の SHA-256 の先頭 16 字
const fingerprint = (s) => crypto.createHash('sha256').update(normText(s)).digest('hex').slice(0, 16);
// 字の並びの重なり: 2 字の並びの集合の Dice 係数(0 から 1)。2 字未満の文は、同じ文だけ 1 とする
function overlapRatio(a, b) {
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
const contentHash = (...parts) => crypto.createHash('sha256').update(parts.map((p) => String(p ?? '')).join('\u0001')).digest('hex').slice(0, 16);

// ---- 回と採番 ----
function nowIso() {
  return process.env.SPEC_LEDGER_NOW || new Date().toISOString();
}
function addRun(db, readingJson) {
  return Number(db.prepare('INSERT INTO run(ran_at, reading_config) VALUES(?, ?)').run(nowIso(), readingJson).lastInsertRowid);
}
function currentRunId(db) {
  const row = db.prepare('SELECT MAX(run_id) AS id FROM run').get();
  return row && row.id !== null ? Number(row.id) : null;
}
function formatNo(layer, n) {
  return `${SPEC[layer].prefix}-${String(n).padStart(SPEC[layer].width, '0')}`;
}
// 次の仕様の番号を振る。番号は増える一方で、消えた仕様の番号も使い回さない
function nextSpecNo(db, layer) {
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
const allSpecs = (db, layer) => db.prepare(SPEC_SQL[layer].all).all();
const getSpec = (db, layer, no) => db.prepare(SPEC_SQL[layer].get).get(no);
const insertSpec = (db, layer, no, e, runId) => db.prepare(SPEC_SQL[layer].insert).run(no, e.doc_no ?? null, '有効', runId, e.feature ?? null, e.doc, e.line, e.heading, e.text, e.fp);
const updateSpec = (db, layer, no, e) => db.prepare(SPEC_SQL[layer].update).run(e.doc_no ?? null, e.feature ?? null, e.doc, e.line, e.heading, e.text, e.fp, no);
// つながりの表の列 state の値。端の仕様が「削除」になったつながりは、行を消さずに(承認の履歴を残すため)、この値にする
const LINK_STATE = { 有効: '有効', 端の仕様を削除: '端の仕様を削除' };
// つながりの表ごとの、仕様の番号を持つ端の列。同じ番号が、どの表のどの端にも現れ得るので、6 つの端のすべてを見る
const LINK_ENDS = [['req_basic_link', 'req'], ['req_basic_link', 'bd'], ['basic_detail_link', 'bd'], ['basic_detail_link', 'dd'], ['detail_code_link', 'dd'], ['test_link', 'spec_no']];
// 仕様の状態を変える。状態を「削除」にしたときは、同じ処理の中で、その仕様を端に持つつながりの state を「端の仕様を削除」にする(行は消さない)
function setSpecStatus(db, layer, no, status) {
  db.prepare(SPEC_SQL[layer].status).run(status, no);
  if (status !== '削除') return;
  for (const [table, col] of LINK_ENDS) db.prepare(`UPDATE ${table} SET state = ? WHERE ${col} = ? AND state = ?`).run(LINK_STATE.端の仕様を削除, no, LINK_STATE.有効);
}
function addEntryVersion(db, runId, no, e) {
  db.prepare('INSERT OR REPLACE INTO entry_version(spec_no, run_id, doc, line, heading, text, fp) VALUES(?, ?, ?, ?, ?, ?, ?)').run(no, runId, e.doc, e.line, e.heading, e.text, e.fp);
}
// 機能の名前から機能の番号を返す。なければ作る
function featureId(db, name) {
  const row = db.prepare('SELECT id FROM feature WHERE name = ?').get(name);
  if (row) return Number(row.id);
  return Number(db.prepare('INSERT INTO feature(name) VALUES(?)').run(name).lastInsertRowid);
}
// 工程の名前(仕様の番号の頭の語)から、工程を返す。番号に当たらないときは null
function layerOfNo(no) {
  // 番号の頭の語だけで工程が決まるので、後ろの数字は見ない
  const m = /^(REQ|BD|DD)-/.exec(String(no));
  if (!m) return null;
  return LAYERS.find((l) => SPEC[l].prefix === m[1]) ?? null;
}

// ---- 文書の読み方の設定 ----
const DEFAULT_READING = {
  版: '1',
  文書のフォルダ: { 要件: '要件', 基本設計: '基本設計', 詳細設計: '詳細設計' },
  テストのフォルダ: { 単体: 'unit', 結合: 'integration', 総合: 'e2e' },
  見出しの深さ: 1,
  文書の番号の形: '[A-Z]{1,4}-[0-9]{1,5}',
};
// 設定のファイルを読み、欄ごとに既定の値を置き換えた読み方を返す。パスが null のときは、既定の値を返す。形が違うときは、止まる理由を投げる
function readReadingConfig(file) {
  if (file === null || file === undefined) return structuredClone(DEFAULT_READING);
  const values = { 設定の道: file };
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { values.読めない = String(e.message).split('\n')[0]; }
  const inputs = { ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { 値: v }])), 既定: { 中身: DEFAULT_READING }, ...(values.読めない === undefined ? { 設定: { 中身: raw } } : {}) };
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり/まとめ.sql/文書の読み方の確かめ.sql'), inputs });
  if (p) throw new LedgerError(p.終了, p.理由, p.直し方);
  return 出す物.読み方;
}

// 作業中の spec.db(一時フォルダの spec.db)のパスと、開く関数
const workDbPath = (tmp) => path.join(tmp, 'spec.db');
function openWork(tmp) {
  const file = workDbPath(tmp);
  if (!fs.existsSync(file)) throw new LedgerError(1, `作業中の spec.db ${file} がない`, '先の step(文書、コード、テストの解析)を行ってから、もう一度実行する');
  return openLedger(file);
}
// 承認した人の名前。環境変数 SPEC_LEDGER_APPROVER があればその値、なければ OS のユーザー名
function approverName() {
  if (process.env.SPEC_LEDGER_APPROVER) return process.env.SPEC_LEDGER_APPROVER;
  try { return os.userInfo().username || '利用者'; } catch { return '利用者'; }
}
const today = () => nowIso().slice(0, 10);

// ======== shape-guard
// 目的: このスキルのスクリプトが作る JSON の値を、references/ の形のファイルで、確かめる.mjs の形 と同じ確かめで確かめる部品。値を一時のファイルに書いて 確かめる.mjs の形 の run に渡し、外れた箇所を「<欄の場所>: <外れの内容>。直し方: <直し方>」の文の一覧にする。JSON をファイルに書く関数 writeShaped は、書いた直後のファイルを読み直して、同じ確かめをする。形のファイルを読めないときは、理由と次にすることを持つ止まる誤りを投げる
// 引数: なし(ほかのスクリプトが import して checkShape(<形の名前>, <値>) か writeShaped(<形の名前>, <書く先のパス>, <値>) を呼ぶ)。直接実行すると何もせず終了コード 0 で終わる
// 読むもの: writeShaped が書いたファイル、../references/<形の名前>.schema.json
// 書くもの: writeShaped の引数の、書く先のパスのファイル。環境変数 TMPDIR の下の一時のファイル(確かめたあとに消す)
// 終了コード: 0 は正常(部品として読み込まれたときは、呼び出し側のスクリプトが終了コードを決める)
const HERE = path.dirname(fileURLToPath(import.meta.url));

// 形の名前は「つながりの案」のように、.schema.json を除いたもの。合うときは空の配列、外れるときは外れの文の一覧を返す
function checkShape(name, data) {
  const schemaPath = スキル.part(path.join(スキル.dir(), 'references', `${name}.schema.json`));
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shape-guard-'));
  try {
    const file = path.join(dir, 'value.json');
    fs.writeFileSync(file, JSON.stringify(data));
    const r = run(schemaPath, file);
    // 終了コード 2 は、形のファイルか確かめる JSON を読めない。理由は 確かめる.mjs の形 の文をそのまま使う
    if (r.code === 2) throw new LedgerError(1, `形の確かめを行えない(${r.lines.join(' ')})`, '中止せずに、AI が、step 1-2 の前提ツールの確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する');
    return r.lines;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// 値を JSON のファイルに書き、書いた直後のファイルを読み直して、形のファイルで確かめる。合うときは空の配列、外れるときは外れの文の一覧を返す
function writeShaped(name, file, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 1)}\n`);
  return checkShape(name, JSON.parse(fs.readFileSync(file, 'utf8')));
}

// ======== 欄の SQL
// 欄の中身、要確認、対象外の列は 共通/scripts/決まり/まとめ.sql/仕様管理票の欄.sql が決める。仕様の表を持つ db に、事実の行 [種, a, b] を入れてから流す
let cellSql = null;
function runCells(db, facts) {
  cellSql ??= スキル.readSql(path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり/まとめ.sql/仕様管理票の欄.sql'));
  db.exec('CREATE TEMP TABLE IF NOT EXISTS 欄_入(種 TEXT, a TEXT, b TEXT); DELETE FROM temp.欄_入');
  const put = db.prepare('INSERT INTO temp.欄_入 VALUES(?, ?, ?)');
  for (const [kind, a, b] of facts) put.run(kind, a, b ?? null);
  db.exec(cellSql);
  return db;
}
// 台帳を使わない判定(要確認、対象外の列、一覧に出さない記載)は、空の表だけのメモリの DB で流す
let emptyDb = null;
function cellRules(facts) {
  if (!emptyDb) {
    requireSqlite();
    emptyDb = openSqlite(':memory:');
    for (const sql of SCHEMA_SQL) emptyDb.exec(sql);
  }
  return runCells(emptyDb, facts);
}
const column = (db, sql) => db.prepare(sql).all().map((r) => Object.values(r)[0]);

// ======== decide-marks
// 目的: 仕様管理票の疎通の記号を、固定の SQL だけで決める部品。要件 1 件ごとに、基本設計、詳細設計、コード、単体テスト、結合テスト、総合テストの 6 列の重さを返す。AI の出力を読む箇所を持たない。重さは ✕=4、△(承認のあとの変更)=3、？(問い合わせ中)=2、●=1、−(書かないと承認済み)=0 とし、上流の列に疎通がないために下流をたどれない欄は 5 とする。読んだファイルが 1 本もない工程の列は、対象外=6 とする。つながりの表は、列 state が「有効」の行だけを使い、端の仕様が削除のつながりを疎通に数えない
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: 引数の DB の source_file、requirement、basic_design、detailed_design、code_symbol、test_case、req_basic_link、basic_detail_link、detail_code_link、test_link、no_downstream、pending
// 書くもの: DB の temp の view 11 本(一時のもので、DB のファイルには残らない)
// 終了コード: 0 は正常
const COLS = ['基本設計', '詳細設計', 'コード', '単体テスト', '結合テスト', '総合テスト'];
const SEV = { 疎通なし: 4, 承認のあとの変更: 3, 問い合わせ中: 2, 疎通あり: 1, 書かないと承認済み: 0, たどれない: 5, 対象外: 6 };
// 表に ✕ を出す重さ(抜け、承認のあとの変更、問い合わせ中)かを返す。どの重さかは SQL が決め、初めて使うときに 1 回だけ読む
let needSevs = null;
const needCheck = (sev) => (needSevs ??= new Set(column(cellRules([]), 'SELECT s FROM temp.欄_要の重さ'))).has(sev);
// 表に出す記号。● は疎通あり、− は書かないと承認済み、✕ は要確認、空は上流の列が ✕ か対象外のためにたどれない欄
const markOf = (sev) => (needCheck(sev) ? '✕' : sev === 5 ? '' : sev === 6 ? '対象外' : sev === 0 ? '−' : '●');
// 読んだファイルが 1 本もない工程の列。この列は、抜けにも、人に聞く候補にも、検査の指摘にも数えない
function absentCols(db) {
  const rows = db.prepare('SELECT DISTINCT layer, status FROM source_file').all();
  return new Set(column(cellRules(rows.map((r) => ['工程', r.layer, r.status])), 'SELECT 名 FROM temp.欄_対象外'));
}

// 固定の SQL。値を文字列で組み立てず、工程ごとの列の名前と表の名前は、文に直接書く。raw は、たどる先がないときの -1(たどれない)と NULL(道がない)を持つ
const MARK_SQL = [
  // 基本設計の列
  `CREATE TEMP VIEW IF NOT EXISTS v_raw_bd AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN NOT EXISTS(SELECT 1 FROM req_basic_link l WHERE l.req = r.spec_no AND l.state = '有効') THEN
       CASE WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = r.spec_no AND n.layer = '基本設計' AND n.fp_at_approval = r.fp) THEN 0 ELSE 4 END
     ELSE (SELECT MAX(CASE WHEN b.spec_no IS NULL OR b.status <> '有効' THEN 4 WHEN l.bd_fp <> b.fp OR l.req_fp <> r.fp THEN 3 ELSE 1 END)
           FROM req_basic_link l LEFT JOIN basic_design b ON b.spec_no = l.bd WHERE l.req = r.spec_no AND l.state = '有効') END AS raw,
     EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = '基本設計') AS pend
   FROM requirement r`,
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_bd AS
   SELECT req, CASE WHEN pend = 1 AND raw IN (0, 1) THEN 2 ELSE raw END AS sev FROM v_raw_bd`,
  // 詳細設計の列。基本設計の疎通がない道は -1(たどれない)とし、ほかの道の重さを隠さない
  `CREATE TEMP VIEW IF NOT EXISTS v_raw_dd AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN NOT EXISTS(SELECT 1 FROM req_basic_link l WHERE l.req = r.spec_no AND l.state = '有効')
       AND EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = r.spec_no AND n.layer = '基本設計' AND n.fp_at_approval = r.fp) THEN 0
     ELSE (SELECT MAX(CASE
         WHEN b.spec_no IS NULL OR b.status <> '有効' THEN -1
         WHEN NOT EXISTS(SELECT 1 FROM basic_detail_link y WHERE y.bd = l.bd AND y.state = '有効') THEN
           CASE WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = l.bd AND n.layer = '詳細設計' AND n.fp_at_approval = b.fp) THEN 0 ELSE 4 END
         ELSE (SELECT MAX(CASE WHEN d.spec_no IS NULL OR d.status <> '有効' THEN 4 WHEN y.dd_fp <> d.fp OR y.bd_fp <> b.fp THEN 3 ELSE 1 END)
               FROM basic_detail_link y LEFT JOIN detailed_design d ON d.spec_no = y.dd WHERE y.bd = l.bd AND y.state = '有効') END)
       FROM req_basic_link l LEFT JOIN basic_design b ON b.spec_no = l.bd WHERE l.req = r.spec_no AND l.state = '有効') END AS raw,
     EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = '詳細設計') AS pend
   FROM requirement r`,
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_dd AS
   SELECT req, CASE WHEN raw IS NULL OR raw = -1 THEN (CASE WHEN pend = 1 THEN 2 ELSE 5 END) WHEN pend = 1 AND raw IN (0, 1) THEN 2 ELSE raw END AS sev FROM v_raw_dd`,
  // コードの列。基本設計と詳細設計の有効な道ごとに見る。道がないときは、詳細設計の列が ー なら ー、そのほかはたどれない
  `CREATE TEMP VIEW IF NOT EXISTS v_raw_code AS
   SELECT r.spec_no AS req, (SELECT MAX(CASE
         WHEN NOT EXISTS(SELECT 1 FROM detail_code_link c WHERE c.dd = d.spec_no AND c.state = '有効') THEN
           CASE WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = d.spec_no AND n.layer = 'コード' AND n.fp_at_approval = d.fp) THEN 0 ELSE 4 END
         ELSE (SELECT MAX(CASE WHEN s.sym_key IS NULL OR c.sym_fp <> s.fp OR c.dd_fp <> d.fp THEN 3 ELSE 1 END)
               FROM detail_code_link c LEFT JOIN code_symbol s ON s.sym_key = c.sym_key WHERE c.dd = d.spec_no AND c.state = '有効') END)
       FROM req_basic_link l JOIN basic_design b ON b.spec_no = l.bd AND b.status = '有効'
       JOIN basic_detail_link y ON y.bd = b.spec_no AND y.state = '有効' JOIN detailed_design d ON d.spec_no = y.dd AND d.status = '有効'
       WHERE l.req = r.spec_no AND l.state = '有効') AS raw,
     EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = 'コード') AS pend
   FROM requirement r`,
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_code AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN c.raw IS NOT NULL THEN (CASE WHEN c.pend = 1 AND c.raw IN (0, 1) THEN 2 ELSE c.raw END)
     WHEN c.pend = 1 THEN 2
     WHEN d.sev = 0 THEN 0
     ELSE 5 END AS sev
   FROM requirement r JOIN v_raw_code c ON c.req = r.spec_no JOIN v_mark_dd d ON d.req = r.spec_no`,
  // 単体テストの列。コードがない詳細設計の単体テストの抜けは、コードの抜けの側で数え、-1(たどれない)にする
  `CREATE TEMP VIEW IF NOT EXISTS v_raw_unit AS
   SELECT r.spec_no AS req, (SELECT MAX(CASE
         WHEN EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = d.spec_no AND t.level = '単体') THEN 1
         WHEN EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = d.spec_no AND k.state = '有効' AND k.level = '単体') THEN
           (SELECT MAX(CASE WHEN t.test_key IS NULL OR t.fp <> k.test_fp OR k.spec_fp <> d.fp THEN 3 ELSE 1 END)
            FROM test_link k LEFT JOIN test_case t ON t.test_key = k.test_key WHERE k.spec_no = d.spec_no AND k.state = '有効' AND k.level = '単体')
         WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = d.spec_no AND n.layer = '単体テスト' AND n.fp_at_approval = d.fp) THEN 0
         WHEN NOT EXISTS(SELECT 1 FROM detail_code_link c WHERE c.dd = d.spec_no AND c.state = '有効')
           AND EXISTS(SELECT 1 FROM source_file f WHERE f.layer = 'コード' AND f.status = '解析した') THEN
           CASE WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = d.spec_no AND n.layer = 'コード' AND n.fp_at_approval = d.fp) THEN 0 ELSE -1 END
         ELSE 4 END)
       FROM req_basic_link l JOIN basic_design b ON b.spec_no = l.bd AND b.status = '有効'
       JOIN basic_detail_link y ON y.bd = b.spec_no AND y.state = '有効' JOIN detailed_design d ON d.spec_no = y.dd AND d.status = '有効'
       WHERE l.req = r.spec_no AND l.state = '有効') AS raw,
     EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = '単体テスト') AS pend
   FROM requirement r`,
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_unit AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN u.raw IS NULL THEN (CASE WHEN u.pend = 1 THEN 2 WHEN d.sev = 0 THEN 0 ELSE 5 END)
     WHEN u.raw = -1 THEN (CASE WHEN u.pend = 1 THEN 2 ELSE 5 END)
     WHEN u.pend = 1 AND u.raw IN (0, 1) THEN 2
     ELSE u.raw END AS sev
   FROM requirement r JOIN v_raw_unit u ON u.req = r.spec_no JOIN v_mark_dd d ON d.req = r.spec_no`,
  // 結合テストの列。基本設計の有効な道ごとに、基本設計の番号を持つ結合テストを見る
  `CREATE TEMP VIEW IF NOT EXISTS v_raw_integ AS
   SELECT r.spec_no AS req, (SELECT MAX(CASE
         WHEN EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = b.spec_no AND t.level = '結合') THEN 1
         WHEN EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = b.spec_no AND k.state = '有効' AND k.level = '結合') THEN
           (SELECT MAX(CASE WHEN t.test_key IS NULL OR t.fp <> k.test_fp OR k.spec_fp <> b.fp THEN 3 ELSE 1 END)
            FROM test_link k LEFT JOIN test_case t ON t.test_key = k.test_key WHERE k.spec_no = b.spec_no AND k.state = '有効' AND k.level = '結合')
         WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = b.spec_no AND n.layer = '結合テスト' AND n.fp_at_approval = b.fp) THEN 0
         ELSE 4 END)
       FROM req_basic_link l JOIN basic_design b ON b.spec_no = l.bd AND b.status = '有効' WHERE l.req = r.spec_no AND l.state = '有効') AS raw,
     EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = '結合テスト') AS pend
   FROM requirement r`,
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_integ AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN i.raw IS NULL THEN (CASE WHEN i.pend = 1 THEN 2 WHEN b.sev = 0 THEN 0 ELSE 5 END)
     WHEN i.pend = 1 AND i.raw IN (0, 1) THEN 2
     ELSE i.raw END AS sev
   FROM requirement r JOIN v_raw_integ i ON i.req = r.spec_no JOIN v_mark_bd b ON b.req = r.spec_no`,
  // 総合テストの列。要件の番号を持つ総合テストの有無で決める
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_e2e AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = '総合テスト') THEN 2
     WHEN EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = r.spec_no AND t.level = '総合') THEN 1
     WHEN EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = r.spec_no AND k.state = '有効' AND k.level = '総合') THEN
       (SELECT MAX(CASE WHEN t.test_key IS NULL OR t.fp <> k.test_fp OR k.spec_fp <> r.fp THEN 3 ELSE 1 END)
        FROM test_link k LEFT JOIN test_case t ON t.test_key = k.test_key WHERE k.spec_no = r.spec_no AND k.state = '有効' AND k.level = '総合')
     WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = r.spec_no AND n.layer = '総合テスト' AND n.fp_at_approval = r.fp) THEN 0
     ELSE 4 END AS sev
   FROM requirement r`,
];
const SELECT_MARKS = [
  'SELECT req, sev FROM v_mark_bd',
  'SELECT req, sev FROM v_mark_dd',
  'SELECT req, sev FROM v_mark_code',
  'SELECT req, sev FROM v_mark_unit',
  'SELECT req, sev FROM v_mark_integ',
  'SELECT req, sev FROM v_mark_e2e',
];
// 要件の番号ごとに、6 列の重さの配列を返す(Map)
function decideMarks(db) {
  for (const sql of MARK_SQL) db.exec(sql);
  const out = new Map();
  SELECT_MARKS.forEach((sql, i) => {
    for (const row of db.prepare(sql).all()) {
      let a = out.get(row.req);
      if (!a) { a = [0, 0, 0, 0, 0, 0]; out.set(row.req, a); }
      a[i] = Number(row.sev);
    }
  });
  const absent = absentCols(db);
  if (absent.size === 0) return out;
  for (const a of out.values()) COLS.forEach((c, i) => { if (absent.has(c)) a[i] = SEV.対象外; });
  // 「同じ仕様か」の問い合わせは工程の抜けではないので、置く列が対象外のときは、対象外でない最初の列に出す
  const first = COLS.findIndex((c) => !absent.has(c));
  if (first >= 0) {
    for (const p of db.prepare("SELECT req, col FROM pending WHERE kind = '同じ仕様か'").all()) {
      const a = out.get(p.req);
      if (a && absent.has(p.col) && !needCheck(a[first])) a[first] = SEV.問い合わせ中;
    }
  }
  return out;
}
// 仕様(要件の行)の数と、要確認(どれかの欄が ✕)の行の数
function summarize(marks) {
  return { 要確認: column(cellRules([...marks.values()].map((a) => ['重さ', JSON.stringify(a)])), 'SELECT n FROM temp.欄_要確認')[0], 仕様: marks.size };
}

// ======== match-entries
// 目的: 今の回の記載と、前の回の仕様を結び付ける決め方を、1 つの処理にした部品。仕様管理票を作るスキルの番号の振りと、仕様管理票を検査するスキルの結び付けが、同じ処理を呼び、2 本の決め方が食い違わないようにする。決め方は、文の識別コードが同じなら同じ番号、文書の番号が同じで文の重なりが 0.5 以上なら引き継ぎ、決まらない形は「同じ仕様か」の問い合わせ、残りは新しい記載と消えた仕様とする
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: なし(引数の配列だけを読む)
// 書くもの: なし(結び付けの結果を返す)
// 終了コード: 0 は正常
// 文書の番号が同じ記載を、同じ仕様として引き継ぐ文の重なりの下限
const OVERLAP = 0.5;
// 別の見出しか別の文書へ移った形を探す、今回の記載の件数と前の回の仕様の件数の積の上限。超えるときは探さない
const MOVE_LIMIT = 4_000_000;
const FORM = {
  同じ文: '同じ文の記載が 2 件以上ある形',
  番号の振り直し: '文書の番号を振り直した形',
  同じ文書の番号: '同じ文書の番号を持つ記載が 2 件以上ある形',
  同じ見出し: '同じ見出しの 1 件と 1 件の組',
  分かれた: '1 件が 2 件以上に分かれた形',
  まとまった: '2 件以上が 1 件にまとまった形',
  入れ替わった: '同じ見出しで 2 件以上が入れ替わった形',
  移った: '別の見出しか別の文書へ移った形',
};
const group = (rows, keyOf) => {
  const m = new Map();
  for (const r of rows) { const k = keyOf(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
};
// 質問の文に出す、記載の文の 60 字。60 字を超える文で、比べる相手の文(others)と違いが始まる所が後ろにあるときは、違いの少し前から出し、前を省いた文の頭に「...」を付ける
const WIDTH = 60;
const BEFORE = 10;
function excerpt(text, others = []) {
  const s = Array.from(String(text));
  if (s.length <= WIDTH) return s.join('');
  // 相手が 2 件以上のときは、同じ文が先頭から最も長く続く相手との違いの位置を使う。全く同じ文の相手は比べない
  let at = 0;
  for (const other of others) {
    if (String(other) === String(text)) continue;
    const t = Array.from(String(other));
    let i = 0;
    while (i < s.length && s[i] === t[i]) i++;
    at = Math.max(at, i);
  }
  const start = at > WIDTH - BEFORE ? at - BEFORE : 0;
  return `${start ? '...' : ''}${s.slice(start, start + WIDTH).join('')}${start + WIDTH < s.length ? '…' : ''}`;
}
const place = (x) => `${x.doc} ${x.line} 行`;

// 同じ仕様かの問い合わせの文と、pending の欄 detail に入れる中身
function inquiryOf(layer, form, prevs, curs) {
  const list = (xs, others, withNo) => xs.map((x) => `${withNo ? `${x.spec_no} ` : ''}「${excerpt(x.text, others.map((o) => o.text))}」(${place(x)})`).join('と、');
  const question = `前の回の ${list(prevs, curs, true)} と、今回の ${list(curs, prevs, false)} は、同じ仕様ですか(${form})。`;
  const detail = { layer, form, prev: prevs.map((p) => ({ spec_no: p.spec_no, doc: p.doc, line: p.line, text: p.text, fp: p.fp })), cur: curs.map((c) => ({ entry_id: c.entry_id, doc: c.doc, line: c.line, text: c.text, fp: c.fp })) };
  return { question, detail };
}

// 1 つの工程の、今回の記載(curs)と前の回の有効な仕様(prevs)を結び付ける。curs の要素は entry_id、doc、line、heading、text、fp、doc_no を持ち、prevs の要素は spec_no、doc、line、heading、text、fp、doc_no を持つ。
// 戻り値: carries(同じ番号を引き継ぐ { cur, prev } の配列)、inquiries(同じ仕様かを人に聞く { form, prevs, curs } の配列)、fresh(新しい番号を振る今回の記載)、gone(今回の記載にない前の回の仕様)
function matchEntries(prevs, curs) {
  const carries = [];
  const inquiries = [];
  const usedCur = new Set();
  const usedPrev = new Set();
  const carry = (c, p) => { carries.push({ cur: c, prev: p }); usedCur.add(c.entry_id); usedPrev.add(p.spec_no); };
  const inquire = (form, ps, cs) => { inquiries.push({ form, prevs: ps, curs: cs }); cs.forEach((c) => usedCur.add(c.entry_id)); ps.forEach((p) => usedPrev.add(p.spec_no)); };
  // 1. 文の指紋が同じ記載。前の回と今回が 1 件ずつなら同じ番号のまま、どちらかが 2 件以上なら問い合わせる
  const prevByFp = group(prevs, (p) => p.fp);
  for (const [fp, cs] of group(curs, (c) => c.fp)) {
    const ps = prevByFp.get(fp) ?? [];
    if (ps.length === 0) continue;
    if (cs.length === 1 && ps.length === 1) carry(cs[0], ps[0]);
    else inquire(FORM.同じ文, ps, cs);
  }
  // 2. 文書の番号が同じ記載。文の重なりが 0.5 以上なら引き継ぎ、未満なら、文書の番号を振り直した形として問い合わせる
  const prevByNo = group(prevs.filter((p) => !usedPrev.has(p.spec_no) && p.doc_no), (p) => p.doc_no);
  const curByNo = group(curs.filter((c) => !usedCur.has(c.entry_id) && c.doc_no), (c) => c.doc_no);
  for (const [no, cs] of curByNo) {
    const ps = prevByNo.get(no) ?? [];
    if (ps.length === 0) continue;
    if (cs.length === 1 && ps.length === 1) {
      if (overlapRatio(ps[0].text, cs[0].text) >= OVERLAP) carry(cs[0], ps[0]);
      else inquire(FORM.番号の振り直し, ps, cs);
    } else inquire(FORM.同じ文書の番号, ps, cs);
  }
  // 3. 同じ文書の同じ見出しの中の、残った記載
  const restCur = curs.filter((c) => !usedCur.has(c.entry_id));
  const restPrev = prevs.filter((p) => !usedPrev.has(p.spec_no));
  const prevByHead = group(restPrev, (p) => `${p.doc}\u0000${p.heading}`);
  for (const [k, cs] of group(restCur, (c) => `${c.doc}\u0000${c.heading}`)) {
    const ps = prevByHead.get(k) ?? [];
    if (ps.length === 0) continue;
    inquire(ps.length === 1 && cs.length === 1 ? FORM.同じ見出し : ps.length === 1 ? FORM.分かれた : cs.length === 1 ? FORM.まとまった : FORM.入れ替わった, ps, cs);
  }
  // 4. 別の見出しか別の文書へ移った形。文の重なりが 0.5 以上の組を、重なりの大きい順に 1 件ずつ組にする(組み合わせが多すぎるときは、探さない)
  const leftCur = curs.filter((c) => !usedCur.has(c.entry_id));
  const leftPrev = prevs.filter((p) => !usedPrev.has(p.spec_no));
  if (leftCur.length > 0 && leftPrev.length > 0 && leftCur.length * leftPrev.length <= MOVE_LIMIT) {
    const pairs = [];
    for (const c of leftCur) for (const p of leftPrev) { const r = overlapRatio(p.text, c.text); if (r >= OVERLAP) pairs.push([r, c, p]); }
    // 重なりの大きい組から先に決める。同じ大きさのときは記載の番号の順にして、毎回同じ組にする
    pairs.sort((a, b) => b[0] - a[0] || a[1].entry_id - b[1].entry_id);
    for (const [, c, p] of pairs) if (!usedCur.has(c.entry_id) && !usedPrev.has(p.spec_no)) inquire(FORM.移った, [p], [c]);
  }
  // 5. 残った今回の記載は新しい記載、残った前の回の仕様は消えた仕様
  return { carries, inquiries, fresh: curs.filter((c) => !usedCur.has(c.entry_id)), gone: prevs.filter((p) => !usedPrev.has(p.spec_no)) };
}

// ======== dump-ledger-sql
// 目的: spec.db の中身から、sqlite3 の `.dump` と同じ形の文字を作る部品。同じ spec.db なら、同じ文字になる。表の定義、行(rowid の順)、索引の順に並べ、制御文字を持つ文は unistr で書く
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: 引数の DB の sqlite_master と、決まった表の全行
// 書くもの: なし(文字を返す)
// 終了コード: 0 は正常。部品を呼ぶスクリプトが、書き出しを決めていない表が spec.db にあるときに 1 で終わる
// 表ごとの固定の文。知らない表が DB にあるときは、書き出さずに止まる
const DUMP_SQL = {
  // どの表も、sqlite3 の .dump と同じ並びにするため、行を入れた順(rowid)に並べる
  db_meta: 'SELECT * FROM db_meta ORDER BY rowid',
  run: 'SELECT * FROM run ORDER BY rowid',
  feature: 'SELECT * FROM feature ORDER BY rowid',
  requirement: 'SELECT * FROM requirement ORDER BY rowid',
  basic_design: 'SELECT * FROM basic_design ORDER BY rowid',
  detailed_design: 'SELECT * FROM detailed_design ORDER BY rowid',
  code_symbol: 'SELECT * FROM code_symbol ORDER BY rowid',
  test_case: 'SELECT * FROM test_case ORDER BY rowid',
  source_file: 'SELECT * FROM source_file ORDER BY rowid',
  entry_version: 'SELECT * FROM entry_version ORDER BY rowid',
  req_basic_link: 'SELECT * FROM req_basic_link ORDER BY rowid',
  basic_detail_link: 'SELECT * FROM basic_detail_link ORDER BY rowid',
  detail_code_link: 'SELECT * FROM detail_code_link ORDER BY rowid',
  test_link: 'SELECT * FROM test_link ORDER BY rowid',
  approval: 'SELECT * FROM approval ORDER BY rowid',
  no_downstream: 'SELECT * FROM no_downstream ORDER BY rowid',
  no_upstream: 'SELECT * FROM no_upstream ORDER BY rowid',
  pending: 'SELECT * FROM pending ORDER BY rowid',
  entry_now: 'SELECT * FROM entry_now ORDER BY rowid',
  proposal_group: 'SELECT * FROM proposal_group ORDER BY rowid',
  finding_record: 'SELECT * FROM finding_record ORDER BY rowid',
};

// 値 1 つを SQL の文字にする。0x00 から 0x1f の制御文字を持つ文は unistr('...\uXXXX') とし、逆斜線は 2 つにする(sqlite3 の .dump と同じ)
function quoteValue(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  const s = String(v);
  // eslint-disable-next-line no-control-regex -- 制御文字を見つけるために範囲で書く
  if (/[\u0000-\u001f]/.test(s)) {
    // unistr の文字列の中では「'」と「\」が特別な意味を持つので 2 つ重ね、制御文字は \u と 4 桁の 16 進数で書く
    const body = s.replace(/'/g, "''").replace(/\\/g, '\\\\').replace(/[\u0000-\u001f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    return `unistr('${body}')`;
  }
  // 値の中の「'」で SQL の文字列が終わらないように、「'」を 2 つ重ねる
  return `'${s.replace(/'/g, "''")}'`;
}

function dumpLedgerSql(db) {
  const out = ['PRAGMA foreign_keys=OFF;', 'BEGIN TRANSACTION;'];
  // 表と索引の定義も、.dump と同じ並びにするため、作った順(rowid)に並べる
  const masters = db.prepare('SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY rowid').all();
  // 知らない表があるかと、止まる文は 決まり/まとめ.sql/書き出す表の確かめ.sql が決める。止まるのは、その表の番になったとき
  const tables = masters.filter((m) => m.type === 'table');
  const here = path.dirname(fileURLToPath(import.meta.url));
  const { 問題: [unknown] } = judgeSync({ rules: path.join(here, '決まり/まとめ.sql/書き出す表の確かめ.sql'), base: here, inputs: { 表: { 中身: { 知る: Object.keys(DUMP_SQL), 表: tables.map((m) => JSON.stringify(m.name).slice(1, -1)) } } } });
  for (const [n, m] of tables.entries()) {
    if (unknown && n === Number(unknown.場所)) throw new LedgerError(unknown.終了, JSON.parse(`"${unknown.理由}"`), unknown.直し方);
    out.push(`${m.sql};`);
    // 出力するのは、.dump と同じ文字の spec.sql の行である。この行は DB へ流さない文字列で、表の名前 m.name は、上の行(決まり/まとめ.sql/書き出す表の確かめ.sql)で DUMP_SQL にある固定の名前だけを通しているので、外から入る値を含まない。値は quoteValue が SQL の値の文字にする
    for (const row of db.prepare(DUMP_SQL[m.name]).all()) out.push(['INSERT INTO ', m.name, ' VALUES(', Object.values(row).map(quoteValue).join(','), ');'].join(''));
  }
  for (const m of masters) if (m.type !== 'table') out.push(`${m.sql};`);
  out.push('COMMIT;');
  return `${out.join('\n')}\n`;
}

// ======== render-ledger-html
// 目的: spec.db から、仕様管理票.html の中身を組み立てる部品。記号は decide-marks.mjs の固定の SQL で決め、表の見出しと機能の行と上の 1 行を HTML に直接書き、要件の行と押したときのモーダルの中身は、HTML の中の JSON に持つ(外のファイルを読まない 1 つの HTML)。書いた 仕様管理票.html が決まりに合うかを確かめる部品でもある
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: 引数の DB。雛形 ../assets/ledger-template.html と、共通の CSS と切り替えのボタンの JS(引数で文字として渡さないときは ../assets/skill-output.css と ../assets/skill-output-theme.js)
// 書くもの: なし(HTML の文字と件数を返す)
// 終了コード: 0 は正常
// 仕様の文に含まれる < > & " を HTML の文字に置き換え、文が表の構造を壊さないようにするため
const esc = (s) => 参照化(String(s));
const NO_FEATURE = '(機能なし)';
const docLine = (doc, line) => (doc ? `${doc} ${line} 行` : 'なし');

function prepare(db) {
  return {
    // 要件は、読む人が番号で探せるように、仕様の番号の順に並べる
    reqs: db.prepare('SELECT r.spec_no, r.status, r.doc, r.line, r.text, r.fp, f.name AS feature FROM requirement r LEFT JOIN feature f ON f.id = r.feature ORDER BY r.spec_no').all(),
  };
}

// 全部の要件の欄の中身を、1 回の SQL で決める。どの行を出すかと欄の文は 決まり/まとめ.sql/仕様管理票の欄.sql が決め、要件の順(i は 1 から)に行で返る
function cellsOf(db, absent, count) {
  const D = Array.from({ length: count }, () => Object.fromEntries(COLS.map((c) => [c, []])));
  runCells(db, [...absent].map((c) => ['外', c]));
  for (const r of db.prepare('SELECT i, c, x, y, z FROM temp.欄_行').iterate()) D[r.i - 1][COLS[r.c]].push([r.x, r.y, r.z]);
  return D;
}

// 列の見出しを押したときの、解析したファイルと、上流につながらない記載
function filesAndUnlinked(db, absent) {
  const files = {};
  for (const c of ['要件', ...COLS]) {
    // 読む人がファイルを探せるように、パスの順に並べる
    files[c] = db.prepare('SELECT path, status, reason FROM source_file WHERE layer = ? ORDER BY path').all(c).map((x) => [x.path, x.status, x.reason ?? '']);
  }
  const unlinked = {
    // つながらない記号が多いファイルから見られるように、件数の多い順に並べ、同じ件数はパスの順にする
    コード: db.prepare("SELECT s.file AS file, COUNT(*) AS n FROM code_symbol s WHERE NOT EXISTS(SELECT 1 FROM detail_code_link c WHERE c.sym_key = s.sym_key AND c.state = '有効') GROUP BY s.file ORDER BY n DESC, s.file").all().map((x) => [x.file, Number(x.n)]),
    // 読む人が番号で探せるように、仕様の番号の順に並べる
    基本設計: db.prepare("SELECT b.spec_no, b.doc, b.line, b.text FROM basic_design b WHERE b.status = '有効' AND NOT EXISTS(SELECT 1 FROM req_basic_link l WHERE l.bd = b.spec_no AND l.state = '有効') ORDER BY b.spec_no").all().map((x) => [x.spec_no, docLine(x.doc, x.line), x.text]),
    // 同じ理由で、仕様の番号の順に並べる
    詳細設計: db.prepare("SELECT d.spec_no, d.doc, d.line, d.text FROM detailed_design d WHERE d.status = '有効' AND NOT EXISTS(SELECT 1 FROM basic_detail_link y WHERE y.dd = d.spec_no AND y.state = '有効') ORDER BY d.spec_no").all().map((x) => [x.spec_no, docLine(x.doc, x.line), x.text]),
  };
  // 工程ごとに分けて見せるため、テストの種類、ファイル、行の順に並べる
  const unlinkedTests = db.prepare("SELECT t.level, t.file, t.line, t.name FROM test_case t WHERE t.ref_no IS NULL AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.test_key = t.test_key AND k.state = '有効') ORDER BY t.level, t.file, t.line").all();
  for (const lv of ['単体', '結合', '総合']) unlinked[`${lv}テスト`] = unlinkedTests.filter((x) => x.level === lv).map((x) => ['なし', `${x.file} ${x.line} 行`, x.name]);
  // 上流の工程が対象外の記載を一覧に出すかは、決まり/まとめ.sql/仕様管理票の欄.sql が決める
  for (const k of column(cellRules([...absent].map((c) => ['外', c])), 'SELECT k FROM temp.欄_空にする')) unlinked[k] = [];
  return { files, unlinked };
}

// 機能の行の欄の記号。✕、●、−、対象外、空の順に強い
const groupCell = (rs, i) => {
  const sevs = rs.map((r) => r[4][i]);
  const sev = sevs.find(needCheck) ?? [1, 0, 6].find((s) => sevs.includes(s)) ?? 5;
  return `<td class="m ${needCheck(sev) ? 'ng' : sev === 6 ? 'na' : 'ok'}">${markOf(sev)}</td>`;
};

// 表の見出しと機能の行。client の render と同じ並びと文字にする
function renderTableHtml(rows) {
  const groups = new Map();
  for (const r of rows) { if (!groups.has(r[1])) groups.set(r[1], []); groups.get(r[1]).push(r); }
  // 要確認の多い機能を先に見せる。同数のときは名前の順にして、毎回同じ並びにする
  const gs = [...groups.entries()].map(([g, rs]) => [g, rs, rs.filter((r) => r[4].some(needCheck)).length]).sort((a, b) => b[2] - a[2] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  let html = `<tr><th>番号</th><th data-open="files:要件"><span>機能 / 仕様</span></th>${COLS.map((c) => `<th class="m" data-open="files:${c}"><span>${c}</span></th>`).join('')}</tr>`;
  for (const [g, rs, n] of gs) {
    html += `<tr class="g" data-g="${esc(g)}"><td></td><td>${esc(g)} 要確認 ${n} 件</td>${COLS.map((c, i) => groupCell(rs, i)).join('')}</tr>`;
  }
  return html;
}

function renderLedgerHtml(db, opts = {}) {
  const template = opts.template ?? fs.readFileSync(スキル.part(path.join(スキル.dir(), 'assets', 'ledger-template.html')), 'utf8');
  const css = opts.css ?? fs.readFileSync(スキル.part(path.join(スキル.dir(), 'assets', 'skill-output.css')), 'utf8');
  const themeJs = opts.themeJs ?? fs.readFileSync(スキル.part(path.join(スキル.dir(), 'assets', 'skill-output-theme.js')), 'utf8');
  const dialogJs = fs.readFileSync(スキル.part(path.join(スキル.dir(), 'assets', 'ui', 'dialog.js')), 'utf8');
  const marks = decideMarks(db);
  const S = prepare(db);
  const absent = absentCols(db);
  const detail = {};
  const rows = [];
  for (const q of S.reqs) {
    const sevs = marks.get(q.spec_no) ?? [4, 4, 4, 4, 4, 4];
    rows.push([q.spec_no, q.feature ?? NO_FEATURE, q.text ?? '', docLine(q.doc, q.line), sevs]);
  }
  const cells = cellsOf(db, absent, S.reqs.length);
  S.reqs.forEach((q, i) => { detail[q.spec_no] = cells[i]; });
  const { files, unlinked } = filesAndUnlinked(db, absent);
  const data = { cols: COLS, rows, files, unlinked, detail };
  const s = summarize(marks);
  // JSON の中の「<」は、script を閉じる文字の並びにならないよう、文字列「\u003c」に置き換える。行の区切りの文字 U+2028 と U+2029 も、文字列「\u2028」「\u2029」に置き換える(置き換えないと script の中で文字列が切れる)
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028').replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
  // 雛形の空欄を中身に置き換える。中身の中の「$&」などを置き換えの記号として読まないように、値は関数で渡す
  const html = template
    .replace('/*SO*/', () => css)
    .replace('/*SO-THEME*/', () => themeJs)
    .replace('/*SO-DIALOG*/', () => dialogJs)
    .replace('<!--META-->', () => `要確認 ${s.要確認} 件(仕様 ${s.仕様} 件)`)
    .replace('<!--TABLE-->', () => renderTableHtml(rows))
    .replace('<!--DATA-->', () => json);
  return { html, 要確認: s.要確認, 仕様: s.仕様 };
}
// 書いた仕様管理票.html が決まりに合うかを確かめる。外れた箇所の一覧を返す(0 件なら合う)。件数も返す
// 合否は 決まり/まとめ.sql/仕様管理票の確かめ.sql が決める
const verifyLedgerHtml = (html) => judgeSync({ rules: path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり/まとめ.sql/仕様管理票の確かめ.sql'), inputs: { html: { 値: html } } }).出す物;

// ======== parse-sources
// 目的: 設計の文書(.md、.markdown、.txt)を見出しの下の 1 文ごとの記載に、コード(JavaScript と TypeScript)を関数に、テストをテストケースに切り、文の識別コードと番号の書き方を付けて、作業中の spec.db の entry_now、code_symbol、test_case、source_file に書く。探す範囲は、設計の文書とコードとテストの各フォルダの下の全階層で、node_modules/、.git/、.tools/ と、名前が「.」で始まるファイルとフォルダは除く。設計の文書のフォルダの読めない拡張子のファイルと、コードとテストのフォルダの読めない言語のソース(.py、.java など)は、状態「読めなかった」と理由を source_file に残し、コードとテストのフォルダのほかの拡張子のファイルは読み飛ばし、処理を止めない。要件の記載が 0 件のときだけ止まり(終了コード 1)、コードとテストが 0 件のときは、0 件のまま続ける
// 引数: "<一時フォルダのパス>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--config "<文書の読み方の設定.json>"] [--prev "<前の回の spec.db>"]
// 読むもの: 設計の文書、コード、テストのフォルダの下のファイル、設定のファイル、設定のファイルを受けたときの形のファイル ../references/文書の読み方の設定.schema.json、前の回の spec.db
// 書くもの: <一時フォルダのパス>/spec.db(前の回の spec.db の写しに今の回を追加したもの。前の回がなければ新しい spec.db)。標準出力に JSON({"文書の記載の件数", "関数の件数", "テストケースの件数", "読めなかった資料の件数", "要件の記載の件数"})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。設定のファイルを受けたときは、環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は書いた。1 は要件の記載が 0 件か、前の回の spec.db がないのにコードかテストに仕様の番号があるか、フォルダと前の回の spec.db を読めないか、文書の読み方の設定が読めないか形に合わない。2 は引数の誤り。5 は node:sqlite を使えない
const DOC_EXT = new Set(['.md', '.markdown', '.txt']);
const CODE_EXT = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx']);
// 読めない言語のソースとして「読めなかった資料」に残す拡張子(ほかの言語は、関数の範囲を読む部品を言語ごとに追加する)
const OTHER_SOURCE_EXT = new Set(['.py', '.java', '.kt', '.go', '.rb', '.php', '.cs', '.c', '.cc', '.cpp', '.h', '.hpp', '.rs', '.swift', '.scala', '.vue', '.svelte', '.sh', '.ps1']);
const SKIP_DIRS = new Set(['node_modules', '.git', '.tools']);

// フォルダの下の全階層のファイルを、名前の順に並べる。node_modules/、.git/、.tools/ と、名前が . で始まるものは除く
function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    // 同じフォルダの中身なら、ファイルを読む順と番号を振る順が毎回同じになるように、名前の文字の順に並べる
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out.push(p);
    }
  };
  walk(dir);
  return out;
}

// ---- 設計の文書 ----
// 表の区切りの行か。行のすべての欄が、前後の空白、あってもなくてもよい「:」、1 つ以上の「-」、あってもなくてもよい「:」だけでできた行とする(「-」が 1 つの欄も区切りとする)
function isSeparatorRow(line) {
  const t = String(line).trim();
  if (!t.startsWith('|') && !t.includes('|')) return false;
  // 行の両端の「|」を外してから分け、端に空のセルができないようにする
  const cells = t.replace(/^\|/, '').replace(/\|$/, '').split('|');
  // 表の区切りの行は、どのセルも「-」の並びで、両端の「:」は文字の寄せ方を表す
  return cells.length >= 1 && cells.every((c) => /^\s*:?-+:?\s*$/.test(c));
}
// 1 つの文書を、見出しの下の 1 文(段落の 1 文か、箇条書きの 1 項目か、表の 1 行)の記載に切る
function parseDoc(text, reading, baseName) {
  // 改行の形が違っても、行番号が同じになるようにそろえる
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  // 行の頭にある文書の番号を見つける正規表現。番号の前後の括弧(「[」「(」「(」「【」と、その閉じ)は付いていてもよい。番号の後ろは、行末か、空白か区切りの記号(「:」「、」「,」「.」「。」「-」「—」)が続くものだけとし、別の語の一部(例: R-01A)を番号にしない
  const numRe = new RegExp(`^[\\[(（【]?(${reading.文書の番号の形})[\\])）】]?(?=$|[\\s:：、,，.．。\\-—])`);
  const depthWanted = reading.見出しの深さ;
  const stack = [];
  let firstHeading = null;
  const out = [];
  let i = 0;
  if (lines[0] && lines[0].trim() === '---') {
    // 先頭の設定の囲みは、記載にしない
    const end = lines.findIndex((l, k) => k > 0 && l.trim() === '---');
    if (end > 0) i = end + 1;
  }
  let fence = null;
  let lastList = null;
  let inComment = false;
  const featureName = () => stack[depthWanted - 1] || firstHeading || baseName;
  const add = (line, raw) => {
    // 空白の数の違いで指紋が変わらないように、連続する空白を 1 つにする
    const t = raw.replace(/\s+/g, ' ').trim();
    // 記号と空白だけの行(罫線や飾り)を、仕様の記載として数えないため
    if (t.length < 2 || !/[^\s\p{P}\p{S}]/u.test(t)) return null;
    const m = numRe.exec(t);
    const e = { line, heading: stack.filter(Boolean).join(' > ') || '(見出しなし)', feature_name: featureName(), text: t, fp: fingerprint(t), doc_no: m ? m[1] : null };
    out.push(e);
    return e;
  };
  for (; i < lines.length; i++) {
    const l = lines[i];
    // コードの囲みの開始と終了の行を見つけ、囲みの中の行を仕様として読まないため
    const f = l.match(/^\s*(```+|~~~+)/);
    if (fence) { if (f && l.trim().startsWith(fence)) fence = null; continue; }
    if (f) { fence = f[1]; lastList = null; continue; }
    if (inComment) { if (l.includes('-->')) inComment = false; continue; }
    if (l.trim().startsWith('<!--')) { if (!l.includes('-->')) inComment = true; continue; }
    if (l.trim() === '') { lastList = null; continue; }
    // 見出しの記号の書き方が違っても、見出しの文が同じなら同じ指紋になるように、行頭の「#」(1 個から 6 個)と行末の閉じの「#」を外し、見出しの文だけを取り出す
    const h = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      const d = h[1].length;
      stack.length = d - 1;
      stack[d - 1] = h[2].trim();
      if (firstHeading === null) firstHeading = h[2].trim();
      lastList = null;
      continue;
    }
    // 水平線の行(「-」「*」「_」のどれか 1 種類を 3 個以上、間に空白を挟んでもよい)を、記載にしない
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { lastList = null; continue; }
    if (l.trim().startsWith('|')) {
      // 表: 見出しの行(次の行が区切り)と区切りの行は、記載にしない
      // 表の区切りの行(例: |---|:-:|、|-|-|)を記載にせず、区切りの行のすぐ上にある見出しの行も記載から外すため
      if (isSeparatorRow(l) || (lines[i + 1] && isSeparatorRow(lines[i + 1]))) { lastList = null; continue; }
      // 表の行は、両端の「|」を外してセルに分け、区切りの書き方が違っても同じ文になるようにつなぎ直す
      add(i + 1, l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()).join(' | '));
      lastList = null;
      continue;
    }
    // 箇条書きの行(記号と番号付き)を 1 項目として取り出し、続きの行を同じ項目にまとめるため
    const li = l.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/);
    if (li) { lastList = add(i + 1, li[2]); continue; }
    // 2 行以上に分けて書いた箇条書きを 1 つの記載として数えるため、2 字以上の字下げがある行を、続きの行とする
    if (lastList && /^\s{2,}\S/.test(l)) {
      // 箇条書きの続きの行を、同じ項目につなぐ。折り返しの位置や空白の数の違いで指紋が変わらないように、連続する空白を 1 つにする
      lastList.text = `${lastList.text} ${l.trim()}`.replace(/\s+/g, ' ');
      lastList.fp = fingerprint(lastList.text);
      continue;
    }
    lastList = null;
    // 引用の記号を外し、引用の中の文も同じ本文の文として切るため
    const body = l.replace(/^\s*>+\s?/, '');
    // 本文の文を切る位置は、「。」「！」「？」の直後と、英語のピリオドの後ろの空白のうち、次が英大文字のところ(略語や小数点の中の「.」では切らない)
    for (const s of body.split(/(?<=[。！？!?])|(?<=[.])\s+(?=[A-Z])/)) add(i + 1, s);
  }
  return out;
}

// ---- コードとテスト ----
// 開始行から、波括弧が閉じる行までの行の番号(0 始まり)を返す。波括弧を持たずに ; で終わる 1 文の関数は、その行で終わる
function blockEnd(lines, start) {
  let depth = 0;
  let opened = false;
  let inBlock = false;
  let tpl = false;
  for (let i = start; i < lines.length; i++) {
    const s = lines[i];
    let q = null;
    // 文字列とコメントの中の波括弧を数えると、関数の終わりの行を取り違えるので、その中を読み飛ばす
    for (let j = 0; j < s.length; j++) {
      const c = s[j];
      if (inBlock) { if (c === '*' && s[j + 1] === '/') { inBlock = false; j++; } continue; }
      if (tpl) { if (c === '\\') j++; else if (c === '`') tpl = false; continue; }
      if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
      if (c === '/' && s[j + 1] === '/') break;
      if (c === '/' && s[j + 1] === '*') { inBlock = true; j++; continue; }
      if (c === '"' || c === "'") { q = c; continue; }
      if (c === '`') { tpl = true; continue; }
      if (c === '{') { depth++; opened = true; } else if (c === '}') { depth--; if (opened && depth <= 0) return i; }
    }
    // 波括弧を持たない矢印関数は、; で終わる行で終わる(波括弧のあとの行までさかのぼらないよう、開く前だけ見る)
    if (!opened && /;\s*$/.test(s)) return i;
  }
  return lines.length - 1;
}
// 書き方の違う関数も、仕様との対応を調べる対象から漏らさないように、3 つの形で名前を拾う。1 つ目は function 宣言、2 つ目は const などへの関数か矢印関数の代入、3 つ目はクラスのメソッド(字下げがあり、行末が「{」のもの)。名前は先頭の語(英字、「_」、「$」で始まる)だけを取り、「if」などの制御語は NOT_NAMES で除く
const FN_RES = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*[(<]/,
  /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:function\b|\(|[A-Za-z_$][\w$]*\s*=>)/,
  /^\s+(?:(?:public|private|protected|static|async|override|readonly)\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::\s*[^{;]+)?\{\s*$/,
];
const NOT_NAMES = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'else', 'do', 'try', 'with', 'await', 'new', 'typeof']);
// コードとテストに書かれた仕様への参照を集めるため、番号の形(英字 1 字から 4 字、「-」、数字 1 桁から 6 桁。例: DD-00001)を拾う
const REF_TOKEN = /[A-Za-z]{1,4}-[0-9]{1,6}/g;

// 関数の直前のコメント `// @impl DD-00001` が書く番号の並び(複数は空白か読点で区切る)
function implRefs(lines, start) {
  const refs = [];
  // 離れた所のコメントの番号を、別の関数の番号と取り違えないため、関数の前の 3 行までを探す
  for (let k = start - 1; k >= 0 && k >= start - 3; k--) {
    const t = lines[k].trim();
    if (!(t.startsWith('//') || t.startsWith('/*') || t.startsWith('*'))) break;
    // 関数の直前のコメントから、詳細設計の番号(@impl の後ろの語)を取り出すため
    const m = /@impl\s+(.+?)\s*(?:\*\/)?$/.exec(t);
    if (m) refs.push(...(m[1].match(REF_TOKEN) ?? []));
  }
  return refs;
}
function scanFunctions(text) {
  // 改行の形が違っても、関数の行番号と指紋が同じになるようにそろえる
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    // 縮めて 1 行にまとめたコードは、行の番号で関数の場所を示せないため、400 字を超える行を読み飛ばす
    if (l.length === 0 || l.length > 400) continue;
    let name = null;
    for (let r = 0; r < FN_RES.length && name === null; r++) {
      const m = FN_RES[r].exec(l);
      if (!m || NOT_NAMES.has(m[1])) continue;
      // 2 番目の形は代入の文にも当たるので、関数を代入する行だけを関数の名前に数えるため
      if (r === 1 && !/=>|function\b/.test(l)) continue;
      name = m[1];
    }
    if (name === null) continue;
    const end = blockEnd(lines, i);
    out.push({ name, line: i + 1, fp: fingerprint(lines.slice(i, end + 1).join('\n')), ref_raw: implRefs(lines, i).join(',') });
    i = end;
  }
  return out;
}
// テストの名前を拾う正規表現。test か it(.only、.skip などの付いた形も)の呼び出しの最初の引数の文字列を、引用符の種類(「'」「"」「`」)ごとに、同じ引用符で閉じるまで取り出す
const TEST_RE = /\b(?:test|it)(?:\.(?:only|skip|concurrent|todo))?\s*\(\s*(['"`])((?:\\.|(?!\1).)*)\1/;
// テストの名前の [DD-00001] が書く番号の並び
function scanTests(text) {
  // 改行の形が違っても、テストの行番号と指紋が同じになるようにそろえる
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    // 縮めて 1 行にまとめたコードは、行の番号でテストの場所を示せないため、400 字を超える行を読み飛ばす
    if (l.length === 0 || l.length > 400) continue;
    const m = TEST_RE.exec(l);
    if (!m) continue;
    const end = blockEnd(lines, i);
    const refs = [];
    // テストがどの仕様を確かめるかを決めるため、テストの名前の角括弧の中の番号を拾う
    for (const b of m[2].matchAll(/\[([A-Za-z]{1,4}-[0-9]{1,6})\]/g)) refs.push(b[1]);
    out.push({ name: m[2], line: i + 1, fp: fingerprint(m[2] + lines.slice(i, end + 1).join('\n')), ref_raw: refs.join(',') });
    i = end;
  }
  return out;
}

// コードとテストに書いた番号の並びを、[ファイル, 行, 字] にする
function refTokens(db) {
  const rows = [...db.prepare('SELECT file, line, ref_raw FROM code_symbol WHERE ref_raw IS NOT NULL ORDER BY file, line').all(), ...db.prepare('SELECT file, line, ref_raw FROM test_case WHERE ref_raw IS NOT NULL ORDER BY file, line').all()];
  return rows.flatMap((r) => r.ref_raw.split(',').map((t) => [r.file, r.line, t]));
}
// どれが仕様の番号かと、解析のあとに止まるかは、決まり/まとめ.sql/解析の結果の確かめ.sql が決める
function judgeSources(facts) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return judgeSync({ rules: path.join(here, '決まり/まとめ.sql/解析の結果の確かめ.sql'), base: here, inputs: { 解析: { 中身: { ...facts, 形: SPEC_NO_PATTERN.source } } }, 守る: ['解析'] });
}

// ---- 全体 ----
// OS によらず、spec.db に同じパスの文字を書くため、区切りを「/」にそろえる
const POSIX = (p) => p.split(path.sep).join('/');
const SQL = {
  file: 'INSERT OR REPLACE INTO source_file(path, layer, status, lines, reason) VALUES(?, ?, ?, ?, ?)',
  entry: 'INSERT INTO entry_now(layer, doc, line, heading, feature_name, text, fp, doc_no, spec_no) VALUES(?, ?, ?, ?, ?, ?, ?, ?, NULL)',
  sym: 'INSERT INTO code_symbol(sym_key, file, line, name, fp, ref_raw, ref_no) VALUES(?, ?, ?, ?, ?, ?, NULL)',
  test: 'INSERT INTO test_case(test_key, level, file, line, name, fp, ref_raw, ref_no) VALUES(?, ?, ?, ?, ?, ?, ?, NULL)',
};
function parseSources(db, { docsDir, codeDir, testsDir, reading }) {
  db.exec('DELETE FROM entry_now');
  db.exec('DELETE FROM code_symbol');
  db.exec('DELETE FROM test_case');
  db.exec('DELETE FROM source_file');
  const putFile = db.prepare(SQL.file);
  const putEntry = db.prepare(SQL.entry);
  const putSym = db.prepare(SQL.sym);
  const putTest = db.prepare(SQL.test);
  const count = { entries: 0, requirements: 0, functions: 0, tests: 0, unreadable: 0 };
  const rel = (base, file) => `${path.basename(base)}/${POSIX(path.relative(base, file))}`;
  const unreadable = (p, layer, why) => { putFile.run(p, layer, '読めなかった', 0, why); count.unreadable++; };
  const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
  const extOf = (file) => path.extname(file).toLowerCase();
  // 拡張子ごとの扱い(解析する、読めなかった、読み飛ばす)は 共通/scripts/決まり/まとめ.sql/拡張子の扱い.sql が決める。同じ拡張子は 1 回だけ聞く
  const asked = new Map();
  const extRule = (文書, ext) => {
    const key = `${文書}${ext}`;
    if (!asked.has(key)) {
      const rules = path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり/まとめ.sql/拡張子の扱い.sql');
      asked.set(key, judgeSync({ rules, inputs: { 材料: { 中身: { 文書, 拡張子: ext, 読める: [...(文書 ? DOC_EXT : CODE_EXT)], 別: [...OTHER_SOURCE_EXT] } } }, 守る: ['材料'] }).出す物.扱い);
    }
    return asked.get(key);
  };
  db.exec('BEGIN');
  try {
    for (const layer of LAYERS) {
      const dir = path.join(docsDir, reading.文書のフォルダ[layer]);
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
      for (const file of listFiles(dir)) {
        const p = rel(docsDir, file);
        const ext = extOf(file);
        const rule = extRule(true, ext);
        if (!rule.解析) { unreadable(p, layer, rule.理由); continue; }
        const text = readText(file);
        if (text === null) { unreadable(p, layer, 'ファイルを読めない'); continue; }
        const entries = parseDoc(text, reading, path.basename(file, ext));
        for (const e of entries) putEntry.run(layer, p, e.line, e.heading, e.feature_name, e.text, e.fp, e.doc_no);
        putFile.run(p, layer, '解析した', text.split('\n').length, null);
        count.entries += entries.length;
        if (layer === '要件') count.requirements += entries.length;
      }
    }
    const symKeys = new Set();
    for (const file of listFiles(codeDir)) {
      const ext = extOf(file);
      const p = rel(codeDir, file);
      const rule = extRule(false, ext);
      if (!rule.解析) { if (rule.理由 !== null) unreadable(p, 'コード', rule.理由); continue; }
      const text = readText(file);
      if (text === null) { unreadable(p, 'コード', 'ファイルを読めない'); continue; }
      const fns = scanFunctions(text);
      for (const f of fns) {
        let key = `${p}::${f.name}`;
        for (let n = 2; symKeys.has(key); n++) key = `${p}::${f.name}#${n}`;
        symKeys.add(key);
        putSym.run(key, p, f.line, f.name, f.fp, f.ref_raw === '' ? null : f.ref_raw);
      }
      putFile.run(p, 'コード', '解析した', text.split('\n').length, null);
      count.functions += fns.length;
    }
    const testKeys = new Set();
    for (const level of TEST_LEVELS) {
      const dir = path.join(testsDir, reading.テストのフォルダ[level]);
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
      const layer = `${level}テスト`;
      for (const file of listFiles(dir)) {
        const ext = extOf(file);
        const p = rel(testsDir, file);
        const rule = extRule(false, ext);
        if (!rule.解析) { if (rule.理由 !== null) unreadable(p, layer, rule.理由); continue; }
        const text = readText(file);
        if (text === null) { unreadable(p, layer, 'ファイルを読めない'); continue; }
        const tests = scanTests(text);
        for (const t of tests) {
          let key = `${p}::${t.name}`;
          for (let n = 2; testKeys.has(key); n++) key = `${p}::${t.name}#${n}`;
          testKeys.add(key);
          putTest.run(key, level, p, t.line, t.name, t.fp, t.ref_raw === '' ? null : t.ref_raw);
        }
        putFile.run(p, layer, '解析した', text.split('\n').length, null);
        count.tests += tests.length;
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return count;
}

// 引数の並びから、位置の引数とフラグを分ける
function parseArgs(argv, flags) {
  const pos = [];
  const named = {};
  for (let i = 0; i < argv.length; i++) {
    if (flags.includes(argv[i])) { named[argv[i]] = argv[i + 1]; i++; } else if (argv[i].startsWith('--')) return null; else pos.push(argv[i]);
  }
  return { pos, named };
}

// 設定の形のファイルがあるスキルだけが、確かめの部品を読む
const sourcesShape = fs.existsSync(スキル.part(fileURLToPath(new URL('../references/文書の読み方の設定.schema.json', スキル.anchor())))) ? checkShape : null;

function main() {
  const a = parseArgs(process.argv.slice(2), ['--docs', '--code', '--tests', '--config', '--prev']);
  if (!a || a.pos.length !== 1 || !a.named['--docs'] || !a.named['--code'] || !a.named['--tests']) {
    console.error(止まる文('解析のスクリプトの引数が、"<一時フォルダのパス>" と --docs、--code、--tests の組でない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" parse-sources "<一時フォルダのパス>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--config "<設定のパス>"] [--prev "<前の回の spec.db>"] の形で、もう一度実行する'));
    process.exit(2);
  }
  const tmp = a.pos[0];
  const cfg = a.named['--config'] && a.named['--config'] !== 'なし' ? a.named['--config'] : null;
  const prev = a.named['--prev'] && a.named['--prev'] !== 'なし' ? a.named['--prev'] : null;
  // 形のファイルを持つスキルは、設定のファイルを読む直前に確かめる
  if (cfg && sourcesShape) {
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(cfg, 'utf8')); } catch { /* JSON として読めないときの理由は、readReadingConfig が出す */ }
    const errors = raw === null ? [] : sourcesShape('文書の読み方の設定', raw);
    // 形の外れで止めるかと文は 決まり/まとめ.sql/文書の読み方の確かめ.sql が決める
    const rules = path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり/まとめ.sql/文書の読み方の確かめ.sql');
    const { 問題: [bad] } = judgeSync({ rules, inputs: { 設定の道: { 値: cfg }, 形の外れ: { 中身: errors } }, 守る: ['形の外れ'] });
    if (bad) throw new LedgerError(bad.終了, bad.理由, bad.直し方);
  }
  const reading = readReadingConfig(cfg);
  for (const [name, dir] of [['設計の文書', a.named['--docs']], ['コード', a.named['--code']], ['テスト', a.named['--tests']]]) {
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new LedgerError(1, `${name}のフォルダ ${dir} を読めない`, `${name}のフォルダのパスを確かめてから、もう一度実行する`);
  }
  fs.mkdirSync(tmp, { recursive: true });
  const work = path.join(tmp, 'spec.db');
  let db;
  if (prev) {
    openLedger(prev).close();
    fs.copyFileSync(prev, work);
    db = openLedger(work);
  } else {
    db = createLedger(work);
  }
  ensureWorkTables(db);
  addRun(db, JSON.stringify(reading));
  const c = parseSources(db, { docsDir: path.resolve(a.named['--docs']), codeDir: path.resolve(a.named['--code']), testsDir: path.resolve(a.named['--tests']), reading });
  // 前の回がないと番号を振り直すので、コードとテストに書いた番号が別の仕様を指すのを防ぐ
  const refs = refTokens(db);
  db.close();
  console.log(JSON.stringify({ 文書の記載の件数: c.entries, 関数の件数: c.functions, テストケースの件数: c.tests, 読めなかった資料の件数: c.unreadable, 要件の記載の件数: c.requirements }));
  // 止まるかと文は 決まり/まとめ.sql/解析の結果の確かめ.sql が決める
  const { 問題: [p] } = judgeSources({ 要件: c.requirements, 前の回: Boolean(prev), 参照: refs });
  if (p) throw new LedgerError(p.終了, p.理由, p.直し方);
}

export { sqliteAvailable, SCHEMA_VERSION, LAYERS, TEST_LEVELS, SPEC, SPEC_NO_PATTERN, LedgerError, exitWith, guard, requireSqlite, ensureWorkTables, createLedger, openLedger, normText, fingerprint, overlapRatio, contentHash, nowIso, addRun, currentRunId, formatNo, nextSpecNo, allSpecs, getSpec, insertSpec, updateSpec, LINK_STATE, setSpecStatus, addEntryVersion, featureId, layerOfNo, DEFAULT_READING, readReadingConfig, workDbPath, openWork, approverName, today, checkShape, writeShaped, COLS, SEV, needCheck, markOf, absentCols, MARK_SQL, decideMarks, summarize, OVERLAP, MOVE_LIMIT, FORM, excerpt, inquiryOf, matchEntries, quoteValue, dumpLedgerSql, renderTableHtml, renderLedgerHtml, verifyLedgerHtml, listFiles, isSeparatorRow, parseDoc, scanFunctions, scanTests, parseSources, parseArgs, main as parseSourcesMain };

// 有効な仕様の行と、仕様の番号か文書の番号(仕様が 1 件だけのもの)から仕様を引く関数
export function indexLayer(db, layer) {
  const rows = allSpecs(db, layer).filter((s) => s.status === '有効');
  const byNo = new Map(rows.map((s) => [s.spec_no, s]));
  const byDoc = new Map();
  for (const s of rows) if (s.doc_no) { if (!byDoc.has(s.doc_no)) byDoc.set(s.doc_no, []); byDoc.get(s.doc_no).push(s); }
  return { rows, resolve: (token) => byNo.get(token) ?? (byDoc.get(token)?.length === 1 ? byDoc.get(token)[0] : null) };
}
