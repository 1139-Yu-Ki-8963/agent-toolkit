#!/usr/bin/env node
// 目的: photograph-screens.mjs が、写真を撮れない前提(画面のパスがない、e2e/ がない)で確かめをしないと写真の一覧.json に書くこと、画面を開く関数を差し替えたときに、権限のグループの利用者を順に試して前と後の写真を撮り、開けない画面があると確かめをしないこと、色の比を測った要素から作ること、呼び出しの誤りで終了コード 2 になることと、同じフォルダの sample-app/ と環境変数 SCREEN_MEASURE_E2E_NODE_MODULES がそろうときの実際のブラウザでの前と後の写真を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../photograph-screens.mjs、../../SKILL.md、../../references/ の 写真の一覧.schema.json と 画面の権限.schema.json と 測定の生の結果.schema.json と、あるときだけ 直しの案.schema.json と 測った値.schema.json、同じフォルダの sample-app/(あるときだけ)、環境変数 SCREEN_MEASURE_E2E_NODE_MODULES のフォルダ
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { candidates, groupElements, photographBeforeAfter, photographForCheck, prepare, readList, toContrast, WIDTHS } from '../photograph-screens.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, '..', 'photograph-screens.mjs');
const SAMPLE = path.join(HERE, 'sample-app');
const MODULES = process.env.SCREEN_MEASURE_E2E_NODE_MODULES;
const SKIP_BROWSER = !fs.existsSync(SAMPLE) ? '同じフォルダに sample-app/ がない' : !MODULES || !fs.existsSync(MODULES) ? '環境変数 SCREEN_MEASURE_E2E_NODE_MODULES がない(e2e の node_modules を指す)' : false;
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'photograph-screens-'));
process.on('exit', () => fs.rmSync(base, { recursive: true, force: true }));
const dir = (name) => { const d = fs.mkdtempSync(path.join(base, `${name}-`)); return d; };
const USERS = [{ name: 'staff', role: '店員' }, { name: 'manager', role: '店長' }];
const access = (judged, undecided = []) => ({ 判定した画面: judged.map(([p, g]) => ({ 画面のパス: p, 権限のグループ: g, ファイル: 'docs/a.md', 行: 1, 引用: `${p}` })), 決まらない画面: undecided.map((p) => ({ 画面のパス: p, 理由: '候補の行が 0 件' })) });
// 直しの案.json の形のファイル(fixing-ui-against-design-md の references/)が決める欄をすべて持つ直しの案
const plan = (status) => ({ folder: '/r', project: '/p', files: [{ path: '/p/a.css', file: 'a.css', guessed: false, status, edits: '/t/1.json', fixes: [{ number: 1, line: 1, change: '色を変える' }] }], unresolved: [] });
// 要素の見た目の欄。測った値.json の形のファイルが決める欄をすべて持つ
const look = (fg, bg) => ({ ...Object.fromEntries(['書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み'].map((k) => [k, { 値: '0px', css: null }])), 背景の色: { 値: bg, css: null }, 文字の色: { 値: fg, css: null } });
// 画面を開く関数の差し替え。開ける(利用者, 画面)の組を持ち、開けたときは写真の本物のファイルを書く。呼ばれた順を記録する
function fakeOpen(openable, calls = []) {
  return async (o) => {
    calls.push(`${o.user}:${o.screen}:${o.name}:${o.width}`);
    const ok = openable.some(([u, s]) => u === o.user && s === o.screen);
    fs.mkdirSync(o.outDir, { recursive: true });
    fs.writeFileSync(path.join(o.outDir, `${o.name}.json`), '{}');
    if (!ok) return { code: 1, reason: '権限がない', result: null };
    fs.writeFileSync(path.join(o.outDir, `${o.name}.png`), 'png');
    const el = (tag, classes, text, fg, bg) => ({ タグ: tag, クラス: classes, 種類の属性: null, 文字: text, 独自のタグ: false, 祖先のタグ: [], 見た目: look(fg, bg) });
    return { code: 0, result: { 要素: [el('body', [], '', 'rgb(0, 0, 0)', 'rgb(255, 255, 255)'), el('p', ['note'], '注', 'rgb(153, 153, 153)', 'rgb(255, 255, 255)'), el('span', [], '重なり', 'rgb(0, 0, 0)', 'rgba(0, 0, 0, 0)')] }, photoPath: path.join(o.outDir, `${o.name}.png`) };
  };
}
const setup = (t, screensJson) => { fs.writeFileSync(path.join(t, '画面の権限.json'), JSON.stringify(screensJson)); };
const listOf = (t, over = {}) => { const l = { 確かめる: true, 理由: null, e2e: path.join(t, 'e2e'), 画面のパス: [], 画面: [], 開けなかった画面: [], 元に戻した番号: [], 元に戻したファイル: [], 写真の保存先: null, ...over }; fs.writeFileSync(path.join(t, '写真の一覧.json'), JSON.stringify(l)); return l; };

