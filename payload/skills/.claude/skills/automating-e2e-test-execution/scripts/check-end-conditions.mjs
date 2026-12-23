#!/usr/bin/env node
// 目的: 終わりの条件 11 本(all-1 の report と rows、all-2 の report と rows、single の report と rows、仕分けの表、静的な確かめ、秘密の値、結果の JSON、試しのファイルの置き場)を確かめる(step 7-1)
// 引数: <工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: cases/<工程>/ のテストのファイル、仕分け.json、突き合わせ.json、テストケースの場所.json が指す元のテストケースの JSON、work/results/ の report.json、secrets/users.env と secrets/generated.env(値は出さない)、info/、lib/、reports/、e2e.config.ts
// 書くもの: なし(条件ごとに、違反の行と「終わりの条件 <名前>: 終了コード <値>」の行を標準出力に、呼び出しの誤りを標準エラーに出す。終了コードが 0 でないときは、標準エラーに「理由: 」の行(終了コードが 0 でなかった条件の名前の一覧を持つ)と「ユーザーが次にすること: 」の行を出す。秘密の値は出さない)
// 終了コード: 0 はすべて合格、1 は不合格あり、2 は呼び出しの誤りか、読むファイルがない。0 でないときは中止する
// ── 確かめる中身(SKILL.md の手順から移した説明) ──
// report と rows の条件は、仕分けの ID ごとの同じ回の行の分類のすべてがアプリの不具合か保留(…)のテストが落ちていることを、違反にしない。
// rows の条件は、実行しない行(提案の根拠で決まる行と、前提条件の「だれ:」の呼び名か「データ:」が仮-番号の行)にテストのファイルと実行した結果がないことを違反にせず、実行しない行のテストのファイルがあることを違反にする。
// 秘密の値の条件は、準備の検査 9 と同じ範囲(`info/`、`lib/`、`cases/`、`reports/`、`e2e.config.ts`、`work/.e2e/try-files/`)で、`secrets/users.env` と `secrets/generated.env`(node:util の parseEnv で読む。ないファイルは利用者のいないファイルとし、読めないときは終了コード 2)の利用者の `_ID` と `_PASSWORD` の 6 文字以上の値を、元のテストケースの JSON のほか(実のパスで比べて外す)から探し、2 つのファイルが利用者ごとの 3 行の形に合い、同じ `<名前>` が 2 つのファイルの両方にないことも見る。
// 元のテストケースの JSON が字のまま書いたパスワードも、テストのファイルや結果のファイルに写っていれば違反にする。
// 値は出さない。
// 仕分けの表の条件は、分類と直したかの値の組と、4 点の点検と判定(はいの数/人数)の値の形と、アプリの不具合の行が 4 点とも通り、はいが多数であることと、保留の行が 4 点とも通ること(根拠が「テストケースが役割か所属を決めていない」で始まる同じ ID の提案を持つ保留(テストケースの修正の提案)の行は、1 点目が外れてもよい)と、判定が同数(はいの数の 2 倍が人数か、人数が 2 より少ない)の行が、保留(テストケースの修正の提案)で、根拠が「判定が割れたまま」で始まる同じ ID の提案を持つことと、保留(テストケースの修正の提案)の行が突き合わせの表「テストケースの修正の提案」の列「ID」に同じ ID の行を持つことと、突き合わせの表「テストケースの修正の提案」に承認が「する」の行がないこと(rows の条件で出す)と、提案の表のすべての行が元の文と直す案を持つことと、4 点目が外れた行が変える前と後の確かめる文を持つことと、変える前と後の確かめる文の形と、確かめる文を変えた行がコードの誤りで 4 点目が外れ、番号がテストケースの期待結果の番号にあり、変えた後の文がその番号の期待結果の「」の値をすべて持ち、変えた後の文が今のテストのファイルにあり変える前の文がないことと、同じ回の行の分類がコードの誤り、準備の不足、時々落ちるのまま落ちているテストがないことを確かめる。
// ── 確かめる中身の終わり ──
// 条件ごとに、違反の行と「終わりの条件 <名前>: 終了コード <値>」の行を出す。秘密の値は出さない。
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { maskText } from './read-masked.mjs';
import { e2ePath, tryFileOwner, TRY_UNKNOWN } from './e2e-layout.mjs';
import { validateSort } from './check-sort-record-json.mjs';
import { caseJsonPath, loadCaseFile, caseTable, sortTable, matchTables, placeFile, sortFile, matchFile, validate, heldRows } from './test-cases.mjs';

