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

// 例 1(予約と確定): TC-001 は予約の一覧から、TC-002 は予約の詳細(仮-1。手引きを名前で引く)から始まる。確定はタイマーで遅れて終わる。
const MD1 = `# 結合のテストケース\n\n${HEAD}`
  + '| TC-001 | だれ: 受付係。画面: 予約の一覧(/reservations?status=open)。データ: 予約が 1 件ある。 | なし | 1. 「状態」に「受付」と出る。 |\n'
  + '| TC-002 | だれ: 受付係。画面: 予約の詳細(仮-1)。データ: 予約が 1 件ある。 | 予約の番号: R-100。 | 2. 予約の一覧の「状態」に「確定」と出る。 外した項目: 確定のあとに送る通知の文面(設計書の矛盾。指摘-3) |\n';
const GUIDE1 = '# 手引き\n\n## 画面の一覧とたどり方\n\n| 画面 | URL | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|\n'
  + '| 予約の一覧 | /reservations?status=open | メニューの「予約」 |\n| 予約の詳細 | `/reservations/:id` | 予約の一覧で番号を押す |\n| 予約の確定 | /reservations/:id/confirm | 詳細の「確定する」 |\n\n'
  + '## データの作り方\n\n| データの種類 | 遅れて終わる処理 | 終わったことが分かる値 | 待ちの上限 |\n|---|---|---|---|\n| 予約 | 確定のタイマー | 確定済み | 5 秒 |\n';
const TC1 = [
  "import { expect } from 'e2e';",
  "import { test } from './fixtures.ts';",
  "test('結合-TC-001 予約の一覧', { session: 'desk' }, async ({ app, screen }) => {",
  '  // 前提条件の画面を開く。',
  "  await app.open('/reservations?status=open');",
  '  // 期待結果 1. 「状態」に「受付」と出る。',
  "  await expect(screen.getByLabel('状態')).toHaveText('受付');",
  '});',
].join('\n');
const TC2 = [
  "import { expect } from 'e2e';",
  "test('結合-TC-002 予約の確定', { session: 'desk' }, async ({ app, screen, openReservation }) => {",
  '  await app.open(`/reservations/${openReservation.id}`);',
  "  await screen.getByRole('button', '確定する').tap();",
  "  await expect(screen.getByText('確定済み')).toBeVisible({ timeout: 5000 });",
  '  // 期待結果 2. 予約の一覧の「状態」に「確定」と出る。',
  '  await expect.soft(',
  "    screen.getByRole('row', { name: 'R-100' }),",
  '  ).toContainText(/^確定$/);',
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
  w(dir, 'tests/fixtures.ts', "import { reserve } from '../services/reserve.ts';\nexport const openReservation = reserve;\n");
  w(dir, 'services/reserve.ts', 'export const reserve = { id: 1 };\n');
  w(dir, 'tests/auth.setup.e2e.ts', "await app.open('/login');\nawait app.open('/home');\n");
  w(dir, 'prep/data.ts', 'export const a = 1;\n');
}

