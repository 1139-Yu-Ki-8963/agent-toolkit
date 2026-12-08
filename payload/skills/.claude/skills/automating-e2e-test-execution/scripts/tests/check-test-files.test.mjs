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
// 手引きの表「画面の一覧とたどり方」。例 1(予約と確定)は予約の一覧と詳細が「はい」、確定の画面が「いいえ」。
const GUIDE = '# 手引き\n\n## 画面の一覧とたどり方\n\n| 画面 | URL | URL で開いてよい | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|---|\n| 予約の一覧 | /reservations?status=open | はい | メニューの「予約」 |\n| 予約の詳細 | `/reservations/:id` | はい | 予約の一覧で番号を押す |\n| 予約の確定 | /reservations/:id/confirm | いいえ | 詳細の「確定する」 |\n';
try {
  // 正常: expect を持ち、agent もパスワードの文字列もなく、URL を開く呼び出しが「はい」の画面の型に当たる。
  const ok = path.join(tmp, 'ok');
  w(ok, 'e2e.config.ts', "export default { cache: 'off', credentials: { admin: { password: process.env.E2E_USER_ADMIN_PASSWORD } } };\n");
  w(ok, '手引き.md', GUIDE);
  w(ok, 'tests/結合-TC-001.e2e.ts', "import { expect } from 'e2e';\nawait app.open(`/reservations/${reservation.id}`);\nexpect(1).toBe(1);\n");
  w(ok, 'tests/fixtures.ts', "export const open = (app) => app.open('/reservations?page=2', { wait: true });\n");
  w(ok, 'tests/auth.setup.e2e.ts', "await app.open('/login');\n");
  w(ok, 'prep/data.ts', 'export const a = 1;\n');
  const r0 = run(ok, '結合');
  check('違反がないと 0', r0.status === 0 && /問題なし/.test(r0.stdout), `終了コード ${r0.status}、出力 ${r0.stdout.trim()}`);
  check('tests/auth.setup.e2e.ts のログインの画面を対象にしない', !/auth\.setup/.test(r0.stdout), r0.stdout.trim());

  // 指摘あり: expect がない、agent を使う、パスワードを文字列で書く、agents を持つ。
  const ng = path.join(tmp, 'ng');
  w(ng, 'e2e.config.ts', "export default { agents: {} };\n");
  w(ng, '手引き.md', GUIDE);
  w(ng, 'tests/結合-TC-001.e2e.ts', "test('a', async ({ agent }) => { await agent.act('x'); });\n");
  w(ng, 'services/db.ts', "const u = { password: 'abc123' };\n");
  const r1 = run(ng, '結合');
  check('違反があると 1', r1.status === 1, `終了コード ${r1.status}`);
  check('expect がないファイルを出す', /結合-TC-001\.e2e\.ts: expect がない/.test(r1.stdout), r1.stdout.trim());
  check('agent を使うファイルを出す', /結合-TC-001\.e2e\.ts: AI の手順/.test(r1.stdout), r1.stdout.trim());
  check('パスワードの文字列を出す', /services\/db\.ts: パスワードを文字列で書いている/.test(r1.stdout), r1.stdout.trim());
  check('agents を出す', /e2e\.config\.ts: agents を持つ/.test(r1.stdout), r1.stdout.trim());

  // 指摘あり(例 2: 在庫の引き当てと決済の順): テストのファイルが「いいえ」の画面を開き、準備の部品が式の引数で URL を開く。
  const url = path.join(tmp, 'url');
  w(url, 'e2e.config.ts', 'export default {};\n');
  w(url, '手引き.md', '## 画面の一覧とたどり方\n\n| 画面 | URL | URL で開いてよい | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|---|\n| 在庫の一覧 | /stocks | はい | メニューの「在庫」 |\n| 決済 | /payments/:id | いいえ | 在庫の詳細の「決済へ」 |\n');
  w(url, 'tests/結合-ST-02.e2e.ts', "import { expect } from 'e2e';\nawait app.open('/stocks');\nawait page.goto(`/payments/${payment.id}`);\nexpect(1).toBe(1);\n");
  w(url, 'services/stock.ts', 'export const go = (app, p) => app.open(p);\n');
  const r5 = run(url, '結合');
  check('URL の違反があると 1', r5.status === 1, `終了コード ${r5.status}`);
  check('「いいえ」の画面の URL を「<ファイル>:<行>: <URL>」で出す', r5.stdout.includes('tests/結合-ST-02.e2e.ts:3: /payments/${payment.id}') && !/結合-ST-02\.e2e\.ts:2:/.test(r5.stdout), r5.stdout.trim());
  check('文字列のリテラルでない引数を出す', /services\/stock\.ts:1: p$/m.test(r5.stdout), r5.stdout.trim());

  // 指摘あり: その工程のテストのファイルが 0 件。
  const r2 = run(ok, '総合');
  check('工程のファイルがないと 1', r2.status === 1 && /tests\/総合-\*\.e2e\.ts がない/.test(r2.stdout), `終了コード ${r2.status}`);

  // 呼び出しの誤り: 工程がない、tests/ がない、手引き.md がない。
  const r3 = run(ok);
  check('工程がないと 2', r3.status === 2 && r3.stdout.split('\n')[0].startsWith('呼び出しの誤り'), `終了コード ${r3.status}`);
  const none = path.join(tmp, 'none');
  fs.mkdirSync(none);
  const r4 = run(none, '結合');
  check('tests がないと 2', r4.status === 2 && /tests/.test(r4.stdout.split('\n')[0]), `終了コード ${r4.status}`);
  fs.rmSync(path.join(url, '手引き.md'));
  const r6 = run(url, '結合');
  check('手引き.md がないと 2', r6.status === 2 && /手引き\.md/.test(r6.stdout.split('\n')[0]), `終了コード ${r6.status}`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