const [stage] = process.argv.slice(2);
// 中止するときに、理由とユーザーが次にすることの 2 行を標準エラーに出す。
function abortLines(why) {
  console.error(`理由: ${why}。`);
  console.error('ユーザーが次にすること: スクリプトの出力の違反の行を見て、テストのファイルかテスト準備の一式を直してから、もう一度依頼する。');
}
if (!stage) { console.error('呼び出しの誤り: check-end-conditions.mjs <工程>'); abortLines('終わりの条件のスクリプトの呼び出しが誤っている(引数に工程がない)'); process.exit(2); }
// 工程ごとのファイルは cases/<工程>/ に置く。元のテストケースの md のパスは、setting-up-e2e-test-data が書いた場所のファイル(cases/<工程>/テストケースの場所.json の欄「テストケースの JSON」)とする。
// 元のテストケースの JSON は読むだけで、書き換えない。
// 置き場のパスは、3 つのスキルが同じ中身で持つ定義 assets/e2e-layout.json から取る。
// 定義のフォルダのパスは末尾に / を持つので、ファイルの名前を / でつなぐために末尾の / を外す。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const RESULTS = e2ePath('.', 'work/results/**');
const PLACE = placeFile('.', stage);
let MD = PLACE;
try { MD = caseJsonPath('.', stage); } catch { MD = PLACE; }
const SORT = sortFile('.', stage);
const MATCH = matchFile('.', stage);
const PROPOSAL = 'テストケースの修正の提案';
// 実行しない行の提案の根拠の頭の語(手順をこの e2e の道具でそのまま行えない行と、前提条件の「画面:」の URL をテストケースが決めていない行)。
const NOT_RUN = ['テストケースの手順を、この e2e の道具ではそのまま行えない', 'テストケースが画面の URL を決めていない'];
// 判定者を追加しても、はいといいえが同数のまま残った行の提案の根拠の頭の語。
const SPLIT = '判定が割れたまま';
const STATIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-test-files.mjs');
class Unreadable extends Error {}
let errors = [];
const notes = [];
const fail = (m) => errors.push(m);
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { throw new Unreadable(`読めない: ${p}(${e.code})`); } };
const readJson = (p) => { const s = read(p); try { return JSON.parse(s); } catch { throw new Unreadable(`JSON の形でない: ${p}`); } };
const list = (d) => { try { return fs.readdirSync(d); } catch (e) { throw new Unreadable(`読めない: ${d}(${e.code})`); } };
// 依存のパッケージ、npm のキャッシュ、git の記録、ログインの状態のフォルダを、パスの最後の名前で見分けて読まないため。
const SKIP = /(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$/;

// フォルダの下のファイルを集める。依存のフォルダとログインの状態のフォルダは読まない。
function walk(roots) {
  const out = [];
  const go = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) { if (!SKIP.test(p)) for (const n of fs.readdirSync(p)) go(path.join(p, n)); }
    // 10 MB 以上のファイルは、秘密の値を探す先から外し、読む時間を抑えるため。
    else if (st.size < 10_000_000) out.push(p);
  };
  roots.forEach(go);
  return out;
}

