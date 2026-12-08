#!/usr/bin/env node
// check-test-files.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-test-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-test-files-'));
let failed = 0;
const check = (name, ok, diff) => { if (ok) console.log(`合格: ${name}`); else { failed++; console.log(`失敗: ${name}: ${diff}`); } };
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
const w = (dir, p, s) => { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), s); };
const HEAD = '| ID | 前提条件 | 準備 | 期待結果 |\n|---|---|---|---|\n';

// 例 1(予約と確定): TC-001 は予約の一覧から、TC-002 は予約の詳細から始まる。確定はタイマーで遅れて終わる。
const MD1 = `# 結合のテストケース\n\n${HEAD}`
  + '| TC-001 | だれ: 受付係。画面: 予約の一覧(/reservations?status=open)。データ: 予約が 1 件ある。 | なし | 1. 予約の一覧に「受付」と出る。 |\n'
  + '| TC-002 | だれ: 受付係。画面: 予約の詳細(仮-1)。データ: 予約が 1 件ある。 | なし | 2. 予約の一覧に「確定」と出る。 外した項目: 確定のあとに送る通知の文面(設計書の矛盾。指摘-3) |\n';
const GUIDE1 = '# 手引き\n\n## 画面の一覧とたどり方\n\n| 画面 | URL | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|\n'
  + '| 予約の一覧 | /reservations?status=open | メニューの「予約」 |\n| 予約の詳細 | `/reservations/:id` | 予約の一覧で番号を押す |\n| 予約の確定 | /reservations/:id/confirm | 詳細の「確定する」 |\n\n'
  + '## データの作り方\n\n| データの種類 | 遅れて終わる処理 | 終わったことが分かる値 | 待ちの上限 |\n|---|---|---|---|\n| 予約 | 確定のタイマー | 確定済み | 5 秒 |\n';
const TC1 = [
  "import { expect } from 'e2e';",
  "import { test } from './fixtures.ts';",
  "test('結合-TC-001 予約の一覧', { session: 'desk' }, async ({ app, screen }) => {",
  '  // 前提条件の画面を開く。',
  "  await app.open('/reservations?status=open');",
  '  // 期待結果 1. 予約の一覧に「受付」と出る。',
  "  await expect(screen.getByRole('row', '1')).toContainText('受付');",
  '});',
].join('\n');
const TC2 = [
  "import { expect } from 'e2e';",
  "test('結合-TC-002 予約の確定', { session: 'desk' }, async ({ app, screen, openReservation }) => {",
  '  await app.open(`/reservations/${openReservation.id}`);',
  "  await screen.getByRole('button', '確定する').tap();",
  "  await expect(screen.getByText('確定済み')).toBeVisible({ timeout: 5000 });",
  '  // 期待結果 2. 予約の一覧に「確定」と出る。',
  '  await expect(',
  "    screen.getByRole('row', openReservation.number),",
  "  ).toContainText('確定');",
  '  // 外した項目: 確定のあとに送る通知の文面(設計書の矛盾。指摘-3)。expect にしない。',
  '  await app.clearState();',
  "  await app.open('/login');",
  '});',
].join('\n');
function makeOk(dir) {
  w(dir, 'e2e.config.ts', "export default { cache: 'off', credentials: { desk: { password: process.env.E2E_USER_DESK_PASSWORD } } };\n");
  w(dir, '手引き.md', GUIDE1);
  w(dir, 'テストケース/テストケース-結合.md', MD1);
  w(dir, 'tests/結合-TC-001.e2e.ts', `${TC1}\n`);
  w(dir, 'tests/結合-TC-002.e2e.ts', `${TC2}\n`);
  w(dir, 'tests/fixtures.ts', "export const open = (app, id) => app.open(`/reservations/${id}`, { wait: true });\n");
  w(dir, 'tests/auth.setup.e2e.ts', "await app.open('/login');\nawait app.open('/home');\n");
  w(dir, 'prep/data.ts', 'export const a = 1;\n');
}

