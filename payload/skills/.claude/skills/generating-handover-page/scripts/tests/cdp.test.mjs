#!/usr/bin/env node
// 目的: cdp.mjs が、playwright のブラウザの置き場から Chromium を探し、起動できないときは Error を投げるかを確かめる
// 引数: なし
// 読むもの: ../cdp.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { findBrowser, openBrowser, sandboxArgs } from '../cdp.mjs';
import { runByLink } from './kit.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-cdp-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const fake = (...parts) => {
  const file = path.join(tmp, ...parts);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '#!/usr/bin/env node\nprocess.exit(1);\n', { mode: 0o755 });
  return file;
};

test('PLAYWRIGHT_BROWSERS_PATH の、番号の大きい版を使う', () => {
  fake('pw', 'chromium_headless_shell-9', 'x', 'chrome-headless-shell');
  const newer = fake('pw', 'chromium_headless_shell-10', 'x', 'chrome-headless-shell');
  const saved = process.env.PLAYWRIGHT_BROWSERS_PATH;
  process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(tmp, 'pw');
  assert.equal(findBrowser(), newer);
  process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(tmp, 'ない');
  assert.equal(findBrowser(), null, 'ない置き場なら見つからないとする');
  if (saved === undefined) delete process.env.PLAYWRIGHT_BROWSERS_PATH;
  else process.env.PLAYWRIGHT_BROWSERS_PATH = saved;
});

test('サンドボックスを切るのは、Linux の管理者のときだけ', () => {
  assert.deepEqual(sandboxArgs('linux', 0), ['--no-sandbox']);
  assert.deepEqual(sandboxArgs('linux', 1000), []);
  assert.deepEqual(sandboxArgs('darwin', 0), []);
  assert.deepEqual(sandboxArgs('win32', undefined), []);
});

test('起動してすぐ終わる実行ファイルは Error', async () => {
  await assert.rejects(openBrowser(fake('broken')), /ブラウザ/);
});

test('リンクを通して実行しても、ブラウザがなければ 1 で終わる', () => {
  const r = runByLink('cdp.mjs', [], { PLAYWRIGHT_BROWSERS_PATH: path.join(tmp, 'ない') });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  // 前に別の文が出ても見つかるように、行の頭で探す
  assert.match(r.stderr, /^理由: /m);
});
