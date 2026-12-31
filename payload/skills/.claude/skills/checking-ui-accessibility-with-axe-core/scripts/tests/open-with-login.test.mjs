#!/usr/bin/env node
// 目的: パスで頼まれた画面の URL の作り方、別の画面と権限の誤りの画面の扱い、e2e/ の利用者を順に試すログイン、一時のテストの後始末が、指定どおりかを確かめる
// 引数: なし
// 読むもの: ../decide-inputs.mjs、../run-axe.mjs、../決まり/show-summary.sql、./make-e2e-folder.mjs、../../.tools/node_modules の playwright と chromium。これらが読む references/ と assets/ の形のファイルと部品、.tools/ の Ajv 一式を含む
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { decide } from '../decide-inputs.mjs';
import { canLogin, listUsers, loginState, wrongScreen } from '../run-axe.mjs';
import { TempError } from '../decide-inputs.mjs';
import { inspectScreens } from '../run-axe.mjs';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { makeE2e } from './make-e2e-folder.mjs';

const skill = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tools = path.join(skill, '.tools');
const summarize = (結果, 書いた, 前, 生) => {
  const 一時 = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'summary-'));
  try {
    for (const [name, v] of Object.entries({ inputs: { 前の回の結果: 前 ? 'あり' : null }, result: 結果, 'write-status': 書いた, previous: 前, raw: 生 })) if (v) fs.writeFileSync(path.join(一時, `${name}.json`), JSON.stringify(v));
    return judgeSync({ rules: path.join(skill, 'scripts', '決まり/show-summary.sql'), inputs: { 一時: { 値: 一時 } } }).出す物.表示[0];
  } finally { fs.rmSync(一時, { recursive: true, force: true }); }
};
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'open-with-login-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

function write(dir, file, text) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
}

test('パスの画面は、稼働中の URL の後ろにつなぐ URL と、サーバーの先頭から解く URL の両方を持つ', { skip: AJV_SKIP }, () => {
  const e2e = makeE2e(path.join(tmp, 'e2e-base'), 'http://127.0.0.1:4000/app/');
  const inputs = decide({ url: ['/orders', 'http://example.com/x'], e2e });
  assert.deepEqual(inputs.画面, [
    { id: 'S1', url: 'http://127.0.0.1:4000/app/orders', パス: '/orders', 別のurl: 'http://127.0.0.1:4000/orders' },
    { id: 'S2', url: 'http://example.com/x' },
  ]);
  assert.equal(inputs.e2eのフォルダ, e2e);
  const top = decide({ url: ['/orders'], e2e: makeE2e(path.join(tmp, 'e2e-top'), 'http://127.0.0.1:4000') });
  assert.deepEqual(top.画面, [{ id: 'S1', url: 'http://127.0.0.1:4000/orders', パス: '/orders' }]);
});

test('頼まれた画面かを、移った先と権限の誤りの文で決める。URL で頼まれた画面は、移った先を検査する', () => {
  const at = (p, finalPath, extra = {}) => wrongScreen({ パス: p }, new URL(p, 'http://example.com/').href, { finalUrl: new URL(finalPath, 'http://example.com/').href, password: false, heading: '', body: '', ...extra });
  assert.equal(at('/orders', '/orders/'), null);
  assert.equal(at('/', '/ja'), null);
  assert.equal(at('/orders', '/orders/list'), null);
  assert.equal(at('/orders', '/en-US/orders'), null);
  assert.equal(at('/orders', '/login', { password: true }), 'ログインの画面が出た(/login)');
  assert.equal(at('/', '/login'), '別の画面(/login)に移った');
  assert.equal(at('/orders', '/orders', { heading: '権限がありません' }), '権限の誤りの画面が出た');
  assert.equal(at('/orders', '/orders', { body: 'Unauthorized' }), '権限の誤りの画面が出た');
  assert.equal(at('/orders', '/orders', { body: `${'注文の一覧。'.repeat(40)}Unauthorized` }), null);
  assert.equal(wrongScreen({}, 'http://example.com/orders', { finalUrl: 'http://example.com/login', password: true, heading: '', body: '' }), null);
});

test('利用者は権限のグループごとに 1 人を使い、ログインの状態を取り出したあとに一時のテストを消す', async () => {
  const e2e = path.join(tmp, 'e2e-login');
  assert.equal(canLogin(e2e), false);
  write(e2e, 'e2e.config.ts', '');
  write(e2e, 'lib/users.mjs', "export const users = [];\nexport const loginUsers = [{ name: 'staff-a', role: '店員' }, { name: 'staff-b', role: '店員' }, { name: 'boss', role: '店長' }];\n");
  write(e2e, 'lib/run-e2e.mjs', `import fs from 'node:fs';
const { AXE_LOGIN_USER, AXE_LOGIN_SCREEN, AXE_LOGIN_OUT } = process.env;
if (AXE_LOGIN_USER === 'boss' || AXE_LOGIN_SCREEN !== 'http://example.com/orders') process.exit(1);
if (!fs.existsSync(process.argv[3])) process.exit(1);
fs.writeFileSync(AXE_LOGIN_OUT, JSON.stringify({ cookies: [], origins: [] }));
`);
  assert.equal(canLogin(e2e), true);
  assert.deepEqual(await listUsers(e2e), ['staff-a', 'boss']);
  const work = path.join(tmp, 'work');
  fs.mkdirSync(work);
  assert.deepEqual(await loginState({ e2eDir: e2e, user: 'staff-a', screen: 'http://example.com/orders', tmp: work }), { cookies: [], origins: [] });
  await assert.rejects(loginState({ e2eDir: e2e, user: 'boss', screen: 'http://example.com/orders', tmp: work }), /終了コード 1/);
  assert.deepEqual(fs.readdirSync(work), []);
  assert.ok(!fs.existsSync(path.join(e2e, 'cases')));
});

