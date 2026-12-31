#!/usr/bin/env node
// 目的: measure-screens.mjs の、試す利用者の選び方(権限のグループの利用者だけ、決まらない画面はすべての利用者)と、同じフォルダの sample-app/ と環境変数 SCREEN_MEASURE_E2E_NODE_MODULES があるときの実際のブラウザでの測定(別の利用者で開ける、どの利用者でも開けない画面は理由つきで書く、元の結果を書き換えない)を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../measure-screens.mjs、同じフォルダの sample-app/(あるときだけ)、環境変数 SCREEN_MEASURE_E2E_NODE_MODULES のフォルダ
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { candidates, missedReason } from '../measure-screens.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.join(HERE, 'sample-app');
const MODULES = process.env.SCREEN_MEASURE_E2E_NODE_MODULES;
const SKIP = AJV_SKIP || (!fs.existsSync(SAMPLE) ? '同じフォルダに sample-app/ がない' : !MODULES || !fs.existsSync(MODULES) ? '環境変数 SCREEN_MEASURE_E2E_NODE_MODULES がない(e2e の node_modules を指す)' : false);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'measure-screens-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

test('試す利用者は、権限のグループの利用者だけにし、決まらない画面はすべての利用者にする', () => {
  const users = [{ name: 'a', role: '店員' }, { name: 'b', role: '店長' }, { name: 'c', role: '店員' }];
  assert.deepEqual(candidates(users, '店員').map((u) => u.name), ['a', 'c']);
  assert.deepEqual(candidates(users, null).map((u) => u.name), ['a', 'b', 'c']);
  assert.deepEqual(candidates(users, '管理者'), []);
});

test('実際のブラウザで、画面ごとに利用者を選んで測り、開けない画面は理由を書き、元の結果を書き換えない', { skip: SKIP, timeout: 900000 }, () => {
  const root = path.join(tmp, 'app');
  fs.cpSync(SAMPLE, root, { recursive: true });
  fs.mkdirSync(path.join(root, 'e2e', 'secrets'), { recursive: true });
  const pw = () => crypto.randomBytes(8).toString('hex');
  fs.writeFileSync(path.join(root, 'e2e', 'secrets', 'users.env'), [`E2E_USER_STAFF_ID=staff01`, `E2E_USER_STAFF_ROLE=店員`, `E2E_USER_STAFF_PASSWORD=${pw()}`, `E2E_USER_MANAGER_ID=mgr01`, `E2E_USER_MANAGER_ROLE=店長`, `E2E_USER_MANAGER_PASSWORD=${pw()}`, ''].join('\n'));
  fs.symlinkSync(MODULES, path.join(root, 'e2e', 'node_modules'));
  const temp = path.join(tmp, 'temp');
  fs.mkdirSync(temp);
  // 店長の画面 /admin/users は、権限のグループが決まらない画面として、すべての利用者を順に試す
  fs.writeFileSync(path.join(temp, '画面の権限.json'), JSON.stringify({
    判定した画面: [{ 画面のパス: '/orders/search', 権限のグループ: '店員', ファイル: 'docs/認可の設計.md', 行: 5, 引用: '- 店員は、注文の検索(/orders/search)と注文の一覧(/orders/plain)を開ける。' }],
    決まらない画面: [{ 画面のパス: '/admin/users', 理由: '候補の行が 0 件' }, { 画面のパス: '/nobody/zone', 理由: '候補の行が 0 件' }],
  }));
  const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright') };
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'measure-screens.mjs'), root, path.join(root, 'e2e'), temp], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  const list = JSON.parse(fs.readFileSync(path.join(temp, '測定の一覧.json'), 'utf8'));
  const shot = Object.fromEntries(list.測った画面.map((s) => [s.画面のパス, s]));
  assert.equal(shot['/orders/search'].利用者.名前, 'staff');
  assert.equal(shot['/admin/users'].利用者.名前, 'manager');
  assert.equal(shot['/admin/users'].利用者.権限のグループ, null);
  assert.ok(fs.existsSync(path.join(temp, shot['/admin/users'].写真ファイル)));
  assert.deepEqual(list.測れなかった画面.map((m) => m.画面のパス), ['/nobody/zone']);
  assert.deepEqual(list.測れなかった画面[0].試した利用者, ['manager', 'staff']);
  assert.match(list.測れなかった画面[0].理由, /どの利用者でも開けなかった.*権限のグループが「決まらない」\(候補の行が 0 件\)/);
  // 開けなかった試行の JSON と写真は残らない
  assert.deepEqual(fs.readdirSync(path.join(temp, '測定')).filter((f) => f.includes('nobody') || f.includes('-staff') && f.startsWith('002')), []);
});

test('開けなかった画面の理由は、利用者ごとの応答の状態と最後の画面のパスと見出しを持ち、全員が応答 500 のときだけ、画面の開き方による見込みを書く', () => {
  const reasons = ['staff: 応答の状態が 500 だった', 'mgr: 応答の状態が 500 だった'];
  const last = { パス: '/sales/ords001', 見出し: 'Internal Server Error' };
  const all500 = missedReason(reasons, [{ 名前: 'staff', 状態: 500 }, { 名前: 'mgr', 状態: 500 }], last);
  assert.match(all500, /利用者ごとの応答の状態: staff=500、mgr=500/);
  assert.match(all500, /最後に表示された画面のパス: \/sales\/ords001、見出し: 「Internal Server Error」/);
  assert.match(all500, /権限でなく、画面の開き方\(引数が要る、別の画面から開くなど\)による見込み。画面のパスに要る引数を付けて渡すと測れる/);
  const mixed = missedReason(reasons, [{ 名前: 'staff', 状態: 500 }, { 名前: 'mgr', 状態: 403 }], last);
  assert.ok(!mixed.includes('見込み'));
  assert.ok(!mixed.includes('決まらない'));
  assert.match(missedReason(reasons, [], null, '候補の行が 0 件'), /権限のグループが「決まらない」\(候補の行が 0 件\)ので、ログインできる利用者を順に試した/);
});
