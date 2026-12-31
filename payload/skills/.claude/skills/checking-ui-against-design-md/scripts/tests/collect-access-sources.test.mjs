#!/usr/bin/env node
// 目的: photograph-screens.mjs の動作 権限の材料 の、文書の中の画面のパスを持つ行の取り出し(前後 2 行、上限)と、権限の材料.json の書き出し(権限のグループ、利用者、画面ごとの候補の行)を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../photograph-screens.mjs と、同じフォルダの sample-app/(あるときだけ)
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
import { MAX_LINES_PER_SCREEN, findLines } from '../photograph-screens.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.join(HERE, 'sample-app');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'collect-access-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

test('画面のパスを持つ文書の行を、前後 2 行つきで集め、上限を超えない。node_modules の中は読まない', () => {
  const root = path.join(tmp, 'p');
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'node_modules', 'k'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'a.md'), ['# 認可', '', '- 店長は、ユーザーの管理(/admin/users)を開ける。', '- 店員は、/orders を開ける。', ...Array.from({ length: 30 }, () => '/many を開ける')].join('\n'));
  fs.writeFileSync(path.join(root, 'node_modules', 'k', 'b.md'), '/admin/users');
  const r = findLines(root, ['/admin/users', '/many', '/none']);
  assert.equal(r[0].候補.length, 1);
  assert.deepEqual([r[0].候補[0].ファイル, r[0].候補[0].行], ['docs/a.md', 3]);
  assert.equal(r[0].候補[0].前後の行.length, 5);
  assert.equal(r[1].候補.length, MAX_LINES_PER_SCREEN);
  assert.deepEqual(r[2].候補, []);
});

test('コマンドは、準備情報の権限のグループと利用者と候補の行を 権限の材料.json に書く', { skip: AJV_SKIP || (!fs.existsSync(SAMPLE) && '同じフォルダに sample-app/ がない') }, () => {
  const root = path.join(tmp, 'app');
  fs.cpSync(SAMPLE, root, { recursive: true });
  fs.mkdirSync(path.join(root, 'e2e', 'secrets'), { recursive: true });
  const pw = () => crypto.randomBytes(6).toString('hex');
  fs.writeFileSync(path.join(root, 'e2e', 'secrets', 'users.env'), `E2E_USER_STAFF_ID=s1\nE2E_USER_STAFF_ROLE=店員\nE2E_USER_STAFF_PASSWORD=${pw()}\n`);
  const t = path.join(tmp, 'temp');
  fs.mkdirSync(t);
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'photograph-screens.mjs'), '権限の材料', root, t, '/admin/users', '/nobody/zone'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(fs.readFileSync(path.join(t, '権限の材料.json'), 'utf8'));
  assert.deepEqual(m.権限のグループ.map((g) => g.名前), ['店員', '店長']);
  assert.deepEqual(m.利用者, [{ 名前: 'staff', 権限のグループ: '店員' }]);
  assert.equal(m.画面ごとの候補の行[0].候補[0].ファイル, 'docs/認可の設計.md');
  assert.deepEqual(m.画面ごとの候補の行[1].候補, []);
  assert.ok(!JSON.stringify(m).includes('PASSWORD'));
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'photograph-screens.mjs'), '権限の材料', root], { encoding: 'utf8' }).status, 2);
});