// 表の形の値({ head, cols, rows })を返す。MD は元のテストケースの JSON、SORT は 仕分け.json、MATCH は 突き合わせ.json の行の表から作る。読めないときは Unreadable を投げる。
function firstTable(file) {
  try {
    if (file === MD) {
      const { obj, errors: bad } = loadCaseFile(MD);
      if (bad.length > 0) throw new Error(`${MD} がスキーマの形を満たさない(${bad[0]})`);
      return caseTable(obj);
    }
    if (file === SORT) return sortTable('.', stage);
    if (file === MATCH) return matchTables('.', stage)[0];
  } catch (e) { throw new Unreadable(e.message); }
  throw new Unreadable(`読めない: ${file}`);
}
// 提案の表(突き合わせ.json の欄「テストケースの修正の提案」)を返す。読めないときは Unreadable を投げる。
function proposalTable() {
  try { return matchTables('.', stage)[1]; } catch (e) { throw new Unreadable(e.message); }
}
function col(t, name) {
  const c = t.cols.indexOf(name);
  if (c < 0) fail(`列「${name}」がない(${t.head || '最初の表'})`);
  return c;
}
const values = (t, name) => { const c = col(t, name); return c < 0 ? [] : t.rows.map((r) => r[c]); };
// 表の行を、列の名前を鍵にした組にする。
const objs = (t) => t.rows.map((r) => Object.fromEntries(t.cols.map((c, k) => [c, r[k] ?? ''])));
const results = (files) => files.flatMap((f) => (readJson(f).run?.results ?? []).filter((x) => x.selected));
// ── secrets の利用者の読み取り。check-preparation-gates.mjs、check-test-files.mjs、check-end-conditions.mjs に、ここから rolesOf までを同じ形で写す。──
// 秘密は secrets/ の 2 つのファイル(users.env は使う人が置く既にある利用者、generated.env はスクリプトが書く追加した利用者)だけに置き、スクリプトだけが読む。
// どちらも、利用者ごとに E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行を持つ。<名前> は英大文字と数字と _、_ROLE はテストケースの「だれ:」の呼び名。
const SECRET_FILES = [e2ePath('.', 'secrets/users.env'), e2ePath('.', 'secrets/generated.env')];
// 変数の名前から利用者の <名前> と欄を取り出し、形の違う変数を見つけるため
const USER_VAR = /^E2E_USER_([A-Z0-9_]+)_(ID|ROLE|PASSWORD)$/;
// 2 つのファイルを node:util の parseEnv で読む。ないファイルは、利用者のいないファイルとする。読めないとき(EPERM ほか)は、ファイルと理由の符号を持つ誤りを投げる
// (呼ぶ側が終了コード 2 にし、サンドボックスの外で実行し直すため)。値は返すだけで、出さない。
// 戻り値: { files: [{ file, exists, pairs }](pairs は [変数の名前, 値] の配列)、users: [{ key, name, role, id, password, file }] }。
// users は users.env が先、ファイルの中は <名前> の順。name は <名前> を英小文字にし、_ を - にした利用者の名前(ログインの状態の名前)。
function readSecrets() {
  const files = [];
  const users = [];
  for (const file of SECRET_FILES) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') { files.push({ file, exists: false, pairs: [] }); continue; }
      throw new Error(`${file} を読めない(${e.code})`);
    }
    const pairs = Object.entries(parseEnv(text));
    files.push({ file, exists: true, pairs });
    const get = (key, k) => pairs.find(([n]) => n === `E2E_USER_${key}_${k}`)?.[1] ?? '';
    // 利用者を、ファイルの中の <名前> の順に 1 人ずつ数えるため
    const keys = [...new Set(pairs.map(([n]) => n.match(USER_VAR)?.[1]).filter(Boolean))].sort();
    // ログインの状態の名前と、呼び名で利用者を引く lib/users.mjs と同じ名前にするため
    for (const key of keys) users.push({ key, name: key.toLowerCase().replaceAll('_', '-'), role: get(key, 'ROLE'), id: get(key, 'ID'), password: get(key, 'PASSWORD'), file });
  }
  return { files, users };
}
// 利用者 u の ID と _ROLE の字。
const ownOf = (u) => [u.id, u.role].filter((v) => typeof v === 'string' && v !== '');
// 字 text が秘密の値 v を含むかを返す。v を含む同じ利用者の ID と _ROLE の字(own)を text から除いてから探す(setting-up-e2e-test-data の確かめ secrets の hasSecret と同じ)。
// パスワード keeper と同じ利用者の役割 shop_keeper のような、利用者自身の ID と役割の字の中の一致を違反にせず、ほかの所に出た値は見つけるため
const hasSecret = (text, v, own) => own.filter((o) => o !== v && o.includes(v)).reduce((t, o) => t.split(o).join(''), text).includes(v);
// 探す秘密の値(利用者の _ID と _PASSWORD の 6 字以上の値)を、[値, 同じ利用者の ID と _ROLE の字] の配列で返す(setting-up-e2e-test-data の確かめ secrets と同じ)。
// ID が利用者の名前と同じ字のとき(追加した利用者の ID は名前と同じ字になる)は、名前は出してよい字なので、その ID は探さない。
const secretEntries = (s) => s.users.flatMap((u) => [u.id === u.name ? '' : u.id, u.password].filter((v) => typeof v === 'string' && v.length >= 6).map((v) => [v, ownOf(u)]));
// 2 つのファイルの形の違反を、ファイルと <名前> と変数の名前だけで返す(値は出さない)。
// 変数は E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれかの形で、利用者ごとに 3 行が空でない値を持ち、同じ <名前> は 1 つのファイルだけにあり、パスワードは 6 字以上。
// generated.env の利用者は、<名前> が E2E_ で始まり、ID が e2e- で始まる。
function secretProblems(s) {
  const out = [];
  // secrets/ のファイルが、利用者ごとの 3 行の形だけを持つようにするため
  for (const { file, pairs } of s.files) for (const [n] of pairs) if (!USER_VAR.test(n)) out.push(`${file}: 変数 ${n} が、E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれの形でもない`);
  const where = new Map();
  for (const u of s.users) {
    if (where.has(u.key) && where.get(u.key) !== u.file) out.push(`利用者 ${u.key}: ${where.get(u.key)} と ${u.file} の両方にある(1 つのファイルだけに置く)`);
    where.set(u.key, u.file);
    for (const k of ['ID', 'ROLE', 'PASSWORD']) if (!u[k.toLowerCase()]) out.push(`${u.file}: 利用者 ${u.key} の E2E_USER_${u.key}_${k} がないか、値が空(利用者ごとに _ID、_ROLE、_PASSWORD の 3 行を置く)`);
    if (u.password && u.password.length < 6) out.push(`${u.file}: 利用者 ${u.key} のパスワードが 6 字より短い(e2e は 6 字より短いパスワードを止める)`);
    if (u.file === SECRET_FILES[1] && (!u.key.startsWith('E2E_') || (u.id && !u.id.startsWith('e2e-')))) out.push(`${u.file}: 追加した利用者 ${u.key} の <名前> が E2E_ で始まらないか、ID が e2e- で始まらない`);
  }
  return out;
}
// 呼び名ごとに、当たる利用者を引く役割の一覧を返す。_ROLE が呼び名と同じ利用者がいれば、呼び名だけ。いなくて、括弧(半角と全角)と鉤括弧の外の「か」で
// 2 つ以上に分かれ、分けた役割のどれかに _ROLE が同じ利用者がいる呼び名(「A か B」)は、分けた役割ごと。ほかは、呼び名だけ。
// 戻り値: [{ role, users }] の配列(users は _ROLE が role と同じ利用者。いないときは空)。
function rolesOf(name, users) {
  const has = (r) => users.filter((u) => u.role === r);
  if (has(name).length > 0) return [{ role: name, users: has(name) }];
  const parts = [''];
  let depth = 0;
  for (const c of name) {
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === 'か' && depth === 0) parts.push(''); else parts[parts.length - 1] += c;
  }
  const roles = parts.map((x) => x.trim()).filter(Boolean);
  if (roles.length >= 2 && roles.some((r) => has(r).length > 0)) return roles.map((r) => ({ role: r, users: has(r) }));
  return [{ role: name, users: [] }];
}
// ── secrets の利用者の読み取り、ここまで ──
// 前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つか(テストケースが利用者かデータを決めていない行)。check-preparation-gates.mjs の untriedRows と同じ条件。
const undecidedPerson = (pre) => /仮-\d+/.test(String(pre ?? '').match(/だれ: ([^。]+)。/)?.[1] ?? '') || /仮-\d+/.test(String(pre ?? '').match(/データ: (.+)。\s*$/)?.[1] ?? '');

