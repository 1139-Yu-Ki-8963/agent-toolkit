#!/usr/bin/env node
// 目的: place-outputs.mjs が、ファイルをフォルダを作って写し、.mjs を実行できる形にし、secrets/ の下には写さずに 1 で終わることを確かめる。
// 引数: なし
// 読むもの: 1 つ上の place-outputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'place-outputs.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'place-outputs-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  const src = path.join(tmp, 'fill-users-env.mjs');
  fs.writeFileSync(src, '#!/usr/bin/env node\n');
  const dest = path.join(tmp, 'app', 'e2e', 'fill-users-env.mjs');
  assert.equal(run(src, dest).status, 0, '写すのは 0 で終わる');
  assert.equal(fs.readFileSync(dest, 'utf8'), '#!/usr/bin/env node\n', '同じ中身を写す');
  if (process.platform !== 'win32') assert.ok((fs.statSync(dest).mode & 0o111) !== 0, '.mjs を実行できる形にする');
  const html = path.join(tmp, 'a.html');
  fs.writeFileSync(html, '<p></p>\n');
  assert.equal(run(html, path.join(tmp, 'app', 'e2e', 'info', '既存のアカウント.html')).status, 0, 'フォルダがなければ作って写す');
  const r = run(src, path.join(tmp, 'app', 'e2e', 'secrets', 'x.mjs'));
  assert.equal(r.status, 1, 'secrets/ の下は 1');
  assert.ok(!fs.existsSync(path.join(tmp, 'app', 'e2e', 'secrets')), 'secrets/ の下に書かない');
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('place-outputs.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
