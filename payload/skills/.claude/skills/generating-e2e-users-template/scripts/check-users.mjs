#!/usr/bin/env node
// 目的: 実行者が決めた利用者の結果(ID、呼び名、根拠の行、パスワードを見る行)が、根拠の行の伏せたあとの字にあるか(Markdown の表の行なら、ID がセルの字と完全に同じか、呼び名が呼び名の欄の見出し(roleColumn)の位置のセルの字と同じか)、呼び名が件ごとに違うか、宣言したファイルの外の行を書いていないか、根拠のパスが読むファイルの一覧にあるか、パスワードを見る行が <パスワードの字> を持つかを確かめ、users.env の名前を ID から作り(同じ名前の 2 つ目から _2)、利用者の一覧を書く。--show のときは、step 4-1 で見せる表示を標準出力に出す。
// 引数: "<利用者の結果の JSON のパス>" "<アプリのリポジトリのパス>" "<一時フォルダのパス>" か、--show "<一時フォルダのパス>"
// 読むもの: <利用者の結果の JSON のパス>、根拠のパスが指す <アプリのリポジトリのパス> の下のファイル(伏せたあとの字だけを比べ、中身は出さない)。--show のときは、<一時フォルダのパス>/書く先.json と <一時フォルダのパス>/利用者の一覧.json
// 書くもの: <一時フォルダのパス>/利用者の一覧.json。合わないときは、合わない箇所を標準エラーに 1 行ずつ出し、最後の行に「流し直し: できる」か「流し直し: できない(…)」を出す。--show のときは、書かずに標準出力に表示を出す
// 終了コード: 0 は確かめに合う(--show は表示を出した)。1 は合わない箇所がある。2 は呼び出しの誤りか、JSON を読めない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { maskLines, MASK } from './read-masked.mjs';
import { TARGET_FILE } from './inspect-target.mjs';
import { LIST_FILE as READ_LIST_FILE } from './list-account-files.mjs';

export const LIST_FILE = '利用者の一覧.json';
const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i;
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isLineRef = (e) => e && isText(e.path) && Number.isInteger(e.line) && e.line >= 1;
// 根拠のパスが、アプリのリポジトリからの相対パスで、読まないファイル(secrets の中と .env)を指さないか
const badPath = (rel) => path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..') || rel.split(/[\\/]/).includes('secrets') || path.basename(rel).startsWith('.env');
// Markdown の表の行のセルの字(前後の空白を除く)
const cellsOf = (line) => (line.trim().startsWith('|') ? line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()) : null);

// users.env の <名前> は、ID を英大文字にし、英数字でない字を _ にしたもの。重なるときは 2 つ目から末尾に _2、_3 を加える
export function namesOf(ids) {
  const used = new Map();
  return ids.map((id) => {
    const base = String(id).toUpperCase().replace(/[^A-Z0-9]/g, '_');
    const n = (used.get(base) || 0) + 1;
    used.set(base, n);
    return n === 1 ? base : `${base}_${n}`;
  });
}

