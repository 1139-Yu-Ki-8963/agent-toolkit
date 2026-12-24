#!/usr/bin/env node
// 目的: 形と引用の行の確かめ(check-shape.mjs と check-links.mjs)に合った利用者の結果が、引用を伏せたあとの字に持つか、Markdown の表の行なら、ID がセルの字と完全に同じか、呼び名が呼び名の欄の見出し(roleColumns)の位置のセルの字と同じか、呼び名が件ごとに違うか、宣言したファイルの外の行を書いていないか、根拠のパスが読むファイルの一覧にあるか、passwords が指す利用者がいるか、パスワードを見る行が <パスワードの字> を持つかを確かめ、users.env の名前を ID から作り(同じ名前の 2 つ目から _2)、利用者の一覧を書く。標準出力には、利用者の人数を出す。--show のときは、step 4-1 で見せる表示を標準出力に出す。
// 引数: "<利用者の結果の JSON のパス>" "<アプリのリポジトリのパス>" "<一時フォルダのパス>" か、--show "<一時フォルダのパス>"
// 読むもの: <利用者の結果の JSON のパス>、<一時フォルダのパス>/読むファイルの一覧.json、読むファイルの一覧.json が挙げる <アプリのリポジトリのパス> の下のファイル(伏せたあとの字だけを比べ、中身は出さない)。--show のときは、<一時フォルダのパス>/書く先.json と <一時フォルダのパス>/利用者の一覧.json と <一時フォルダのパス>/読むファイルの一覧.json。形のファイル references/読むファイルの一覧.schema.json、references/書く先.schema.json、references/利用者の一覧.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: <一時フォルダのパス>/利用者の一覧.json。合わないときは、合わない箇所と、理由と、ユーザーが次にすることを標準エラーに出す。--show のときは、書かずに標準出力に表示を出す
// 終了コード: 0 は確かめに合う(--show は表示を出した)。1 は合わない箇所があり、結果を直せる。2 は呼び出しの誤りか、JSON を読めないか、一時フォルダの JSON を書けないか、JSON が形に合わない。5 は「決まらない」の行がある(ほかに合わない箇所があるときも 5)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskLines, tablesOf, valuesOf, MASK } from './read-masked.mjs';
import { TARGET_FILE } from './inspect-target.mjs';
import { readShaped, writeShaped, stopOnShapeError } from './shape-guard.mjs';
import { LIST_FILE as READ_LIST_FILE, MAX_READ_FILES, MAX_READ_BYTES } from './list-account-files.mjs';

export const LIST_FILE = '利用者の一覧.json';
// read-masked.mjs がコードとして伏せるファイルの拡張子。根拠の行の字を、step 3-5 で読んだ字と同じ伏せ方で比べるため
const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i;
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isLineRef = (e) => e && isText(e.path) && Number.isInteger(e.line) && e.line >= 1;
// 根拠のパスが、アプリのリポジトリからの相対パスで、読まないファイル(secrets の中と .env)を指さないか。Windows の区切りの \ でも見落とさないように、/ と \ の両方で分ける
const badPath = (rel) => path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..') || rel.split(/[\\/]/).includes('secrets') || path.basename(rel).startsWith('.env');
// Markdown の表の行のセルの字(前後の空白を除く)。両端の | を先に外し、空のセルが両端に増えないようにする
const cellsOf = (line) => (line.trim().startsWith('|') ? line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()) : null);

// users.env の <名前> は、ID を英大文字にし、英数字でない字を _ にしたもの。重なるときは 2 つ目から末尾に _2、_3 を加える
export function namesOf(ids) {
  const used = new Map();
  return ids.map((id) => {
    // 環境変数の名前に使えるのは英数字と _ だけなので、ほかの字を _ に置き換える
    const base = String(id).toUpperCase().replace(/[^A-Z0-9]/g, '_');
    const n = (used.get(base) || 0) + 1;
    used.set(base, n);
    return n === 1 ? base : `${base}_${n}`;
  });
}