test('結果の行に、ログインした利用者と、パスワードの欄がある画面の注意を付ける', () => {
  const screen = (id) => ({ id, url: `http://example.com/${id}`, 開けた: true, 違反の数: 0, 要確認の数: 0, 実行した規則の数: 1 });
  const result = { runs: [{ properties: { 件数: { 違反: 0, 要確認: 0, 開けなかった画面: 0 }, 画面: [screen('S1'), screen('S2')] } }] };
  const status = { json: { path: 'a', status: '新しく書いた' }, html: { path: 'b', status: '新しく書いた' } };
  const text = summarize(result, status, null, { screens: [{ id: 'S1', user: 'boss' }, { id: 'S2', password: true }] });
  // 利用者の名前と注意が、その画面の行に付くかを、同じ行の中で見る
  assert.match(text, /S1 .*。利用者 boss でログインして開いた\n/);
  assert.match(text, /S2 .*。パスワードの欄がある画面を、ログインで変わらないまま検査した/);
  assert.ok(!summarize(result, status, null).includes('ログイン'));
});

// ブラウザを起動できないときは、理由を付けて飛ばす
const probe = spawnSync(process.execPath, ['-e', `const {chromium}=require(${JSON.stringify(path.join(tools, 'node_modules', 'playwright'))});chromium.launch().then(b=>b.close()).then(()=>process.exit(0),()=>process.exit(1))`], { encoding: 'utf8', timeout: 60000 });
const SKIP = probe.status === 0 ? false : 'ブラウザを起動できない(道具(.tools/)がないか、サンドボックスがブラウザを止めている)';

async function withApp(run) {
  const page = (body) => `<!doctype html><html lang="ja"><head><title>見本</title></head><body>${body}</body></html>`;
  const server = http.createServer((req, res) => {
    // クッキーの利用者の名前だけで、見る画面を変えるアプリの代わりをする
    const user = /user=([a-z]+)/.exec(req.headers.cookie ?? '')?.[1];
    const send = (body) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page(body)); };
    if (req.url === '/login') return send('<h1>ログイン</h1><input type="password" name="p" aria-label="パスワード">');
    if (req.url === '/forbidden') return send('<h1>権限がありません</h1>');
    if (req.url === '/orders' && user !== 'boss') {
      res.writeHead(302, { location: user ? '/forbidden' : '/login' });
      return res.end();
    }
    return send('<h1>注文の一覧</h1>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

const inputsFor = (screens, e2e) => ({ ツールのフォルダ: tools, 画面の大きさ: { 幅: 1280, 高さ: 800 }, 検査したタグ: ['wcag2a'], ログインの状態: null, e2eのフォルダ: e2e, 一時フォルダ: tmp, 画面: screens });

test('パスで頼まれた画面は、別の画面と権限の誤りの画面を開けなかったにする', { skip: AJV_SKIP || SKIP }, async () => {
  await withApp(async (base) => {
    const { screens } = await inspectScreens(inputsFor([
      { id: 'S1', url: `${base}/orders`, パス: '/orders' },
      { id: 'S2', url: `${base}/forbidden`, パス: '/forbidden' },
      { id: 'S3', url: `${base}/login` },
    ], null));
    assert.deepEqual(screens.map((s) => s.opened), [false, false, true]);
    assert.equal(screens[0].reason, 'ログインの画面が出た(/login)');
    assert.equal(screens[1].reason, '権限の誤りの画面が出た');
    assert.equal(screens[2].password, true);
  });
});

test('ログインの画面が出たら利用者を順に試し、開けた利用者で検査する', { skip: AJV_SKIP || SKIP }, async () => {
  await withApp(async (base) => {
    const calls = [];
    const deps = {
      canLogin: () => true,
      listUsers: async () => ['clerk', 'boss'],
      loginState: async ({ user }) => {
        calls.push(user);
        return { cookies: [{ name: 'user', value: user, domain: '127.0.0.1', path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' }], origins: [] };
      },
    };
    const screens = [{ id: 'S1', url: `${base}/orders`, パス: '/orders' }, { id: 'S2', url: `${base}/login`, パス: '/login' }];
    const raw = await inspectScreens(inputsFor(screens, tmp), deps);
    assert.equal(raw.screens[0].opened, true, raw.screens[0].reason);
    assert.equal(raw.screens[0].user, 'boss');
    assert.equal(raw.screens[1].opened, false);
    assert.ok(raw.screens[1].reason.startsWith('どの利用者でも開けなかった(clerk: ログインしても画面が変わらない。boss: ログインしても画面が変わらない)'));
    assert.deepEqual(calls, ['clerk', 'boss']);
    await assert.rejects(inspectScreens(inputsFor([screens[0]], tmp), { ...deps, limitMs: -1 }), (e) => e instanceof TempError && e.code === 7 && e.message.includes('時間の上限'));
    const late = await inspectScreens(inputsFor([screens[0]], tmp), { ...deps, budgetMs: -1 });
    assert.match(late.screens[0].reason, /時間の上限を超えたので、残りの利用者を試していない/);
  });
});