try {
  // 正常(例 1): 始まりの画面だけを開き、clearState のあとのログインの画面を開き、確かめる文の値が期待結果か待ちの値で、注記を持つ。
  const ok = path.join(tmp, 'ok');
  makeOk(ok);
  const r0 = run(ok, '結合');
  check('違反がないと 0', r0.status === 0 && /問題なし/.test(r0.stdout), `終了コード ${r0.status}、出力 ${r0.stdout.trim()}`);
  check('tests/auth.setup.e2e.ts の画面を対象にしない', !/auth\.setup/.test(r0.stdout), r0.stdout.trim());

  // 指摘あり: expect がない、agent を使う、パスワードを文字列で書く、agents を持つ。
  const ng = path.join(tmp, 'ng');
  makeOk(ng);
  w(ng, 'e2e.config.ts', "export default { agents: {} };\n");
  w(ng, 'tests/結合-TC-001.e2e.ts', "test('a', async ({ agent }) => { await agent.act('x'); });\n");
  w(ng, 'services/db.ts', "const u = { password: 'abc123' };\n");
  const r1 = run(ng, '結合');
  check('違反があると 1', r1.status === 1, `終了コード ${r1.status}`);
  check('expect がないファイルを出す', /結合-TC-001\.e2e\.ts: expect がない/.test(r1.stdout), r1.stdout.trim());
  check('agent を使うファイルを出す', /結合-TC-001\.e2e\.ts: AI の手順/.test(r1.stdout), r1.stdout.trim());
  check('パスワードの文字列を出す', /services\/db\.ts: パスワードを文字列で書いている/.test(r1.stdout), r1.stdout.trim());
  check('agents を出す', /e2e\.config\.ts: agents を持つ/.test(r1.stdout), r1.stdout.trim());

  // 指摘あり(例 2: 在庫の引き当てと決済の順): 別のテストケースの始まりの画面を途中で開き、クエリの違う URL を開き、
  // 変数の名前によらない呼び出しと、tests/ の部品と、.mts と .js の部品が開き、clearState のないログインの画面を開く。
  const url = path.join(tmp, 'url');
  w(url, 'e2e.config.ts', 'export default {};\n');
  w(url, '手引き.md', '## 画面の一覧とたどり方\n\n| 画面 | URL | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|\n| 在庫の一覧 | /stocks | メニューの「在庫」 |\n| 決済 | /payments/:id | 在庫の詳細の「決済へ」 |\n');
  w(url, 'テストケース/テストケース-結合.md', `${HEAD}| ST-01 | だれ: 倉庫係。画面: 在庫の一覧(/stocks)。データ: 在庫が 1 件ある。 | なし | 1. 在庫が出る。 |\n| ST-02 | だれ: 倉庫係。画面: 決済(https://shop.example.com/payments/:id)。データ: 決済が 1 件ある。 | なし | 1. 決済が出る。 |\n`);
  w(url, 'tests/auth.setup.e2e.ts', "await app.open('/login');\n");
  w(url, 'tests/結合-ST-01.e2e.ts', "import { expect } from 'e2e';\nawait app.open('/stocks');\nawait app.open('/payments/7');\nawait app.open('/stocks?sort=new');\nawait app.open('/login');\n// 期待結果 1. 在庫が出る。\nexpect(1).toBe(1);\n");
  w(url, 'tests/結合-ST-02.e2e.ts', "import { expect } from 'e2e';\ntest('x', async ({ app: a, page }) => {\n  await a.open(`/payments/${payment.id}`);\n  await page['goto']('/stocks');\n  // 期待結果 1. 決済が出る。\n  expect(1).toBe(1);\n});\n");
  w(url, 'tests/helpers/nav.ts', "export const go = (app) => app.open('/stocks');\nconst o = app.open;\n");
  w(url, 'prep/data.mts', "export const go = (app, p) => app.open(p);\n");
  w(url, 'services/pay.js', "export const go = (app) => app.open('/refunds');\n");
  const r5 = run(url, '結合');
  check('URL の違反があると 1', r5.status === 1, `終了コード ${r5.status}`);
  check('別のテストケースの始まりの画面を途中で開くと出す', r5.stdout.includes('tests/結合-ST-01.e2e.ts:3: /payments/7(ST-01 が開いてよい URL: /stocks)') && !/結合-ST-01\.e2e\.ts:2:/.test(r5.stdout), r5.stdout.trim());
  check('クエリの違う URL と、clearState のないログインの画面を出す', r5.stdout.includes('tests/結合-ST-01.e2e.ts:4: /stocks?sort=new') && r5.stdout.includes('tests/結合-ST-01.e2e.ts:5: /login'), r5.stdout.trim());
  check('origin 付きの「画面:」を型にし、変数の名前によらない呼び出しを拾う', !/結合-ST-02\.e2e\.ts:3:/.test(r5.stdout) && r5.stdout.includes('tests/結合-ST-02.e2e.ts:4: /stocks(ST-02 が開いてよい URL:'), r5.stdout.trim());
  check('tests/ の部品の呼び出しと参照を出す', r5.stdout.includes('tests/helpers/nav.ts:1: /stocks(tests/ の部品は URL を開かない)') && r5.stdout.includes('tests/helpers/nav.ts:2: const o = app.open;'), r5.stdout.trim());
  check('.mts の式の引数と、.js の共有の部品の型にない URL を出す', r5.stdout.includes('prep/data.mts:1: p(共有の部品が開いてよい URL:') && r5.stdout.includes('services/pay.js:1: /refunds(共有の部品が開いてよい URL:'), r5.stdout.trim());

  // 指摘あり(例 3: 図書の貸し出しと返却): 確かめる文の値を期待結果の外の値に変え、注記の文を変え、注記のあとに expect がなく、
  // 括弧のない画面の名前を手引きで引けない。
  const exp = path.join(tmp, 'exp');
  w(exp, 'e2e.config.ts', 'export default {};\n');
  w(exp, '手引き.md', '## 画面の一覧とたどり方\n\n| 画面 | URL | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|\n| 貸し出しの一覧 | /loans | メニュー |\n');
  w(exp, 'テストケース/テストケース-単体.md', `${HEAD}| BK-01 | だれ: 利用者。画面: 貸し出しの一覧(/loans)。データ: 本が 1 冊ある。 | なし | 1. 本の状態が「返却済み」になる。 2. 貸し出しの数が 0 になる。 |\n| BK-02 | だれ: 利用者。画面: 図書の一覧。データ: なし。 | なし | 1. 一覧が出る。 |\n| BK-03 | だれ: 利用者。画面: 貸し出しの一覧(/loans)。データ: なし。 | なし | 1. 「貸し出しはありません」と出る。 |\n`);
  w(exp, 'tests/単体-BK-01.e2e.ts', "import { expect } from 'e2e';\nawait app.open('/loans');\n// 期待結果 1. 本の状態が「棚にある」になる。\nawait expect(screen.getByLabel('本の状態'))\n  .toHaveText('棚にある');\n// 期待結果 2. 貸し出しの数が 0 になる。\n// 3. 次の操作。\n");
  w(exp, 'tests/単体-BK-02.e2e.ts', "import { expect } from 'e2e';\n// 期待結果 1. 一覧が出る。\nexpect(1).toBe(1);\n");
  w(exp, 'tests/単体-BK-03.e2e.ts', "import { expect } from 'e2e';\nawait app.open('/loans');\n// 期待結果 1. 「貸し出しはありません」と出る。\nawait expect(screen.getByText('貸し出しはありません')).toBeVisible();\n");
  const r6 = run(exp, '単体');
  check('期待結果の文にない確かめる文の値を、複数行の expect の文の行で出す', r6.status === 1 && r6.stdout.includes('tests/単体-BK-01.e2e.ts:4: 確かめる文の値「棚にある」が、BK-01 の期待結果の文にない'), r6.stdout.trim());
  check('期待結果の注記の文が違うと出す', r6.stdout.includes('tests/単体-BK-01.e2e.ts: 注記「// 期待結果 1. 本の状態が「返却済み」になる。」がない'), r6.stdout.trim());
  check('注記のあとに expect の文がないと出す', r6.stdout.includes('tests/単体-BK-01.e2e.ts:6: 期待結果 2 の注記のあとに、expect の文がない'), r6.stdout.trim());
  check('期待結果のままの getByText の値と、括弧のない画面の名前を引けない行を出す', !/単体-BK-03/.test(r6.stdout) && /BK-02: 画面: 図書の一覧 の URL を決められない/.test(r6.stdout), r6.stdout.trim());

  // 指摘あり: その工程のテストのファイルが 0 件。
  makeOk(path.join(tmp, 'none-stage'));
  w(path.join(tmp, 'none-stage'), 'テストケース/テストケース-総合.md', MD1);
  const r2 = run(path.join(tmp, 'none-stage'), '総合');
  check('工程のファイルがないと 1', r2.status === 1 && /tests\/総合-\*\.e2e\.ts がない/.test(r2.stdout), `終了コード ${r2.status}`);

  // 呼び出しの誤り: 工程がない、tests/ がない、手引き.md がない、写しの md がない。
  const r3 = run(ok);
  check('工程がないと 2', r3.status === 2 && r3.stdout.split('\n')[0].startsWith('呼び出しの誤り'), `終了コード ${r3.status}`);
  const none = path.join(tmp, 'none');
  fs.mkdirSync(none);
  const r4 = run(none, '結合');
  check('tests がないと 2', r4.status === 2 && /tests/.test(r4.stdout.split('\n')[0]), `終了コード ${r4.status}`);
  fs.rmSync(path.join(url, '手引き.md'));
  const r7 = run(url, '結合');
  check('手引き.md がないと 2', r7.status === 2 && /手引き\.md/.test(r7.stdout.split('\n')[0]), `終了コード ${r7.status}`);
  fs.rmSync(path.join(ok, 'テストケース/テストケース-結合.md'));
  const r8 = run(ok, '結合');
  check('写しの md がないと 2', r8.status === 2 && /テストケース-結合\.md/.test(r8.stdout.split('\n')[0]), `終了コード ${r8.status}`);

  // 写した URL の確かめの関数が、隣のフォルダの setting-up-e2e-testing の check-e2e-setup.mjs と同じかを比べる。
  const second = path.join(here, '..', '..', '..', 'setting-up-e2e-testing', 'scripts', 'check-e2e-setup.mjs');
  const part = (file) => { const s = fs.readFileSync(file, 'utf8'); const a = s.indexOf('// 読むファイルの拡張子。'); const b = s.indexOf('// ── URL を開く呼び出しの確かめ、ここまで ──'); return a < 0 || b < 0 ? null : s.slice(a, b); };
  if (fs.existsSync(second)) {
    const a = part(second);
    for (const f of ['check-test-files.mjs', 'check-preparation-gates.mjs']) check(`${f} の URL の確かめの関数が、2 本目の check-e2e-setup.mjs と同じ`, a !== null && part(path.join(here, '..', f)) === a, `2 本目 ${a?.length} 文字、写し ${part(path.join(here, '..', f))?.length} 文字`);
  } else console.log('比べない: 2 本目の check-e2e-setup.mjs が隣のフォルダにない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