// ID が、ほかの語の一部でなく、その字のまま行にあるか(前後が英数字と _ . @ - でない)。ten が ten-a に当たらないようにする。ID の中の記号は、正規表現の記号として働かないように \ を付ける
const idIn = (line, id) => new RegExp(`(?<![A-Za-z0-9_.@-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_@-]|\\.[A-Za-z0-9_@-])`).test(line);
// 見出しのセルの字を、太字の印と ` を外して比べるため
const bare = (t) => String(t).replace(/[*`]/g, '').trim();
// 括弧の幅だけが違う呼び名を、同じ呼び名として数えるため、全角の括弧を半角にする
const narrow = (t) => String(t).replace(/（/g, '(').replace(/）/g, ')');
// 結果の JSON の配列の欄。欄がないと、「決まらない」の行を見落としたまま合格にするので、欄がないときも外れとする
const ARRAYS = ['declared', 'users', 'roleColumns', 'passwords', 'outside', 'undecided'];

// 読むファイルのすべてから、表の列の並び(tables)と、伏せる値(seen)を集める。read-masked.mjs は、渡したファイルの全体から集めた 2 つで伏せるので、同じ集め方をしないと、読んだ字と違う字で比べることになる
function maskContext(repo, files) {
  const texts = files.flatMap((rel) => {
    if (badPath(rel)) return [];
    try {
      const text = fs.readFileSync(path.resolve(repo, rel), 'utf8');
      return text.includes('\0') ? [] : [{ text, code: CODE.test(rel) }];
    } catch { return []; }
  });
  const tables = new Map(texts.filter((x) => !x.code).flatMap((x) => [...tablesOf(x.text)]));
  return { tables, seen: [...new Set(texts.flatMap((x) => valuesOf(x.text, { code: x.code, tables })))] };
}

// 形(check-shape.mjs)と引用の行(check-links.mjs)の確かめに合った結果を受け、2 つが見ないことを確かめる。
// readFiles は、step 3-3 の読むファイルの一覧(根拠のパスが、読んだファイルを指すかを確かめるため)。null のときは確かめない
// 返す undecided は「決まらない」の行の数、resolved は listOf に渡す利用者(外れがあるときは null)
export function checkUsers(result, repo, readFiles = null) {
  const errors = [];
  const cache = new Map();
  const context = maskContext(repo, readFiles || []);
  const linesOf = (rel) => {
    if (!cache.has(rel)) {
      let lines = null;
      // 読むファイルの一覧にないファイルは開かない。NUL を持つファイルは、read-masked.mjs が中身を出さないので、行がないものとする
      try { const text = readFiles && !readFiles.includes(rel) ? null : fs.readFileSync(path.resolve(repo, rel), 'utf8'); lines = text === null || text.includes('\0') ? null : maskLines(text, { code: CODE.test(rel), ...context }).lines; } catch { lines = null; }
      cache.set(rel, lines);
    }
    return cache.get(rel);
  };
  // 根拠の行の伏せたあとの字を返す。行を読めないときは null。field は引用の欄の名前で、引用が伏せたあとの字にあるかも確かめる
  const lineAt = (e, at, field = 'quote') => {
    if (!isLineRef(e) || !isText(e[field])) { errors.push(`${at}: path、line(1 以上の整数)、${field} のどれかがない。根拠の行のパスと行の番号と引用を入れる`); return null; }
    if (badPath(e.path)) { errors.push(`${at}/path: ${e.path} は、アプリのリポジトリからの相対パスでないか、読まないファイルを指す。直し方: read-masked.mjs で読んだファイルの相対パスにする`); return null; }
    if (readFiles && !readFiles.includes(e.path)) { errors.push(`${at}/path: ${e.path} は、読むファイルの一覧(step 3-3)にない。直し方: read-masked.mjs で読んだファイルの相対パスにする`); return null; }
    const lines = linesOf(e.path);
    if (!lines || e.line > lines.length) { errors.push(`${at}: ${e.path} の ${e.line} 行目を読めない。直し方: パスと行の番号を直す`); return null; }
    const line = lines[e.line - 1];
    if (!line.includes(e[field])) { errors.push(`${at}/${field}: ${e.path} の ${e.line} 行目の伏せたあとの字に、引用「${e[field]}」がない。直し方: read-masked.mjs の出力の行の字をそのまま写す`); return null; }
    return line;
  };
  if (!result || typeof result !== 'object') return { errors: ['/: オブジェクトでない。直し方: references/利用者の決め方.md の章「利用者の結果の形」の形で書く'], undecided: 0, resolved: null };
  const lacking = ARRAYS.filter((k) => !Array.isArray(result[k]));
  if (lacking.length > 0) return { errors: lacking.map((k) => `/${k}: 配列でない。直し方: ないときは [] を書く`), undecided: 0, resolved: null };

  result.undecided.forEach((u, i) => {
    lineAt(u, `/undecided/${i}`);
    errors.push(`/undecided/${i}: ${u.path}:${u.line} の行は、${u.question}が「決まらない」。この行を、アプリのリポジトリのファイルで確かめる`);
  });
  const declared = result.declared[0] ?? null;
  if (declared) lineAt(declared, '/declared/0');
  if (result.users.length === 0) errors.push('/users: 利用者が 0 人。直し方: アカウントの行を持つファイルの行を、問い 2 で決め直す');
  // passwords を、利用者の行の根拠(パス、行、ID)で引く。同じ利用者の件が 2 つあるときと、その利用者がいないときは外れとする
  const keyOf = (file, line, id) => JSON.stringify([file, line, id]);
  const userKeys = new Set(result.users.map((u) => keyOf(u.path, u.line, u.idQuote)));
  const passwords = new Map();
  result.passwords.forEach((e, i) => {
    const key = keyOf(e.userPath, e.userLine, e.userIdQuote);
    if (!userKeys.has(key)) errors.push(`/passwords/${i}: ${e.userPath}:${e.userLine} の「${e.userIdQuote}」の利用者が users にない。直し方: userPath、userLine、userIdQuote を、users の件の path、line、idQuote と同じ値にする`);
    else if (passwords.has(key)) errors.push(`/passwords/${i}: ${e.userPath}:${e.userLine} の「${e.userIdQuote}」の件が 2 件以上ある。直し方: 利用者ごとに 1 件にする`);
    else passwords.set(key, { ...e, at: `/passwords/${i}` });
  });
  // 利用者の行と同じ表の見出しの行を引く。見出しの行から利用者の行までが、すべて | で始まる行なら、同じ表とする
  const headOf = (u) => {
    const lines = linesOf(u.path) || [];
    const i = result.roleColumns.findIndex((h) => h.path === u.path && Number.isInteger(h.line) && h.line >= 1 && h.line < u.line && lines.slice(h.line - 1, u.line).every((l) => cellsOf(l)));
    return i < 0 ? null : { ...result.roleColumns[i], at: `/roleColumns/${i}` };
  };
  // どの利用者の表の見出しでもない件と、同じ表の 2 件目を外れとする(表ごとに 1 件に決まるようにするため)
  const usedHeads = new Set(result.users.filter((u) => linesOf(u.path)).map((u) => headOf(u)?.at));
  result.roleColumns.forEach((h, i) => { if (!usedHeads.has(`/roleColumns/${i}`)) errors.push(`/roleColumns/${i}: ${h.path}:${h.line} は、利用者の行と同じ表の見出しの行でないか、同じ表の 2 件目。直し方: この件を消すか、利用者の行がある表の見出しの行にする`); });
  const roles = new Map();
  const users = result.users.map((u, i) => {
    const at = `/users/${i}`;
    const line = lineAt(u, at, 'idQuote');
    const where = `${u.path}:${u.line}`;
    if (line !== null) {
      const cells = cellsOf(line);
      // ID は、Markdown の表の行ならセルの字と完全に同じもの、ほかの行なら、ほかの語の一部でない字とする
      if (cells ? !cells.includes(u.idQuote) : !idIn(line, u.idQuote)) errors.push(`${at}/idQuote: ID「${u.idQuote}」が、根拠の行 ${where} の${cells ? 'セルの字と完全に同じでない' : '伏せたあとの字の、ほかの語の一部になっている'}。直し方: ID の欄の字だけを写す`);
      // 呼び名は、Markdown の表の行なら、呼び名の欄の見出し(roleColumns)と同じ位置のセルの字と完全に同じもの、ほかの行なら、その行の字にあるものとする
      if (!isText(u.roleQuote) || !line.includes(u.roleQuote)) errors.push(`${at}/roleQuote: ${where} の伏せたあとの字に、呼び名「${u.roleQuote}」がない。直し方: 呼び名の欄の字をそのまま写す`);
      else if (cells) {
        const rc = headOf(u);
        if (!rc) errors.push(`${at}: Markdown の表の行なのに、同じ表の見出しの行の件が roleColumns にない。直し方: その表の見出しの行の path と line と、呼び名の欄の見出しの字(quote)を roleColumns に書く`);
        else {
          const head = lineAt(rc, rc.at);
          const k = head === null ? -1 : (cellsOf(head) || []).findIndex((x) => bare(x) === bare(rc.quote));
          if (head !== null && k < 0) errors.push(`${rc.at}/quote: ${rc.path}:${rc.line} の行に、見出し「${rc.quote}」のセルがない。直し方: 呼び名の欄の見出しの行と字にする`);
          else if (k >= 0 && cells[k] !== u.roleQuote) errors.push(`${at}/roleQuote: 呼び名「${u.roleQuote}」が、根拠の行 ${where} の、見出し「${rc.quote}」の位置のセルの字「${cells[k] ?? ''}」と同じでない。直し方: その欄の字をそのまま写す`);
        }
      }
    }
    if (declared && u.path !== declared.path) errors.push(`${at}: 根拠の行 ${where} は、宣言したファイル ${declared.path} の外の行。直し方: outside に移す`);
    // パスワードを見る行は、伏せたあとの字が <パスワードの字> を持つ行とする(パスワードのない行を、ユーザーに見せないため)
    const pw = passwords.get(keyOf(u.path, u.line, u.idQuote)) ?? null;
    if (pw) {
      const pwLine = lineAt(pw, pw.at);
      if (pwLine !== null && !pwLine.includes(MASK)) errors.push(`${pw.at}: ${pw.path}:${pw.line} の伏せたあとの字は ${MASK} を持たない。直し方: パスワードの欄の値がある行にするか、リポジトリにないときは、この件を消す`);
    }
    const key = narrow(u.roleQuote);
    roles.set(key, [...(roles.get(key) || []), i]);
    return { id: u.idQuote, role: u.roleQuote, evidence: { path: u.path, line: u.line }, password: pw ? { path: pw.path, line: pw.line } : null };
  });
  for (const [role, idx] of roles) if (idx.length > 1) errors.push(`/users: 呼び名「${role}」を、${idx.map((i) => `/users/${i}`).join('、')} が持つ。直し方: 呼び名が件ごとに違う欄を、references/利用者の決め方.md の問い 4 で選び直す`);
  result.outside.forEach((o, i) => {
    const at = `/outside/${i}`;
    lineAt(o, at);
    if (!declared) errors.push(`${at}: 宣言したファイル(declared)がないのに、宣言したファイルの外の行を持つ。直し方: 宣言がないときは、すべての利用者を users に書く`);
    else if (o.path === declared.path) errors.push(`${at}: 根拠の行は、宣言したファイル ${declared.path} の行。直し方: users に移す`);
  });
  const outside = result.outside.map((o) => ({ id: o.quote, evidence: { path: o.path, line: o.line } }));
  return { errors, undecided: result.undecided.length, resolved: errors.length > 0 ? null : { declared, users, outside } };
}

// 確かめに合った結果(checkUsers の resolved)に、users.env の名前を付けて、利用者の一覧にする
export function listOf(resolved) {
  const names = namesOf(resolved.users.map((u) => u.id));
  return { ...resolved, users: resolved.users.map((u, i) => ({ name: names[i], ...u })) };
}

// step 4-1 で見せる表示。書く先の調べと、書く利用者の一覧。read は step 3-3 の読むファイルの一覧で、上限を超えて選ばなかったファイルの件数を、ユーザーに見せるために使う
export function displayOf(target, list, read = null) {
  const lines = [
    `書く先: ${target.usersEnv}`,
    `- e2e のフォルダ: ${target.e2eExists ? 'ある' : 'ない(作る)'}`,
    `- users.env: ${target.usersEnvExists ? 'ある(開かず、書かない。追加する行をチャットに出す)' : 'ない(書く)'}`,
    `- git: ${target.inGit ? 'リポジトリの中' : 'リポジトリの外(git の除外の行を追加しない)'}`,
    ...(target.inGit ? [`- git の除外の e2e/secrets/: ${target.ignored ? 'ある' : `ない(${target.excludeFile} に ${target.excludeLine} の 1 行を追加する)`}`] : []),
  ];
  const skipped = read && Array.isArray(read.notSelected) ? read.notSelected.length : 0;
  if (skipped > 0) lines.push(`読むファイル: ${read.files.length} 件(選ばなかったファイル: ${skipped} 件。上限の ${MAX_READ_FILES} 件か ${MAX_READ_BYTES / 1024} KB を超えたので、アカウントの行らしさの点数の低いファイルか、大きさの上限に収まらないファイルを読んでいない)`);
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

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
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
    const [target, list, read] = stopOnShapeError(() => [TARGET_FILE, LIST_FILE, READ_LIST_FILE].map((f) => readShaped(path.join(args[1], f))));
    process.stdout.write(displayOf(target, list, read));
    process.exit(0);
  }
  const [file, repo, tmp, ...extra] = args;
  if (!file || !repo || !tmp || extra.length > 0) fail();
  const result = readJson(file);
  // 根拠のパスを、step 3-3 で一時フォルダに書いた読むファイルの一覧と比べる
  const readFiles = stopOnShapeError(() => readShaped(path.join(tmp, READ_LIST_FILE))).files;
  const { errors, undecided, resolved } = checkUsers(result, repo, readFiles);
  if (errors.length > 0) {
    for (const m of errors) console.error(m);
    if (undecided > 0) console.error(`理由: 「決まらない」の行がある(${result.undecided.map((u) => `${u.question} ${u.path}:${u.line}`).join('、')})。`);
    else console.error(`理由: 利用者の結果が、伏せて読んだ中身とのつながりの確かめに外れた(直す箇所は上の ${errors.length} 行)。`);
    console.error('ユーザーが次にすること: 直す箇所が指すアプリのリポジトリのファイルを見直してから、もう一度依頼する。');
    process.exit(undecided > 0 ? 5 : 1);
  }
  const list = listOf(resolved);
  stopOnShapeError(() => writeShaped(path.join(tmp, LIST_FILE), list));
  console.log(`利用者の結果: ${list.users.length} 人、確かめに合う`);
}
