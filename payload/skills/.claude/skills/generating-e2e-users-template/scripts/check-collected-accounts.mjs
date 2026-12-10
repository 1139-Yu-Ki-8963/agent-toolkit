#!/usr/bin/env node
// 目的: 集めたアカウントの結果の JSON の形、閉じた選択肢(active と、DB の表と列の名前)、根拠の引用がそのファイルの行の伏せたあとの字にあるか、パスワードの欄と列を持たないか、ID の空、写した値(ID、権限、所属、割り当て、状態)が根拠の行にあるか、件数、結果の間の食い違いを確かめる。
// 引数: "<集めたアカウントの結果の JSON のパス>" "<アプリのリポジトリのパス>"
// 読むもの: <集めたアカウントの結果の JSON のパス>、根拠のパスが指す <アプリのリポジトリのパス> の下のファイル(伏せたあとの字だけを比べ、中身は出さない)、list-account-files.mjs と同じ決まりで列挙した <アプリのリポジトリのパス> の SQL のファイル(表と列の名前だけを取る)
// 書くもの: なし(合わない箇所と直し方を標準エラーに 1 行ずつ出し、合うときは全体と有効と無効の件数を標準出力に出す)
// 終了コード: 0 は確かめに合う。1 は合わない箇所があるか、active が「決まらない」の件があるか、db がなくアカウントが 0 件。2 は呼び出しの誤りか、JSON を読めない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { maskLines, MASK } from './read-masked.mjs';
import { listAccountFiles, listTables } from './list-account-files.mjs';