// report.json の file のパス cases/<工程>/<工程>-<ID>.e2e.ts から、行の ID を取り出すため。
const idOf = (f) => (typeof f === 'string' && f.startsWith(`${CASES}/${stage}-`) && f.endsWith('.e2e.ts') ? f.slice(`${CASES}/${stage}-`.length, -'.e2e.ts'.length) : null);
// 直したかが「はい」になる分類(このスキルが直す分類)を見分けるため。
const LEFT = /^(コードの誤り|準備の不足|時々落ちる)$/;
// 落ちても終わりの条件を止めない分類を見分けるため。
const SORTED = /^(アプリの不具合|保留\(テストケースの修正の提案\)|保留\(設計書への質問\))$/;
// 仕分けの列「4 点の点検」の値の形と、4 点とも通った値。
const FOUR = /^操作する人 (通った|外れた|見ていない)、事前データと場面 (通った|外れた|見ていない)、手順のとおり (通った|外れた|見ていない)、確かめる文 (通った|外れた|見ていない)$/;
// アプリの不具合と保留の行が、4 点の点検をすべて通ったかを見るため。
const PASSED = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
// 仕分けの最初の表の、ID ごとの同じ回の行の分類の一覧を返す。同じ回の行は、ID ごとの最後の行と、最後の行の原因が「役割 <役割>: 」で始まるときは、
// その直前に続く、原因が「役割 」で始まる違う役割の同じ ID の行とする(「A か B」の行は、同じ回に、落ちた役割ごとに 1 行ずつを続けて書く)。
// 仕分けを読めないときは空を返す(仕分けの条件が 2 を出す)。
function lastClass() {
  let t;
  try { t = sortTable('.', stage); } catch { return new Map(); }
  const id = t ? t.cols.indexOf('ID') : -1;
  const c = t ? t.cols.indexOf('分類') : -1;
  const why = t ? t.cols.indexOf('原因') : -1;
  if (id < 0 || c < 0) return new Map();
  // 「役割 <役割>: 」で始まる原因の行を、同じ回の役割ごとの行と見分けるため。
  const role = (r) => (why < 0 ? undefined : String(r[why] ?? '').match(/^役割 ([^:]+):/)?.[1]);
  const out = new Map();
  for (const key of new Set(t.rows.map((r) => r[id]))) {
    // ID ごとの最後の行を、同じ回の行の終わりにするため。
    const last = t.rows.map((r, k) => (r[id] === key ? k : -1)).filter((k) => k >= 0).pop();
    const group = [t.rows[last]];
    // 同じ回に書いた役割ごとの行だけを集め、同じ役割が出たところで止めて前の回の行を入れないため。
    if (role(t.rows[last])) for (let k = last - 1; k >= 0 && t.rows[k][id] === key && role(t.rows[k]) && !group.some((g) => role(g) === role(t.rows[k])); k--) group.unshift(t.rows[k]);
    out.set(key, group.map((r) => r[c]));
  }
  return out;
}
// 仕分けで、同じ回の行のすべてがアプリの不具合か保留に分かれた ID。この ID のテストは、落ちても終わりの条件を止めない。
const allowed = () => new Set([...lastClass()].filter(([, cs]) => cs.every((c) => SORTED.test(c ?? ''))).map(([id]) => id));

