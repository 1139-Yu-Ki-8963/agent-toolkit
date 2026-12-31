#!/usr/bin/env node
// 目的: write-html.mjs が、HTML を書き、同じ中身のときは書かず、違う中身のときは --yes がなければ終了コード 3 で止まり、--yes があれば上書きすることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../write-html.mjs、受注の見本/シナリオ-結合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', 'HTMLを作る.mjs');
const def = path.join(here, '..', '..', 'assets', 'シナリオの画面.json');
const json = path.join(here, '受注の見本', 'シナリオ-結合.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-html-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [script, def, ...args], { encoding: 'utf8' });

test('新しい HTML を書き、同じ中身なら書かず、違う中身は --yes がなければ終了コード 3、--yes があれば上書きする', { skip: AJV_SKIP }, () => {
  const html = path.join(tmp, 'o.html');
  assert.equal(JSON.parse(run(json, html).stdout)['変更なし'], false);
  assert.ok(fs.readFileSync(html, 'utf8').startsWith('<!'));
  assert.equal(JSON.parse(run(json, html).stdout)['変更なし'], true);
  fs.appendFileSync(html, 'x');
  const blocked = run(json, html);
  assert.equal(blocked.status, 3);
  assert.deepEqual(JSON.parse(blocked.stdout)['上書きするパス'], [html]);
  assert.equal(run(json, html, '--yes').status, 0);
  assert.equal(JSON.parse(run(json, html).stdout)['変更なし'], true);
});
test('JSON を読めないとき終了コード 1 と理由、引数の誤りは終了コード 2', { skip: AJV_SKIP }, () => {
  const r = run(path.join(tmp, 'なし.json'), path.join(tmp, 'p.html'));
  assert.equal(r.status, 1);
  assert.ok(r.stderr.startsWith('理由:'));
  assert.equal(run('x').status, 2);
});