test('権限のグループがあるときは、そのグループの利用者だけを試し、決まらないときは、すべての利用者を試す', () => {
  assert.deepEqual(candidates(USERS, '店長').map((u) => u.name), ['manager']);
  assert.deepEqual(candidates(USERS, null).map((u) => u.name), ['staff', 'manager']);
});

test('画面のパスがないときは、写真の確かめをしない理由を 写真の一覧.json に書く', { skip: AJV_SKIP }, async () => {
  const t = dir('p0');
  const r = await prepare({ project: path.join(t, 'proj'), tmp: t, screens: [] });
  assert.equal(r.code, 5);
  const l = readList(t);
  assert.equal(l.確かめる, false);
  // 記録した理由に、確かめなかったか開けなかった原因が出ることを確かめるため
  assert.match(l.理由, /画面のパスが、依頼の文にない/);
});

test('e2e/ がないときは、写真の確かめをしない理由に e2e/ がないことを書く', { skip: AJV_SKIP }, async () => {
  const t = dir('p1');
  const r = await prepare({ project: path.join(t, 'proj'), tmp: t, screens: ['/a'] });
  assert.equal(r.code, 5);
  // 記録した理由に、確かめなかったか開けなかった原因が出ることを確かめるため
  assert.match(readList(t).理由, /e2e\/ の仕組みがない/);
});

test('e2e/ があり、権限の材料を集められたときは、確かめる', { skip: AJV_SKIP }, async () => {
  const t = dir('p2');
  const proj = path.join(t, 'proj');
  fs.mkdirSync(path.join(proj, 'e2e', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'e2e', 'lib', 'run-e2e.mjs'), '');
  fs.writeFileSync(path.join(proj, 'e2e', 'e2e.config.ts'), '');
  let args = null;
  const r = await prepare({ project: proj, tmp: t, screens: ['/a', '/b'], collect: (a) => { args = a; return { status: 0, stderr: '' }; } });
  assert.equal(r.code, 0);
  assert.deepEqual(args.screens, ['/a', '/b']);
  assert.equal(readList(t).確かめる, true);
  const bad = await prepare({ project: proj, tmp: t, screens: ['/a'], collect: () => ({ status: 2, stderr: '理由: 準備情報を読めない\n' }) });
  assert.equal(bad.code, 5);
  // 記録した理由に、確かめなかったか開けなかった原因が出ることを確かめるため
  assert.match(readList(t).理由, /権限の材料を集められない\(理由: 準備情報を読めない\)/);
});

test('前は、権限のグループの利用者を順に試して開け、後は、前に開けた利用者で開く', { skip: AJV_SKIP }, async () => {
  const t = dir('ba');
  listOf(t);
  setup(t, access([['/admin', '店長'], ['/search', '店員']], ['/any']));
  const calls = [];
  const open = fakeOpen([['manager', '/admin'], ['staff', '/search'], ['manager', '/any']], calls);
  const r = await photographBeforeAfter({ mode: '前', project: t, tmp: t, open, users: USERS });
  assert.equal(r.code, 0, r.reason);
  const l = readList(t);
  assert.deepEqual(l.画面.map((s) => [s.画面のパス, s.利用者, s.権限のグループ, s.前の写真]), [['/admin', 'manager', '店長', '写真/前-001.png'], ['/search', 'staff', '店員', '写真/前-002.png'], ['/any', 'manager', '店長', '写真/前-003.png']]);
  // 決まらない画面は、すべての利用者を順に試すので、staff が先に試され、開けずに manager で開く
  assert.ok(calls.indexOf('staff:/any:前-003:1280') < calls.indexOf('manager:/any:前-003:1280'));
  assert.ok(fs.existsSync(path.join(t, '写真', '前-001.png')));
  assert.ok(!fs.existsSync(path.join(t, '写真', '前-001.json')));
  fs.writeFileSync(path.join(t, '直しの案.json'), JSON.stringify(plan('書く')));
  const after = await photographBeforeAfter({ mode: '後', project: t, tmp: t, open: fakeOpen([['manager', '/admin'], ['staff', '/search'], ['manager', '/any']]), users: USERS });
  assert.equal(after.code, 0);
  assert.deepEqual(readList(t).画面.map((s) => s.後の写真), ['写真/後-001.png', '写真/後-002.png', '写真/後-003.png']);
});