// ID が、ほかの語の一部でなく、その字のまま行にあるか(前後が英数字と _ . @ - でない)
const idIn = (line, id) => new RegExp(`(?<![A-Za-z0-9_.@-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_@-]|\\.[A-Za-z0-9_@-])`).test(line);
// 見出しのセルの字を、太字の印と ` を外して比べるため
const bare = (t) => String(t).replace(/[*`]/g, '').trim();

// readFiles は、step 3-3 の読むファイルの一覧(根拠のパスが、読んだファイルを指すかを確かめるため)。null のときは確かめない
export function checkUsers(result, repo, readFiles = null) {
  const errors = [];
  let undecided = false;
  const cache = new Map();
  const linesOf = (rel) => {
    if (!cache.has(rel)) {
      let lines = null;
      try { lines = maskLines(fs.readFileSync(path.resolve(repo, rel), 'utf8'), { code: CODE.test(rel) }).lines; } catch { lines = null; }
      cache.set(rel, lines);
    }
    return cache.get(rel);
  };
  // 根拠の行が、そのファイルの伏せたあとの行にあり、引用を持つかを確かめ、その行の字を返す
  const lineAt = (e, at) => {
    if (!isLineRef(e)) { errors.push(`${at}: path と line(1 以上の整数)がない。根拠の行のパスと行の番号を入れてください。`); return null; }
    if (badPath(e.path)) { errors.push(`${at}.path: ${e.path} は、アプリのリポジトリからの相対パスでないか、読まないファイルを指す。read-masked.mjs で読んだファイルの相対パスを入れてください。`); return null; }
    if (readFiles && !readFiles.includes(e.path)) { errors.push(`${at}.path: ${e.path} は、読むファイルの一覧(step 3-3)にない。read-masked.mjs で読んだファイルの相対パスを入れてください。`); return null; }
    const lines = linesOf(e.path);
    if (!lines) { errors.push(`${at}.path: ${e.path} を読めない。アプリのリポジトリからの相対パスを確かめてください。`); return null; }
    if (e.line > lines.length) { errors.push(`${at}.line: ${e.path} は ${lines.length} 行で、${e.line} 行目がない。行の番号を直してください。`); return null; }
    const line = lines[e.line - 1];
    if (e.quote !== undefined && (!isText(e.quote) || !line.includes(e.quote))) errors.push(`${at}.quote: ${e.path} の ${e.line} 行目の伏せたあとの字に、引用がない。read-masked.mjs の出力の行の字をそのまま写してください。`);
    return line;
  };
  if (!result || typeof result !== 'object' || !Array.isArray(result.users)) return { errors: ['$.users: 配列でない。references/利用者の決め方.md の章「利用者の結果の形」の形で書き直してください。'], undecided: false };
  for (const [i, u] of (Array.isArray(result.undecided) ? result.undecided : []).entries()) {
    undecided = true;
    errors.push(`$.undecided[${i}]: ${u && u.path}:${u && u.line} の行は、${u && u.question}が「決まらない」。この行を、アプリのリポジトリのファイルで確かめてください。`);
  }
  const declared = result.declared === undefined || result.declared === null ? null : result.declared;
  if (declared) lineAt(declared, '$.declared');
  if (result.users.length === 0) errors.push('$.users: 利用者が 0 人。アカウントの行を持つファイルを読んだかを確かめてください。');
  const roles = new Map();
  result.users.forEach((u, i) => {
    const at = `$.users[${i}]`;
    if (!u || typeof u !== 'object') { errors.push(`${at}: オブジェクトでない。形を直してください。`); return; }
    if (!isText(u.id)) errors.push(`${at}.id: 空か文字列でない。ログインの ID を入れてください。`);
    if (!isText(u.role)) errors.push(`${at}.role: 空か文字列でない。呼び名を入れてください。`);
    for (const k of ['id', 'role']) if (isText(u[k]) && u[k].includes(MASK)) { undecided = true; errors.push(`${at}.${k}: ${MASK} を持ち、値が「決まらない」。read-masked.mjs が伏せた行を、アプリのリポジトリのファイルで確かめてください。`); }
    const line = lineAt(u.evidence, `${at}.evidence`);
    const cells = line !== null ? cellsOf(line) : null;
    // ID は、Markdown の表の行ならセルの字と完全に同じもの、ほかの行なら、ほかの語の一部でない字とする
    if (line !== null && isText(u.id) && (cells ? !cells.includes(u.id) : !idIn(line, u.id))) errors.push(`${at}.id: ID「${u.id}」が、根拠の行 ${u.evidence.path}:${u.evidence.line} の${cells ? 'セルの字と完全に同じでない' : '伏せたあとの字に、ほかの語の一部でない形でない'}。根拠の行の字から写してください。`);
    // 呼び名は、Markdown の表の行なら、呼び名の欄の見出し(roleColumn)と同じ位置のセルの字と同じもの、ほかの行なら、根拠の行の字にあるものとする
    if (line !== null && isText(u.role)) {
      if (cells) {
        const rc = u.roleColumn;
        const head = rc && Number.isInteger(rc.line) && isText(rc.name) ? lineAt({ path: u.evidence.path, line: rc.line }, `${at}.roleColumn`) : null;
        const headCells = head !== null ? cellsOf(head) : null;
        const k = headCells ? headCells.findIndex((c) => bare(c) === rc.name) : -1;
        if (!rc) errors.push(`${at}.roleColumn: Markdown の表の行なのに、呼び名の欄の見出し(line と name)がない。見出しの行の番号と、呼び名の欄の見出しの字を入れてください。`);
        else if (k < 0) errors.push(`${at}.roleColumn: ${u.evidence.path}:${rc.line} の行に、見出し「${rc.name}」のセルがない。呼び名の欄の見出しの行と字を直してください。`);
        else if (cells[k] !== u.role) errors.push(`${at}.role: 呼び名「${u.role}」が、根拠の行 ${u.evidence.path}:${u.evidence.line} の、見出し「${rc.name}」の位置のセルの字「${cells[k] ?? ''}」と同じでない。その欄の字をそのまま写してください。`);
      } else if (!line.includes(u.role)) errors.push(`${at}.role: 呼び名「${u.role}」が、根拠の行 ${u.evidence.path}:${u.evidence.line} の伏せたあとの字にない。呼び名の欄の字をそのまま写してください。`);
    }
    if (declared && isLineRef(u.evidence) && isText(declared.path) && u.evidence.path !== declared.path) errors.push(`${at}: 根拠の行 ${u.evidence.path}:${u.evidence.line} は、宣言したファイル ${declared.path} の外の行。outside に移してください。`);
    // パスワードを見る行は、伏せたあとの字が <パスワードの字> を持つ行とする(パスワードのない行を、使う人に見せないため)
    if (u.password !== null && u.password !== undefined) {
      const pw = lineAt(u.password, `${at}.password`);
      if (pw !== null && !pw.includes(MASK)) errors.push(`${at}.password: ${u.password.path}:${u.password.line} の伏せたあとの字は ${MASK} を持たない。パスワードの欄の値がある行を入れるか、リポジトリにないときは null にしてください。`);
    }
    if (isText(u.role)) roles.set(u.role, [...(roles.get(u.role) || []), i]);
  });
  for (const [role, idx] of roles) if (idx.length > 1) errors.push(`$.users: 呼び名「${role}」を、${idx.map((i) => `$.users[${i}]`).join('、')} が持つ。呼び名が件ごとに違う欄を、references/利用者の決め方.md の問い 3 で選び直してください。`);
  (Array.isArray(result.outside) ? result.outside : []).forEach((o, i) => {
    const at = `$.outside[${i}]`;
    lineAt(o && o.evidence, `${at}.evidence`);
    if (!declared) errors.push(`${at}: 宣言したファイル(declared)がないのに、宣言したファイルの外の行を持つ。宣言がないときは、すべての利用者を users に書いてください。`);
    else if (o && isLineRef(o.evidence) && o.evidence.path === declared.path) errors.push(`${at}: 根拠の行は、宣言したファイル ${declared.path} の行。users に移してください。`);
  });
  return { errors, undecided };
}

export function listOf(result) {
  const names = namesOf(result.users.map((u) => u.id));
  return {
    declared: result.declared || null,
    users: result.users.map((u, i) => ({ name: names[i], id: u.id, role: u.role, evidence: u.evidence, password: u.password || null })),
    outside: (result.outside || []).map((o) => ({ id: o.id, evidence: o.evidence })),
  };
}

// step 4-1 で質問の前に見せる表示。書く先の調べと、書く利用者の一覧
export function displayOf(target, list) {
  const lines = [
    `書く先: ${target.usersEnv}`,
    `- e2e のフォルダ: ${target.e2eExists ? 'ある' : 'ない(作る)'}`,
    `- users.env: ${target.usersEnvExists ? 'ある(開かず、書かない。追加する行をチャットに出す)' : 'ない(書く)'}`,
    `- git: ${target.inGit ? 'リポジトリの中' : 'リポジトリの外(git の除外の行を追加しない)'}`,
    ...(target.inGit ? [`- git の除外の e2e/secrets/: ${target.ignored ? 'ある' : 'ない(追加する)'}`] : []),
  ];
  if (list.declared) lines.push(`宣言したファイル: ${list.declared.path}:${list.declared.line}${isText(list.declared.quote) && !list.declared.quote.includes(MASK) ? `「${list.declared.quote}」` : ''}`);
  // 利用者 1 人を 1 行の表にする。根拠のファイルとパスワードのファイルが 1 つのときは、パスを表の上に 1 回だけ出し、表には行の番号だけを書く
  const evFiles = [...new Set(list.users.map((u) => u.evidence.path))];
  const pwFiles = [...new Set(list.users.filter((u) => u.password).map((u) => u.password.path))];
  const at = (e, files) => (files.length === 1 ? String(e.line) : `${e.path}:${e.line}`);
  lines.push('', `書く利用者: ${list.users.length} 人`);
  if (evFiles.length === 1) lines.push(`根拠のファイル: ${evFiles[0]}`);
  if (pwFiles.length === 1) lines.push(`パスワードのファイル: ${pwFiles[0]}`);
  lines.push('', '| 名前 | ID | 呼び名 | 根拠の行 | パスワードを見る行 |', '|---|---|---|---|---|');
  for (const u of list.users) lines.push(`| ${u.name} | ${u.id} | ${u.role} | ${at(u.evidence, evFiles)} | ${u.password ? at(u.password, pwFiles) : 'リポジトリにない'} |`);
  if (list.outside.length > 0) {
    lines.push('', '**宣言したファイルの外の行(書かない)**');
    for (const o of list.outside) lines.push(`- ${o.id}: ${o.evidence.path}:${o.evidence.line}`);
  }
  return lines.join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const fail = () => {
    console.error('理由: 引数が、node scripts/check-users.mjs "<利用者の結果の JSON のパス>" "<アプリのリポジトリのパス>" "<一時フォルダのパス>" か、--show "<一時フォルダのパス>" の形でない。');
    console.error('ユーザーが次にすること: 引数を直して、もう一度実行する。');
    process.exit(2);
  };
  const readJson = (f) => {
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {
      console.error(`理由: ${f} を JSON として読めない(${e.message})。`);
      console.error('ユーザーが次にすること: 前の step がこのファイルを書いたかを確かめてから、もう一度実行する。');
      process.exit(2);
    }
  };
  if (args[0] === '--show') {
    if (args.length !== 2) fail();
    process.stdout.write(displayOf(readJson(path.join(args[1], TARGET_FILE)), readJson(path.join(args[1], LIST_FILE))));
    process.exit(0);
  }
  const [file, repo, tmp, ...extra] = args;
  if (!file || !repo || !tmp || extra.length > 0) fail();
  const result = readJson(file);
  // 根拠のパスを、step 3-3 で一時フォルダに書いた読むファイルの一覧と比べる(一覧がないときは比べない)
  let readFiles = null;
  try { readFiles = JSON.parse(fs.readFileSync(path.join(tmp, READ_LIST_FILE), 'utf8')).files; } catch { readFiles = null; }
  const { errors, undecided } = checkUsers(result, repo, Array.isArray(readFiles) ? readFiles : null);
  if (errors.length > 0) {
    for (const m of errors) console.error(m);
    console.error(`理由: 利用者の結果が確かめに合わない(直す箇所は上の ${errors.length} 行)。`);
    console.error('ユーザーが次にすること: 直す箇所が指すアプリのリポジトリのファイルを見直してから、もう一度依頼する。');
    console.error(`流し直し: ${undecided ? 'できない(「決まらない」の行か値がある)' : 'できる'}`);
    process.exit(1);
  }
  const list = listOf(result);
  fs.writeFileSync(path.join(tmp, LIST_FILE), JSON.stringify(list, null, 2) + '\n');
  console.log(`利用者の結果: ${list.users.length} 人、確かめに合う`);
}
