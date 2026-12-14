#!/usr/bin/env node
// 目的: 集めたアカウントの結果の JSON の形、閉じた選択肢(active、DB を読まなかった理由、DB の表と列の名前と、権限の表の名前と列の名前)、「決まらない」の行、根拠の引用がそのファイルの行の伏せたあとの字にあり伏せた字を持たないか、パスワードの欄と列を持たないか、ID の空、写した値(ID、権限、所属、割り当て、状態、区分と区分の欄の名前)が根拠の行にあり伏せた字と記号だけの字を持たないか、件数、結果の間の食い違い(同じ ID のほかの件が引かないアカウントの行を 1 つも持たない件があるか(件の並びによらない)。アカウントの行は、その件の ID の値を持つ根拠の行で、区分の欄を決めた文の行や見出しの行は数えない)、読むファイルのすべてが accounts か outsideDeclared の件のアカウントの行のファイルか、アカウントの行を持たないファイルの一覧(noAccountFiles)に出るか、noAccountFiles のファイルが、idLines に挙げた行と件がアカウントの行として引く行のほかに、件の ID の値を持つ行を持たないかを確かめる。
// 引数: "<集めたアカウントの結果の JSON のパス>" "<アプリのリポジトリのパス>"
// 読むもの: <集めたアカウントの結果の JSON のパス>、根拠のパスが指す <アプリのリポジトリのパス> の下のファイル(伏せたあとの字だけを比べ、中身は出さない)、list-account-files.mjs と同じ決まりで列挙した <アプリのリポジトリのパス> の SQL のファイル(表と列の名前だけを取る)、<集めたアカウントの結果の JSON のパス> と同じフォルダの「DB の表と列の一覧.json」と「DB の利用者の行.json」と「読むファイルの一覧.json」(あるときだけ)
// 書くもの: なし(合わない箇所と直し方を標準エラーに 1 行ずつ出し、合わないときは最後の行に「流し直し: できる」か「流し直し: できない(…)」(「決まらない」の行か件があるとき)を出し、合うときは全体と有効と無効の件数を標準出力に出す)
// 終了コード: 0 は確かめに合う。1 は合わない箇所があるか、「決まらない」の行か件があるか、DB の対応がなくアカウントが 0 件。2 は呼び出しの誤りか、JSON を読めない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { maskLines, MASK } from './read-masked.mjs';
import { tablesWithCatalog, LIST_FILE } from './list-account-files.mjs';

