#!/usr/bin/env node
// 目的: テスト用の環境と、その環境を作るマシンを確かめて操作する 1 本。動作の名前で分かれる。秘密の値(ID、パスワード)の字は、引数にも出力にも出さない
// 引数: <動作> [動作ごとの引数]...(動作ごとの引数と出力は、下の「動作」の行)
// 読むもの: 動作ごとに渡された JSON、<e2e のフォルダ>/secrets/ の利用者のファイル(値は出さない)、references/ログインの手段.schema.json、assets/package.json、テスト用の DB
// 書くもの: add-users はテスト用の環境の行。measure-login は一時の利用者(終わる前に消す)。long-rows は DB の 2 行(終わる前に消す)。DB を開くときは一時フォルダの lib/data.ts(閉じると消す)
// 終了コード: 0 は動作の成功。1 はログインできない。127 は、要るコマンドがないか、node の版が合わない(標準エラーの「ない物: 」の後ろが、入れる物。入れてよいかは、SKILL.md の「ない物の入れ方」で聞く)。2 は呼び出しの誤りか、読めないか、実行できないか、知らない動作。5 は measure-login がログインできないか一時の利用者を追加できないか消せない、または long-rows が長い行を受け付けないか試していない
// 2 つ以上の step が使う理由: 引数の違い
// 動作:
//   node-version "<使う node のフォルダ>": node の版が assets/package.json の engines の範囲に合うかを確かめ、合うときは版を 1 行出す。0 は合う、127 は版が合わない、2 は呼び出しの誤りか node を実行できない
//   find-users "<利用者の確かめ方の JSON>" "<e2e のフォルダ>": 利用者の表を読むコマンドの出力で、secrets の利用者がテスト用の環境にあるかを確かめ、{"ない利用者"} を出す
//   add-users "<追加する利用者とデータの決定の JSON>" "<e2e のフォルダ>": 決めた追加するコマンドを 1 件ずつ実行し、{"追加した結果", "追加できない利用者"} を出す。find-users と add-users は、0 は確かめたか実行し終えた、2 は呼び出しの誤りか読めないかコマンドを起動できない、127 はコマンドがない
//   login "<e2e のフォルダ>" <名前> "<ログインの API の URL>" <ユーザー名の欄> <パスワードの欄> "<ログインの画面の URL>"か「なし」: users.env の利用者で 1 回ログインし、状態、形、ログインできたかの 3 行を出す。0 はできた、1 はできない、2 は呼び出しの誤りか users.env を読めない。画面にパスワードの欄のフォームがあればフォームで、なければ JSON で送る
//   measure-login "<準備情報の下書きの JSON>" "<ログインの手段.json>" "<e2e のフォルダ>": ログインの前とあとの表ごとの件数を出す。0 は数えた、2 は呼び出しの誤りか数えられない、5 はログインできないか一時の利用者を追加できないか消せない
//   long-rows "<準備情報の下書きの JSON>" "<e2e のフォルダ>": データ.db.checkColumn の列に 1 万字の行を 2 行追加して確かめてから消し、{"表", "列", "受け付けた", "理由"} を出す。0 は受け付けた、2 は呼び出しの誤りか DB に入れない、5 は受け付けないか試していない
import スキル from '../../共通/scripts/スキル.js';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// node:util の parseEnv がない版でも版の確かめまで進めるように、名前を指して import せず、使うときに引く
import util from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';
import { 正規表現に逃がす } from '../../共通/scripts/shared/決まった値.mjs';

// references/ の決まりに入力 1 つを渡し、出す物を返す
const judged = (name, key, value) => judgeSync({ rules: fileURLToPath(new URL(`../references/まとめ.sql/${encodeURIComponent(name)}.sql`, import.meta.url)), inputs: { [key]: { 中身: value } } }).出す物;

// secrets/ の利用者 1 人の ID とパスワード。いないときは undefined。いるかは references/まとめ.sql/利用者がいるか.sql が決める(users.env は 3 行に値がそろうとき。決まり/まとめ.sql/秘密.sql の表 秘_人 と同じ)。値は、コマンドと HTTP に渡すためだけに使う
const secretEnv = (e2e, file) => { const p = path.join(e2e, 'secrets', file); return fs.existsSync(p) ? util.parseEnv(fs.readFileSync(p, 'utf8')) : {}; };
function userIn(e2e, file, name) {
  const env = secretEnv(e2e, file);
  const [id, role, password] = ['ID', 'ROLE', 'PASSWORD'].map((k) => env[`E2E_USER_${name}_${k}`]);
  const state = (v) => (v === undefined ? 'なし' : v === '' ? '空' : 'あり');
  return judged('利用者がいるか', '利用者', { ファイル: file, 値: [id, role, password].map(state) }).いる ? { id, password } : undefined;
}
const shapeOf = (name) => fileURLToPath(new URL(`../references/${encodeURIComponent(name)}.schema.json`, import.meta.url));