// report.json ごとに、選んだテストのすべてが合格するか、落ちたテストが仕分けでアプリの不具合か保留に分かれ、時々落ちたテストも、止まったテストもない。
function checkReport(files) {
  const ok = allowed();
  for (const file of files) {
    const r = readJson(file).run ?? {};
    const s = r.summary ?? {};
    const bad = (r.results ?? []).filter((x) => x.selected && x.kind === 'test' && x.status !== 'passed');
    const left = bad.filter((x) => !ok.has(idOf(x.file)));
    if (left.length === bad.length) {
      if (r.status !== 'passed') fail(`${file}: run.status が ${r.status}`);
      // 全件が合格する実行では、落ちた、止まった、時々落ちた、飛ばしたテストが 0 件であることを見るため。
      for (const k of ['failed', 'interrupted', 'flaky', 'skipped']) if (s[k] !== 0) fail(`${file}: summary.${k} が ${s[k]}`);
      // テストが 0 件の実行を合格にしないため。
      if (!(s.selected > 0) || s.passed !== s.selected) fail(`${file}: summary.passed が ${s.passed}、selected が ${s.selected}`);
    } else {
      // 落ちたテストは仕分けで分かれているので、落ちた数と実行の状態は違反にせず、落ちた以外の誤りだけを見るため。
      for (const k of ['interrupted', 'flaky', 'skipped']) if (s[k] !== 0) fail(`${file}: summary.${k} が ${s[k]}`);
      if (!(s.selected > 0)) fail(`${file}: summary.selected が ${s.selected}`);
      for (const x of left) fail(`${file}: ${x.file} が ${x.status}(仕分けで、アプリの不具合か保留に分かれていない)`);
    }
    if ((r.errors ?? []).length > 0) fail(`${file}: run.errors が ${r.errors.length} 件`);
  }
}
// テストケースの表の行ごとに、テストのファイルが 1 つあり、report の中のそのファイルのテストが 1 件以上(「A か B」の行は役割ごと)で、
// すべてが合格するか、落ちたテストを持つ行が仕分けでアプリの不具合か保留に分かれ、表にない行のファイルがない。
// 実行しない行(step 3-1 でテストのファイルを書かなかった行)は、ファイルを持たず、実行した結果を見ない。
function checkRows(reports) {
  const ok = allowed();
  const md = firstTable(MD);
  const want = values(md, 'ID');
  const skip = notRunIds();
  const files = list(CASES).filter((f) => f.startsWith(`${stage}-`) && f.endsWith('.e2e.ts'));
  const rs = results(reports).filter((x) => x.kind === 'test');
  for (const id of want) {
    const f = `${CASES}/${stage}-${id}.e2e.ts`;
    if (skip.has(id)) { if (files.includes(path.basename(f))) fail(`${id}: 実行しない行(${MATCH} の表「${PROPOSAL}」に、根拠が「${NOT_RUN.join('」か「')}」で始まる提案を持つ行か、前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行)なのに、${f} がある`); continue; }
    if (!files.includes(path.basename(f))) { fail(`${id}: ${f} がない`); continue; }
    const mine = rs.filter((x) => x.file === f);
    const bad = mine.filter((x) => x.status !== 'passed');
    if (mine.length === 0) fail(`${id}: report の中の ${f} のテストが 0 件(1 件以上のはず)`);
    // 「A か B」の行は役割ごとにテストを持つので、どの役割のテストが落ちたかをテストの名前で添えるため。
    else if (bad.length > 0 && !ok.has(id)) fail(`${id}: ${bad.map((x) => (mine.length > 1 ? `${x.status}(${(x.titlePath ?? []).at(-1) ?? ''})` : x.status)).join('、')}(仕分けで、アプリの不具合か保留に分かれていない)`);
  }
  // ファイルの名前 <工程>-<ID>.e2e.ts から ID を取り出し、消すべき古いテストのファイルが残っていないことを確かめるため。
  for (const f of files) { const id = f.slice(stage.length + 1, -'.e2e.ts'.length); if (!want.includes(id)) fail(`${CASES}/${f}: テストケースの md にない行のファイル`); }
}
// 実行しない行の ID を返す。実行しない行は、表「テストケースの修正の提案」に、根拠が NOT_RUN のどれかで始まる提案の行を持つ行と、
// 元のテストケースの JSON の前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(undecidedPerson)とする。
// このスキルは、提案を元のテストケースの JSON にもほかのファイルにも入れないので、提案の承認の値にかかわらず実行しない。承認が「する」の提案は、step 2-6 で中止するので、ここでは違反として出す。
// 突き合わせか提案の表がないときは、元のテストケースの JSON から決めた行だけを返す(仕分けの条件が 2 を出す)。
function notRunIds() {
  const out = new Set(objs(firstTable(MD)).filter((x) => undecidedPerson(x['前提条件'])).map((x) => x.ID));
  let p;
  try { p = proposalTable(); } catch { return out; }
  if (!p) return out;
  for (const x of objs(p)) {
    if (x['承認'] === 'する') fail(`${x.ID}: ${MATCH} の表「${PROPOSAL}」に、承認が「する」の提案がある(designing-black-box-test-cases で元のテストケースの JSON を直して承認し、setting-up-e2e-test-data から実行し直す)`);
    if (NOT_RUN.some((w) => String(x['根拠'] ?? '').startsWith(w))) out.add(x.ID);
  }
  return out;
}
// 1 ファイルずつ実行した結果の report.json(work/results/single/<工程>-*/report.json)を集める。
function singleReports() {
  // フォルダの名前 <工程>-* で、この工程の 1 ファイルずつの実行だけを見るため。
  const dirs = list(path.join(RESULTS, 'single')).filter((d) => d.startsWith(`${stage}-`));
  if (dirs.length === 0) throw new Unreadable(`work/results/single/${stage}-*/report.json がない`);
  return dirs.map((d) => path.join(RESULTS, 'single', d, 'report.json'));
}