export const ACTIVE = ['有効', '無効', '決まらない'];
// 利用者の表の列の対応。削除のフラグ(deletedFlag)と有効期間の開始と終わり(validFrom、validTo)は、有効な行を絞る条件にだけ使う
const COLUMN_KEYS = ['id', 'permission', 'belong', 'assignments', 'status', 'title', 'deletedFlag', 'validFrom', 'validTo'];
const ACCOUNT_KEYS = ['id', 'permission', 'belong', 'assignments', 'status', 'title', 'titleField', 'active', 'exclude', 'evidence'];
// declared は問い 9 の宣言の行、outsideDeclared は宣言したファイルの外のアカウントの行、includeIds はユーザーが step 4-1 の「直す」で足すと決めた ID の一覧、noAccountFiles は読むファイルのうちアカウントの行を持たないと決めたファイルのパスの一覧
const RESULT_KEYS = ['accounts', 'db', 'dbNotRead', 'undecided', 'declared', 'outsideDeclared', 'includeIds', 'noAccountFiles'];
// ユーザーが step 4-1 の「直す」で除くと決めたかの選択肢。欄がないときは「いいえ」とする
export const EXCLUDE = ['はい', 'いいえ'];
// 問い 7 で、DB の接続の方法を渡したのに DB の利用者の表を読まないときの理由の選択肢と、ユーザーに見せる直し方
export const DB_NOT_READ = {
  '利用者の表がない': '利用者の表を持つ DB の接続の方法を渡して、もう一度依頼する',
  '利用者の表が 2 つ以上あり 1 つに決まらない': 'ファイルのアカウントだけで足りるかを一覧で確かめる。DB のアカウントも要るときは、利用者の表が 1 つだけ見える DB の接続の方法を渡して、もう一度依頼する',
  '利用者の表に権限の列がなく、権限が別の表にある': 'ファイルのアカウントだけで足りるかを一覧で確かめる。DB のアカウントも要るときは、権限の名前の列を持つ表が利用者の表と ID の列で直接つながる DB の接続の方法(権限の名前を引いたビューを見せる接続など)を渡して、もう一度依頼する',
};
// 権限が利用者の表になく、ID でつながる別の表にあるときの、権限の表の対応の欄(権限の表の名前、その表の利用者の ID の列、利用者の表のつなぐ列、権限の列)
const PERMISSION_TABLE_KEYS = ['table', 'idColumn', 'userIdColumn', 'permissionColumn'];
// notChecked は、削除のフラグか有効期間の意味を持つが、deletedFlag、validFrom、validTo で扱えない列の名前の一覧(step 4-1 で「削除のフラグと有効期間を見ていない」と見せるため)
const DB_KEYS = ['table', 'columns', 'inactiveValues', 'permissionTable', 'notChecked'];
// 「決まらない」とした問いの選択肢(問い 7 は、決まらないときに DB を読まなかった理由で表す)
export const QUESTIONS = ['問い 1', '問い 2', '問い 3', '問い 4', '問い 5', '問い 6', '問い 8', '問い 9'];
// パスワードと秘密の値を持つ欄と列の名前。結果に入れない
const SECRET_NAME = /pass|pwd|secret|token|hash|salt|credential/i;
// DB の表と列の名前の形。問い合わせの文に埋めるので、英数字と _ だけを通す
export const IDENT = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;
// 問い 6 で「無効」とする状態の値と、「有効」とする状態の値(大文字と小文字を区別せずに比べる)
export const INACTIVE_STATUS = ['deleted', 'disabled', 'inactive', 'locked', 'suspended'];
const ACTIVE_STATUS = ['active', 'enabled', 'true'];
// 読む形式がコードのファイルは、read-masked.mjs と同じくコードの決まりで伏せる
const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i;
// 英字、数字、かな、漢字を 1 字も持たない値(「-」「—」「*」)。表の中で値がないことを表す記号なので、権限と所属の値にしない
const SYMBOL_ONLY = /^[^\p{L}\p{N}]+$/u;

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isList = (v) => Array.isArray(v) && v.every(isText);
const listOf = (v) => (v === null || v === undefined ? [] : Array.isArray(v) ? v : [v]);
// 正規表現の記号を字として扱うため
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const where = (a) => (Array.isArray(a.evidence) ? a.evidence.filter((e) => e && isText(e.path)).map((e) => `${e.path}:${e.line}`).join('、') : 'なし');