// 決めた結果や下書きの JSON を読めないときの、理由と次にすることは references/まとめ.sql/読めない入力.sql が決める
function unreadable(段, file, message) {
  // NUL と片方だけのサロゲートは SQL を通すと変わるので、ファイルの道と文にない私用領域の字に替えて渡し、戻す
  const { 替える: send, 戻す: restore } = 字を替える(file + message);
  const [p] = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/読めない入力.sql', import.meta.url)), inputs: { 誤り: { 中身: { 段, ファイル: send(file), 文: send(message) } } } }).問題;
  return [restore(p.理由), restore(p.直し方), p.終了];
}

// コマンドの終了と利用者の ID の合否は references/まとめ.sql/コマンドと利用者の合否.sql が決める
const succeededRun = (status) => judged('コマンドと利用者の合否', '事実', { 段: '終了', 終了コード: status }).合う;

// ない物があるときの、次にすること。入れる前に、AI がユーザーに聞く
const ASK_AND_INSTALL = 'AI が、SKILL.md の「ない物の入れ方」で、入れてよいかを 1 回だけ聞き、入れてから、この step を続ける。';

// ── node の版 ──
const nodeVersion = (() => {
  const parts = (v) => v.split('.').map(Number);
  // 範囲は、「||」で区切った「^<版>」と「>=<版>」の並びだけを受ける(assets/package.json が使う形)。合否は references/まとめ.sql/node の版の範囲.sql が決める
  function satisfies(version, range) {
    const ones = range.split('||').map((s) => s.trim());
    const { 結果 } = judgeSync({ rules: fileURLToPath(new URL('../references/まとめ.sql/node の版の範囲.sql', import.meta.url)), inputs: { 版: { 中身: { 版: parts(version), 範囲: ones.map((x) => JSON.stringify(x)) } } } }).出す物;
    if (結果 === null) return false;
    if (!結果.形) throw new Error(`engines の範囲「${ones[結果.番]}」が、^<版> か >=<版> の形でない`);
    return true;
  }

  const stop = (code, reason, next) => { console.error(止まる文(reason, next)); process.exit(code); };

  function main(argv) {
    const [dir, ...extra] = argv;
    if (!dir || extra.length > 0) stop(2, 'test-env.mjs node-version の引数の形が違う。', 'node test-env.mjs node-version "<使う node のフォルダ>" の形で実行し直す。');
    const node = path.join(dir, process.platform === 'win32' ? 'node.exe' : 'node');
    const r = spawnSync(node, ['--version'], { encoding: 'utf8' });
    // node の出力「v22.22.3」から、頭の v を除いた版を取り出すため
    const version = /^v(\d+\.\d+\.\d+)/u.exec(r.stdout ?? '')?.[1];
    if (r.error || r.status !== 0 || !version) stop(2, `${node} の版を読めない(${r.error?.code ?? `終了コード ${r.status}`})。`, `${node} をこのマシンで実行できるかを確かめてから、もう一度依頼する。`);
    const range = JSON.parse(fs.readFileSync(new URL('../assets/package.json', import.meta.url), 'utf8')).engines.node;
    if (!satisfies(version, range)) stop(127, `ない物: node(${node} の版 ${version} が、engines の ${range} に合わない)。`, ASK_AND_INSTALL);
    console.log(version);
  }
  return { main, satisfies };
})();

