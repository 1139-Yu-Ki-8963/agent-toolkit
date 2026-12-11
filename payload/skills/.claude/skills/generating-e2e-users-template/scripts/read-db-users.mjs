#!/usr/bin/env node
// 目的: DB の利用者の表を読む問い合わせ(SELECT)だけを読み取り専用の接続で流し、集めたアカウントの結果の JSON の列の対応の列だけを選び、問い合わせの条件(列の名前と値の組)をプレースホルダで渡し、先に有効な行の件数だけを数え(COUNT)、200 件以下のときだけ行を読み、問い合わせの条件がなく、有効な行が 200 件を超え、結果の JSON がファイルから集めたアカウントを持つときは、その ID だけを ID の列で絞る条件(IN とプレースホルダ)を自動で付けて、ID を 500 件ずつに分けて読み直し、条件で絞った有効な行が 200 件を超えるときは、問い合わせの条件がなければ行を書かずに DB を読まなかった理由と、使える列と条件の例を持つ直し方を書いて終了コード 0 で終わり、問い合わせの条件があれば終了コード 1 で終わる。結果の JSON の db の列の対応が削除のフラグ(deletedFlag)か有効期間の開始(validFrom)か終わり(validTo)の列を持つときは、件数を数える問い合わせと行を読む問い合わせの両方で、削除済みの行と期間の外の行を除く。結果の JSON の db が権限の表の対応(permissionTable)を持つときは、利用者の表に権限の表を ID の列でつないで(LEFT JOIN)、権限を権限の表の列から読み、件数は利用者の表の行で数える。
// 引数: "<DB の種類(PostgreSQL、MySQL、SQLite)>" "<接続の文字列を持つ環境変数の名前>" "<集めたアカウントの結果の JSON のパス>" "<ツールのフォルダ>" "<アプリのリポジトリのパス>" ["<問い合わせの条件>"](条件は「<列の名前> = '<値>'」か「<列の名前> <> '<値>'」を AND でつないだもの)
// 読むもの: 環境変数 <接続の文字列を持つ環境変数の名前>(値は出さない)、<集めたアカウントの結果の JSON のパス> の db の欄、list-account-files.mjs と同じ決まりで列挙した <アプリのリポジトリのパス> の SQL のファイル(表と列の名前だけを取る)、<集めたアカウントの結果の JSON のパス> と同じフォルダの「DB の表と列の一覧.json」(あるときだけ)、<ツールのフォルダ>/node_modules/ の DB のドライバ、DB の利用者の表と、db の権限の表の対応が指す権限の表
// 書くもの: <集めたアカウントの結果の JSON のパス> と同じフォルダの「DB の利用者の行.json」(有効な行の、列の対応の値と、流した問い合わせの文と結果の行の番号と、利用者の表の、削除のフラグと有効期間と状態の値で絞る前の行の数と利用者の数。権限も所属も持たない行は除き、その ID を noRoleIds に書く。200 件を超えて問い合わせの条件がないときは、空の行と、DB を読まなかった理由と直し方と件数)
// 終了コード: 0 は読んだ(0 行と、200 件を超えて問い合わせの条件がないときを含む)。1 は環境変数がないか、接続か問い合わせに失敗したか、問い合わせの条件で絞った有効な行が 200 件を超えたか、列の対応か問い合わせの条件の形が違う。2 は呼び出しの誤りか、JSON を読めない
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { tablesWithCatalog } from './list-account-files.mjs';

// 有効な行が上限を超え、問い合わせの条件がないときに、DB の利用者の行.json に書く、DB を読まなかった理由と直し方
export const OVER_LIMIT = {
  reason: '有効な行が上限の 200 件を超え、問い合わせの条件がない',
  fix: '「<列の名前> = \'<値>\'」か「<列の名前> <> \'<値>\'」を AND でつないだ問い合わせの条件を足した DB の接続の方法を渡して、もう一度依頼する',
};

export const LIMIT = 200;

// ID の列で絞って読み直すときに、1 回の問い合わせに渡す ID の数の上限
// (SQLite の 1 文のプレースホルダの上限は 32766 で、3.32.0 より前は 999。PostgreSQL は 65535。どの DB の上限も超えないように、500 件ずつに分けて読む)
export const ID_CHUNK = 500;