// resultDir は、結果の JSON があるフォルダ(足す ID を同じフォルダの DB の利用者の行と比べ、読むファイルを同じフォルダの読むファイルの一覧と比べるため)
export function checkCollected(result, repo, tables = tablesWithCatalog(repo, null), resultDir = null) {
  const errors = [];
  const walkKeys = (v, at) => {
    if (Array.isArray(v)) v.forEach((x, i) => walkKeys(x, `${at}[${i}]`));
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (SECRET_NAME.test(k)) errors.push(`${at}.${k}: パスワードか秘密の値の欄を持つ。この欄を結果から消してください。`);
        walkKeys(x, `${at}.${k}`);
      }
    }
  };
  walkKeys(result, '$');
  if (!result || typeof result !== 'object' || !Array.isArray(result.accounts)) {
    errors.push('$.accounts: 配列でない。references/アカウントの判定の基準と結果の形.md の章「集めたアカウントの結果の形」の形で書き直してください。');
    return errors;
  }
  for (const k of Object.keys(result)) if (!RESULT_KEYS.includes(k)) errors.push(`$.${k}: 形にない欄。消してください。`);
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
  const outsideRows = Array.isArray(result.outsideDeclared) ? result.outsideDeclared : [];
  const evKey = (e) => `${e.path}\u0000${e.line}`;
  // アカウントの行は、根拠の行のうち、伏せたあとの字がその件の ID の値を持つ行とする
  // (区分の欄を決めた文の行、見出しの行、所属や権限を引いた表の行のように、ID の値を持たず多くの件が共有する行は、アカウントの行に数えない。
  //  1 行に 2 つ以上の値の組を持つ INSERT の行は、ID ごとにアカウントの行とする)
  const accountLines = (a) => {
    if (!a || !isText(a.id) || !Array.isArray(a.evidence)) return [];
    const keys = new Set();
    return a.evidence.filter((e) => {
      if (!e || !isText(e.path) || !Number.isInteger(e.line) || e.line < 1 || keys.has(evKey(e))) return false;
      if (badPath(e.path)) return false;
      const lines = maskedLinesOf(e.path);
      if (!lines || e.line > lines.length || !lines[e.line - 1].includes(a.id)) return false;
      keys.add(evKey(e));
      return true;
    });
  };
  // 根拠のパスが、アプリのリポジトリからの相対パスで、読まないファイルを指さないか
  const badPath = (rel) => path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..') || rel.split(/[\\/]/).includes('secrets') || path.basename(rel).startsWith('.env');
  // 「決まらない」とした行は、その行を直す箇所として出して止める(規約集の、決まらないときは止める決まりのため)
  if (result.undecided !== undefined) {
    if (!Array.isArray(result.undecided)) errors.push('$.undecided: 配列でない。「決まらない」の行がなければ、この欄を消してください。');
    else {
      result.undecided.forEach((u, i) => {
        const at = `$.undecided[${i}]`;
        if (!u || !isText(u.path) || !Number.isInteger(u.line) || u.line < 1 || !QUESTIONS.includes(u.question)) {
          errors.push(`${at}: path、line(1 以上の整数)、question(${QUESTIONS.join('、')})のどれかがない。3 つを入れてください。`);
          return;
        }
        errors.push(`${at}: ${u.path}:${u.line} の行は、${u.question}が「決まらない」。この行の見出しか値を、アプリのリポジトリのファイルで確かめて直してください。`);
      });
    }
  }
  // 問い 9 の宣言の行は、アカウントの根拠と同じく、そのファイルの行の伏せたあとの字に引用がある
  const hasDeclared = result.declared !== undefined && result.declared !== null;
  const d9 = result.declared;
  if (hasDeclared) {
    if (!d9 || typeof d9 !== 'object' || !isText(d9.path) || !Number.isInteger(d9.line) || d9.line < 1 || !isText(d9.quote)) errors.push('$.declared: path、line(1 以上の整数)、quote のどれかがない。宣言の行の 3 つを入れるか、宣言がないときは null にしてください。');
    else if (badPath(d9.path)) errors.push(`$.declared.path: ${d9.path} は、アプリのリポジトリからの相対パスでないか、読まないファイルを指す。read-masked.mjs で読んだファイルの相対パスを入れてください。`);
    else {
      const lines = maskedLinesOf(d9.path);
      if (!lines) errors.push(`$.declared.path: ${d9.path} を読めない。アプリのリポジトリからの相対パスを確かめてください。`);
      else if (d9.line > lines.length || !lines[d9.line - 1].includes(d9.quote)) errors.push(`$.declared.quote: ${d9.path} の ${d9.line} 行目の伏せたあとの字に、引用がない。宣言の行の字をそのまま写してください。`);
    }
  }
  const outside = result.outsideDeclared === undefined ? [] : result.outsideDeclared;
  if (!Array.isArray(outside)) errors.push('$.outsideDeclared: 配列でない。宣言したファイルの外の行がなければ [] にしてください。');
  else if (!hasDeclared && outside.length > 0) errors.push('$.outsideDeclared: 宣言の行(declared)がないのに、宣言したファイルの外の行を持つ。宣言がないときは、すべての行を accounts に書いてください。');
  // 宣言したファイルがあるときは、accounts の行は宣言したファイルの行、outsideDeclared の行はほかのファイルの行とする
  // (アカウントの行のどれかが宣言したファイルにあれば、宣言したファイルの行とする。根拠の順によらずに決めるため。アカウントの行がないときは、1 つ目の根拠で見る)
  const pathsOf = (a) => {
    const own = accountLines(a).map((e) => e.path);
    if (own.length > 0) return own;
    return a && Array.isArray(a.evidence) && a.evidence[0] && isText(a.evidence[0].path) ? [a.evidence[0].path] : [];
  };
  if (hasDeclared && d9 && isText(d9.path)) {
    result.accounts.forEach((a, i) => { const ps = pathsOf(a); if (ps.length > 0 && !ps.includes(d9.path)) errors.push(`$.accounts[${i}]: ID ${a.id} の行 ${ps[0]} は、宣言したファイル ${d9.path} の外の行。outsideDeclared に移してください。`); });
    if (Array.isArray(outside)) outside.forEach((a, i) => { if (pathsOf(a).includes(d9.path)) errors.push(`$.outsideDeclared[${i}]: ID ${a.id} の行は、宣言したファイル ${d9.path} の行。accounts に移してください。`); });
  }
  if (result.includeIds !== undefined && result.includeIds !== null) {
    if (!isList(result.includeIds)) errors.push('$.includeIds: 文字列の配列でない。ユーザーが足すと決めた ID がなければ [] にしてください。');
    else {
      // 足す ID は、宣言したファイルの外の行か、DB の利用者の行(step 3-9 が書いたとき)にある ID とする
      let dbIds = [];
      try { dbIds = (JSON.parse(fs.readFileSync(path.join(resultDir || '.', 'DB の利用者の行.json'), 'utf8')).rows || []).map((r) => String(r.id)); } catch { dbIds = []; }
      const known = new Set([...(Array.isArray(outside) ? outside.map((a) => a && String(a.id)) : []), ...dbIds]);
      for (const id of result.includeIds) if (!known.has(id)) errors.push(`$.includeIds: ID ${id} は、宣言したファイルの外の行にも DB の利用者の行にもない。step 4-1 の「宣言したファイルの外にある ID の一覧」の ID を入れてください。`);
    }
  }
  const checkAccount = (a, at) => {
    if (!a || typeof a !== 'object') { errors.push(`${at}: オブジェクトでない。形を直してください。`); return; }
    for (const k of Object.keys(a)) if (!ACCOUNT_KEYS.includes(k)) errors.push(`${at}.${k}: 形にない欄。消してください。`);
    if (!isText(a.id)) errors.push(`${at}.id: 空か文字列でない。ログインのユーザー名を入れてください。`);
    if (!(a.permission === null || isText(a.permission) || isList(a.permission))) errors.push(`${at}.permission: 形が違う。権限の名前の文字列か、その配列か、値がないときは null を入れてください。`);
    if (!(a.belong === null || isText(a.belong) || isList(a.belong))) errors.push(`${at}.belong: 形が違う。所属の名前の文字列か、その配列か、null を入れてください。`);
    if (listOf(a.permission).length === 0 && listOf(a.belong).length === 0) errors.push(`${at}: ID ${a.id} は、権限も所属も持たない。権限か所属の欄を、根拠の行から写してください。`);
    if (!Array.isArray(a.assignments) || !a.assignments.every(isText)) errors.push(`${at}.assignments: 文字列の配列でない。割り当てがなければ [] を入れてください。`);
    if (!(a.status === null || typeof a.status === 'string')) errors.push(`${at}.status: 文字列か null でない。状態の欄の値を写してください。`);
    // 区分と区分の欄の名前は、どちらも持つか、どちらも持たない(ROLE に足した欄を根拠に書くため)
    const hasTitle = a.title !== undefined && a.title !== null;
    const hasTitleField = a.titleField !== undefined && a.titleField !== null;
    if (hasTitle && !isText(a.title)) errors.push(`${at}.title: 文字列か null でない。区分の欄の値を写すか、区分の欄がないときは null を入れてください。`);
    if (hasTitleField && !isText(a.titleField)) errors.push(`${at}.titleField: 文字列か null でない。区分の欄の見出しか列の名前を写してください。`);
    if (hasTitle !== hasTitleField) errors.push(`${at}: ID ${a.id} は、title と titleField の片方だけを持つ。区分の値と、その欄の見出しか列の名前の両方を入れるか、両方を null にしてください。`);
    if (!ACTIVE.includes(a.active)) errors.push(`${at}.active: 「${a.active}」は選択肢(${ACTIVE.join('、')})にない。選択肢の 1 つを入れてください。`);
    if (a.exclude !== undefined && !EXCLUDE.includes(a.exclude)) errors.push(`${at}.exclude: 「${a.exclude}」は選択肢(${EXCLUDE.join('、')})にない。選択肢の 1 つを入れてください。`);
    // ID、権限、所属が伏せた字を持つ件は、パスワードと同じ字の並びで値が欠けているので「決まらない」として止める
    for (const [k, v] of [['id', a.id], ...listOf(a.permission).map((x) => ['permission', x]), ...listOf(a.belong).map((x) => ['belong', x]), ['title', a.title]]) {
      if (isText(v) && v.includes(MASK)) errors.push(`${at}.${k}: ${where(a)} の件は、${k} が ${MASK} を持ち、値が「決まらない」。read-masked.mjs が伏せた行を、アプリのリポジトリのファイルで確かめてください。`);
      else if (k !== 'id' && isText(v) && SYMBOL_ONLY.test(v.trim())) errors.push(`${at}.${k}: 値「${v}」は記号だけで、表の中で値がないことを表す書き方に見える。値がないときは、permission と belong を null にしてください。`);
    }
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
      if (badPath(rel)) {
        errors.push(`${ea}.path: ${rel} は、アプリのリポジトリからの相対パスでないか、読まないファイルを指す。read-masked.mjs で読んだファイルの相対パスを入れてください。`);
        return;
      }
      // 引用は、ID、権限、所属の欄の字だけを引き、パスワードの欄と伏せた字を持たない(HTML の根拠の列に、パスワードの位置を残さないため)
      if (e.quote.includes(MASK)) errors.push(`${ea}.quote: 引用が ${MASK} を持つ。パスワードの欄を除き、ID、権限、所属の欄の字だけを引いてください。1 つの行の離れた欄は、同じ行の根拠を欄ごとに分けて書いてください。`);
      const lines = maskedLinesOf(rel);
      if (!lines) { errors.push(`${ea}.path: ${rel} を読めない。アプリのリポジトリからの相対パスを確かめてください。`); return; }
      if (e.line > lines.length) { errors.push(`${ea}.line: ${rel} は ${lines.length} 行で、${e.line} 行目がない。行の番号を直してください。`); return; }
      if (!new RegExp(escape(e.quote)).test(lines[e.line - 1])) errors.push(`${ea}.quote: ${rel} の ${e.line} 行目の伏せたあとの字に、引用がない。read-masked.mjs の出力の行の字をそのまま写してください。`);
      evLines.push(lines[e.line - 1]);
    });
    // 写した値は、根拠の行のどれかの伏せたあとの字にあるものだけを許す(根拠と食い違う値を書いた結果を通さないため)
    if (evLines.length === a.evidence.length) {
      const copied = [['id', a.id], ...listOf(a.permission).map((v) => ['permission', v]), ...listOf(a.belong).map((v) => ['belong', v]), ...listOf(a.assignments).map((v) => ['assignments', v]), ['status', a.status], ['title', a.title], ['titleField', a.titleField]];
      for (const [k, v] of copied) {
        if (!isText(v) || v.includes(MASK)) continue;
        if (!evLines.some((l) => l.includes(v))) errors.push(`${at}.${k}: 値「${v}」が、根拠の行のどれにもない。値を根拠の行の字から写すか、値を持つ行(所属を引いた表の行など)を evidence に足してください。`);
      }
    }
  };
  result.accounts.forEach((a, i) => checkAccount(a, `$.accounts[${i}]`));
  if (Array.isArray(outside)) outside.forEach((a, i) => checkAccount(a, `$.outsideDeclared[${i}]`));
  // 同じ ID を同じアカウントの行から 2 件書いた件を探す(同じファイルの別の行の同じ ID は、行ごとに書き、merge-accounts.mjs がまとめる)
  // 区分の欄を決めた文の行や見出しの行のように、ID の値を持たない行は、アカウントの行に数えないので、重なりにも数えない
  // ID と同じ字を持つ権限の表の行のように、同じ ID の件が共有するアカウントの行もあるので、同じ ID のほかの件が引かないアカウントの行を 1 つも持たない件を、重なりとする(件の並びによらずに決まる)
  const citing = new Map();
  result.accounts.forEach((a, i) => { for (const e of accountLines(a)) { const k = `${a.id}\u0000${evKey(e)}`; citing.set(k, [...(citing.get(k) || []), i]); } });
  result.accounts.forEach((a, i) => {
    const own = accountLines(a);
    if (own.length === 0 || own.some((e) => citing.get(`${a.id}\u0000${evKey(e)}`).length === 1)) return;
    const hit = own[0];
    const others = citing.get(`${a.id}\u0000${evKey(hit)}`).filter((j) => j !== i).map((j) => `$.accounts[${j}]`).join('、');
    errors.push(`$.accounts[${i}]: ID ${a.id} を ${hit.path}:${hit.line} から ${others} と重ねて書いている(この件だけが引くアカウントの行がない)。1 件にまとめてください。`);
  });
  // 読むファイル(step 3-2 の読むファイルの一覧)のすべてが、accounts か outsideDeclared の件のアカウントの行のファイルか、アカウントの行を持たないファイルの一覧(noAccountFiles)に出るか
  // (宣言したファイルの外の行を書かずに省いた結果を通さないため。所属や権限を引いた行だけを根拠に持つファイルは、出たことにしない。読むファイルの一覧のファイルがないときは、一覧との比べを省く)
  // noAccountFiles の 1 件は、パスの文字列か、{ path, idLines }(idLines は、件の ID の値を持つが、アカウントの行でないと決めた行の番号の配列)とする
  const rawNoAccount = result.noAccountFiles === undefined || result.noAccountFiles === null ? [] : result.noAccountFiles;
  const entryOk = (x) => isText(x) || (x && typeof x === 'object' && !Array.isArray(x) && isText(x.path) && Object.keys(x).every((k) => k === 'path' || k === 'idLines') && (x.idLines === undefined || (Array.isArray(x.idLines) && x.idLines.every((n) => Number.isInteger(n) && n >= 1))));
  const noAccountEntries = Array.isArray(rawNoAccount) && rawNoAccount.every(entryOk) ? rawNoAccount.map((x) => (isText(x) ? { path: x, idLines: [] } : { path: x.path, idLines: x.idLines || [] })) : null;
  const noAccount = noAccountEntries ? noAccountEntries.map((x) => x.path) : [];
  if (!noAccountEntries) errors.push('$.noAccountFiles: 1 件ずつが、パスの文字列か、path(パス)と idLines(1 以上の整数の配列)だけを持つオブジェクトの配列でない。アカウントの行を持たないファイルがなければ [] にしてください。');
  else {
    const rows = [...result.accounts, ...outsideRows];
    const ownPaths = new Set(rows.flatMap((a) => accountLines(a).map((e) => e.path)));
    // noAccountFiles のファイルの伏せたあとの中身が、accounts か outsideDeclared の件の ID の値を持つ行を持つときは、どの件もアカウントの行として引かない行のうち、idLines に挙げた行のほかを出して止める
    // (アカウントの行を書かずに、そのファイルを noAccountFiles に入れて、外の行を省いた結果を通さないため。手順書の ID の言及のように、アカウントの行でない行は、実行者が idLines に行の番号で挙げる。
    //  件がアカウントの行として引く行は、結果に書かれているので止めない(idLines の行をアカウントの行に直したあとも、同じファイルのほかの idLines の行を残して表示するため)。
    //  ID の前後が英数字と _ . @ - のときは、ほかの語の一部なので当てない。ただし、ID のすぐ後ろの . は、そのあとに英数字と _ @ - が続かないとき(文の終わり)は当てる)
    const ids = [...new Set(rows.filter((a) => a && isText(a.id)).map((a) => a.id))];
    const citedLines = new Set(rows.flatMap((a) => accountLines(a).map((e) => `${e.path}:${e.line}`)));
    const idPattern = (id) => new RegExp(`(?<![A-Za-z0-9_.@-])${escape(id)}(?![A-Za-z0-9_@-]|\\.[A-Za-z0-9_@-])`);
    const patterns = ids.map((id) => [id, idPattern(id)]);
    for (const { path: f, idLines } of noAccountEntries) {
      if (badPath(f)) { errors.push(`$.noAccountFiles: ${f} は、アプリのリポジトリからの相対パスでないか、読まないファイルを指す。読むファイルの相対パスを入れてください。`); continue; }
      const lines = maskedLinesOf(f);
      if (!lines) continue;
      const hitLines = new Set();
      const hits = [];
      lines.forEach((l, n) => { const hit = patterns.find(([, re]) => re.test(l)); if (hit) { hitLines.add(n + 1); if (!idLines.includes(n + 1) && !citedLines.has(`${f}:${n + 1}`)) hits.push(`${f}:${n + 1}(ID ${hit[0]})`); } });
      if (hits.length > 0) errors.push(`$.noAccountFiles: ${f} は、どの件もアカウントの行として引かない、件の ID の値を持つ行を持つ(${hits.slice(0, 5).join('、')}${hits.length > 5 ? `、ほか ${hits.length - 5} 行` : ''})。その行がアカウントの行なら accounts か outsideDeclared に書いてください。アカウントの行でない(手順書の ID の言及などの)行なら、その行の番号を、このファイルの idLines に入れてください。`);
      for (const n of idLines) if (!hitLines.has(n)) errors.push(`$.noAccountFiles: ${f} の idLines の ${n} 行目は、件の ID の値を持たない。件の ID の値を持つ行の番号だけを入れてください。`);
    }
    let readFiles = null;
    try { readFiles = resultDir ? JSON.parse(fs.readFileSync(path.join(resultDir, LIST_FILE), 'utf8')).files : null; } catch { readFiles = null; }
    if (Array.isArray(readFiles)) {
      const listed = new Set([...noAccount, ...ownPaths]);
      for (const f of noAccount) if (!readFiles.includes(f)) errors.push(`$.noAccountFiles: ${f} は、読むファイルの一覧(${LIST_FILE} の files)にない。読むファイルの相対パスだけを入れてください。`);
      for (const f of readFiles) if (!listed.has(f)) errors.push(`$.noAccountFiles: 読むファイル ${f} が、accounts と outsideDeclared の件のアカウントの行(ID の値を持つ根拠の行)にも、noAccountFiles にもない。そのファイルのアカウントの行を accounts か outsideDeclared に書くか、伏せて読んだ中身にアカウントの行がないときだけ noAccountFiles に入れてください。`);
    }
  }
  const hasDb = result.db !== undefined && result.db !== null;
  const notRead = result.dbNotRead !== undefined && result.dbNotRead !== null;
  if (notRead && !Object.hasOwn(DB_NOT_READ, result.dbNotRead)) errors.push(`$.dbNotRead: 「${result.dbNotRead}」は選択肢(${Object.keys(DB_NOT_READ).join('、')})にない。選択肢の 1 つか null を入れてください。`);
  if (notRead && hasDb) errors.push('$.dbNotRead: db の対応を持つのに、DB を読まなかった理由を持つ。どちらか 1 つにしてください。');
  if (!hasDb && result.accounts.length === 0) errors.push(`$.accounts: アカウントが 0 件で、DB の対応(db)もない${notRead ? `(DB を読まなかった理由: ${result.dbNotRead})` : ''}。アカウントの行を持つファイルを読んだかを確かめてください。`);
  if (hasDb) {
    const d = result.db;
    if (typeof d !== 'object') errors.push('$.db: オブジェクトか null でない。形を直してください。');
    else {
      if (!isText(d.table) || !IDENT.test(d.table)) errors.push('$.db.table: 表の名前が英数字と _ の名前でない。DB の利用者の表の名前を入れてください。');
      const choice = tables.find((t) => t.table === d.table);
      if (isText(d.table) && IDENT.test(d.table) && !choice) errors.push(`$.db.table: 表 ${d.table} は、表と列の一覧(${tables.map((t) => t.table).join('、') || 'なし'})にない。一覧の表の名前を入れてください。`);
      for (const k of Object.keys(d)) if (!DB_KEYS.includes(k)) errors.push(`$.db.${k}: 形にない欄。消してください。`);
      const c = d.columns || {};
      const pt = d.permissionTable;
      const hasPt = pt !== undefined && pt !== null;
      for (const k of Object.keys(c)) if (!COLUMN_KEYS.includes(k)) errors.push(`$.db.columns.${k}: 形にない列の対応。消してください。`);
      // 権限は、利用者の表の列(columns.permission)か、ID でつながる別の表(permissionTable)のどちらか 1 つから読む
      if (hasPt && isText(c.permission)) errors.push('$.db: columns.permission と permissionTable の両方を持つ。権限が利用者の表にあるときは permissionTable を null に、別の表にあるときは columns.permission を null にしてください。');
      if (!hasPt && !isText(c.permission)) errors.push('$.db.columns.permission: 列の名前がない。DB の利用者の表の権限の列の名前を入れるか、権限が ID でつながる別の表にあるときは permissionTable を入れてください。');
      if (hasPt) {
        if (typeof pt !== 'object' || Array.isArray(pt)) errors.push('$.db.permissionTable: オブジェクトか null でない。形を直してください。');
        else {
          for (const k of Object.keys(pt)) if (!PERMISSION_TABLE_KEYS.includes(k)) errors.push(`$.db.permissionTable.${k}: 形にない欄。消してください。`);
          const ptChoice = tables.find((t) => t.table === pt.table);
          if (!isText(pt.table) || !IDENT.test(pt.table)) errors.push('$.db.permissionTable.table: 表の名前が英数字と _ の名前でない。権限の表の名前を入れてください。');
          else if (pt.table === d.table) errors.push('$.db.permissionTable.table: 利用者の表と同じ表。権限が利用者の表にあるときは、columns.permission に権限の列を入れ、permissionTable を null にしてください。');
          else if (!ptChoice) errors.push(`$.db.permissionTable.table: 表 ${pt.table} は、表と列の一覧(${tables.map((t) => t.table).join('、') || 'なし'})にない。一覧の表の名前を入れてください。`);
          for (const k of PERMISSION_TABLE_KEYS.slice(1)) {
            const v = pt[k];
            // userIdColumn は利用者の表の列、ほかは権限の表の列
            const [owner, name] = k === 'userIdColumn' ? [choice, d.table] : [ptChoice, pt.table];
            if (!isText(v) || !IDENT.test(v)) errors.push(`$.db.permissionTable.${k}: 列の名前がないか、英数字と _ の名前でない。列の名前を入れてください。`);
            else if (SECRET_NAME.test(v)) errors.push(`$.db.permissionTable.${k}: 列 ${v} はパスワードか秘密の値の列の名前に見える。パスワードの列を選ばずに、別の列を入れてください。`);
            else if (owner && !owner.columns.includes(v)) errors.push(`$.db.permissionTable.${k}: 列 ${v} は、表 ${name} の列の一覧(${owner.columns.join('、')})にない。一覧の列の名前を入れてください。`);
          }
        }
      }
      for (const k of COLUMN_KEYS) {
        const v = c[k];
        if (k === 'id' && !isText(v)) errors.push(`$.db.columns.${k}: 列の名前がない。DB の利用者の表の列の名前を入れてください。`);
        if (v !== null && v !== undefined && (!isText(v) || !IDENT.test(v))) errors.push(`$.db.columns.${k}: 列の名前が英数字と _ の名前でない。列の名前を直してください。`);
        if (choice && isText(v) && IDENT.test(v) && !choice.columns.includes(v)) errors.push(`$.db.columns.${k}: 列 ${v} は、表 ${d.table} の列の一覧(${choice.columns.join('、')})にない。一覧の列の名前を入れてください。`);
        if (isText(v) && SECRET_NAME.test(v)) errors.push(`$.db.columns.${k}: 列 ${v} はパスワードか秘密の値の列の名前に見える。パスワードの列を選ばずに、別の列を入れてください。`);
      }
      const used = Object.entries(c).filter(([, v]) => isText(v));
      for (const [k, v] of used) {
        const first = used.find(([, w]) => w === v);
        if (first[0] !== k) errors.push(`$.db.columns.${k}: 列 ${v} を $.db.columns.${first[0]} と重ねて使っている。欄ごとに別の列を入れるか、null にしてください。`);
      }
      if (d.notChecked !== undefined && d.notChecked !== null) {
        if (!isList(d.notChecked)) errors.push('$.db.notChecked: 文字列の配列でない。扱えない削除のフラグか有効期間の列がなければ [] にしてください。');
        else for (const v of d.notChecked) {
          if (choice && !choice.columns.includes(v)) errors.push(`$.db.notChecked: 列 ${v} は、表 ${d.table} の列の一覧(${choice.columns.join('、')})にない。一覧の列の名前を入れてください。`);
          if (Object.values(c).includes(v)) errors.push(`$.db.notChecked: 列 ${v} は、columns の対応に入れた列。扱えない列だけを入れてください。`);
        }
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
    console.error('理由: 引数が、node scripts/check-collected-accounts.mjs "<集めたアカウントの結果の JSON のパス>" "<アプリのリポジトリのパス>" の形でない。');
    console.error('ユーザーが次にすること: 2 つのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  let result;
  try { result = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    console.error(`理由: ${file} を JSON として読めない(${e.message})。`);
    console.error('ユーザーが次にすること: リファレンスの「集めたアカウントの結果の形」の章の形の JSON で書き直してから、もう一度実行する。');
    process.exit(2);
  }
  // 閉じた選択肢は、SQL のファイルの表と列の一覧に、step 3-7 のカタログの一覧を足したもの
  const errors = checkCollected(result, repo, tablesWithCatalog(repo, path.dirname(path.resolve(file))), path.dirname(path.resolve(file)));
  for (const m of errors) console.error(m);
  if (errors.length > 0) {
    console.error(`理由: 集めたアカウントの結果が確かめに合わない(直す箇所は上の ${errors.length} 行)。`);
    console.error('ユーザーが次にすること: 直す箇所が指すアプリのリポジトリのファイルか、直す点を見直してから、もう一度依頼する。');
    // 「決まらない」の行と件(undecided、active の「決まらない」、伏せた字を持つ値)は、実行者が直さずに中止するので、流し直してよいかを最後の行に出す
    const undecided = errors.some((m) => m.includes('が「決まらない」'));
    console.error(`流し直し: ${undecided ? 'できない(「決まらない」の行か件がある)' : 'できる'}`);
  }
  const count = (v) => (Array.isArray(result.accounts) ? result.accounts.filter((a) => a && a.active === v).length : 0);
  if (errors.length === 0) console.log(`集めたアカウントの結果: ${result.accounts.length} 件(有効 ${count('有効')} 件、無効 ${count('無効')} 件)、確かめに合う${result.dbNotRead ? `。DB を読まなかった理由: ${result.dbNotRead}` : ''}`);
  process.exit(errors.length > 0 ? 1 : 0);
}
