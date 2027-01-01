#!/usr/bin/env node
// 目的: E2E の土台、テストのデータ、テストの実行の 3 つのスキルの確かめが、同じやり方で TypeScript のコード、表の定義、秘密の値を読むための部品。3 つのスキルが同じ中身の写しを持つ
// 引数: なし(確かめのスクリプトが読む)
// 読むもの: 呼び出し元が関数に渡すファイルと値
// 書くもの: なし
// 終了コード: なし(読み込むだけの部品)
import スキル from './スキル.js';
import { e2ePath, withPublicPrefix, tryFileOwner } from './e2e-layout.mjs';
import { blankCode, judgeSync, 字を替える } from './shared/確かめる.mjs';
import fs from 'node:fs';
import path from 'node:path';
// node:util の parseEnv がない版でも版の確かめまで進めるように、名前を指して import せず、使うときに引く
import util from 'node:util';
import { caseJsonPath, loadCaseFile, caseTable, planTable, matchTables, planFile, matchFile, placeFile, readJson as readJsonShared, heldMap, loadRoleMap, roleMapLine, NO_ROLE_MAP_REASON, rowsOf, screenUrlMap, middleUrlsOf } from './test-cases.mjs';
import { pathToFileURL, fileURLToPath } from 'node:url';

export const INFO = e2ePath('.', 'info/準備情報.json');

export const PROPOSAL = 'テストケースの修正の提案';

export const RESULTS = e2ePath('.', 'work/results/**');

export class Unreadable extends Error {}

export const list = (d) => { try { return fs.readdirSync(d); } catch (e) { throw new Unreadable(`読めない: ${d}(${e.code})`); } };

// 依存の部品と npm の写しと git の中身と、ログインの状態を持つ sessions は、秘密の値を探す範囲から外すために飛ばす。
export const SKIP = /(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$/;

// 要るデータの行から、ほかの工程の行を除いて返す。準備情報はアプリに 1 つで、先に準備した工程の行もデータ.requiredData に残るため。
// ほかの工程の行は、cases/<ほかの工程>/テストケースの場所.json が指すテストケースの JSON の前提条件から作った、文と ID の組に合い、いまの工程の組に合わない行とする。
// どの工程の組にも合わない行は残し、needs の違反にする。ほかの工程の JSON を読めないときも、その工程の行を残す。
export const sameFile = (a, b) => { const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } }; return real(a) === real(b); };

// 読むファイルの拡張子。
// .ts のほかの .mts、.js のような部品からの呼び出しも見るため
export const CODE_EXT = /\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$/;

// 注記と字を空白にする働きは、決まりの SQL の関数 JS空白 と同じ物を使う
export { blankCode };

// 前提条件の「だれ:」の語を、括弧(半角と全角)と鉤括弧の外の「、」で分け、空の語と「ログインしていない」を除いた呼び名の配列を返す。
// 括弧の中の「、」は、1 つの呼び名の説明の中の読点なので、呼び名を分けない。
export function whoNames(pre) {
  const out = [''];
  let depth = 0;
  // 「だれ:」の語だけを 1 字ずつ見て、括弧の中かを見分けるため
  for (const c of pre.match(/だれ: ([^。]+)。/)?.[1] ?? '') {
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === '、' && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s) => s && s !== 'ログインしていない');
}

// 追加の仕方の文の頭の語の 4 つ。ADD_METHODS[2] を「テストの中で作る」として使う。
export const ADD_METHODS = ['e2e の seed で追加する', 'サービスが起動のときに', 'テストの中で作る', '追加できない: '];

// 秘密は secrets/ の 2 つのファイル(users.env は使う人が置く既にある利用者、generated.env はスクリプトが書く追加した利用者)だけに置き、スクリプトだけが読む。
// どちらも、利用者ごとに E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行を持つ。<名前> は英大文字と数字と _、_ROLE はテストケースの「だれ:」の呼び名。
export const SECRET_FILES = [e2ePath('.', 'secrets/users.env'), e2ePath('.', 'secrets/generated.env')];

// 変数の名前から利用者の <名前> と欄を取り出し、形の違う変数を見つけるため
export const USER_VAR = /^E2E_USER_([A-Z0-9_]+)_(ID|ROLE|PASSWORD)$/;