// ── 決まり/まとめ.sql/write-db-crud.sql が書く lib/data.ts の汎用の操作で、テスト用の DB に入る ──
const trialDb = (() => {
  const here = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
  // DB の種類ごとの、操作に渡す接続の欄の名前(決まり/まとめ.sql/write-db-crud.sql が書く Db の型に合わせる)
  const FIELD = { postgres: 'psql', mysql: 'mysql', sqlserver: 'sqlcmd' };

  // 戻り値: { ops, conn, close }。ops は lib/data.ts の操作。kind が project のときは、接続の形を汎用の操作が知らないので null を返す
  async function openTrialDb(info, e2e) {
    const db = info?.categories?.データ?.db ?? {};
    const kind = db.kind?.value;
    const command = String(db.command?.value ?? '').trim();
    // sqlite のファイルのパスは、準備の検査と同じく、e2e のフォルダからのパスで読む
    const file = kind === 'sqlite' ? path.resolve(e2e, command) : null;
    let argv = null;
    try { argv = JSON.parse(command); } catch { /* 配列でないときは、型を null で渡す */ }
    // 接続できる形かは references/まとめ.sql/DB の接続の形.sql が決める。DB のファイルがないまま開くと、空の DB ができて、表がない DB を数えることになる
    const { 結果 } = judged('DB の接続の形', '接続', { 種類: JSON.stringify(kind) ?? '', クライアント: Boolean(FIELD[kind]), 型: Array.isArray(argv) ? argv.map((x) => typeof x) : null, ファイル: file !== null && fs.existsSync(file) });
    if (結果 === 'project') return null;
    if (結果 === '配列') throw new Error(`準備情報の データ.db.command が、コマンドと引数の JSON の配列(${kind} のクライアント)でない`);
    if (結果 === '種類') throw new Error(`準備情報の データ.db.kind「${kind}」が、sqlite、postgres、mysql、sqlserver、project のどれでもない`);
    if (結果 === 'ファイル') throw new Error(`準備情報の データ.db.command の DB のファイル ${command} がない`);
    const conn = kind === 'sqlite' ? { kind, file } : { kind, [FIELD[kind]]: argv };
    const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'e2e-trial-db-'));
    const close = () => fs.rmSync(dir, { recursive: true, force: true });
    try {
      fs.mkdirSync(path.join(dir, 'lib'));
      const r = spawnSync(process.execPath, [path.join(here, '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/write-db-crud.sql', `フォルダ:=${dir}`, `種類:=${kind}`], { encoding: 'utf8' });
      const written = judged('コマンドと利用者の合否', '事実', { 段: '書き出し', 終了コード: r.status, 一行目: (r.stderr || '').split('\n')[0] });
      if (!written.合う) throw new Error(written.文);
      const ops = await import(pathToFileURL(path.join(dir, 'lib', 'data.ts')).href);
      return { ops, conn, close };
    } catch (e) { close(); throw e; }
  }
  return { openTrialDb };
})();

