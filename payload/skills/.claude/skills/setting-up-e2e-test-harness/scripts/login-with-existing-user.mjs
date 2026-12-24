#!/usr/bin/env node
// 目的: secrets/users.env の既にある利用者 1 人の ID とパスワードで、アプリに 1 回ログインし、ログインできたかを出す。ID とパスワードの字は、引数にも出力にも出さない。
// 引数: "<e2e のフォルダ>" <名前> "<ログインの API の URL>" <ユーザー名の欄> <パスワードの欄> "<ログインの画面の URL>"か「なし」(<名前> は E2E_USER_<名前>_ID の <名前>)
// 読むもの: <e2e のフォルダ>/secrets/users.env(check-users-env.mjs の readSecrets で読み、値は出さない)
// 書くもの: なし(標準出力に 3 行: 1 行目は状態の数か「応答なし」、2 行目は「形: フォーム」か「形: JSON」、3 行目は「ログイン: できた」か「ログイン: できなかった」)
// 終了コード: 0 はログインできた。1 はログインできなかった(応答がないことと、<名前> の 3 行が users.env にないことを含む)。2 は呼び出しの誤りか、users.env がないか読めない
// ログインの画面の URL が / で始まるときは、ログインの API の URL を元に絶対の URL にして開く。
// ログインの画面の URL があるときは、その画面を取りにいって Cookie を受け、パスワードの欄を持つフォームがあれば、フォームの隠し項目と Cookie を付けて application/x-www-form-urlencoded で送る(転送は、Cookie を付けて 5 回まで追う)。どの応答も状態が 400 より小さく、最後の画面がパスワードの欄のフォームを持たないときを、ログインできたとする。
// 「なし」のときと、フォームがないときは、JSON で送り、状態が 2xx のときをログインできたとする。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSecrets } from './check-users-env.mjs';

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
  let allOk = res.status < 400;
  for (let n = 0; n < 5 && res.status >= 300 && res.status < 400 && res.headers.get('location'); n += 1) {
    at = new URL(res.headers.get('location'), at).toString();
    res = await send(at);
    if (res.status >= 400) allOk = false;
  }
  // 5 回追っても転送が続くときは、最後の画面に着いていないので、できなかったとする
  if (res.status >= 300 && res.status < 400 && res.headers.get('location')) allOk = false;
  return { res, at, allOk };
};

// 1 回ログインし、状態の数か「応答なし」、送った形、ログインできたかを返す。ID とパスワードの字は、返す値に入れない
export async function loginOnce({ url, userField, passField, loginPage, id, password }) {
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
      const { res, allOk } = await follow(first, action);
      const html = res.status < 400 ? await res.text() : '';
      return { status: first.status, shape: 'フォーム', ok: allOk && !hasPasswordForm(html) };
    }
    const res = await send(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cred) });
    return { status: res.status, shape: 'JSON', ok: res.status >= 200 && res.status < 300 };
  } catch {
    return { status: '応答なし', shape: 'JSON', ok: false };
  }
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stop = (reason, next) => {
    console.error(`理由: ${reason}`);
    console.error(`ユーザーが次にすること: ${next}`);
    process.exit(2);
  };
  const [e2e, name, url, userField, passField, loginPage, ...extra] = process.argv.slice(2);
  if (!e2e || !name || !url || !userField || !passField || !loginPage || extra.length > 0) {
    stop('login-with-existing-user.mjs の引数の数が違う', 'node login-with-existing-user.mjs "<e2e のフォルダ>" <名前> "<ログインの API の URL>" <ユーザー名の欄> <パスワードの欄> "<ログインの画面の URL>か なし" の形で実行し直す。');
  }
  if (!fs.existsSync(path.join(e2e, 'secrets', 'users.env'))) {
    stop('既にある利用者でのログインのコマンドを実行できない(secrets/users.env がない)。', '使う人が、secrets/users.env に既にある利用者を E2E_USER_<名前>_ID、E2E_USER_<名前>_ROLE、E2E_USER_<名前>_PASSWORD の 3 行で置くか、権限と形を読める状態に直してから、もう一度依頼する。');
  }
  let user;
  try {
    user = readSecrets(e2e).users.find((u) => u.file === 'users.env' && u.key === name);
  } catch (e) {
    stop(`既にある利用者でのログインのコマンドを実行できない(secrets/users.env を読めない: ${e.code ?? 'ファイルの形が .env の形でない'})。`, '使う人が、secrets/users.env に既にある利用者を E2E_USER_<名前>_ID、E2E_USER_<名前>_ROLE、E2E_USER_<名前>_PASSWORD の 3 行で置くか、権限と形を読める状態に直してから、もう一度依頼する。');
  }
  const finish = (status, shape, ok) => {
    console.log(status);
    console.log(`形: ${shape}`);
    console.log(`ログイン: ${ok ? 'できた' : 'できなかった'}`);
    process.exit(ok ? 0 : 1);
  };
  if (!user) finish('応答なし', 'JSON', false);
  const got = await loginOnce({ url, userField, passField, loginPage, id: user.id, password: user.password });
  finish(got.status, got.shape, got.ok);
}