// 2 つのファイルを node:util の parseEnv で読む。ないファイルは、利用者のいないファイルとする。読めないとき(EPERM ほか)は、ファイルと理由の符号を持つ誤りを投げる
// (呼ぶ側が終了コード 2 にし、ユーザーに実行を頼むため)。値は返すだけで、出さない。
// 戻り値: { files: [{ file, exists, pairs }](pairs は [変数の名前, 値] の配列)、users: [{ key, name, role, id, password, file }] }。
// users は users.env が先、ファイルの中は <名前> の順。name は <名前> を英小文字にし、_ を - にした利用者の名前(ログインの状態の名前)。
export function readSecrets() {
  const files = [];
  const users = [];
  for (const file of SECRET_FILES) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') { files.push({ file, exists: false, pairs: [] }); continue; }
      throw new Error(`${file} を読めない(${e.code})`);
    }
    const pairs = Object.entries(util.parseEnv(text));
    files.push({ file, exists: true, pairs });
    const get = (key, k) => pairs.find(([n]) => n === `E2E_USER_${key}_${k}`)?.[1] ?? '';
    // 利用者を、ファイルの中の <名前> の順に 1 人ずつ数えるため
    const keys = [...new Set(pairs.map(([n]) => n.match(USER_VAR)?.[1]).filter(Boolean))].sort();
    // ログインの状態の名前と、呼び名で利用者を引く lib/users.mjs と同じ名前にするため
    for (const key of keys) users.push({ key, name: key.toLowerCase().replaceAll('_', '-'), role: get(key, 'ROLE'), id: get(key, 'ID'), password: get(key, 'PASSWORD'), file });
  }
  return { files, users };
}

// 利用者の呼び名.json(info/)の、呼び名と役割の対応
export const ROLE_MAP = loadRoleMap('.');

// DB がファイルでないときに、lib/data.ts の listColumns で、表の一覧を DB から取り直す。戻り値は { names }(表の名前の配列)、{ error }(取り直せない理由)、{ skip }(取り直さない理由)のどれか。
export async function listTablesFromDb(info) {
  const db = info?.categories?.データ?.db ?? {};
  const kind = db.kind?.value;
  const command = String(db.command?.value ?? '').trim();
  // DB の種類ごとの、listColumns に渡す db の形(write-db-crud.mjs が書く Db の型)に合わせるため
  const FIELD = { postgres: 'psql', mysql: 'mysql', sqlserver: 'sqlcmd' };
  const field = FIELD[kind];
  // コマンドは、JSON として読めた配列だけを使う
  let argv = null;
  if (field) try { argv = JSON.parse(command); } catch { /* 配列でないときは、決まりが理由を返す */ }
  // 取り直せるかは、決まり 決まり/まとめ.sql/DBの接続.sql が、DB のコマンドを動かす前に決める。NUL と片方だけのサロゲートは、字にない私用領域の字に替えて渡し、戻す
  const name = `${kind}`;
  const { 替える: send, 戻す } = 字を替える(name);
  const 接 = { 種類: typeof kind === 'string' ? send(kind) : null, 名: send(name), 欄: field ? String(field) : null, 型: Array.isArray(argv) ? argv.map((x) => typeof x) : null };
  const { 結果 } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/DBの接続.sql', import.meta.url)), inputs: { 接: { 中身: 接 } } }).出す物;
  if (結果.skip) return 結果;
  if (結果.error) {
    return { error: 戻す(結果.error) };
  }
  const conn = field ? { kind, [field]: argv } : { kind, file: command };
  const dataTs = e2ePath('.', 'lib/data.ts');
  if (!fs.existsSync(dataTs)) return { error: `${dataTs} がない` };
  try {
    const mod = await import(pathToFileURL(path.resolve(dataTs)).href);
    // listColumns を持つかの合否と理由は、決まり 決まり/まとめ.sql/表の一覧の部品の形.sql が決める
    const { 結果: 部品 } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/表の一覧の部品の形.sql', import.meta.url)), inputs: { 部品: { 中身: { 道: dataTs, 型: typeof mod.listColumns } } } }).出す物;
    if (部品.error) return 部品;
    return { names: Object.keys(mod.listColumns(conn)) };
  } catch (e) { return { error: `DB の表の一覧を取り直せない(${String(e.message ?? e).split('\n')[0].slice(0, 200)})` }; }
}

export const usage = (m, fix = '記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す') => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };

// フォルダの下のファイルを集める。skip が null のときは、どのフォルダも飛ばさない。
export function walk(roots, skip = SKIP) {
  const out = [];
  const go = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) { if (!skip || !skip.test(p)) for (const n of fs.readdirSync(p)) go(path.join(p, n)); }
    // 大きな結果のファイルを読まないように、10 MB より小さいファイルだけを集めるため
    else if (st.size < 10_000_000) out.push(p);
  };
  roots.forEach(go);
  return out;
}