test('開けない画面が 1 つでもあるときは、写真の確かめをしない', { skip: AJV_SKIP }, async () => {
  const t = dir('miss');
  listOf(t);
  setup(t, access([['/admin', '店長'], ['/nobody', '店員']]));
  const r = await photographBeforeAfter({ mode: '前', project: t, tmp: t, open: fakeOpen([['manager', '/admin']]), users: USERS });
  assert.equal(r.code, 5);
  const l = readList(t);
  assert.equal(l.確かめる, false);
  // 記録した理由に、確かめなかったか開けなかった原因が出ることを確かめるため
  assert.match(l.理由, /\/nobody/);
  assert.equal(l.開けなかった画面.length, 1);
  assert.ok(!fs.existsSync(path.join(t, '写真', '前-002.png')));
});

test('直したあとに開けなくなった画面は、後の写真を持たず、開けなかった画面に理由を残す。書き換えたファイルがないときは、何もしない', { skip: AJV_SKIP }, async () => {
  const t = dir('broken');
  listOf(t, { 画面のパス: ['/a'], 画面: [{ 画面のパス: '/a', 利用者: 'staff', 権限のグループ: '店員', 前の写真: '写真/前-001.png', 後の写真: null }] });
  setup(t, access([['/a', '店員']]));
  fs.writeFileSync(path.join(t, '直しの案.json'), JSON.stringify(plan('変更なし')));
  const none = await photographBeforeAfter({ mode: '後', project: t, tmp: t, open: fakeOpen([]), users: USERS });
  assert.equal(none.code, 5);
  // 記録した理由に、確かめなかったか開けなかった原因が出ることを確かめるため
  assert.match(none.reason, /書き換えたファイルがない/);
  fs.writeFileSync(path.join(t, '直しの案.json'), JSON.stringify(plan('書く')));
  const r = await photographBeforeAfter({ mode: '後', project: t, tmp: t, open: fakeOpen([]), users: USERS });
  assert.equal(r.code, 6);
  // 記録した理由に、確かめなかったか開けなかった原因が出ることを確かめるため
  assert.match(r.reason, /直したあとに開けなくなった画面がある\(\/a\)/);
  const l = readList(t);
  assert.equal(l.画面[0].後の写真, null);
  // 記録した理由に、確かめなかったか開けなかった原因が出ることを確かめるため
  assert.match(l.開けなかった画面[0].理由, /^直したあとに開けなかった/);
});