try {
  // 正常(例 1): 始まりの画面だけを開き、clearState のあとのログインの画面を開き、照合値が「」の値か準備の値か待つ値で、注記を持つ。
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

  // 指摘あり(例 2: 在庫の引き当てと決済の順): URL を開く抜け道のすべて。
  const url = path.join(tmp, 'url');
  w(url, 'e2e.config.ts', 'export default {};\n');
  w(url, '手引き.md', '## 画面の一覧とたどり方\n\n| 画面 | URL | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|\n| 在庫の一覧 | /stocks | メニューの「在庫」 |\n| 決済 | /payments/:id | 在庫の詳細の「決済へ」 |\n');
  w(url, 'テストケース/テストケース-結合.md', `${HEAD}| ST-01 | だれ: 倉庫係。画面: 在庫の一覧(/stocks)。データ: 在庫が 1 件ある。 | なし | 1. 「在庫」が出る。 |\n| ST-02 | だれ: 倉庫係。画面: 決済(https://shop.example.com/payments/:id)。データ: 決済が 1 件ある。 | なし | 1. 「決済」が出る。 |\n`);
  w(url, 'tests/auth.setup.e2e.ts', "await app.open('/login');\n");
  w(url, 'tests/結合-ST-01.e2e.ts', [
    "import { expect } from 'e2e';",
    "await app.open('/stocks');",
    "await app.open('/payments/7');",
    "await app.open('/stocks?sort=new');",
    "// await app.clearState();",
    "await app.open('/login');",
    "location.href = '/payments/1';",
    "await page.navigate('/payments/2');",
    "await app.open('https://other.example.com/stocks');",
    "await app.open('/stocks', { wait: true });",
    "const { open: go } = app;",
    "await app[m]('/stocks');",
    "import x from '../../outside/a.ts';",
    '// 期待結果 1. 「在庫」が出る。',
    "await expect(screen.getByText('在庫')).toBeVisible();",
  ].join('\n'));
  w(url, 'tests/結合-ST-02.e2e.ts', "import { expect } from 'e2e';\ntest('x', async ({ app: a, page }) => {\n  await a.open(`/payments/${payment.id}`);\n  await page['goto']('/stocks');\n  await a.open(`/payments/${'1?x=1'}`);\n  // 期待結果 1. 「決済」が出る。\n  await expect(page.getByText('決済')).toBeVisible();\n});\n");
  w(url, 'tests/helpers/nav.ts', "export const go = (app) => app.open('/stocks');\nconst o = app.open;\n");
  w(url, 'tests/node_modules/hidden/index.js', "export const h = (app) => app.open('/stocks');\n");
  w(url, 'prep/data.mts', "export const go = (app, p) => app.open(p);\n");
  w(url, 'services/pay.js', "export const go = (app) => app.open('/stocks');\n");
  const r5 = run(url, '結合');
  const o5 = r5.stdout;
  check('URL の違反があると 1', r5.status === 1, `終了コード ${r5.status}`);
  check('別のテストケースの始まりの画面を途中で開くと出す', o5.includes('tests/結合-ST-01.e2e.ts:3: /payments/7(ST-01 が開いてよい URL: /stocks)') && !/結合-ST-01\.e2e\.ts:2:/.test(o5), o5);
  check('クエリの違う URL と、注記の中だけの clearState のあとのログインの画面を出す', o5.includes('tests/結合-ST-01.e2e.ts:4: /stocks?sort=new') && o5.includes('tests/結合-ST-01.e2e.ts:6: /login'), o5);
  check('location.href と .navigate の画面を出す', o5.includes('tests/結合-ST-01.e2e.ts:7:') && o5.includes('tests/結合-ST-01.e2e.ts:8:'), o5);
  check('origin の違う URL と、第 2 引数を持つ呼び出しを出す', o5.includes('tests/結合-ST-01.e2e.ts:9:') && o5.includes('tests/結合-ST-01.e2e.ts:10:'), o5);
  check('分割代入で名前を変えた形と、添字が文字列でない呼び出しを出す', o5.includes('tests/結合-ST-01.e2e.ts:11:') && o5.includes('tests/結合-ST-01.e2e.ts:12:'), o5);
  check('tests/、prep/、services/ の外の部品を読む import を出す', o5.includes('tests/結合-ST-01.e2e.ts:13: import ../../outside/a.ts'), o5);
  check('origin 付きの「画面:」を型にし、受け手の名前によらない呼び出しと角括弧の呼び出しと、${…} の中の ? を出す', !/結合-ST-02\.e2e\.ts:3:/.test(o5) && o5.includes('tests/結合-ST-02.e2e.ts:4: /stocks(ST-02 が開いてよい URL:') && o5.includes('tests/結合-ST-02.e2e.ts:5:'), o5);
  check('tests/ の部品と node_modules の中の部品の呼び出しと参照を出す', o5.includes('tests/helpers/nav.ts:1: /stocks(テストケースの ID を持たない部品は URL を開かない)') && o5.includes('tests/helpers/nav.ts:2: const o = app.open;') && o5.includes('tests/node_modules/hidden/index.js:1:'), o5);
  check('共有の部品(.mts の式の引数、.js の始まりの画面)の呼び出しを出す', o5.includes('prep/data.mts:1: p(テストケースの ID を持たない部品は URL を開かない)') && o5.includes('services/pay.js:1: /stocks(テストケースの ID を持たない部品は URL を開かない)'), o5);

  // 指摘あり(例 3: 図書の貸し出しと返却): 確かめる文の抜け道のすべて。
  const exp = path.join(tmp, 'exp');
  w(exp, 'e2e.config.ts', 'export default {};\n');
  w(exp, '手引き.md', '## 画面の一覧とたどり方\n\n| 画面 | URL | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|\n| 貸し出しの一覧 | /loans | メニュー |\n\n## データの作り方\n\n| データの種類 | 遅れて終わる処理 | 終わったことが分かる値 | 待ちの上限 |\n|---|---|---|---|\n| 予約 | 取り置きのタイマー | 取り置き済み | 5 秒 |\n');
  w(exp, '突き合わせ-単体.md', '## 仮に決めた点ごとの扱い\n\n| 番号 | 埋めた値 | 確かめた場所 |\n|---|---|---|\n| 仮-2 | 返却棚 | src/shelf.ts:3 |\n');
  w(exp, 'テストケース/テストケース-単体.md', `${HEAD}| BK-01 | だれ: 利用者。画面: 貸し出しの一覧(/loans)。データ: 本が 1 冊ある。 | なし | 1. 本の状態が「返却済み」になる。 2. 貸し出しの数が「0」になる。 |\n| BK-02 | だれ: 利用者。画面: 図書の一覧。データ: なし。 | なし | 1. 「一覧」が出る。 |\n| BK-03 | だれ: 利用者。画面: 貸し出しの一覧(/loans)。データ: なし。 | なし | 1. 「貸し出しはありません」と出る。 |\n| BK-04 | だれ: 利用者。画面: 貸し出しの一覧(/loans)。データ: 延滞の本が 1 冊ある。 | 置き場: 仮-2。 | 1. 「延滞」が表示されない。 |\n`);
  w(exp, 'tests/単体-BK-01.e2e.ts', "import { expect } from 'e2e';\nawait app.open('/loans');\n// 期待結果 1. 本の状態が「棚にある」になる。\nawait expect(screen.getByLabel('本の状態'))\n  .toHaveText('棚にある');\n// 期待結果 2. 貸し出しの数が「0」になる。\n// 3. 次の操作。\n");
  w(exp, 'tests/単体-BK-02.e2e.ts', "import { expect } from 'e2e';\n// 期待結果 1. 「一覧」が出る。\nexpect(1).toBe(1);\n");
  w(exp, 'tests/単体-BK-03.e2e.ts', [
    "import { expect } from 'e2e';",
    "await app.open('/loans');",
    '// 期待結果 1. 「貸し出しはありません」と出る。',
    "await expect(screen.getByText('貸し出しはありません')).toBeVisible();",
    "await expect.soft(page).toHaveURL('/loans');",
    "await expect.poll(() => count()).toBe('ありません');",
    "await expect(screen.getByText(/貸し出しは/)).toBeVisible();",
    "await expect(screen.getByRole('alert', { name: msg })).toBeVisible();",
    "await expect(screen.getByText('貸し出しはありません')).not.toBeVisible();",
    "await expect(page.getByLabel('場所')).toHaveText('/loans');",
    "await expect(screen.getByText('取り置き済み')).toBeVisible();",
    "await expect(screen.getByText('返却棚')).toBeVisible();",
  ].join('\n'));
  w(exp, 'tests/単体-BK-04.e2e.ts', "import { expect } from 'e2e';\nawait app.open('/loans');\n// 期待結果 1. 「延滞」が表示されない。\nawait expect(screen.getByText('延滞')).not.toBeVisible();\nawait expect(screen.getByText('返却棚')).toBeVisible();\n");
  const r6 = run(exp, '単体');
  const o6 = r6.stdout;
  const at = (n, re) => new RegExp(`tests/単体-BK-03\\.e2e\\.ts:${n}: ${re}`).test(o6);
  check('期待結果の外の値と、「」で囲まない部品の名前を、複数行の expect の文の行で出す', r6.status === 1 && o6.includes('tests/単体-BK-01.e2e.ts:4: 確かめる文の toHaveText の値「棚にある」') && o6.includes('tests/単体-BK-01.e2e.ts:4: 確かめる文の getByLabel の値「本の状態」'), o6);
  check('期待結果の注記の文が違うと出し、注記のあとに expect の文がないと出す', o6.includes('tests/単体-BK-01.e2e.ts: 注記「// 期待結果 1. 本の状態が「返却済み」になる。」がない') && o6.includes('tests/単体-BK-01.e2e.ts:6: 期待結果 2 の注記のあとに、expect の文がない'), o6);
  check('期待結果のままの getByText の値と、toHaveURL の画面の URL は出さない', !at(4, '') && !at(5, ''), o6);
  check('expect.poll の部分の一致の値と、正規表現の部分の一致の値を出す', at(6, '確かめる文の toBe の値「ありません」') && at(7, '確かめる文の getByText の値「貸し出しは」'), o6);
  check('変数で渡す name を出す', at(8, '確かめる文の getByRole の照合値「msg」が変数か式'), o6);
  check('.not. で期待結果の値を打ち消す文を出し、期待結果が「表示されない」の行は出さない', at(9, '\\.not\\. のマッチャーで、BK-03 の期待結果の値を打ち消している') && !/単体-BK-04\.e2e\.ts:4:/.test(o6), o6);
  check('画面の URL を toHaveURL のほかで使う値を出す', at(10, '確かめる文の toHaveText の値「/loans」'), o6);
  check('ほかの行に当たる待つ値と埋めた値を出し、その行に当たる埋めた値は出さない', at(11, '確かめる文の getByText の値「取り置き済み」') && at(12, '確かめる文の getByText の値「返却棚」') && !/単体-BK-04\.e2e\.ts:5:/.test(o6), o6);
  check('括弧のない画面の名前を手引きで引けない行を出す', /BK-02: 画面: 図書の一覧 の URL を決められない/.test(o6), o6);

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
  // 比べる範囲は、「── URL を開く呼び出しの確かめ。」の行の次の行から、「── URL を開く呼び出しの確かめ、ここまで ──」の行の前まで。
  const second = path.join(here, '..', '..', '..', 'setting-up-e2e-testing', 'scripts', 'check-e2e-setup.mjs');
  const part = (file) => {
    const s = fs.readFileSync(file, 'utf8').split('\n');
    const a = s.findIndex((l) => l.startsWith('// ── URL を開く呼び出しの確かめ。'));
    const b = s.findIndex((l) => l.startsWith('// ── URL を開く呼び出しの確かめ、ここまで'));
    return a < 0 || b < 0 ? null : s.slice(a + 1, b).join('\n');
  };
  if (fs.existsSync(second)) {
    const a = part(second);
    for (const f of ['check-test-files.mjs', 'check-preparation-gates.mjs']) check(`${f} の URL の確かめの関数が、2 本目の check-e2e-setup.mjs と同じ`, a !== null && part(path.join(here, '..', f)) === a, `2 本目 ${a?.length} 文字、写し ${part(path.join(here, '..', f))?.length} 文字`);
  } else console.log('比べない: 2 本目の check-e2e-setup.mjs が隣のフォルダにない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