// 値を囲む ` を外した字と、中身が「<…>」の山かっこのまま(雛形の字のまま)かを見る関数。
// 雛形の山かっこは、値の全体が「<…>」で、引用符の外の中身が日本語の字(ひらがな、かたかな、漢字。語「か」を含む)を持つものとする。
// HTML のタグ(<html lang="ja">)と型(<T>)のような、引用符の外に日本語の字を持たないコードの字と、閉じるタグ「</」を持つ HTML の要素(<button>ログイン</button>)は、雛形の山かっこと見ない。
// 値を囲む ` は、読む人のための飾りで、値の字ではないので外す
export const bare = (v) => String(v ?? '').trim().replace(/^`(.*)`$/u, '$1').trim();

// ファイルのコード(注記を除いた字)が、名前を書き出す(export の const、let、function、async function か、export { … } の中の名前)かを見る。
export const exports = (code, name) => new RegExp(`\\bexport\\s+(?:const|let|var|(?:async\\s+)?function\\*?)\\s+${name}\\b|\\bexport\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`).test(code);

// 決まり 準備の検査/まとめ.sql/counts.sql に渡す事実。automating-e2e-test-execution と、2 つの準備のスキルが使う。引数は counts.json、試しを全件実行したときの report.json、準備情報.json のパス。
// DB がファイルでない(データ.counting.dbFile が「なし」)ときだけ、コマンドで取り直した表の一覧({ names }、{ error }、{ skip } のどれか)を返す。3 つのどれかを読めないときは、コマンドを動かさない。時刻と DB のファイルの表の一覧は、決まりが読む
export async function countFacts(...files) {
  const [counts, run, info] = files.map((p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } });
  if (!counts || !run || !info || String(info.categories?.データ?.counting?.dbFile?.value ?? '').trim() !== 'なし') return {};
  return { 一覧: await listTablesFromDb(info) };
}

// 前提条件の「データ:」のあとの字を、括弧(半角と全角)と鉤括弧の外の「。」で文に分け、末尾の「。」を除いた文の配列を返す(「なし」と空の文を除く)。
// setting-up-e2e-test-data の、要る利用者とデータの一覧を決める step が「データ:」を文ごとに分け、準備情報の データ.requiredData が文ごとに 1 行を持つのと同じ分け方。
export function dataSentences(pre) {
  const out = [''];
  let depth = 0;
  // 前提条件の「データ:」のあとの字だけを文に分けるため
  for (const c of pre.match(/データ: (.+)$/u)?.[1] ?? '') {
    // 括弧と鉤括弧の中の「。」で文を分けないように、深さを数えるため
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === '。' && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s) => s && s !== 'なし');
}

// テストケースの表 t(前提条件の列を持つ { cols, rows })から、呼び名ごとの ID(who)と、「データ:」の文(dataSentences で分けた文)ごとの ID(data)を集める。
// 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形に合わない行と、「データ:」が別の行の ID か「前の行」を指す行は、行ごとに読めないので、提案に回す行として ID を loose に入れる。
// setting-up-e2e-test-data の確かめ needs と、automating-e2e-test-execution の準備の検査 8(アカウント)が、同じ行を提案に回すように、この 1 つを使う。col は呼び出し元が渡す(列がないときに違反を出す)。
export function needsFrom(t, col) {
  const ic = col(t, 'ID');
  const pc = col(t, '前提条件');
  const who = new Map();
  const data = new Map();
  const loose = [];
  const add = (m, k, id) => m.set(k, [...new Set([...(m.get(k) ?? []), id])]);
  if (ic < 0 || pc < 0) return { who, data, loose, formed: 0 };
  let formed = 0;
  for (const r of t.rows) {
    const pre = r[pc] ?? '';
    // 前提条件が決まった形の行だけから呼び名とデータの文を集め、別の行の ID か「前の行」を指す行を提案に回すため
    if (!/^だれ: [^。]+。画面: [^。]+。データ: .+。$/u.test(pre) || /([A-Za-z]+-[0-9]+|前の行)/u.test(pre.replace(/(?:画面|だれ): [^。]+。/gu, ''))) { loose.push(r[ic]); continue; }
    formed++;
    for (const n of whoNames(pre)) add(who, n, r[ic]);
    for (const d of dataSentences(pre)) add(data, d, r[ic]);
  }
  return { who, data, loose, formed };
}