// 一覧を、size 件ずつの一覧の一覧に分ける
export function chunksOf(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// DB を読まなかったときの直し方に、使える列と条件の例を足す(どの列で絞ればよいかを、使う人が見て決められるようにするため)
export function overLimitFix(db, columns) {
  const usable = (columns || []).filter((c) => !SECRET_NAME.test(c));
  const col = db?.columns?.status || db?.columns?.permission || usable[0] || '<列の名前>';
  return `${OVER_LIMIT.fix}。表 ${db?.table} の使える列: ${usable.join('、') || 'なし'}。条件の例: ${col} <> '<除く値>'`;
}
export const KINDS = { postgresql: 'PostgreSQL', mysql: 'MySQL', sqlite: 'SQLite' };
const COLUMN_KEYS = ['id', 'permission', 'belong', 'assignments', 'status', 'title'];
// 選ばずに、有効な行を絞る条件にだけ使う列の対応(削除のフラグ、有効期間の開始、有効期間の終わり)
export const FILTER_KEYS = ['deletedFlag', 'validFrom', 'validTo'];
// 表と列の名前の形。問い合わせの文に埋めるので、英数字と _ と、スキーマを区切る . だけを通す
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;
// パスワードと秘密の値の列の名前。選ばない
const SECRET_NAME = /pass|pwd|secret|token|hash|salt|credential/i;
// 条件の 1 つの組の形。列の名前、= か <>、' で囲んだ値('' は ' の字)を取る
const CLAUSE = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*(=|<>)\s*'((?:[^']|'')*)'\s*/;
// 組の間をつなぐ AND。大文字と小文字を区別しない
const AND = /^AND\s+/i;

export function kindOf(text) {
  return KINDS[String(text || '').toLowerCase()] || null;
}

// 名前を DB の種類の引用の形で囲む(MySQL は `、ほかは ")
const quote = (kind, name) => name.split('.').map((p) => (kind === 'MySQL' ? `\`${p}\`` : `"${p}"`)).join('.');

// 問い合わせの条件の文を、列の名前と比べ方と値の組の一覧にする。形が違うときは投げる
export function parseCondition(condition) {
  const out = [];
  let rest = String(condition || '').trim();
  while (rest !== '') {
    const m = CLAUSE.exec(rest);
    if (!m) throw new Error("問い合わせの条件が「<列の名前> = '<値>'」か「<列の名前> <> '<値>'」を AND でつないだ形でない");
    out.push({ column: m[1], op: m[2], value: m[3].replace(/''/g, "'") });
    rest = rest.slice(m[0].length);
    if (rest === '') break;
    const a = AND.exec(rest);
    if (!a) throw new Error('問い合わせの条件の組の間が AND でない');
    rest = rest.slice(a[0].length);
  }
  return out;
}

// 権限の表の対応(db.permissionTable)の欄。権限の表の名前、その表の利用者の ID の列、利用者の表のつなぐ列、権限の列
export const PERMISSION_TABLE_KEYS = ['table', 'idColumn', 'userIdColumn', 'permissionColumn'];
// 権限の表をつなぐときの、利用者の表と権限の表の別名(両方の表が同じ名前の列を持っても、どちらの列かを 1 つに決めるため)
const USER_ALIAS = 'u';
const PERMISSION_ALIAS = 'p';

// 権限の表の対応を確かめる。権限の表の対応がないときは null を返す。permColumns は、権限の表の列の一覧
function permissionTableOf(db, columns, permColumns) {
  const p = db.permissionTable;
  if (p === null || p === undefined) return null;
  if (typeof p !== 'object') throw new Error('db.permissionTable がオブジェクトか null でない');
  if (!IDENT.test(p.table || '')) throw new Error('db.permissionTable.table が英数字と _ の表の名前でない');
  if (p.table === db.table) throw new Error('db.permissionTable.table が、利用者の表と同じ表');
  for (const k of PERMISSION_TABLE_KEYS.slice(1)) {
    const v = p[k];
    if (typeof v !== 'string' || !IDENT.test(v)) throw new Error(`db.permissionTable.${k} が英数字と _ の列の名前でない`);
    if (SECRET_NAME.test(v)) throw new Error(`db.permissionTable.${k} の列 ${v} はパスワードか秘密の値の列の名前に見える`);
    const [list, table] = k === 'userIdColumn' ? [columns, db.table] : [permColumns, p.table];
    if (!Array.isArray(list) || !list.includes(v)) throw new Error(`db.permissionTable.${k} の列 ${v} が、表 ${table} の列の一覧にない`);
  }
  return p;
}

