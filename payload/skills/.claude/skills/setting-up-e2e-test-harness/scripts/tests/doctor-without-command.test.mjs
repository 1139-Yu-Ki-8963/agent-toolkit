#!/usr/bin/env node
// 目的: 決まり/e2eを動かす.json の行 run-e2e-doctor が、doctor の出力にブラウザの導入のコマンドがないときも、既定の導入のコマンドを出して 5 で終わり(入れてよいかを聞く step へ進む)、--install でそのコマンドを実行し、入れたあとも doctor が 0 でないときだけ 2 で止まることを確かめる
// 引数: なし
// 読むもの: ../決まり/e2eを動かす.json、../../../共通/scripts/shared/e2eを動かす.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'doctor-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const [e2e, bin] = ['e2e', 'bin'].map((n) => { const d = path.join(tmp, n); fs.mkdirSync(d); return d; });
const marker = path.join(tmp, 'npx の引数');
// 偽の npm: 導入のコマンドを書かずに、ブラウザがないと答える。偽の npx が書いた印があれば通る
fs.writeFileSync(path.join(bin, 'npm'), `#!/usr/bin/env node
const ok = require('fs').existsSync(process.env.FAKE_MARKER);
console.log(JSON.stringify({ checks: [{ id: 'browser', status: ok ? 'pass' : 'fail', message: ok ? 'ok' : 'no browser' }] }));
process.exit(process.env.FAKE_STILL_BAD ? 1 : 0);
`, { mode: 0o755 });
fs.writeFileSync(path.join(bin, 'npx'), '#!/usr/bin/env node\nrequire("fs").writeFileSync(process.env.FAKE_MARKER, process.argv.slice(2).join(" "));\n', { mode: 0o755 });
const run = (args, env = {}) => {
  const e = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_MARKER: marker, ...env };
  delete e.PLAYWRIGHT_BROWSERS_PATH;
  return spawnSync(process.execPath, [path.join(HERE, '../../../共通/scripts/shared/e2eを動かす.mjs'), path.join(HERE, '../決まり/e2eを動かす.json'), 'run-e2e-doctor', e2e, ...args], { encoding: 'utf8', env: e });
};

test('導入のコマンドが出力にないときも、入れずに 5 と導入のコマンドを返す', { skip: process.platform === 'win32' }, () => {
  const r = run([]);
  assert.equal(r.status, 5, r.stderr);
  assert.equal(JSON.parse(r.stdout)['ブラウザの入れ方'], 'npm で入れる: npx @e2e-dev/web install chromium');
  assert.equal(fs.existsSync(marker), false, '聞く前に入れない');
});

test('--install は同じコマンドで入れて 0、入れたあとも doctor が 0 でないときは 2', { skip: process.platform === 'win32' }, () => {
  const r = run(['--install']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(marker, 'utf8'), '@e2e-dev/web install chromium');
  fs.rmSync(marker);
  const bad = run(['--install'], { FAKE_STILL_BAD: '1' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /^理由: .*ブラウザを入れたあとも/m);
});