// ── 既にある利用者で 1 回ログインする ──
const login = (() => {
  // HTML の文字参照を見つけ、元の字に戻すため
  const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&';
    if (k === 'lt') return '<';
    if (k === 'gt') return '>';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    try { return String.fromCodePoint(n); } catch { return m; }
  });
  const attrs = (tag) => {
    const o = {};
    // タグの中の字を、引用符の有無を問わず属性の名前と値の組に分けるため
    for (const m of tag.matchAll(/([^\s=\/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
      o[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
    }
    return o;
  };
  // パスワードの欄(type=password)を持つフォームを返す。なければ null。
  const findForm = (html) => {
    // HTML からフォームを 1 つずつ取り出すため。閉じタグがないフォームは末尾までとする
    for (const fm of html.matchAll(/<form\b([^>]*)>([\s\S]*?)(?:<\/form>|$)/gi)) {
      // フォームの中の input のタグを取り出し、欄の属性を調べるため
      const inputs = [...fm[2].matchAll(/<input\b([^>]*)>/gi)].map((x) => attrs(x[1]));
      if (!inputs.some((i) => (i.type ?? '').toLowerCase() === 'password')) continue;
      return { attrs: attrs(fm[1]), hidden: inputs.filter((i) => (i.type ?? '').toLowerCase() === 'hidden' && i.name).map((i) => [i.name, i.value ?? '']) };
    }
    return null;
  };
  const hasPasswordForm = (html) => findForm(html) !== null;

  // Cookie の入れ物。応答の set-cookie を名前ごとに覚え、次の要求に付ける。
  const jar = new Map();
  const keep = (res) => {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  };
  const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const send = async (target, init = {}) => {
    const headers = { ...(init.headers ?? {}) };
    if (jar.size > 0) headers.cookie = cookieHeader();
    const res = await fetch(target, { ...init, headers, redirect: 'manual', signal: AbortSignal.timeout(15000) });
    keep(res);
    return res;
  };
  // 転送を、Cookie を付けて 5 回まで追う。最後の応答と、すべての応答が 400 より小さいかを返す。
  const follow = async (first, base) => {
    let res = first;
    let at = base;
    const statuses = [res.status];
    for (let n = 0; n < 5 && res.status >= 300 && res.status < 400 && res.headers.get('location'); n += 1) {
      at = new URL(res.headers.get('location'), at).toString();
      res = await send(at);
      statuses.push(res.status);
    }
    // 5 回追っても転送が続くかは、ログインの成否を決める事実として返す
    return { res, at, statuses, 転送が残る: Boolean(res.status >= 300 && res.status < 400 && res.headers.get('location')) };
  };

  // ログインできたかと、終了コード、応答がないときの状態と形は references/まとめ.sql/ログインの成否.sql が決める
  const outcome = (facts) => judged('ログインの成否', '応答', facts);
  const succeeded = (facts) => outcome(facts).できた;
  const unanswered = (形) => { const r = outcome({ 形 }); return { status: r.状態, shape: r.送った形, ok: r.できた, code: r.終了 }; };

  // 1 回ログインし、状態の数か「応答なし」、送った形、ログインできたかを返す。ID とパスワードの字は、返す値に入れない
  async function loginOnce({ url, userField, passField, loginPage, id, password }) {
    // 前の呼び出しの Cookie で、ログインできたように見えないようにするため
    jar.clear();
    try {
      const cred = { [userField]: id, [passField]: password };
      let form = null;
      let page = null;
      if (loginPage !== 'なし') {
        const pageUrl = loginPage.startsWith('/') ? new URL(loginPage, url).toString() : loginPage;
        const got = await follow(await send(pageUrl), pageUrl);
        if (got.res.status < 400) {
          const html = await got.res.text();
          form = findForm(html);
          page = got.at;
        }
      }
      if (form) {
        const action = new URL(form.attrs.action || '', page).toString();
        const body = new URLSearchParams([...form.hidden.filter(([k]) => k !== userField && k !== passField), ...Object.entries(cred)]).toString();
        const first = await send(action, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
        const { res, statuses, 転送が残る } = await follow(first, action);
        const html = res.status < 400 ? await res.text() : '';
        return { status: first.status, shape: 'フォーム', ok: succeeded({ 形: 'フォーム', 状態: statuses, 転送が残る, パスワードの欄: hasPasswordForm(html) }) };
      }
      const res = await send(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cred) });
      return { status: res.status, shape: 'JSON', ok: succeeded({ 形: 'JSON', 状態: [res.status] }) };
    } catch {
      return unanswered('応答なし');
    }
  }

  async function main(argv) {
    const stop = (reason, next) => {
      console.error(止まる文(reason, next));
      process.exit(2);
    };
    const [e2e, name, url, userField, passField, loginPage, ...extra] = argv;
    if (!e2e || !name || !url || !userField || !passField || !loginPage || extra.length > 0) {
      stop('test-env.mjs login の引数の数が違う', 'node test-env.mjs login "<e2e のフォルダ>" <名前> "<ログインの API の URL>" <ユーザー名の欄> <パスワードの欄> "<ログインの画面の URL>か なし" の形で実行し直す。');
    }
    if (!fs.existsSync(path.join(e2e, 'secrets', 'users.env'))) {
      stop('既にある利用者でのログインのコマンドを実行できない(secrets/users.env がない)。', '使う人が、secrets/users.env に既にある利用者を E2E_USER_<名前>_ID、E2E_USER_<名前>_ROLE、E2E_USER_<名前>_PASSWORD の 3 行で置くか、権限と形を読める状態に直してから、もう一度依頼する。');
    }
    let user;
    try {
      user = userIn(e2e, 'users.env', name);
    } catch (e) {
      stop(`既にある利用者でのログインのコマンドを実行できない(secrets/users.env を読めない: ${e.code ?? 'ファイルの形が .env の形でない'})。`, '使う人が、secrets/users.env に既にある利用者を E2E_USER_<名前>_ID、E2E_USER_<名前>_ROLE、E2E_USER_<名前>_PASSWORD の 3 行で置くか、権限と形を読める状態に直してから、もう一度依頼する。');
    }
    const finish = ({ status, shape, ok, code = ok ? 0 : 1 }) => {
      console.log(status);
      console.log(`形: ${shape}`);
      console.log(`ログイン: ${ok ? 'できた' : 'できなかった'}`);
      process.exit(code);
    };
    if (!user) finish(unanswered('利用者なし'));
    finish(await loginOnce({ url, userField, passField, loginPage, id: user.id, password: user.password }));
  }
  return { main, loginOnce };
})();

// ── ログインの前とあとの件数 ──
const rows = (() => {
  const { loginOnce } = login;
  const { openTrialDb } = trialDb;
  const TEMP = '一時の利用者';

  const stop = (reason, next, code = 2) => { console.error(止まる文(reason, next)); process.exit(code); };

  // 表ごとの件数を数える関数を返す。DB が 4 つの種類のときは DB の操作で、project のときは、ログインの手段のコマンドで数える
  function counter(db, way) {
    if (db) return () => Object.fromEntries(Object.keys(db.ops.listColumns(db.conn)).map((t) => [t, db.ops.countWhere(db.conn, t)]));
    const cmds = Object.entries(way.件数を数えるコマンド);
    if (!judged('件数を数えるコマンドの有無', '数', cmds.length).受け取る) throw new Error('データ.db.kind が project なのに、ログインの手段の「件数を数えるコマンド」が空');
    return () => Object.fromEntries(cmds.map(([t, argv]) => {
      const r = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8' });
      // 見出しや単位の付いた出力を、件数と読み違えないように、数だけの出力に限る
      // 件数として受け取るかは references/まとめ.sql/件数の出力.sql が決める
      if (!judged('件数の出力', '結果', { 終了コード: r.status, 出力: r.status === 0 ? JSON.stringify(r.stdout.trim()) : null }).受け取る) throw new Error(`表 ${t} の件数を数えるコマンドが、数だけを出して終了コード 0 で終わらない(終了コード ${r.status ?? r.error?.code})`);
      return [t, Number(r.stdout.trim())];
    }));
  }

  async function measure([infoFile, wayFile, e2e]) {
    let info; let way;
    try { info = JSON.parse(fs.readFileSync(infoFile, 'utf8')); way = JSON.parse(fs.readFileSync(wayFile, 'utf8')); } catch (e) { stop(...unreadable('measure-login', `${infoFile} ${wayFile}`, e.message)); }
    const bad = judgeSync({ rules: fileURLToPath(new URL('../references/決めた結果/まとめ.sql/login.sql', import.meta.url)), schemas: { 結果: shapeOf('ログインの手段') }, inputs: { 結果: { パス: wayFile } } }).問題;
    if (bad.length > 0) stop(`ログインの手段が、決めた形に合わない(${bad.map((p) => `${p.場所}: ${p.理由}。直し方: ${p.直し方}`).join('、')})。`, 'アプリのログインの作り(API の URL、欄の名前)を文書に書いてから、もう一度依頼する。');
    const temp = way.利用者 === TEMP;
    const user = temp ? { id: `e2e-${randomBytes(4).toString('hex')}`, password: `Aa1-${randomBytes(18).toString('hex')}` } : null;
    let real = user;
    if (!temp) {
      try { real = userIn(e2e, 'users.env', way.名前); } catch { real = undefined; }
      if (!real) stop(`secrets/users.env から、利用者 ${way.名前} を読めない。`, `secrets/users.env に、E2E_USER_${way.名前}_ID、E2E_USER_${way.名前}_ROLE、E2E_USER_${way.名前}_PASSWORD の 3 行を置いてから、もう一度依頼する。`);
    }
    const env = temp ? { ...process.env, E2E_TEMP_ID: user.id, E2E_TEMP_PASSWORD: user.password } : process.env;
    const runWay = (k) => {
      const r = spawnSync(way[k][0], way[k].slice(1), { encoding: 'utf8', env });
      return { started: !r.error, status: r.status, why: `${k}の終了コードが ${r.status ?? r.error?.code} だった` };
    };
    const out = { 利用者: way.利用者, 状態: '応答なし', 形: 'なし', ログイン: 'できなかった', 前: {}, あと: {}, 増えた表: {}, 理由: 'なし' };
    const reasons = [];
    let db = null;
    let failed = null;
    let added = false;
    try {
      db = await openTrialDb(info, e2e);
      const count = counter(db, way);
      if (temp) {
        const r = runWay('追加するコマンド');
        if (!r.started) throw new Error(r.why);
        added = true;
        if (!succeededRun(r.status)) reasons.push(`一時の利用者を追加できない(${r.why})`);
      }
      if (reasons.length === 0) {
        // 一時の利用者の追加で増えた行を、ログインが書いた行と取り違えないように、追加したあとに前の件数を数える
        out.前 = count();
        const got = await loginOnce({ url: way['ログインの API の URL'], userField: way['ID の欄'], passField: way['パスワードの欄'], loginPage: way.ログインの画面, id: real.id, password: real.password });
        out.状態 = got.status; out.形 = got.shape;
        if (got.ok) {
          out.ログイン = 'できた';
          out.あと = count();
          out.増えた表 = Object.fromEntries(Object.entries(out.あと).filter(([t, n]) => n > (out.前[t] ?? 0)).map(([t, n]) => [t, n - (out.前[t] ?? 0)]));
        } else reasons.push(`ログインできなかった(状態 ${got.status}、形 ${got.shape})`);
      }
    } catch (e) { failed = e; }
    // 途中で止まっても、作った利用者を環境に残さないため
    if (added) { const r = runWay('消すコマンド'); if (!succeededRun(r.status)) reasons.push(`一時の利用者を消せない(${r.why})`); }
    db?.close();
    if (failed) stop(`ログインの前とあとの件数を数えられない(${String(failed.message).split('\n')[0]})。`, '準備情報の データ.db の接続と、ログインの手段のコマンドが、このマシンで実行できるかを確かめてから、もう一度依頼する。');
    if (reasons.length > 0) out.理由 = reasons.join('、');
    console.log(JSON.stringify(out, null, 2));
    process.exitCode = reasons.length > 0 ? 5 : 0;
  }

  async function main(args) {
    if (args.length !== 3 || args.some((a) => a.startsWith('--'))) stop('test-env.mjs measure-login の引数の形が違う。', 'node test-env.mjs measure-login "<準備情報の下書きの JSON>" "<ログインの手段.json>" "<e2e のフォルダ>" の形で実行し直す。');
    await measure(args);
  }
  return { main };
})();

// ── 1 万字の行 ──
async function longRows(argv) {
  const { openTrialDb } = trialDb;
  const stop = (reason, next, code = 2) => { console.error(止まる文(reason, next)); process.exit(code); };
  const [infoFile, e2e, ...extra] = argv;
  if (!infoFile || !e2e || extra.length > 0) stop('test-env.mjs long-rows の引数の形が違う。', 'node test-env.mjs long-rows "<準備情報の下書きの JSON>" "<e2e のフォルダ>" の形で実行し直す。');
  let info;
  try { info = JSON.parse(fs.readFileSync(infoFile, 'utf8')); } catch (e) { stop(...unreadable('long-rows', infoFile, e.message)); }

  // 準備情報の「<表>: <列>」を、表と列に分けるため
  const checkColumn = String(info?.categories?.データ?.db?.checkColumn?.value ?? '');
  // 形と受け付けの合否は references/まとめ.sql/長い行の受け付け.sql が決める
  const passes = (段, facts) => judged('長い行の受け付け', '事実', { 段, ...facts }).合う;
  const formed = passes('形', { 値: checkColumn.replace(/[\0\uD800-\uDFFF]/gu, '.') });
  const [table, column] = formed ? checkColumn.match(/^(.+?)\s*[:：]\s*(.+)$/u).slice(1) : ['なし', 'なし'];
  const finish = (ok, reason, code = ok ? 0 : 5) => { console.log(JSON.stringify({ 表: table, 列: column, 受け付けた: ok ? 'はい' : 'いいえ', 理由: reason }, null, 2)); process.exitCode = code; };

  // 列の型に合う値を、行ごとに違う値で作る。一意の索引の列で、2 行がぶつからないようにするため
  function valueFor(col, head, i) {
    const type = String(col.type).toLowerCase();
    // 型の名前は DB ごとに違う(bool と bit、int と numeric など)ので、名前の一部で同じ種類の型をまとめるため
    if (/bool|^bit/u.test(type)) return kindOf(info) === 'postgres' ? true : 1;
    if (/int|num|dec|real|double|float|serial|money/u.test(type)) return 900000 + i + Math.floor(Math.random() * 90000);
    if (/uuid|uniqueidentifier/u.test(type)) return crypto.randomUUID();
    if (/date|time/u.test(type)) return new Date(Date.UTC(2020, 0, 1, 0, 0, i)).toISOString().slice(0, 19).replace('T', ' ');
    const text = `${head}${i}`;
    return col.maxLength ? text.slice(-col.maxLength) : text;
  }
  const kindOf = (x) => x?.categories?.データ?.db?.kind?.value;

  let db;
  try { db = await openTrialDb(info, e2e); } catch (e) { stop(`テスト用の DB に入れない(${String(e.message).split('\n')[0]})。`, '準備情報の データ.db の接続が、このマシンで実行できるかを確かめてから、もう一度依頼する。'); }
  const start = judged('長い行の受け付け', '事実', { 段: '試す前', 形: formed, DB: Boolean(db) });
  if (!start.合う) { db?.close(); finish(false, start.理由, start.終了); }
  else {
    const head = `E2E-long-${randomBytes(4).toString('hex')}-`;
    let result = null;
    try {
      const { ops, conn } = db;
      const cols = ops.listColumns(conn)[table];
      if (!passes('列', { 列: JSON.stringify(column), ある列: (cols ?? []).map((c) => JSON.stringify(c.name)) })) result = [false, `表 ${table} か列 ${column} が、テスト用の DB にない`];
      else {
        const need = cols.filter((c) => c.name !== column && !c.nullable && !c.hasDefault);
        const before = ops.countWhere(conn, table);
        const sample = ops.selectRows(conn, table)[0];
        const long = (i) => ({ [column]: `${head}${i}-${'長'.repeat(10_000)}` });
        const made = [1, 2].map((i) => ({ ...Object.fromEntries(need.map((c) => [c.name, valueFor(c, head, i)])), ...long(i) }));
        // 決まった値だけを受ける列とほかの表を指す列は、作った値を受け付けないので、今ある行の値でもう 1 回試す(主キーの列は作った値のまま)
        const copied = sample && [1, 2].map((i) => ({ ...Object.fromEntries(need.map((c) => [c.name, c.primaryKey ? valueFor(c, head, i) : sample[c.name]])), ...long(i) }));
        const whys = [];
        for (const rows of [made, copied].filter(Boolean)) {
          const { failed } = ops.insertRows(conn, table, rows);
          ops.deleteRows(conn, table, [{ [column]: { prefix: head } }]);
          if (passes('追加', { 外れた数: failed.length })) { result = [true, 'なし']; break; }
          whys.push(...failed.map((f) => String(f.reason).split('\n')[0].slice(0, 200)));
        }
        result ??= [false, [...new Set(whys)].join('、')];
        if (!passes('残り', { 前: before, 後: ops.countWhere(conn, table) })) result = [false, `試した行を消したあとの件数が、前の ${before} 件と違う`];
      }
    } catch (e) {
      db.close();
      stop(`テスト用の DB で、行の追加と削除を実行できない(${String(e.message).split('\n')[0].slice(0, 200)})。`, '準備情報の データ.db の接続と権限を確かめてから、もう一度依頼する。');
    }
    db.close();
    finish(...result);
  }
}

// ── 利用者を探す、追加する ──
function users(argv) {
  const masker = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../共通/scripts/read-masked.mjs');
  const stop = (reason, next, code = 2) => { console.error(止まる文(reason, next)); process.exit(code); };
  // maxBuffer(64 * 1024 * 1024): 利用者の表の出力は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
  const MAX = 64 * 1024 * 1024;
  // 出力にない利用者を挙げるかは references/まとめ.sql/コマンドと利用者の合否.sql が決める。渡すのは当たったかの真偽だけで、ID の字は渡さない
  // 記号を正規表現の字として扱わせず、ID をそのままの字で探すため
  // ID「1」が「10」に、「tanaka」が「tanaka-2」に当たらないように、前後が名前の字でない所だけを数える
  const has = (text, id) => new RegExp(`(?<![\\w@.+-])${正規表現に逃がす(id)}(?![\\w@+-]|\\.\\w)`, 'u').test(text);

  // read-masked.mjs の出力の、頭の行番号とタブを外した中身だけを取り出すため
  const LINE = /^\s*\d+\t(.*)$/u;

  const [mode, file, e2e, ...extra] = argv;
  if (!['find', 'add'].includes(mode) || !file || !e2e || extra.length > 0) stop('test-env.mjs の find-users か add-users の引数の形が違う。', 'node test-env.mjs <find-users か add-users> "<決めた結果の JSON>" "<e2e のフォルダ>" の形で実行し直す。');
  let dataSpec;
  try { dataSpec = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { stop(...unreadable('users', file, e.message)); }
  const app = path.dirname(path.resolve(e2e));
  try { for (const f of ['users.env', 'generated.env']) secretEnv(e2e, f); } catch { stop(`${e2e}/secrets/ の利用者のファイルを読めない。`, `${e2e}/secrets/ の読み取りの権限を確かめてから、もう一度依頼する。`); }
  const userOf = (name, source) => (source ? [source] : ['users.env', 'generated.env']).map((f) => userIn(e2e, f, name)).find(Boolean);
  // パスで書いたコマンドはアプリのフォルダから、名前だけのコマンドは PATH から探す
  const hasCommand = (name) => {
    const places = /[\\/]/.test(name) ? [path.resolve(app, name)] : (process.env.PATH ?? '').split(path.delimiter).map((d) => path.resolve(app, d, name));
    const ends = process.platform === 'win32' ? ['', ...(process.env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM').split(';')] : [''];
    return places.some((p) => ends.some((e) => fs.existsSync(p + e)));
  };
  const launch = (argv, options = {}) => {
    const r = spawnSync(argv[0], argv.slice(1), { cwd: app, encoding: 'utf8', maxBuffer: MAX, ...options });
    if (r.error?.code === 'ENOENT') stop(`ない物: ${argv[0]}(コマンドがない)。`, ASK_AND_INSTALL, 127);
    if (r.error) stop(`コマンド ${argv[0]} を起動できない(${r.error.code ?? r.error.message})。`, `${argv[0]} をこのマシンで実行できるかを確かめてから、もう一度依頼する。`);
    return r;
  };

  if (mode === 'find') {
    const missing = [];
    if (dataSpec.確かめる利用者.length > 0) {
      const r = launch(dataSpec.読むコマンド);
      // シェルが返す 127 は、コマンドの中で呼ぶコマンドがないこと
      if (r.status === 127) stop(`ない物: ${dataSpec.読むコマンド[0]} が中で呼ぶコマンド(利用者の表を読むコマンドの終了コードが 127 だった)。`, ASK_AND_INSTALL, 127);
      if (!succeededRun(r.status)) stop(`利用者の表を読むコマンド ${dataSpec.読むコマンド[0]} の終了コードが ${r.status} だった。`, 'テスト用の環境が立っているかを確かめてから、もう一度依頼する。');
      for (const name of dataSpec.確かめる利用者) {
        const id = userOf(name)?.id;
        if (!judged('コマンドと利用者の合否', '事実', { 段: 'ID', 状態: id === undefined ? 'なし' : id === '' ? '空' : 'あり' }).合う) stop(`利用者 ${name} が、secrets の 2 つのファイルにない。`, `${e2e}/secrets/users.env に、${name} の 3 行があるかを確かめてから、もう一度依頼する。`);
        if (!judged('コマンドと利用者の合否', '事実', { 段: '出力', 当たった: has(r.stdout, id) }).合う) missing.push(name);
      }
    }
    console.log(JSON.stringify({ ない利用者: missing }, null, 2));
  } else {
    const done = [];
    const cannot = [];
    // 1 件目を追加したあとに、2 件目のコマンドがないことで止まると、入れてからのやり直しで 1 件目を二重に追加するので、実行する前に全件のコマンドの有無を見る
    for (const x of dataSpec.追加するもの) if (x.手段 !== '追加できない' && !hasCommand(x.コマンド[0])) stop(`ない物: ${x.コマンド[0]}(コマンドがない)。`, ASK_AND_INSTALL, 127);
    for (const x of dataSpec.追加するもの) {
      if (x.手段 === '追加できない') { cannot.push({ 名前: x.中身, 理由: x.理由 }); continue; }
      // テスト専用の利用者の値は、コマンドの引数に出さず、環境変数で渡す
      const user = x.種類 === '追加した利用者' ? userOf(x.中身, 'generated.env') : null;
      const options = { env: user ? { ...process.env, E2E_TEMP_ID: user.id, E2E_TEMP_PASSWORD: user.password } : process.env };
      if (x.標準入力のファイル) {
        try { options.input = fs.readFileSync(path.resolve(app, x.標準入力のファイル)); } catch { stop(`標準入力のファイル ${x.標準入力のファイル} を読めない。`, `${x.標準入力のファイル} があるかを確かめてから、もう一度依頼する。`); }
      }
      const r = launch(x.コマンド, options);
      const m = spawnSync(process.execPath, [masker, '--stdin', '--secrets', e2e], { input: `${r.stdout ?? ''}${r.stderr ?? ''}`, encoding: 'utf8', maxBuffer: MAX });
      // 伏せる処理が失敗したときに、伏せていない出力を出さないため
      const out = m.status === 0 ? m.stdout.split('\n').map((l) => LINE.exec(l)?.[1]).filter((l) => l?.trim()).slice(-10).join('\n') : '出力を伏せられないので、出さない';
      done.push({ 名前: x.中身, 手段: x.手段, コマンド: x.コマンド.join(' '), 終了コード: r.status, 出力: out === '' ? 'なし' : out });
    }
    console.log(JSON.stringify({ 追加した結果: done, 追加できない利用者: cannot }, null, 2));
  }
}

export const satisfies = nodeVersion.satisfies;
export const openTrialDb = trialDb.openTrialDb;
export const loginOnce = login.loginOnce;

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) {
  const [action, ...rest] = process.argv.slice(2);
  if (action === 'node-version') nodeVersion.main(rest);
  else if (action === 'find-users') users(['find', ...rest]);
  else if (action === 'add-users') users(['add', ...rest]);
  else if (action === 'login') await login.main(rest);
  else if (action === 'measure-login') await rows.main(rest);
  else if (action === 'long-rows') await longRows(rest);
  else {
    console.error(止まる文('test-env.mjs の動作の名前が違う。', 'node test-env.mjs <node-version か find-users か add-users か login か measure-login か long-rows> ... の形で実行し直す。'));
    process.exit(2);
  }
}