export const ACTIVE = ['有効', '無効', '決まらない'];
const COLUMN_KEYS = ['id', 'permission', 'belong', 'assignments', 'status'];
const ACCOUNT_KEYS = ['id', 'permission', 'belong', 'assignments', 'status', 'active', 'exclude', 'evidence'];
// ユーザーが step 4-2 で除くと決めたかの選択肢。欄がないときは「いいえ」とする
export const EXCLUDE = ['はい', 'いいえ'];
// パスワードと秘密の値を持つ欄と列の名前。結果に入れない
const SECRET_NAME = /pass|pwd|secret|token|hash|salt|credential/i;
// DB の表と列の名前の形。問い合わせの文に埋めるので、英数字と _ だけを通す
export const IDENT = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;
// 問い 6 で「無効」とする状態の値と、「有効」とする状態の値(大文字と小文字を区別せずに比べる)
export const INACTIVE_STATUS = ['deleted', 'disabled', 'inactive', 'locked', 'suspended'];
const ACTIVE_STATUS = ['active', 'enabled', 'true'];
// 読む形式がコードのファイルは、read-masked.mjs と同じくコードの決まりで伏せる
const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i;

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isTextOrList = (v) => isText(v) || (Array.isArray(v) && v.length > 0 && v.every(isText));
const listOf = (v) => (v === null || v === undefined ? [] : Array.isArray(v) ? v : [v]);
// 正規表現の記号を字として扱うため
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function checkCollected(result, repo, tables = listTables(repo, listAccountFiles(repo))) {
  const errors = [];
  const walkKeys = (v, where) => {
    if (Array.isArray(v)) v.forEach((x, i) => walkKeys(x, `${where}[${i}]`));
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (SECRET_NAME.test(k)) errors.push(`${where}.${k}: パスワードか秘密の値の欄を持つ。この欄を結果から消してください。`);
        walkKeys(x, `${where}.${k}`);
      }
    }
  };
  walkKeys(result, '$');
  if (!result || typeof result !== 'object' || !Array.isArray(result.accounts)) {
    errors.push('$.accounts: 配列でない。references/アカウントの判定の基準と結果の形.md の章「集めたアカウントの結果の形」の形で書き直してください。');
    return errors;
  }
  for (const k of Object.keys(result)) if (!['accounts', 'db'].includes(k)) errors.push(`$.${k}: 形にない欄。消してください。`);
  const masked = new Map();
  const maskedLinesOf = (rel) => {
    if (!masked.has(rel)) {
      const full = path.resolve(repo, rel);
      let lines = null;
      try { lines = maskLines(fs.readFileSync(full, 'utf8'), { code: CODE.test(rel) }).lines; } catch { lines = null; }
      masked.set(rel, lines);
    }
    return masked.get(rel);
  };
  result.accounts.forEach((a, i) => {
    const at = `$.accounts[${i}]`;
    if (!a || typeof a !== 'object') { errors.push(`${at}: オブジェクトでない。形を直してください。`); return; }
    for (const k of Object.keys(a)) if (!ACCOUNT_KEYS.includes(k)) errors.push(`${at}.${k}: 形にない欄。消してください。`);
    if (!isText(a.id)) errors.push(`${at}.id: 空か文字列でない。ログインのユーザー名を入れてください。`);
    if (!isTextOrList(a.permission)) errors.push(`${at}.permission: 空か形が違う。権限の名前の文字列か、その配列を入れてください。`);
    if (!(a.belong === null || isTextOrList(a.belong))) errors.push(`${at}.belong: 形が違う。所属の名前の文字列か、その配列か、null を入れてください。`);
    if (!Array.isArray(a.assignments) || !a.assignments.every(isText)) errors.push(`${at}.assignments: 文字列の配列でない。割り当てがなければ [] を入れてください。`);
    if (!(a.status === null || typeof a.status === 'string')) errors.push(`${at}.status: 文字列か null でない。状態の欄の値を写してください。`);
    if (!ACTIVE.includes(a.active)) errors.push(`${at}.active: 「${a.active}」は選択肢(${ACTIVE.join('、')})にない。選択肢の 1 つを入れてください。`);
    if (a.exclude !== undefined && !EXCLUDE.includes(a.exclude)) errors.push(`${at}.exclude: 「${a.exclude}」は選択肢(${EXCLUDE.join('、')})にない。選択肢の 1 つを入れてください。`);
    // ユーザーが除いた件は、状態の値と active の食い違いを確かめない(除いたことを active でなく exclude で表すため)
    const st = typeof a.status === 'string' && a.exclude !== 'はい' ? a.status.toLowerCase() : null;
    if (st && INACTIVE_STATUS.includes(st) && a.active === '有効') errors.push(`${at}.active: status が「${a.status}」なのに「有効」。リファレンスの問い 6 で「無効」に直してください。`);
    if (st && ACTIVE_STATUS.includes(st) && a.active === '無効') errors.push(`${at}.active: status が「${a.status}」なのに「無効」。リファレンスの問い 6 で「有効」に直してください。`);
    if (a.active === '決まらない') errors.push(`${at}.active: ID ${a.id} の有効か無効かが「決まらない」。状態の欄の値を、アプリのリポジトリのファイルで確かめて直してください。`);
    if (!Array.isArray(a.evidence) || a.evidence.length === 0) { errors.push(`${at}.evidence: 根拠がない。ファイルのパス、行の番号、引用を 1 つ以上入れてください。`); return; }
    const evLines = [];
    a.evidence.forEach((e, j) => {
      const ea = `${at}.evidence[${j}]`;
      if (!e || !isText(e.path) || !Number.isInteger(e.line) || e.line < 1 || !isText(e.quote)) { errors.push(`${ea}: path、line(1 以上の整数)、quote のどれかがない。3 つを入れてください。`); return; }
      const rel = e.path;
      if (path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..') || rel.split(/[\\/]/).includes('secrets') || path.basename(rel).startsWith('.env')) {
        errors.push(`${ea}.path: ${rel} は、アプリのリポジトリからの相対パスでないか、読まないファイルを指す。read-masked.mjs で読んだファイルの相対パスを入れてください。`);
        return;
      }
      const lines = maskedLinesOf(rel);
      if (!lines) { errors.push(`${ea}.path: ${rel} を読めない。アプリのリポジトリからの相対パスを確かめてください。`); return; }
      if (e.line > lines.length) { errors.push(`${ea}.line: ${rel} は ${lines.length} 行で、${e.line} 行目がない。行の番号を直してください。`); return; }
      // 引用の中の伏せた字は、どの字にも当たるものとして比べる(伏せ方が 1 回の呼び出しの範囲で変わるため)
      const re = new RegExp(e.quote.split(MASK).map(escape).join('.*?'));
      if (!re.test(lines[e.line - 1])) errors.push(`${ea}.quote: ${rel} の ${e.line} 行目の伏せたあとの字に、引用がない。read-masked.mjs の出力の行の字をそのまま写してください。`);
      evLines.push(lines[e.line - 1]);
    });
    // 写した値は、根拠の行のどれかの伏せたあとの字にあるものだけを許す(根拠と食い違う値を書いた結果を通さないため)
    if (evLines.length === a.evidence.length) {
      const copied = [['id', a.id], ...listOf(a.permission).map((v) => ['permission', v]), ...listOf(a.belong).map((v) => ['belong', v]), ...listOf(a.assignments).map((v) => ['assignments', v]), ['status', a.status]];
      for (const [k, v] of copied) {
        if (!isText(v)) continue;
        if (!evLines.some((l) => l.includes(v))) errors.push(`${at}.${k}: 値「${v}」が、根拠の行のどれにもない。値を根拠の行の字から写すか、値を持つ行(所属を引いた表の行など)を evidence に足してください。`);
      }
    }
  });
  // 同じ ID を同じファイルから 2 件書いた件を探す(ファイルが違う同じ ID は、merge-accounts.mjs がまとめる)
  const seen = new Map();
  result.accounts.forEach((a, i) => {
    if (!a || !isText(a.id) || !Array.isArray(a.evidence)) return;
    for (const p of new Set(a.evidence.map((e) => e && e.path).filter(isText))) {
      const key = `${a.id}\u0000${p}`;
      if (seen.has(key)) errors.push(`$.accounts[${i}]: ID ${a.id} を ${p} から $.accounts[${seen.get(key)}] と重ねて書いている。1 件にまとめてください。`);
      else seen.set(key, i);
    }
  });
  const hasDb = result.db !== undefined && result.db !== null;
  if (!hasDb && result.accounts.length === 0) errors.push('$.accounts: アカウントが 0 件で、DB の対応(db)もない。アカウントの行を持つファイルを読んだかを確かめてください。');
  if (result.db !== undefined && result.db !== null) {
    const d = result.db;
    if (typeof d !== 'object') errors.push('$.db: オブジェクトか null でない。形を直してください。');
    else {
      if (!isText(d.table) || !IDENT.test(d.table)) errors.push('$.db.table: 表の名前が英数字と _ の名前でない。DB の利用者の表の名前を入れてください。');
      const choice = tables.find((t) => t.table === d.table);
      if (isText(d.table) && IDENT.test(d.table) && !choice) errors.push(`$.db.table: 表 ${d.table} は、list-account-files.mjs が出した表の一覧(${tables.map((t) => t.table).join('、') || 'なし'})にない。一覧の表の名前を入れてください。`);
      const c = d.columns || {};
      for (const k of Object.keys(c)) if (!COLUMN_KEYS.includes(k)) errors.push(`$.db.columns.${k}: 形にない列の対応。消してください。`);
      for (const k of COLUMN_KEYS) {
        const v = c[k];
        if ((k === 'id' || k === 'permission') && !isText(v)) errors.push(`$.db.columns.${k}: 列の名前がない。DB の利用者の表の列の名前を入れてください。`);
        if (v !== null && v !== undefined && (!isText(v) || !IDENT.test(v))) errors.push(`$.db.columns.${k}: 列の名前が英数字と _ の名前でない。列の名前を直してください。`);
        if (choice && isText(v) && IDENT.test(v) && !choice.columns.includes(v)) errors.push(`$.db.columns.${k}: 列 ${v} は、表 ${d.table} の列の一覧(${choice.columns.join('、')})にない。一覧の列の名前を入れてください。`);
        if (isText(v) && SECRET_NAME.test(v)) errors.push(`$.db.columns.${k}: 列 ${v} はパスワードか秘密の値の列の名前に見える。パスワードの列を選ばずに、別の列を入れてください。`);
      }
      const used = Object.entries(c).filter(([, v]) => isText(v));
      for (const [k, v] of used) {
        const first = used.find(([, w]) => w === v);
        if (first[0] !== k) errors.push(`$.db.columns.${k}: 列 ${v} を $.db.columns.${first[0]} と重ねて使っている。欄ごとに別の列を入れるか、null にしてください。`);
      }
      if (!Array.isArray(d.inactiveValues) || !d.inactiveValues.every((v) => typeof v === 'string')) errors.push('$.db.inactiveValues: 文字列の配列でない。無効の状態の値がなければ [] を入れてください。');
      else for (const v of d.inactiveValues) if (!INACTIVE_STATUS.includes(v.toLowerCase())) errors.push(`$.db.inactiveValues: 「${v}」は、リファレンスの問い 6 の「無効」の状態の値(${INACTIVE_STATUS.join('、')})にない。問い 6 の値だけを入れてください。`);
    }
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const [file, repo, ...extra] = process.argv.slice(2);
  if (!file || !repo || extra.length > 0) {
    console.error('使い方: node scripts/check-collected-accounts.mjs "<集めたアカウントの結果の JSON のパス>" "<アプリのリポジトリのパス>"。2 つのパスを渡してください。');
    process.exit(2);
  }
  let result;
  try { result = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    console.error(`${file} を JSON として読めない(${e.message})。JSON の形で書き直してください。`);
    process.exit(2);
  }
  const errors = checkCollected(result, repo);
  for (const m of errors) console.error(m);
  const count = (v) => result.accounts.filter((a) => a && a.active === v).length;
  if (errors.length === 0) console.log(`集めたアカウントの結果: ${result.accounts.length} 件(有効 ${count('有効')} 件、無効 ${count('無効')} 件)、確かめに合う`);
  process.exit(errors.length > 0 ? 1 : 0);
}
