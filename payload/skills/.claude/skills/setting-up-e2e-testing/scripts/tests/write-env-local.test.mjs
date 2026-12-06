#!/usr/bin/env node
// write-env-local.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-env-local.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'env-test-'));
const failures = [];
const check = (name, ok) => { if (!ok) failures.push(name); };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
try {
  const file = path.join(tmp, '.env.local');
  let r = run(tmp, 'admin', 'member-2');
  const text = fs.readFileSync(file, 'utf8');
  check('1 回目は 2 つ書く', r.status === 0 && /書いた変数の数: 2/.test(r.stdout));
  check('変数の名前の形', /^E2E_USER_ADMIN_PASSWORD=E2e-\S{16}$/m.test(text) && /^E2E_USER_MEMBER_2_PASSWORD=/m.test(text));
  check('値を出さない', !text.split('\n').filter(Boolean).some((l) => r.stdout.includes(l.split('=')[1])));
  check('持ち主だけが読める', process.platform === 'win32' || (fs.statSync(file).mode & 0o777) === 0o600);
  r = run(tmp, 'admin', 'viewer');
  const after = fs.readFileSync(file, 'utf8');
  check('既にある行を変えず、ない行だけを足す', r.status === 0 && /書いた変数の数: 1/.test(r.stdout) && after.startsWith(text) && /E2E_USER_VIEWER_PASSWORD=/.test(after));
  r = run(tmp, 'Bad Name');
  check('名前の形が違うと終了コード 2', r.status === 2);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