// 実行した PC の時計の、今日の日付(YYYY-MM-DD)と今の日時(YYYY-MM-DD HH:MM:SS)。DB の時計(SQLite は UTC)でなく、実行した日で決めるため
const pad = (x) => String(x).padStart(2, '0');
export const todayText = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const nowText = (d = new Date()) => `${todayText(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

// 削除のフラグと有効期間の列で、有効な行だけを残す条件の一覧を作る
// 削除のフラグは、値を字にしたものが 1、true、t の行を削除済みとする(0 と 1 の数の列と、真偽の列のどちらも扱うため)
// 有効期間は、列の値を字にして、開始が今の日時より後の行と、終わりが今日より前の行を、期間の外とする
// (日付と日時の型の列も、YYYY-MM-DD で始まる字の列も、同じく字の並びで比べるため。終わりの日は、その日の終わりまで有効とするため、今日の日付と比べる)
// name は、列の名前を問い合わせの文の形にする関数。param は、値をプレースホルダで渡し、その字を返す関数
export function filterClauses(kind, db, columns, name, param) {
  const cols = db.columns || {};
  const text = kind === 'MySQL' ? 'CHAR' : 'TEXT';
  const out = [];
  for (const k of FILTER_KEYS) {
    const v = cols[k];
    if (v === null || v === undefined) continue;
    if (typeof v !== 'string' || !IDENT.test(v)) throw new Error(`db.columns.${k} が英数字と _ の列の名前でない`);
    if (SECRET_NAME.test(v)) throw new Error(`db.columns.${k} の列 ${v} はパスワードか秘密の値の列の名前に見える`);
    if (!Array.isArray(columns) || !columns.includes(v)) throw new Error(`db.columns.${k} の列 ${v} が、表 ${db.table} の列の一覧にない`);
    const c = name(v);
    if (k === 'deletedFlag') out.push(`(${c} IS NULL OR LOWER(CAST(${c} AS ${text})) NOT IN ('1', 'true', 't'))`);
    if (k === 'validFrom') out.push(`(${c} IS NULL OR CAST(${c} AS ${text}) <= ${param(nowText())})`);
    if (k === 'validTo') out.push(`(${c} IS NULL OR CAST(${c} AS ${text}) >= ${param(todayText())})`);
  }
  return out;
}

// 問い合わせの文と、プレースホルダに渡す値の一覧を作る。条件の列は、表の列の一覧(columns)にあるものだけを許す
// ids は、ID の列で絞る値の一覧(空のときは絞らない)。permColumns は、db.permissionTable の権限の表の列の一覧
// db.permissionTable があるときは、利用者の表に権限の表を LEFT JOIN でつなぎ、権限を権限の表の列から読む(権限が利用者の表になく、ID でつながる別の表にある DB のため)
export function buildQuery(kind, db, condition, columns, ids = [], permColumns = []) {
  if (!db || typeof db !== 'object' || !IDENT.test(db.table || '')) throw new Error('db.table が英数字と _ の表の名前でない');
  const cols = db.columns || {};
  const pt = permissionTableOf(db, columns, permColumns);
  if (!cols.id) throw new Error('db.columns の id の列の名前がない');
  if (!pt && !cols.permission) throw new Error('db.columns の permission の列の名前も、db.permissionTable もない');
  if (pt && cols.permission) throw new Error('db.columns の permission と db.permissionTable の両方を持つ');
  // 権限の表をつなぐときだけ、列の名前の前に表の別名を付ける(つながないときの問い合わせの文を変えないため)
  const u = (name) => (pt ? `${quote(kind, USER_ALIAS)}.${quote(kind, name)}` : quote(kind, name));
  const picked = [];
  for (const k of COLUMN_KEYS) {
    const v = cols[k];
    if (v === null || v === undefined) continue;
    if (!IDENT.test(v)) throw new Error(`db.columns.${k} が英数字と _ の列の名前でない`);
    if (SECRET_NAME.test(v)) throw new Error(`db.columns.${k} の列 ${v} はパスワードか秘密の値の列の名前に見える`);
    if (!Array.isArray(columns) || !columns.includes(v)) throw new Error(`db.columns.${k} の列 ${v} が、表 ${db.table} の列の一覧にない`);
    picked.push(`${u(v)} AS ${quote(kind, k)}`);
    if (k === 'id' && pt) picked.push(`${quote(kind, PERMISSION_ALIAS)}.${quote(kind, pt.permissionColumn)} AS ${quote(kind, 'permission')}`);
  }
  const params = [];
  const clauses = parseCondition(condition).map(({ column, op, value }) => {
    if (SECRET_NAME.test(column)) throw new Error(`問い合わせの条件の列 ${column} はパスワードか秘密の値の列の名前に見える`);
    if (!Array.isArray(columns) || !columns.includes(column)) throw new Error(`問い合わせの条件の列 ${column} が、表 ${db.table} の列の一覧にない`);
    params.push(value);
    // PostgreSQL は $1 から番号のプレースホルダ、MySQL と SQLite は ? を使う
    const ph = kind === 'PostgreSQL' ? `$${params.length}` : '?';
    return `${u(column)} ${op} ${ph}`;
  });
  clauses.push(...filterClauses(kind, db, columns, u, (v) => { params.push(v); return kind === 'PostgreSQL' ? `$${params.length}` : '?'; }));
  if (ids.length > 0) {
    // ファイルから集めた ID を、1 つずつプレースホルダで渡す(値を問い合わせの文に埋めないため)
    const phs = ids.map((id) => { params.push(id); return kind === 'PostgreSQL' ? `$${params.length}` : '?'; });
    clauses.push(`${u(cols.id)} IN (${phs.join(', ')})`);
  }
  const where = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
  const from = pt
    ? `${quote(kind, db.table)} ${quote(kind, USER_ALIAS)} LEFT JOIN ${quote(kind, pt.table)} ${quote(kind, PERMISSION_ALIAS)} ON ${quote(kind, PERMISSION_ALIAS)}.${quote(kind, pt.idColumn)} = ${u(pt.userIdColumn)}`
    : quote(kind, db.table);
  const order = pt ? `${u(cols.id)}, ${quote(kind, PERMISSION_ALIAS)}.${quote(kind, pt.permissionColumn)}` : u(cols.id);
  return { sql: `SELECT ${picked.join(', ')} FROM ${from}${where} ORDER BY ${order}`, params };
}

// 有効な行の件数だけを数える問い合わせの文と、プレースホルダに渡す値の一覧を作る(行を読まずに、上限を超えるかを決めるため)
// 有効な行は、activeRows と同じく、状態の列が null か、状態の値を字にしたものが無効の状態の値の一覧にない行とする
// 権限の表をつなぐときも、利用者の表の行だけを数える(1 人が 2 つ以上の権限の行を持っても、上限を人の数で決めるため)
export function buildCountQuery(kind, db, condition, columns, permColumns = []) {
  // 列の対応と条件の形は、buildQuery と同じ決まりで確かめる
  buildQuery(kind, db, condition, columns, [], permColumns);
  const params = [];
  const add = (v) => { params.push(v); return kind === 'PostgreSQL' ? `$${params.length}` : '?'; };
  const clauses = parseCondition(condition).map(({ column, op, value }) => `${quote(kind, column)} ${op} ${add(value)}`);
  clauses.push(...filterClauses(kind, db, columns, (v) => quote(kind, v), add));
  const inactive = (db.inactiveValues || []).map(String);
  if (db.columns.status && inactive.length > 0) {
    const col = `CAST(${quote(kind, db.columns.status)} AS ${kind === 'MySQL' ? 'CHAR' : 'TEXT'})`;
    const phs = inactive.map(add);
    clauses.push(`(${quote(kind, db.columns.status)} IS NULL OR ${col} NOT IN (${phs.join(', ')}))`);
  }
  const where = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
  return { sql: `SELECT COUNT(*) AS ${quote(kind, 'n')} FROM ${quote(kind, db.table)}${where}`, params };
}

// 利用者の表の、問い合わせの条件だけで絞った行の数(n)と、ID の違う利用者の数(p)を数える問い合わせの文(削除のフラグ、有効期間、状態の値では絞らない)
// 有効期間ごとに同じ利用者が 2 行以上ある表で、行の数と利用者の数が合わないことを、期間の列を対応に入れたときも見せるため
export function buildTableCountQuery(kind, db, condition, columns) {
  const params = [];
  const add = (v) => { params.push(v); return kind === 'PostgreSQL' ? `$${params.length}` : '?'; };
  const clauses = parseCondition(condition).map(({ column, op, value }) => {
    if (!Array.isArray(columns) || !columns.includes(column)) throw new Error(`問い合わせの条件の列 ${column} が、表 ${db.table} の列の一覧にない`);
    return `${quote(kind, column)} ${op} ${add(value)}`;
  });
  const where = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
  return { sql: `SELECT COUNT(*) AS ${quote(kind, 'n')}, COUNT(DISTINCT ${quote(kind, db.columns.id)}) AS ${quote(kind, 'p')} FROM ${quote(kind, db.table)}${where}`, params };
}

const listOf = (v) => {
  if (v === null || v === undefined || v === '') return [];
  if (Array.isArray(v)) return v.map(String);
  return [String(v)];
};

// 無効の状態の値を持つ行を除き、有効な行を、根拠の行の番号付きの形にする
export function activeRows(rows, inactiveValues, query) {
  const inactive = new Set((inactiveValues || []).map(String));
  const out = [];
  rows.forEach((r, i) => {
    const status = r.status === null || r.status === undefined ? null : String(r.status);
    if (status !== null && inactive.has(status)) return;
    out.push({
      id: String(r.id),
      permission: r.permission === null || r.permission === undefined ? null : String(r.permission),
      belong: r.belong === null || r.belong === undefined ? null : String(r.belong),
      assignments: listOf(r.assignments),
      status,
      title: r.title === null || r.title === undefined || r.title === '' ? null : String(r.title),
      evidence: [{ query, row: i + 1 }],
    });
  });
  return out;
}

// 有効な行の、ID の違う人の数
export const peopleOf = (rows) => new Set(rows.map((r) => r.id)).size;

export function loadDriver(toolsDir, name) {
  const req = createRequire(path.join(path.resolve(toolsDir), 'package.json'));
  return req(name);
}

export async function runQuery(kind, url, sql, params, toolsDir) {
  if (kind === 'SQLite') {
    const Database = loadDriver(toolsDir, 'better-sqlite3');
    // 環境変数の値は、SQLite のファイルのパスか、file: か sqlite: で始まるパスとする
    const file = url.replace(/^(file|sqlite):(\/\/)?/, '');
    const db = new Database(file, { readonly: true, fileMustExist: true });
    try { return db.prepare(sql).all(...params); } finally { db.close(); }
  }
  if (kind === 'PostgreSQL') {
    const { Client } = loadDriver(toolsDir, 'pg');
    const c = new Client({ connectionString: url });
    await c.connect();
    try {
      await c.query('BEGIN READ ONLY');
      const r = await c.query(sql, params);
      await c.query('ROLLBACK');
      return r.rows;
    } finally { await c.end(); }
  }
  const mysql = loadDriver(toolsDir, 'mysql2/promise');
  const conn = await mysql.createConnection(url);
  try {
    await conn.query('START TRANSACTION READ ONLY');
    const [rows] = await conn.query(sql, params);
    await conn.query('ROLLBACK');
    return rows;
  } finally { await conn.end(); }
}

async function main(args) {
  const [kindText, envName, resultPath, toolsDir, repo, condition = '', ...extra] = args;
  if (!kindText || !envName || !resultPath || !toolsDir || !repo || extra.length > 0) {
    console.error('理由: 引数が、node scripts/read-db-users.mjs "<DB の種類>" "<環境変数の名前>" "<集めたアカウントの結果の JSON のパス>" "<ツールのフォルダ>" "<アプリのリポジトリのパス>" ["<問い合わせの条件>"] の形でない。');
    console.error('ユーザーが次にすること: 5 つか 6 つの引数を渡して、もう一度実行する。');
    process.exit(2);
  }
  const kind = kindOf(kindText);
  if (!kind) {
    console.error(`理由: DB の種類 ${kindText} は PostgreSQL、MySQL、SQLite のどれでもない。`);
    console.error('ユーザーが次にすること: DB の種類を PostgreSQL、MySQL、SQLite のどれかにした接続の方法を渡して、もう一度依頼する。');
    process.exit(2);
  }
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) {
    console.error(`理由: ${repo} はフォルダでない。`);
    console.error('ユーザーが次にすること: アプリのリポジトリのフォルダのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  const url = process.env[envName];
  if (!url) {
    console.error(`理由: 環境変数 ${envName} がない。`);
    console.error(`ユーザーが次にすること: 接続の文字列を環境変数 ${envName} に入れてから、もう一度実行する。`);
    process.exit(1);
  }
  let result;
  try { result = JSON.parse(fs.readFileSync(resultPath, 'utf8')); } catch (e) {
    console.error(`理由: ${resultPath} を JSON として読めない(${e.message})。`);
    console.error('ユーザーが次にすること: 集めたアカウントの結果の JSON のパスを確かめてから、もう一度実行する。');
    process.exit(2);
  }
  let sql;
  let params;
  let columns = [];
  let permColumns = [];
  let ids = [];
  let userCondition = false;
  try {
    // 閉じた選択肢は、SQL のファイルの表と列の一覧に、step 3-7 のカタログの一覧を足したもの
    const tables = tablesWithCatalog(repo, path.dirname(resultPath));
    const table = tables.find((t) => t.table === result.db?.table);
    columns = table ? table.columns : [];
    // 権限の表をつなぐときは、権限の表の列も同じ一覧から取る
    const permTable = tables.find((t) => t.table === result.db?.permissionTable?.table);
    permColumns = permTable ? permTable.columns : [];
    userCondition = parseCondition(condition).length > 0;
    ids = userCondition ? [] : [...new Set((result.accounts || []).filter((a) => a && a.id).map((a) => String(a.id)))].sort();
    ({ sql, params } = buildQuery(kind, result.db, condition, columns, [], permColumns));
  } catch (e) {
    console.error(`理由: 問い合わせの条件か列の対応が、表と列の一覧と形に合わない(${e.message})。`);
    console.error('ユーザーが次にすること: 「<列の名前> = \'<値>\'」か「<列の名前> <> \'<値>\'」を AND でつないだ、表の列の一覧にある列の問い合わせの条件を渡して、もう一度依頼する。');
    process.exit(1);
  }
  let active = [];
  let count;
  // 利用者の表の、削除のフラグと有効期間と状態の値で絞る前の、行の数と利用者の数
  let rowCount = null;
  let peopleCount = null;
  try {
    const t = buildTableCountQuery(kind, result.db, condition, columns);
    const counted0 = await runQuery(kind, url, t.sql, t.params, toolsDir);
    rowCount = Number(counted0[0]?.n);
    peopleCount = Number(counted0[0]?.p);
    // 先に有効な行の件数だけを数え、上限の中のときだけ行を読む(行の多い表の全部の行を読まないため)
    const c = buildCountQuery(kind, result.db, condition, columns, permColumns);
    const counted = await runQuery(kind, url, c.sql, c.params, toolsDir);
    count = Number(counted[0]?.n);
    if (count <= LIMIT) {
      active = activeRows(await runQuery(kind, url, sql, params, toolsDir), result.db.inactiveValues, sql);
      // 数えたあとに行が増えたときも上限を守るため、読んだ有効な行の人の数で決め直す(権限の表をつなぐと、1 人が 2 行以上になるため)
      count = peopleOf(active);
    }
    else if (userCondition || ids.length === 0) sql = c.sql;
    // 問い合わせの条件がなく、有効な行が上限を超え、ファイルから集めたアカウントがあるときは、その ID だけを ID の列で絞って読み直す
    // (利用者の情報が別の表に分かれ、権限の列を持つ表の行が多い DB でも、ファイルのアカウントが DB にあり有効かを確かめられるようにするため)
    // ID は ID_CHUNK 件ずつに分けて読む。2 回以上に分けたときの問い合わせの文は、IN の中のプレースホルダの列を短い説明に置き換えた 1 つの文とし、行ごとの根拠は、何回目の分の何行目かを持つ
    if (!userCondition && ids.length > 0 && count > LIMIT) {
      const parts = chunksOf(ids, ID_CHUNK);
      const first = buildQuery(kind, result.db, condition, columns, parts[0], permColumns).sql;
      sql = parts.length === 1 ? first : first.replace(/ IN \([^)]*\)/, ` IN (<ファイルから集めた ID ${ids.length} 件を ${ID_CHUNK} 件ずつ ${parts.length} 回に分けて渡した>)`);
      active = [];
      for (const [i, part] of parts.entries()) {
        const q = buildQuery(kind, result.db, condition, columns, part, permColumns);
        const got = activeRows(await runQuery(kind, url, q.sql, q.params, toolsDir), result.db.inactiveValues, sql);
        active.push(...got.map((r) => ({ ...r, evidence: r.evidence.map((e) => ({ ...e, part: i + 1 })) })));
      }
      count = peopleOf(active);
    }
  } catch (e) {
    // エラーの文は接続の文字列を持ちうるので出さず、エラーの種類の名前と番号だけを出す
    console.error(`理由: DB に接続できないか、問い合わせに失敗した(${e.code || e.name})。`);
    console.error(`ユーザーが次にすること: 環境変数 ${envName} と DB の接続と、ツールのフォルダのドライバを確かめてから、もう一度実行する。`);
    process.exit(1);
  }
  const out = path.join(path.dirname(resultPath), 'DB の利用者の行.json');
  if (count > LIMIT && !userCondition) {
    // 問い合わせの条件がないときは止めずに、行を書かずに、DB を読まなかった理由と直し方を書く(ファイルのアカウントだけで進めるため)
    fs.writeFileSync(out, JSON.stringify({ kind, query: sql, rows: [], notRead: { ...OVER_LIMIT, fix: overLimitFix(result.db, columns), count } }, null, 2) + '\n');
    console.log(`DB の利用者の行: 読まなかった(有効な行が ${count} 件で、${LIMIT} 件を超え、問い合わせの条件がない)`);
    return;
  }
  if (count > LIMIT) {
    console.error(`理由: DB の利用者の表の、問い合わせの条件で絞った有効な行が ${count} 件で、${LIMIT} 件を超える。`);
    console.error(`ユーザーが次にすること: 問い合わせの条件を足して、行を ${LIMIT} 件以下に絞った DB の接続の方法を渡して、もう一度依頼する。`);
    process.exit(1);
  }
  // 権限も所属も持たない行(権限の表に行がない利用者など)は、ROLE が空の雛形の行になるので除き、その ID を noRoleIds に書く(ファイルのアカウントと同じく、権限か所属の 1 つを持つ人だけを使うため)
  const rows = active.filter((r) => r.permission !== null || r.belong !== null);
  const noRoleIds = [...new Set(active.filter((r) => r.permission === null && r.belong === null).map((r) => r.id))].filter((id) => !rows.some((r) => r.id === id));
  // 利用者の表の、絞る前の行の数と利用者の数(有効期間ごとの行などで、同じ利用者が 2 行以上あるときに合わない。merge-accounts.mjs が step 4-1 の表示に出す)
  fs.writeFileSync(out, JSON.stringify({ kind, query: sql, rowCount, peopleCount, rows, ...(noRoleIds.length > 0 ? { noRoleIds } : {}) }, null, 2) + '\n');
  console.log(`DB の利用者の行: ${rows.length} 件(利用者 ${peopleOf(rows)} 人)。利用者の表の行: ${rowCount} 行、利用者 ${peopleCount} 人${rowCount !== peopleCount ? '(行の数と利用者の数が合わない)' : ''}${noRoleIds.length > 0 ? `。権限も所属も持たないので除いた利用者: ${noRoleIds.join('、')}` : ''}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) await main(process.argv.slice(2));
