#!/usr/bin/env node
// check-test-files.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-test-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-test-files-'));
let failed = 0;
const check = (name, ok, diff) => { if (ok) console.log(`合格: ${name}`); else { failed++; console.log(`失敗: ${name}: ${diff}`); } };
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
const w = (dir, p, s) => { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), s); };
try {
  // 正常: expect を持ち、agent もパスワードの文字列もない。
  const ok = path.join(tmp, 'ok');
  w(ok, 'e2e.config.ts', "export default { cache: 'off', credentials: { admin: { password: process.env.E2E_USER_ADMIN_PASSWORD } } };\n");
  w(ok, 'tests/結合-TC-001.e2e.ts', "import { expect } from 'e2e';\nexpect(1).toBe(1);\n");
  w(ok, 'prep/data.ts', 'export const a = 1;\n');
  const r0 = run(ok, '結合');
  check('違反がないと 0', r0.status === 0 && /問題なし/.test(r0.stdout), `終了コード ${r0.status}、出力 ${r0.stdout.trim()}`);

  // 指摘あり: expect がない、agent を使う、パスワードを文字列で書く、agents を持つ。
  const ng = path.join(tmp, 'ng');
  w(ng, 'e2e.config.ts', "export default { agents: {} };\n");
  w(ng, 'tests/結合-TC-001.e2e.ts', "test('a', async ({ agent }) => { await agent.act('x'); });\n");
  w(ng, 'services/db.ts', "const u = { password: 'abc123' };\n");
  const r1 = run(ng, '結合');
  check('違反があると 1', r1.status === 1, `終了コード ${r1.status}`);
  check('expect がないファイルを出す', /結合-TC-001\.e2e\.ts: expect がない/.test(r1.stdout), r1.stdout.trim());
  check('agent を使うファイルを出す', /結合-TC-001\.e2e\.ts: AI の手順/.test(r1.stdout), r1.stdout.trim());
  check('パスワードの文字列を出す', /services\/db\.ts: パスワードを文字列で書いている/.test(r1.stdout), r1.stdout.trim());
  check('agents を出す', /e2e\.config\.ts: agents を持つ/.test(r1.stdout), r1.stdout.trim());

  // 指摘あり: その工程のテストのファイルが 0 件。
  const r2 = run(ok, '総合');
  check('工程のファイルがないと 1', r2.status === 1 && /tests\/総合-\*\.e2e\.ts がない/.test(r2.stdout), `終了コード ${r2.status}`);

  // 呼び出しの誤り: 工程がない、tests/ がない。
  const r3 = run(ok);
  check('工程がないと 2', r3.status === 2 && r3.stdout.split('\n')[0].startsWith('呼び出しの誤り'), `終了コード ${r3.status}`);
  const none = path.join(tmp, 'none');
  fs.mkdirSync(none);
  const r4 = run(none, '結合');
  check('tests がないと 2', r4.status === 2 && /tests/.test(r4.stdout.split('\n')[0]), `終了コード ${r4.status}`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