test('読む直前に、写真の一覧.json と 画面の権限.json を形のファイルで確かめ、欄の抜けた中身は、画面を開かずに終了コード 2 で止まる', { skip: AJV_SKIP }, () => {
  const run2 = (t) => spawnSync(process.execPath, [SCRIPT, '前', path.join(t, 'proj'), t], { encoding: 'utf8' });
  const a = dir('shape1');
  fs.writeFileSync(path.join(a, '写真の一覧.json'), JSON.stringify({ 確かめる: true }));
  const r1 = run2(a);
  assert.equal(r1.status, 2, r1.stderr);
  // 止まった理由の文に、外れたファイルと原因が出ることを確かめるため
  assert.match(r1.stderr, /^理由: .*写真の一覧\.json が形のファイル 写真の一覧\.schema\.json に合わない.*\nユーザーが次にすること: .+\n$/);
  const b = dir('shape2');
  listOf(b);
  // users.mjs の利用者を読めるようにして、画面の権限.json の確かめまで進める
  fs.mkdirSync(path.join(b, 'e2e', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(b, 'e2e', 'lib', 'users.mjs'), 'export function listLoginUsers() { return []; }\nexport function listUsers() { return []; }\n');
  setup(b, { 判定した画面: [{ 画面のパス: '/a' }], 決まらない画面: [] });
  const r2 = run2(b);
  assert.equal(r2.status, 2, r2.stderr);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(r2.stderr, /画面の権限\.json が形のファイル 画面の権限\.schema\.json に合わない/);
});

test('色の比は、背景が不透明な要素だけ数で出し、透明な背景は null と理由にし、ページの背景を body から取る', () => {
  const { contrast, page_background } = toContrast({ 要素: [] });
  assert.deepEqual(contrast, []);
  assert.equal(page_background, null);
  const el = (tag, text, fg, bg) => ({ タグ: tag, クラス: ['c'], 文字: text, 見た目: { 文字の色: { 値: fg }, 背景の色: { 値: bg } } });
  const out = toContrast({ 要素: [el('body', '', 'rgb(0, 0, 0)', 'rgb(255, 255, 255)'), el('p', '注', 'rgb(153, 153, 153)', 'rgb(255, 255, 255)'), el('span', '重', 'rgb(0, 0, 0)', 'rgba(0, 0, 0, 0)'), el('b', '半', 'rgba(0, 0, 0, 0.5)', 'rgb(255, 255, 255)')] });
  assert.deepEqual(out.contrast.map((c) => [c.selector, c.ratio]), [['p.c', 2.85], ['span.c', null], ['b.c', null]]);
  assert.equal(out.contrast[0].color, '#999999');
  assert.equal(out.contrast[0].background, '#ffffff');
  assert.equal(out.page_background, '#ffffff');
  // open-screen.mjs の測った値は、不透明な色を #rrggbb で持つ
  const hex = toContrast({ 要素: [el('body', '', '#000000', '#ffffff'), el('p', '注', '#999999', '#ffffff'), el('i', '透', '#000000', 'rgba(0, 0, 0, 0)')] });
  assert.deepEqual(hex.contrast.map((c) => [c.selector, c.ratio]), [['p.c', 2.85], ['i.c', null]]);
  assert.equal(hex.page_background, '#ffffff');
});

test('突き合わせは、画面ごとに 3 つの幅で撮り、同じ利用者で開き、測った値.json に書く。開けない画面があるときは、終了コード 1 の理由を返す', { skip: AJV_SKIP }, async () => {
  const t = dir('check');
  listOf(t);
  setup(t, access([['/a', '店長']]));
  const r = await photographForCheck({ project: t, tmp: t, open: fakeOpen([['manager', '/a']]), users: USERS });
  assert.equal(r.code, 0, r.reason);
  const m = JSON.parse(fs.readFileSync(path.join(t, '測った値.json'), 'utf8'));
  assert.deepEqual(m.map((x) => [x.url, x.number, x.width]), WIDTHS.map((w) => ['/a', 1, w]));
  assert.ok(m.every((x) => x.利用者 === 'manager' && fs.existsSync(x.photo)));
  assert.ok(m[0].contrast.length >= 1);
  assert.ok(m.every((x) => x.要素の数 === 3));
  const t2 = dir('check2');
  listOf(t2);
  setup(t2, access([['/nobody', '店員']]));
  const bad = await photographForCheck({ project: t2, tmp: t2, open: fakeOpen([]), users: USERS });
  assert.equal(bad.code, 1);
  // 記録した理由に、確かめなかったか開けなかった原因が出ることを確かめるため
  assert.match(bad.reason, /\/nobody/);
});

test('呼び出しの誤りは、終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す', () => {
  for (const args of [[], ['知らない', '/p', '/t'], ['前', '/p'], ['前', '/p', '/t', '/extra']]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 2, args.join(' '));
    // 標準エラーが、理由と次にすることの行を持つことを確かめるため
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
  }
});

test('コマンドで prepare を実行すると、画面のパスがないときは終了コード 5 で、理由を標準エラーに出す', { skip: AJV_SKIP }, () => {
  const t = dir('cli');
  const r = spawnSync(process.execPath, [SCRIPT, 'prepare', path.join(t, 'proj'), t], { encoding: 'utf8' });
  assert.equal(r.status, 5);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(r.stderr, /理由: 写真の確かめをしない\(画面のパスが、依頼の文にない\)/);
});

// 試験用のアプリを一時フォルダに写し、利用者のファイル(乱数のパスワード)を作り、e2e の node_modules を指す
function prepareApp() {
  const root = path.join(dir('app'), 'app');
  fs.cpSync(SAMPLE, root, { recursive: true });
  fs.mkdirSync(path.join(root, 'e2e', 'secrets'), { recursive: true });
  const rnd = () => crypto.randomBytes(8).toString('hex');
  fs.writeFileSync(path.join(root, 'e2e', 'secrets', 'users.env'), ['E2E_USER_STAFF_ID=staff01', 'E2E_USER_STAFF_ROLE=店員', `E2E_USER_STAFF_PASSWORD=${rnd()}`, 'E2E_USER_MANAGER_ID=mgr01', 'E2E_USER_MANAGER_ROLE=店長', `E2E_USER_MANAGER_PASSWORD=${rnd()}`, ''].join('\n'));
  fs.symlinkSync(MODULES, path.join(root, 'e2e', 'node_modules'));
  return root;
}