const ALL1 = [path.join(RESULTS, 'all-1', 'report.json')];
const ALL2 = [path.join(RESULTS, 'all-2', 'report.json')];
const CONDITIONS = [
  ['all-1 の report', () => checkReport(ALL1)],
  ['all-1 の rows', () => checkRows(ALL1)],
  ['all-2 の report', () => checkReport(ALL2)],
  ['all-2 の rows', () => checkRows(ALL2)],
  ['single の report', () => checkReport(singleReports())],
  ['single の rows', () => checkRows(singleReports())],
  // 仕分けの最初の表が、0 行か、すべての行が決まった分類と直したかを持ち、
  // ID ごとの最後の行が、コードの誤り、準備の不足、時々落ちるのまま、全行の実行か 1 ファイルずつの実行で落ちていない。
  ['仕分け', () => {
    // 仕分け.json の形(欄の抜け、決まった欄の外の欄、空の値、決まった値の外の値)を、検査のスクリプトの関数で確かめる。
    validateSort(readJson(SORT)).forEach((m) => fail(`${SORT}: ${m}`));
    const t = firstTable(SORT);
    // 仕分けの雛形の列を持つかを見るため。
    for (const c of ['落ちた実行', '原因', '根拠', '直したファイル']) col(t, c);
    const idc = col(t, 'ID');
    const cls = col(t, '分類');
    const done = col(t, '直したか');
    const four = col(t, '4 点の点検');
    const vote = col(t, '判定(はいの数/人数)');
    const before = col(t, '変える前の確かめる文');
    const after = col(t, '変えた後の確かめる文');
    const p = proposalTable();
    const pid = col(p, 'ID');
    const why = p.cols.indexOf('根拠');
    // 提案の表の行は、元の文と直す案を持つ。
    const [pf, pt] = [col(p, '元の文'), col(p, '直す案')];
    for (const x of p.rows) if (pf >= 0 && pt >= 0 && (!(x[pf] ?? '').trim() || !(x[pt] ?? '').trim())) fail(`${MATCH}: 表「${PROPOSAL}」の ${pid >= 0 ? x[pid] : '?'} の行の、元の文か直す案が空`);
    const md = firstTable(MD);
    const lastChange = new Map();
    // 保留の行の確かめ(step 6-1 の build-results-json.mjs も同じ heldRows で確かめる)。
    heldRows(t, p, SORT, MATCH).forEach(fail);
    for (const r of t.rows) {
      const id = idc >= 0 ? r[idc] ?? '' : '';
      const v = r[cls] ?? '';
      if (cls >= 0 && !LEFT.test(v) && !SORTED.test(v)) fail(`${SORT}: ${id}: 分類が「${v}」`);
      else if (cls >= 0 && done >= 0 && r[done] !== (LEFT.test(v) ? 'はい' : '不要')) fail(`${SORT}: ${id}: 分類が「${v}」で、直したかが「${r[done]}」`);
      // 4 点の点検は決まった形か「なし」、判定は「<はいの数>/<人数>」(人数は 2 以上。判定が割れたままの保留の行は 2 未満も許す)か「なし」で、アプリの不具合の行は 4 点とも通り、はいが多数。
      const m = String(r[vote] ?? '').match(/^(\d+)\/(\d+)$/);
      const has = (w) => pid >= 0 && why >= 0 && p.rows.some((x) => x[pid] === id && String(x[why] ?? '').startsWith(w));
      const held = v === '保留(テストケースの修正の提案)';
      const tie = m && (2 * m[1] === +m[2] || +m[2] < 2);
      if (four >= 0 && r[four] !== 'なし' && !FOUR.test(r[four] ?? '')) fail(`${SORT}: ${id}: 4 点の点検が「${r[four]}」`);
      // 2 人以上の判定で多数を決めたことを確かめ、数えない答えで人数が減った判定が割れたままの行だけを受けるため。
      if (vote >= 0 && r[vote] !== 'なし' && !(m && +m[1] <= +m[2] && (+m[2] >= 2 || (held && has(SPLIT))))) fail(`${SORT}: ${id}: 判定が「${r[vote]}」`);
      // 4 点の点検を通らないテストと、多数が「はい」でないテストを、アプリの不具合にしないため。
      if (v === 'アプリの不具合' && four >= 0 && vote >= 0 && !(r[four] === PASSED && m && 2 * m[1] > +m[2])) fail(`${SORT}: ${id}: 分類がアプリの不具合で、4 点の点検が「${r[four]}」、判定が「${r[vote]}」`);
      // 判定が同数のまま残った行(はいの数の 2 倍が人数か、数えた答えが 2 つより少ない)は、分類が保留(テストケースの修正の提案)で、根拠が SPLIT で始まる同じ ID の提案の行を持つ。
      if (tie && (!held || !has(SPLIT))) fail(`${SORT}: ${id}: 判定が「${r[vote]}」で同数のまま、分類が「${v}」か、${MATCH} の表「${PROPOSAL}」に、根拠が「${SPLIT}」で始まるこの ID の行がない`);
      // 変える前と後の確かめる文は、両方「なし」か、両方が「期待結果 <番号>: <expect の文>」を「 / 」でつないだ形の違う文で、
      // 「なし」でない行は、分類がコードの誤りで、4 点の点検の確かめる文が外れ、番号がその行の期待結果の番号にある。
      // 4 点の点検の確かめる文が外れた行は、変える前と後の文を「なし」にしない。
      if (before < 0 || after < 0) continue;
      const [b, a] = [r[before] ?? '', r[after] ?? ''];
      if (/確かめる文 外れた$/.test(r[four] ?? '') && (b === 'なし' || a === 'なし')) { fail(`${SORT}: ${id}: 4 点の点検の確かめる文が「外れた」で、変える前か後の確かめる文が「なし」`); continue; }
      if (b === 'なし' && a === 'なし') continue;
      // 変える前と後の文の組を、「期待結果 <番号>: <文>」を「 / 」でつないだ決まった形で書いたかを見るため。
      const parts = (x) => x.split(' / ').map((y) => y.trim().match(/^期待結果 (\d+): (.+)$/));
      if (b === 'なし' || a === 'なし' || b === a || [...parts(b), ...parts(a)].some((x) => !x)) { fail(`${SORT}: ${id}: 変える前の確かめる文が「${b}」、変えた後の確かめる文が「${a}」`); continue; }
      // 確かめる文の誤りのほかで、確かめる文を変えないため。
      if (v !== 'コードの誤り' || !/確かめる文 外れた$/.test(r[four] ?? '')) fail(`${SORT}: ${id}: 確かめる文を変えたのに、分類が「${v}」で、4 点の点検が「${r[four]}」`);
      const row = objs(md).find((x) => x.ID === id);
      // 期待結果は「<番号>. 」で項目を並べるので、行頭か空白の後の番号を読み、確かめる文の番号と照らすため。
      const nums = [...String(row?.['期待結果'] ?? '').matchAll(/(?:^|\s)(\d+)\. /g)].map((x) => x[1]);
      for (const x of [...parts(b), ...parts(a)]) if (!nums.includes(x[1])) fail(`${SORT}: ${id}: 確かめる文の「期待結果 ${x[1]}」が、テストケースの期待結果の番号にない`);
      // 変えた後の文は、その番号の期待結果の文の「」の値をすべて持つ。
      // 変えた後の文が、その番号の突き合わせる値を持つかを見るため。句点に続けて書いた外した項目の文も、期待結果に数えないため。
      const itemOf = (n) => String(row?.['期待結果'] ?? '').split(/(?:^|\s|(?<=。))外した項目: /)[0].match(new RegExp(`(?:^|\\s)${n}\\. ([\\s\\S]*?)(?=\\s\\d+\\. |$)`))?.[1] ?? '';
      // 確かめる文を、期待結果の値を外した弱い文に変える直しを見つけるため。
      for (const x of parts(a)) for (const q of [...itemOf(x[1]).matchAll(/「([^「」]+)」/g)].map((y) => y[1])) if (!x[2].includes(q)) fail(`${SORT}: ${id}: 変えた後の確かめる文「${x[2]}」が、期待結果 ${x[1]} の「${q}」を持たない`);
      lastChange.set(id, { b: parts(b).map((x) => x[2]), a: parts(a).map((x) => x[2]) });
    }
    // ID ごとの最後の変更の、変えた後の文が今のテストのファイルにあり、変える前の文がない(空白の違いは見ない)。
    const flat = (x) => x.replace(/\s+/g, ' ').trim();
    for (const [id, c] of lastChange) {
      const f = `${CASES}/${stage}-${id}.e2e.ts`;
      let text;
      try { text = flat(fs.readFileSync(f, 'utf8')); } catch { fail(`${SORT}: ${id}: ${f} を読めない`); continue; }
      for (const x of c.a) if (!text.includes(flat(x))) fail(`${SORT}: ${id}: 変えた後の確かめる文「${x}」が ${f} にない`);
      for (const x of c.b) if (text.includes(flat(x))) fail(`${SORT}: ${id}: 変える前の確かめる文「${x}」が ${f} に残っている`);
    }
    const failing = new Map();
    let reps = [...ALL1, ...ALL2];
    try { reps = reps.concat(singleReports()); } catch { /* 1 ファイルずつの実行の結果を読めないときは、single の条件が 2 を出す */ }
    for (const f of reps) {
      let j;
      try { j = JSON.parse(fs.readFileSync(f, 'utf8')).run ?? {}; } catch { continue; }
      // 違反の行に、ID ごとに最初に落ちた実行を書くため。
      for (const x of (j.results ?? []).filter((y) => y.selected && y.kind === 'test' && y.status !== 'passed')) if (idOf(x.file) && !failing.has(idOf(x.file))) failing.set(idOf(x.file), f);
    }
    // コードの誤り、準備の不足、時々落ちるの役割を直さずに終えないため。
    for (const [id, cs] of lastClass()) for (const c of cs) if (LEFT.test(c ?? '') && failing.has(id)) fail(`${SORT}: ${id}: 同じ回の行の分類が「${c}」のまま、${failing.get(id)} で落ちている`);
  }],
  // 同じフォルダの静的な確かめのスクリプトを実行し、その終了コードを条件の終了コードにする。
  ['静的な確かめ', () => {
    const r = spawnSync(process.execPath, [STATIC, stage], { encoding: 'utf8' });
    const out = (r.stdout ?? '').split('\n').filter((l) => l !== '');
    // 呼び出しの誤りと、シグナルで止まって終了コードがないときを、終了コード 2 にするため。
    if (r.status === 2 || r.status === null) throw new Unreadable(out[0] ?? 'check-test-files.mjs を実行できない');
    if (r.status !== 0) for (const l of out) fail(l);
  }],
  // secrets/ の 2 つのファイルが secretProblems の形に合い(同じ <名前> が 2 つのファイルの両方にないことを含む)、利用者の _ID と _PASSWORD の 6 文字以上の値が、
  // 元のテストケースの JSON のほかの、info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/ のファイルにない(準備の検査 9 と同じ範囲を探す。元のテストケースの JSON が字のまま書いたパスワードも、
  // テストのファイルや結果のファイルに写っていれば見つける)。元のテストケースの JSON は、実のパスで比べて探す先から外す。
  // 値は出さず、ファイルの名前と種類の数と利用者の <名前> だけを出す。secrets/ のファイルを読めないときは、読めない理由の符号を持つ誤りを投げる(終了コード 2。準備の検査 9 と同じ)。
  ['秘密の値', () => {
    const sec = readSecrets();
    secretProblems(sec).forEach(fail);
    // 短い値が普通の字に当たる誤りを避けるため、6 文字以上の値だけを探す。
    const vals = secretEntries(sec);
    // 元のテストケースの JSON と探す先のファイルを、置き場の書き方によらず比べるため。
    const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
    const given = real(MD);
    for (const f of walk(['info', 'lib', 'cases', 'reports', 'e2e.config.ts', 'work/.e2e/try-files']).filter((x) => real(x) !== given)) {
      let text;
      try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
      const n = new Set(vals.filter(([v, own]) => hasSecret(text, v, own)).map(([v]) => v)).size;
      // 出すパスの区切りを、OS によらず / にそろえるため。
      if (n > 0) fail(`${f.split(path.sep).join('/')}: 秘密の値が ${n} 種類ある`);
    }
  }],
  // 結果を入れたテストケースの JSON(cases/<工程>/テストケース-結果-<番号>.json の最も大きい番号)が、スキーマの形を満たし、行の中身が元のテストケースの JSON と、結果の欄のほかは同じで、
  // 結果の入った行(合格、不合格、保留)の実施した環境が空でない。
  ['結果の JSON', () => {
    const names = list(CASES).map((n) => n.match(/^テストケース-結果-(\d+)\.json$/)).filter(Boolean).sort((a, b) => Number(a[1]) - Number(b[1]));
    if (names.length === 0) throw new Unreadable(`${CASES}/テストケース-結果-<番号>.json がない`);
    const file = `${CASES}/${names.at(-1)[0]}`;
    const res = readJson(file);
    validate(res).forEach((m) => fail(`${file}: ${m}`));
    const orig = loadCaseFile(MD);
    if (orig.errors.length > 0) throw new Unreadable(`${MD} がスキーマの形を満たさない(${orig.errors[0]})`);
    // 最上位の欄「テスト環境」は、build-results-json.mjs が流した環境の字に書き換えるので、元の JSON と比べず、空でない字であることを別に確かめる。
    const strip = (o) => JSON.stringify({ ...o, テスト環境: undefined, テストケース: (o.テストケース ?? []).map((c) => ({ ...c, 結果: undefined })) });
    if (strip(res) !== strip(orig.obj)) fail(`${file}: 結果の欄のほかの中身が、元のテストケースの JSON と違う`);
    if (typeof res.テスト環境 !== 'string' || res.テスト環境.trim() === '') fail(`${file}: 最上位の欄「テスト環境」が空`);
    for (const c of res.テストケース ?? []) if (c?.結果?.結果 !== '実行前' && String(c?.結果?.実施した環境 ?? '').trim() === '') fail(`${file}: ${c.ID}: 結果が ${c?.結果?.結果} なのに、実施した環境が空`);
  }],
  // この工程の試しのファイルと、工程が決まらない試しのファイルがない。ほかの工程の試しのファイルは残す。
  ['試しのファイル', () => {
    const dir = 'work/.e2e/try-files';
    for (const name of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
      if (!name.startsWith('試し-')) continue;
      // フォルダは試しのファイルでないので、読まず、消さず、違反にもしないで案内だけを出す
      if (fs.statSync(`${dir}/${name}`).isDirectory()) { notes.push(`案内: ${dir}/${name}: フォルダは試しのファイルでないので消さない。要らなければ e2e のフォルダの外に移す`); continue; }
      if (!/^試し-.+\.e2e\.[a-z]+$/u.test(name)) continue;
      const owner = tryFileOwner(name, fs.readFileSync(`${dir}/${name}`, 'utf8'));
      if (!owner) fail(`${dir}/${name}: ${TRY_UNKNOWN}`);
      else if (owner.stage === stage) fail(`${dir}/${name} が残っている${name.endsWith('.ts') ? '' : '(.ts でないので、このスキルは消さない。e2e のフォルダの外に移す)'}`);
    }
  }],
];

