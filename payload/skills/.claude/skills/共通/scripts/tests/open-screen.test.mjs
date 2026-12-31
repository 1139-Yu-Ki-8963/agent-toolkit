#!/usr/bin/env node
// 目的: open-screen.mjs の、呼び出しの誤りでの終了コード 2、css のファイルの一覧、一時のテストの中身と、同じフォルダの sample-app と環境変数 SCREEN_MEASURE_E2E_NODE_MODULES がそろうときの実際のブラウザでの測定(開ける、権限がなく開けない、どの利用者でも開けない、外の css の値、元のファイルを残さない)を確かめる
// 引数: なし
// 読むもの: ../open-screen.mjs、同じフォルダの sample-app/(あるときだけ)、環境変数 SCREEN_MEASURE_E2E_NODE_MODULES のフォルダ(e2e の node_modules)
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
import { listCssFiles, listLoginUsers, openScreen, testSource } from '../../../共通/scripts/open-screen.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, '..', '../../共通/scripts/open-screen.mjs');
const SAMPLE = path.join(HERE, 'sample-app');
const MODULES = process.env.SCREEN_MEASURE_E2E_NODE_MODULES;
const SKIP = !fs.existsSync(SAMPLE) ? '同じフォルダに sample-app/ がない' : !MODULES || !fs.existsSync(MODULES) ? '環境変数 SCREEN_MEASURE_E2E_NODE_MODULES がない(e2e の node_modules を指す)' : false;
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'open-screen-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

test('引数が足りないときは、終了コード 2 で理由を標準エラーに出す', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--screen', '/x'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /理由: /);
  assert.match(r.stderr, /ユーザーが次にすること: /);
});

test('e2e/ がないときは、書かずに終了コード 2 で、E2E の仕組みを作る案内を返す', async () => {
  const r = await openScreen({ e2eDir: path.join(tmp, 'なし'), screen: '/x', user: 'a', outDir: path.join(tmp, 'o'), name: 'n' });
  assert.equal(r.code, 2);
  assert.match(r.next, /setting-up-e2e-test-harness/);
});

test('css のファイルの一覧は、外のフォルダと e2e/ を除く', () => {
  const root = path.join(tmp, 'p');
  for (const f of ['public/a.css', 'node_modules/k/k.css', 'vendor/v.css', 'e2e/work/x.css', 'src/b.scss']) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), '');
  }
  // フォルダを読む順は環境で変わるので、並べてから比べる
  assert.deepEqual(listCssFiles(root).sort(), ['public/a.css', 'src/b.scss']);
});

test('一時のテストは、ジョブの JSON を環境変数で受け、ログインの情報の語を持たない', () => {
  const src = testSource();
  assert.ok(src.includes('SCREEN_MEASURE_JOB'));
  assert.ok(src.includes('session: job.user'));
  assert.ok(!/password|credentials/i.test(src));
});

// 試験用のアプリを一時フォルダに写し、利用者のファイル(乱数のパスワード)を作り、e2e の node_modules を指す
function prepare() {
  const root = path.join(tmp, 'app');
  fs.cpSync(SAMPLE, root, { recursive: true });
  fs.mkdirSync(path.join(root, 'e2e', 'secrets'), { recursive: true });
  const rnd = () => crypto.randomBytes(8).toString('hex');
  fs.writeFileSync(path.join(root, 'e2e', 'secrets', 'users.env'), [`E2E_USER_STAFF_ID=staff01`, `E2E_USER_STAFF_ROLE=店員`, `E2E_USER_STAFF_PASSWORD=${rnd()}`, `E2E_USER_MANAGER_ID=mgr01`, `E2E_USER_MANAGER_ROLE=店長`, `E2E_USER_MANAGER_PASSWORD=${rnd()}`, ''].join('\n'));
  fs.symlinkSync(MODULES, path.join(root, 'e2e', 'node_modules'));
  return root;
}

test('実際のブラウザで、開ける画面を測り、権限がない利用者では開けず、どの利用者でも開けない画面は理由を書く', { skip: SKIP, timeout: 600000 }, async () => {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  const root = prepare();
  const e2e = path.join(root, 'e2e');
  const out = path.join(tmp, 'out');
  const users = await listLoginUsers(e2e);
  // 利用者の並びは確かめる対象でないので、並べてから比べる
  assert.deepEqual(users.map((u) => u.role).sort(), ['店員', '店長']);
  const staff = users.find((u) => u.role === '店員').name;
  const manager = users.find((u) => u.role === '店長').name;
  const secretText = fs.readFileSync(path.join(e2e, 'secrets', 'users.env'), 'utf8');
  // = の後ろの値だけが、出力に漏れてはいけない文字なので、パスワードの行から値を取り出す
  const secrets = secretText.split('\n').filter((l) => /PASSWORD=/.test(l)).map((l) => l.split('=')[1]);

  const a = await openScreen({ e2eDir: e2e, screen: '/orders/search', user: staff, outDir: out, name: 'search', projectDir: root });
  assert.equal(a.code, 0, a.reason);
  assert.ok(a.result.要素.length > 5);
  const kit = a.result.要素.find((e) => e.タグ === 'button' && e.クラス.includes('btn-primary'));
  assert.equal(kit.見た目.背景の色.値, '#1a5fb4');
  assert.equal(kit.見た目.背景の色.css.種類, '外の css');
  const plain = a.result.要素.find((e) => e.タグ === 'th');
  assert.equal(plain.見た目.背景の色.css.種類, '案件の css');
  assert.ok(fs.statSync(a.photoPath).size > 1000);
  assert.ok(a.result.要素.some((e) => e.独自のタグ && e.タグ === 'x-button'));
  // 戻り値の欄「最後の見出し」は、結果の JSON の欄を増やさず、開けた画面の動きも変えない
  assert.equal(typeof a.最後の見出し, 'string');
  assert.ok(!('最後の見出し' in a.result));
  assert.ok(!('最後の見出し' in JSON.parse(fs.readFileSync(a.jsonPath, 'utf8'))));

  const b = await openScreen({ e2eDir: e2e, screen: '/admin/users', user: staff, outDir: out, name: 'admin-staff', projectDir: root });
  assert.equal(b.code, 1);
  assert.match(b.reason, /403|権限/);
  assert.equal(typeof b.最後の見出し, 'string');
  const c = await openScreen({ e2eDir: e2e, screen: '/admin/users', user: manager, outDir: out, name: 'admin-manager', projectDir: root });
  assert.equal(c.code, 0, c.reason);
  for (const u of [staff, manager]) {
    const d = await openScreen({ e2eDir: e2e, screen: '/nobody/zone', user: u, outDir: out, name: `nobody-${u}`, projectDir: root, measure: false });
    assert.equal(d.code, 1);
    assert.deepEqual(d.result.要素, []);
  }

  // 一時のテストと一時のファイルは残らず、ログインの情報の値は結果のファイルに出ない
  assert.ok(!fs.existsSync(path.join(e2e, 'cases')));
  assert.deepEqual(fs.readdirSync(out).filter((f) => f.startsWith('.')), []);
  for (const f of fs.readdirSync(out).filter((f) => f.endsWith('.json'))) {
    const text = fs.readFileSync(path.join(out, f), 'utf8');
    for (const s of secrets) assert.ok(!text.includes(s));
  }
});