test('実際のブラウザで、前と後の写真を撮り、直したあとの写真が直す前と違う', { skip: SKIP_BROWSER || AJV_SKIP, timeout: 900000 }, async () => {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  const root = prepareApp();
  const t = dir('real');
  const pr = await prepare({ project: root, tmp: t, screens: ['/admin/users', '/orders/plain'] });
  assert.equal(pr.code, 0, pr.reason);
  fs.writeFileSync(path.join(t, '画面の権限.json'), JSON.stringify({ 判定した画面: [{ 画面のパス: '/admin/users', 権限のグループ: '店長', ファイル: 'docs/認可の設計.md', 行: 6, 引用: '- 店長は、店員が開ける画面に加えて、ユーザーの管理(/admin/users)を開ける。' }], 決まらない画面: [{ 画面のパス: '/orders/plain', 理由: '候補の行が 0 件' }] }));
  const before = await photographBeforeAfter({ mode: '前', project: root, tmp: t });
  assert.equal(before.code, 0, before.reason);
  const l = readList(t);
  assert.deepEqual(l.画面.map((s) => s.画面のパス), ['/admin/users', '/orders/plain']);
  assert.equal(l.画面[0].利用者, 'manager');
  fs.appendFileSync(path.join(root, 'app', 'public', 'app.css'), '\nh1 { color: #d00000; font-size: 48px; }\n');
  fs.writeFileSync(path.join(t, '直しの案.json'), JSON.stringify(plan('書く')));
  const after = await photographBeforeAfter({ mode: '後', project: root, tmp: t });
  assert.equal(after.code, 0, after.reason);
  for (const s of readList(t).画面) {
    assert.ok(fs.statSync(path.join(t, s.前の写真)).size > 1000);
    assert.notDeepEqual(fs.readFileSync(path.join(t, s.前の写真)), fs.readFileSync(path.join(t, s.後の写真)));
  }
  // ログインの情報の値は、結果のファイルに出ない
  const secrets = fs.readFileSync(path.join(root, 'e2e', 'secrets', 'users.env'), 'utf8').split('\n').filter((x) => /PASSWORD=/.test(x)).map((x) => x.split('=')[1]);
  const text = fs.readFileSync(path.join(t, '写真の一覧.json'), 'utf8');
  for (const s of secrets) assert.ok(!text.includes(s));
  assert.ok(!fs.existsSync(path.join(root, 'e2e', 'cases')));
});

test('画面のパスが / で始まらない(URL)ときは、写真の確かめをしない理由を書く', { skip: AJV_SKIP }, async () => {
  const t = dir('url');
  const r = await prepare({ project: path.join(t, 'proj'), tmp: t, screens: ['http://localhost:3000/login', '/ok'] });
  assert.equal(r.code, 5);
  const l = readList(t);
  // 記録した理由に、確かめなかったか開けなかった原因が出ることを確かめるため
  assert.match(l.理由, /画面のパス http:\/\/localhost:3000\/login が、\/ で始まらない/);
  assert.deepEqual(l.画面のパス, ['/ok']);
});

test('コマンドで 後 を実行すると、直したあとに開けなくなった画面があるときは終了コード 6 で終わる', { skip: AJV_SKIP }, () => {
  const t = dir('cli6');
  listOf(t, { 画面のパス: ['/a'], 画面: [{ 画面のパス: '/a', 利用者: 'staff', 権限のグループ: '店員', 前の写真: '写真/前-001.png', 後の写真: null }] });
  fs.writeFileSync(path.join(t, '直しの案.json'), JSON.stringify(plan('書く')));
  // e2e/ の仕組みがないので、画面は開けない
  const r = spawnSync(process.execPath, [SCRIPT, '後', path.join(t, 'proj'), t], { encoding: 'utf8' });
  assert.equal(r.status, 6, r.stderr);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(r.stderr, /理由: 直したあとに開けなくなった画面がある/);
});