// 条件を順にすべて確かめ、条件ごとの終了コードを決める。出力は、終わりにまとめて出す。
const lines = [];
const codes = [];
let reason = '';
for (const [name, cond] of CONDITIONS) {
  errors = [];
  let code;
  try { cond(); code = errors.length > 0 ? 1 : 0; } catch (e) {
    code = 2;
    errors.push(e.message);
    if (!reason) reason = `終わりの条件 ${name}: ${e.message}`;
  }
  lines.push(...notes.splice(0), ...errors, `終わりの条件 ${name}: 終了コード ${code}`);
  codes.push(code);
}
// 呼び出しの誤りと不合格を分けて返すため、2 を 1 より先に見る。
const total = codes.includes(2) ? 2 : codes.includes(1) ? 1 : 0;
if (total === 2) console.error(`呼び出しの誤りか読むファイルがない: ${maskText(reason)}`);
// 仕分けや確かめる文から写した字にパスワードがあっても出さないため。
for (const l of lines) console.log(maskText(l));
// 中止の理由に、終了コードが 0 でなかった条件の名前を並べ、終了コードが 2 のときは、読めなかった理由を添える。
if (total !== 0) {
  const bad = CONDITIONS.map(([name], k) => [name, codes[k]]).filter(([, c]) => c !== 0).map(([name]) => name);
  abortLines(`終わりの条件 ${bad.join('、')} の終了コードが 0 でない${total === 2 ? `(${maskText(reason)})` : ''}`);
}
process.exit(total);