test('実際のブラウザで、突き合わせは、画面ごとに 3 つの幅で写真を撮り、測った値.json に要素ごとの見た目と色の比を書く', { skip: SKIP_BROWSER || AJV_SKIP, timeout: 900000 }, async () => {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  const root = prepareApp();
  const t = dir('realcheck');
  assert.equal((await prepare({ project: root, tmp: t, screens: ['/orders/search'] })).code, 0);
  fs.writeFileSync(path.join(t, '画面の権限.json'), JSON.stringify({ 判定した画面: [{ 画面のパス: '/orders/search', 権限のグループ: '店員', ファイル: 'docs/認可の設計.md', 行: 5, 引用: '- 店員は、注文の検索(/orders/search)と注文の一覧(/orders/plain)を開ける。' }], 決まらない画面: [] }));
  const r = await photographForCheck({ project: root, tmp: t });
  assert.equal(r.code, 0, r.reason);
  const m = JSON.parse(fs.readFileSync(path.join(t, '測った値.json'), 'utf8'));
  assert.deepEqual(m.map((x) => [x.url, x.width]), WIDTHS.map((w) => ['/orders/search', w]));
  assert.ok(m.every((x) => fs.statSync(x.photo).size > 1000 && x.要素の数 > 5));
  assert.ok(m[0].要素.length > 0 && m[0].要素.length <= m[0].要素の数 && m[0].要素.reduce((n, e) => n + e.数, 0) === m[0].要素の数);
  assert.deepEqual([m[1].要素.length, m[2].要素.length], [0, 0]);
  assert.ok(m[0].contrast.some((c) => typeof c.ratio === 'number'));
  // ページの背景が、読めないときの null か、16 進の色かを見る。
  assert.equal(m[0].page_background === null || /^#/.test(m[0].page_background), true);
  assert.ok(!fs.existsSync(path.join(root, 'e2e', 'cases')));
  console.log(`測った値.json の大きさ: ${fs.statSync(path.join(t, '測った値.json')).size} バイト(要素 ${m.map((x) => x.要素の数).join('、')} 件、まとめたあと ${m[0].要素.length} 件)`);
});

test('同じタグ、クラス、見た目の要素は 1 件にまとめて数を持ち、見た目が違う要素は別の件にする', () => {
  const el = (tag, color) => ({ タグ: tag, クラス: ['c'], 種類の属性: null, 文字: 'x', 独自のタグ: false, 見た目: { 文字の色: { 値: color, css: null } } });
  const g = groupElements([el('p', '#000000'), el('p', '#000000'), el('p', '#111111'), el('b', '#000000')]);
  assert.deepEqual(g.map((e) => [e.タグ, e.見た目.文字の色.値, e.数]), [['p', '#000000', 2], ['p', '#111111', 1], ['b', '#000000', 1]]);
});

test('SKILL.md が書く photograph-screens.mjs の動作の名前を、スクリプトがすべて受け付ける', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const skill = fs.readFileSync(path.join(here, '..', '..', 'SKILL.md'), 'utf8');
  // SKILL.md のコマンドから、スクリプトの名前のあとの動作の名前を取り出す。
  const modes = [...new Set([...skill.matchAll(/photograph-screens\.mjs" (\S+)/g)].map((m) => m[1]))];
  assert.ok(modes.length >= 2, modes.join('、'));
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'photograph-modes-'));
  try {
    for (const mode of modes) {
      // prepare のほかは、画面のパスを 1 つ足すと、動作の名前が受け付けられたあとの誤りで止まる(ブラウザを開かない)。
      const extra = mode === 'prepare' ? [] : ['/x'];
      const r = spawnSync(process.execPath, [path.join(here, '..', 'photograph-screens.mjs'), mode, dir, dir, ...extra], { encoding: 'utf8' });
      assert.ok(!r.stderr.includes('引数が、動作と 2 つのフォルダのパスの形でない'), `${mode}: ${r.stderr}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('画面を開く部品に、一時のテストが書いた結果を読む直前に確かめる関数を渡し、形に合わない結果では止まる', { skip: AJV_SKIP }, async () => {
  const t = dir('raw');
  listOf(t);
  setup(t, access([['/admin', '店長']]));
  const raw = path.join(t, '結果.raw');
  const openWith = (value) => async (o) => {
    fs.writeFileSync(raw, JSON.stringify(value));
    o.checkRaw(raw);
    return fakeOpen([['manager', '/admin']])(o);
  };
  assert.equal((await photographBeforeAfter({ mode: '前', project: t, tmp: t, open: openWith({ 開いたか: true, 写真: null }), users: USERS })).code, 0);
  await assert.rejects(photographBeforeAfter({ mode: '前', project: t, tmp: t, open: openWith({ 写真: null }), users: USERS }), /測定の生の結果\.schema\.json に合わない/);
});
