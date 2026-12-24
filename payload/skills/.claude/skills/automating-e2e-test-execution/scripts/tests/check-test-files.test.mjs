#!/usr/bin/env node
// 目的: check-test-files.mjs の違反の見分け方を、見本のテストのファイルで確かめる
// 引数: なし
// 読むもの: このテストの 1 つ上の check-test-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { caseJsonTextFromMd, jsonFixture } from './case-fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-test-files.mjs');
// TMPDIR の下に一時フォルダを作るのは、サンドボックスの中でも書けるフォルダに置くため。
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-test-files-'));
let failed = 0;
const check = (name, ok, diff) => { if (ok) console.log(`合格: ${name}`); else { failed++; console.log(`失敗: ${name}: ${diff}`); } };
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
// 元のテストケースの md は、e2e のフォルダの外(<e2e のフォルダ>-docs/)に置き、場所のファイル cases/<工程>/テストケースの場所.json に、その絶対パスを書く。キーは「元/テストケース-<工程>.md」。
const at = (dir, p) => { const m = p.match(/^元\/(テストケース-.+)\.md$/); return m ? path.join(`${dir}-docs`, `${m[1]}.json`) : path.join(dir, p); };
const w = (dir, p0, s0) => {
  // 古い形の見本の文は、JSON のファイルの中身にして書く。
  const isCase = /^元\/テストケース-(.+)\.md$/.test(p0);
  // 元の md の名前から工程を、cases/ の下のパスから工程を取り出し、見本の JSON の文を作る
  const [p, s] = isCase ? [p0, caseJsonTextFromMd(s0, p0.match(/^元\/テストケース-(.+)\.md$/)[1])] : jsonFixture(p0, s0, p0.match(/^cases\/([^/]+)\//)?.[1]);
  const to = at(dir, p);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, s);
  // 元の md のときだけ工程を取り出すのは、場所のファイルを作るかを決めるため。
  const m = p.match(/^元\/テストケース-(.+)\.md$/);
  // cases/<工程>/テストケースの場所.json に元の md の絶対パスを書くのは、スクリプトが場所のファイルから元の md を読むため。
  if (m) { fs.mkdirSync(path.join(dir, 'cases', m[1]), { recursive: true }); fs.writeFileSync(path.join(dir, 'cases', m[1], 'テストケースの場所.json'), `${JSON.stringify({ 'テストケースの JSON': to })}\n`); }
};
// 行を改行でつなぎ末尾に改行を追加するのは、テストのファイルの中身を行の並びで書くため。
const L = (...xs) => `${xs.join('\n')}\n`;
// 準備情報.json の、このスクリプトが読む欄を作る。ログイン.urls は、準備の検査 11 と同じ確かめが、auth.setup とログインのしなおしで開いてよい URL を読む。
// kinds は データ.kinds の [欄 name, 欄 asyncWork] の配列、screens は 画面.screens の [欄 name, 欄 url] の配列。アカウント は usersFile と addMethod だけを持つ(利用者は secrets/ の 2 つのファイル)。
// login が false のときは、ログイン.urls の欄を持たない。
const EV = [{ source: { file: 'src/app.ts', line: 1 } }];
const INFO = ({ kinds = [], screens = [], login = true } = {}) => JSON.stringify({
  meta: { title: '予約の管理 E2E テスト準備情報', subtitle: 'テスト用の環境、アカウント、画面、データ、実行の方法', app: '予約の管理', sources: ['docs/テストケース/予約.md'] },
  categories: {
    ログイン: { urls: login ? { loginUrl: { value: '/login', evidence: EV }, homeUrl: { value: '/home', evidence: EV } } : {} },
    画面: { screens: screens.map(([name, url], k) => ({ id: `screen-${k}`, name, url, howToReach: 'メニュー', paramSource: 'なし', opened: 'できている', evidence: EV })) },
    アカウント: { usersFile: { value: 'e2e/secrets/users.env', evidence: EV }, addMethod: { value: 'e2e の seed で追加する', evidence: EV } },
    データ: { kinds: kinds.map(([name, asyncWork]) => ({ id: `kind-${name.length}`, name, asyncWork, evidence: EV })) },
  },
}, null, 2);
const HEAD = '| ID | 前提条件 | 準備 | 期待結果 |\n|---|---|---|---|\n';
// 出力に「<ファイル>:<行>: 」で始まり、語を持つ行があるかを見る。
// 「<ファイル>:<行>: 」で始まる行を探すのは、違反を出したファイルと行と中身を合わせて確かめるため。
const has = (out, where, word) => out.split('\n').some((l) => l.startsWith(`${where}: `) && l.includes(word));

// 例 1(予約と確定): references/書くファイルの形.md の「テストのファイルの雛形」の章と「テストを書くときの決まり」の章の雛形と例のとおりのテスト。TC-001 は予約の一覧から、TC-002 は予約の詳細(/reservations/:id)から始まる。
const MD1 = `# 結合のテストケース\n\n${HEAD}`
  + '| TC-001 | だれ: 受付係。画面: 予約の一覧(/reservations?status=open)。データ: 予約が 1 件ある。 | 予約の番号: R-100。 | 1. 「状態」に「受付」と出る。 2. 一覧の行が「1」件になる。 3. 予約の一覧(/reservations?status=open)が開いたまま。 |\n'
  // 詳細の画面の URL と、「確定」の期待結果と、外した項目の文を持つ TC-002 の行を作る
  + '| TC-002 | だれ: 受付係。画面: 予約の詳細(/reservations/:id)。データ: 予約が 1 件ある。 | 予約の番号: R-100。 | 2. 「R-100」の行に「確定」と出る。 3. 「取り消し」のボタンが表示されない。 外した項目: 確定のあとに送る通知の文面(設計書の矛盾。指摘-3) |\n';
const INFO1 = INFO({ kinds: [['予約', '確定のタイマー(src/jobs/confirm.ts:12)。終わったことが分かる値: 予約の詳細の「確定済み」。待ちの上限: 5 秒']] });
const TC1 = L(
  '// 結合-TC-001: 受付係が予約の一覧を開く',
  '// 突き合わせ: 種類 一致、扱い 期待結果のまま書く。根拠: src/reservations/list.ts:10',
  "import { expect } from 'e2e';",
  "import { test } from '../../lib/fixtures.ts';",
  '',
  "test('結合-TC-001 受付係が予約の一覧を開く', { session: userFor('受付係') }, async ({ app, screen, page, openReservation }) => {",
  '  // 前提条件の画面を開く。',
  '  await app.open(',
  "    '/reservations?status=open',",
  '  );',
  '  // 1. 予約の番号の欄に番号を入れる。',
  "  await screen.getByLabel('予約の番号').fill(openReservation.number);",
  '  // 期待結果 1. 「状態」に「受付」と出る。',
  "  await expect(screen.getByLabel('状態')).toHaveText('受付');",
  '  // 期待結果 2. 一覧の行が「1」件になる。',
  "  await expect(screen.getByRole('row', { name: 'R-100' })).toHaveCount(1);",
  "  await expect(screen.getByText('1')).toBeVisible();",
  '  // 期待結果 3. 予約の一覧(/reservations?status=open)が開いたまま。',
  "  await expect(page).toHaveURL('/reservations?status=open');",
  '});',
);
const TC2 = L(
  '// 結合-TC-002: 受付係が予約を確定する',
  '// 突き合わせ: 種類 不一致、扱い 期待結果のまま書く。根拠: src/reservations/confirm.ts:30',
  "import { expect } from 'e2e';",
  "import { test } from '../../lib/fixtures.ts';",
  '',
  "test('結合-TC-002 受付係が予約を確定する', { session: userFor('受付係') }, async ({ app, screen, openReservation }) => {",
  '  // 前提条件の画面を開く。',
  '  await app.open(`/reservations/${openReservation.id}`);',
  '  // 1. 「確定する」を押す。',
  "  await screen.getByRole('button', '確定する').tap();",
  '  // 準備情報の遅れて終わる処理: 確定のタイマー。終わったことが分かる値「確定済み」が出るまで、待ちの上限の 5 秒まで待つ。',
  "  await screen.getByText('確定済み').waitFor({ timeout: 5000 });",
  '  // 期待結果 2. 「R-100」の行に「確定」と出る。',
  "  const row = screen.getByRole('row', { name: 'R-100' });",
  '  await expect.soft(',
  '    row,',
  // 期待結果 2 の「確定」を、前後に字のない完全な一致の形で確かめる行を置く
  '  ).toContainText(/^確定$/);',
  '  // 期待結果 3. 「取り消し」のボタンが表示されない。',
  "  await expect(screen.getByRole('button', { name: '取り消し' })).toBeHidden();",
  '  // 外した項目: 確定のあとに送る通知の文面(設計書の矛盾。指摘-3)。expect にしない。',
  '  await app.clearState();',
  "  await app.open('/login');",
  '});',
);
function makeOk(dir) {
  w(dir, 'e2e.config.ts', "import { credentialsFromSecrets } from './lib/users.mjs';\nexport default { cache: 'off', credentials: credentialsFromSecrets() };\n");
  w(dir, 'info/準備情報.json', INFO1);
  w(dir, '元/テストケース-結合.md', MD1);
  w(dir, 'cases/結合/結合-TC-001.e2e.ts', TC1);
  w(dir, 'cases/結合/結合-TC-002.e2e.ts', TC2);
  w(dir, 'lib/fixtures.ts', L("import { test as base } from '@e2e-dev/web';", "import type config from '../e2e.config.ts';", "import { newTestId, type Reservation } from './data.ts';", 'export const test = base.extend({ openReservation: async ({}, use) => use({ id: newTestId(), number: \'R-100\', open: true }) });'));
  w(dir, 'lib/data.ts', L("import { spawnSync } from 'node:child_process';", 'export type Reservation = { id: string };', "export const newTestId = () => 'E2E-1';"));
  w(dir, 'lib/services/reserve.ts', L("import { defineService } from 'e2e';", "import { newTestId } from '../data.ts';", 'export const reserve = defineService({ id: newTestId });'));
  w(dir, 'lib/auth.setup.e2e.ts', "await app.open('/login');\nawait app.open('/home');\n");
}

try {
  // 正常(例 1): 雛形と例のとおりのテスト、雛形どおりの fixtures.ts の import(型だけの import、e2e のフォルダの直下の設定)、末尾のカンマ、
  // { open: true } のオブジェクトの値、toHaveURL に前提条件の URL、待つ値、ロケーターの変数、toHaveCount の数、「表示されない」の行の toBeHidden。
  const ok = path.join(tmp, 'ok');
  makeOk(ok);
  const r0 = run(ok, '結合');
  // 違反のない入力で「問題なし」が出て、終了コードが 0 になることを確かめる
  check('正しい入力は違反にならず 0', r0.status === 0 && /問題なし/.test(r0.stdout), `終了コード ${r0.status}、出力 ${r0.stdout.trim()}`);

  // 公開パスの頭(準備情報の 画面.facts の行「公開パスの頭」)が「なし」でないときは、始まりの URL に頭を付けた URL だけを、app.open に渡してよい URL にする。
  const head = path.join(tmp, 'head');
  makeOk(head);
  const infoHead = JSON.parse(INFO1);
  infoHead.categories.画面.facts = [{ id: 'path-head', name: '公開パスの頭', value: '/shop', evidence: EV }];
  w(head, 'info/準備情報.json', JSON.stringify(infoHead, null, 2));
  const rh0 = run(head, '結合');
  check('公開パスの頭が /shop のとき、頭のない URL を app.open に渡すと 1 で、頭を付けた URL を開いてよい URL として出す', rh0.status === 1 && rh0.stdout.includes('/shop/reservations'), rh0.stdout.trim());
  // open と toHaveURL の URL の頭に /shop を足す(shop/ は除き、open では login と home も除く)
  for (const f of ['cases/結合/結合-TC-001.e2e.ts', 'cases/結合/結合-TC-002.e2e.ts']) w(head, f, fs.readFileSync(path.join(head, f), 'utf8').replace(/(\bopen\(\s*['"`])(\/(?!shop\/|login|home))/g, '$1/shop$2').replace(/(toHaveURL\(\s*['"`])(\/(?!shop\/))/g, '$1/shop$2'));
  const rh1 = run(head, '結合');
  check('公開パスの頭を付けた URL を app.open に渡すと、違反にならず 0', rh1.status === 0, `終了コード ${rh1.status}、出力 ${rh1.stdout.trim()}`);

  // 正常(例 2: 在庫の引き当てと決済の順): references/書くファイルの形.md の「テストを書くときの決まり」の章の (7) と (11) の例のとおりのテスト。
  const ok2 = path.join(tmp, 'ok2');
  w(ok2, 'e2e.config.ts', 'export default {};\n');
  w(ok2, 'info/準備情報.json', INFO({ screens: [['注文の詳細', '/orders/:id']], kinds: [['在庫', '引き当てのキュー(src/jobs/allocate.ts:8)。終わったことが分かる値: 注文の詳細の「引き当て済み」。待ちの上限: 10 秒']] }));
  // 在庫の数の行の画面の列に、注文の詳細の URL /orders/:id を持たせる
  w(ok2, '元/テストケース-結合.md', `${HEAD}| TC-201 | だれ: 店員。画面: 注文の詳細(/orders/:id)。データ: 在庫が 3 個ある。 | なし | 1. 「在庫の数」が「2」になる。 2. 片方の画面に「保存しました」、もう片方の画面に「ほかの人が先に保存しました」と出る。 |\n`);
  w(ok2, 'cases/結合/結合-TC-201.e2e.ts', L(
    "import { expect } from 'e2e';",
    "import { test, waitForValue } from '../../lib/fixtures.ts';",
    "test('結合-TC-201 決済', { session: userFor('店員') }, async ({ app, screen, second, services, order }) => {",
    '  await app.open(`/orders/${order.id}`);',
    "  await screen.getByRole('button', '決済する').tap();",
    '  // 準備情報の遅れて終わる処理: 引き当てのキュー。終わったことが分かる値「引き当て済み」を、待ちの上限の 10 秒まで繰り返し読んで待つ。',
    "  await waitForValue(() => services.stock.readAllocation(order.id), '引き当て済み', 10000);",
    '  // 期待結果 1. 「在庫の数」が「2」になる。',
    "  await expect(screen.getByLabel('在庫の数')).toHaveText('2');",
    '  // 2. 2 つのブラウザで「保存」を同時に押す。',
    "  await Promise.all([screen.getByRole('button', '保存').tap(), second.screen.getByRole('button', '保存').tap()]);",
    '  // 期待結果 2. 片方の画面に「保存しました」、もう片方の画面に「ほかの人が先に保存しました」と出る。',
    "  await expect(screen.getByText('保存しました')).toBeVisible();",
    "  await expect(second.screen.getByText('ほかの人が先に保存しました')).toBeVisible();",
    '});',
  ));
  w(ok2, 'lib/fixtures.ts', L(
    "import { test as base } from '@e2e-dev/web';",
    'export const test = base;',
    '// 読む関数の値が want になるまで、limit ミリ秒まで繰り返して読む。確かめではないので expect を使わない。',
    'export async function waitForValue(read, want, limit) {',
    '  for (const end = Date.now() + limit; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if ((await read()) === want) return;',
    "  throw new Error(`待ちの上限まで ${want} にならない`);",
    '}',
  ));
  const r9 = run(ok2, '結合');
  check('references/書くファイルの形.md の「テストを書くときの決まり」の章の (7) と (11) の例のとおりのテストは違反にならず 0', r9.status === 0, r9.stdout.trim());

  // 指摘あり: 準備情報の データ.kinds の asyncWork の終わったことが分かる値を、待つ処理でなく expect の突き合わせる値に書くと、違反にし、待つ処理にだけ使うことを示す。
  w(ok2, 'cases/結合/結合-TC-201.e2e.ts', L(
    "import { expect } from 'e2e';",
    "import { test } from '../../lib/fixtures.ts';",
    "test('結合-TC-201 決済', { session: userFor('店員') }, async ({ app, screen, order }) => {",
    '  await app.open(`/orders/${order.id}`);',
    "  await screen.getByRole('button', '決済する').tap();",
    "  await expect(screen.getByText('引き当て済み')).toBeVisible({ timeout: 10000 });",
    '  // 期待結果 1. 「在庫の数」が「2」になる。',
    "  await expect(screen.getByLabel('在庫の数')).toHaveText('2');",
    '  // 期待結果 2. 片方の画面に「保存しました」、もう片方の画面に「ほかの人が先に保存しました」と出る。',
    "  await expect(screen.getByText('保存しました')).toBeVisible();",
    "  await expect(screen.getByText('ほかの人が先に保存しました')).toBeVisible();",
    '});',
  ));
  const r9b = run(ok2, '結合');
  // 終わったことが分かる値を expect に書くと、行と値と直し方が出ることを確かめる
  check('終わったことが分かる値を expect の突き合わせる値に書くと 1 で、待つ処理にだけ使うことを示す', r9b.status === 1 && has(r9b.stdout, 'cases/結合/結合-TC-201.e2e.ts:6', '「引き当て済み」') && /待つ処理\(ロケーターの waitFor か、待つための部品の関数\)にだけ使い、expect の突き合わせる値にしない/.test(r9b.stdout), r9b.stdout.trim());

  // 指摘あり: expect がない、agent を使う、パスワードを文字列で書く、agents を持つ。
  const ng = path.join(tmp, 'ng');
  makeOk(ng);
  w(ng, 'e2e.config.ts', "export default { agents: {} };\n");
  w(ng, 'cases/結合/結合-TC-001.e2e.ts', "test('a', async ({ agent }) => { await agent.act('x'); });\n");
  w(ng, 'lib/services/db.ts', "const u = { password: 'abc123' };\n");
  const r1 = run(ng, '結合');
  check('違反があると 1', r1.status === 1, `終了コード ${r1.status}`);
  // 違反の 1 は、次の step で直すので中止せず、中止の 2 行を出さない。
  check('違反の 1 のときは、中止の 2 行を出さない', !/^(理由|ユーザーが次にすること): /m.test(r1.stderr), r1.stderr);
  // expect のない TC-001 のファイルが出ることを確かめる
  check('expect がないファイルを出す', /結合-TC-001\.e2e\.ts: expect がない/.test(r1.stdout), r1.stdout.trim());
  // AI の手順を使う TC-001 のファイルが出ることを確かめる
  check('agent を使うファイルを出す', /結合-TC-001\.e2e\.ts: AI の手順/.test(r1.stdout), r1.stdout.trim());
  // パスワードを文字列で書いた services/db.ts が出ることを確かめる
  check('パスワードの文字列を出す', /services\/db\.ts: パスワードを文字列で書いている/.test(r1.stdout), r1.stdout.trim());
  // agents を持つ e2e.config.ts が出ることを確かめる
  check('agents を出す', /e2e\.config\.ts: agents を持つ/.test(r1.stdout), r1.stdout.trim());

  // 指摘あり(レビュー 3 の 4、例 1 の続き: 予約と確定): 期待結果を弱める 2 つの書き換え。toHaveText を、文字列の突き合わせる値の toContainText(部分の一致)にする形と、
  // 期待結果 1 の 1 つの確かめ(「状態」の欄が「受付」)を、ラベルと値を別々に見る 2 つの確かめにする形。
  const weak = path.join(tmp, 'weak');
  makeOk(weak);
  w(weak, 'cases/結合/結合-TC-001.e2e.ts', TC1.replace("toHaveText('受付');", "toContainText('受付');"));
  const r40 = run(weak, '結合');
  check('文字列の突き合わせる値の toContainText を出す', r40.status === 1 && has(r40.stdout, 'cases/結合/結合-TC-001.e2e.ts:14', '文字列の toContainText'), r40.stdout);
  w(weak, 'cases/結合/結合-TC-001.e2e.ts', TC1.replace("  await expect(screen.getByLabel('状態')).toHaveText('受付');", "  await expect(screen.getByText('状態')).toBeVisible();\n  await expect(screen.getByText('受付')).toBeVisible();"));
  const r41 = run(weak, '結合');
  check('期待結果 1 の「状態」と「受付」を、別々の 2 つの確かめに分けた形を出す', r41.status === 1 && has(r41.stdout, 'cases/結合/結合-TC-001.e2e.ts:13', '期待結果 1 の「状態」「受付」を、1 つの expect の文で確かめていない'), r41.stdout);
  // 指摘あり(例 5 と構成の違う例: 会議室の予約): ロケーターの変数とマッチャーの文を分けた形でも、ラベルと値を別々の確かめにすると出し、文字列の配列の toContainText も出す。
  const weak2 = path.join(tmp, 'weak2');
  w(weak2, 'e2e.config.ts', 'export default {};\n');
  w(weak2, 'info/準備情報.json', INFO({ screens: [['会議室の一覧', '/rooms']] }));
  w(weak2, '元/テストケース-単体.md', `${HEAD}| TC-305 | だれ: 社員。画面: 会議室の一覧(/rooms)。データ: 会議室が 1 つある。 | なし | 1. 「会議室C」の行に「満室」と出る。 2. 「予約できません」と出る。 |\n`);
  const RM5 = (body) => L(
    "import { expect } from 'e2e';",
    "test('単体-TC-305 会議室C', async ({ app, screen }) => {",
    "  await app.open('/rooms');",
    '  // 期待結果 1. 「会議室C」の行に「満室」と出る。',
    ...body,
    '  // 期待結果 2. 「予約できません」と出る。',
    "  await expect(screen.getByText('予約できません')).toBeVisible();",
    '});',
  );
  w(weak2, 'cases/単体/単体-TC-305.e2e.ts', RM5(["  const row = screen.getByRole('row', { name: '会議室C' });", "  await expect(row).toHaveText('満室');"]));
  const r42 = run(weak2, '単体');
  check('1 つの確かめ(ロケーターの変数に「会議室C」、マッチャーに「満室」)は合格にする', r42.status === 0, r42.stdout);
  w(weak2, 'cases/単体/単体-TC-305.e2e.ts', RM5(["  const row = screen.getByRole('row', { name: '会議室C' });", '  await expect(row).toBeVisible();', "  await expect(screen.getByText('満室')).toBeVisible();"]));
  const r43 = run(weak2, '単体');
  check('ロケーターの変数を使っても、「会議室C」と「満室」を別々の確かめに分けた形を出す', r43.status === 1 && has(r43.stdout, 'cases/単体/単体-TC-305.e2e.ts:4', '期待結果 1 の「会議室C」「満室」を、1 つの expect の文で確かめていない'), r43.stdout);
  w(weak2, 'cases/単体/単体-TC-305.e2e.ts', RM5(["  const row = screen.getByRole('row', { name: '会議室C' });", "  await expect(row).toContainText(['満室']);"]));
  const r44 = run(weak2, '単体');
  check('文字列の配列の toContainText を出す', r44.status === 1 && has(r44.stdout, 'cases/単体/単体-TC-305.e2e.ts:6', '文字列の toContainText'), r44.stdout);

  // 指摘あり(例 2: 在庫の引き当てと決済の順): URL を開く抜け道のすべて。
  const url = path.join(tmp, 'url');
  w(url, 'e2e.config.ts', 'export default {};\n');
  w(url, 'info/準備情報.json', INFO({ screens: [['在庫の一覧', '/stocks'], ['決済', '/payments/:id']] }));
  w(url, '元/テストケース-結合.md', `${HEAD}| TC-201 | だれ: 倉庫係。画面: 在庫の一覧(/stocks)。データ: 在庫が 1 件ある。 | なし | 1. 「在庫」が出る。 |\n| TC-202 | だれ: 倉庫係。画面: 決済(https://shop.example.com/payments/:id)。データ: 決済が 1 件ある。 | なし | 1. 「決済」が出る。 |\n`);
  w(url, 'lib/auth.setup.e2e.ts', "await app.open('/login');\n");
  w(url, 'cases/結合/結合-TC-201.e2e.ts', L(
    "import { expect } from 'e2e';",
    "await app.open('/stocks');",
    "await app.open('/payments/7');",
    "await app.open('/stocks?sort=new');",
    '// await app.clearState();',
    "await app.open('/login');",
    "history.pushState({}, '', '/payments/1');",
    "await page.navigate('/payments/2');",
    "await app.open('https://other.example.com/stocks');",
    "await app.open('/stocks', { wait: true });",
    'const { open: go } = app;',
    "await app['go' + 'to']('/stocks');",
    "import x from '../../outside/a.ts';",
    "window['location'] = '/payments/3';",
    "const { open } = app; open('/payments/6');",
    'await page.evaluate("location.href = \'/payments/4\'");',
    "await page.setContent('<p>在庫</p>');",
    "import y from '/abs/parts.ts';",
    "import z from '#parts';",
    "const req = createRequire(import.meta.url);",
    "import t from './結合-TC-202.e2e.ts';",
    "location.pathname = '/payments/5';",
    '// 期待結果 1. 「在庫」が出る。',
    "await expect(screen.getByText('在庫')).toBeVisible();",
  ));
  w(url, 'cases/結合/結合-TC-202.e2e.ts', L("import { expect } from 'e2e';", "test('x', async ({ app: a, page }) => {", '  await a.open(`/payments/${payment.id}`);', "  await page['goto']('/stocks');", "  await a.open(`/payments/${'1?x=1'}`);", '  // 期待結果 1. 「決済」が出る。', "  await expect(page.getByText('決済')).toBeVisible();", '});'));
  w(url, 'lib/helpers/nav.ts', L("export const go = (app) => app.open('/stocks');", 'const o = app.open;', "import type { T } from '../../outside/types.ts';"));
  w(url, 'cases/結合/sub/結合-TC-201.e2e.ts', "await app.open('/stocks');\n");
  w(url, 'lib/node_modules/hidden/index.js', "export const h = (app) => app.open('/stocks');\n");
  w(url, 'lib/data.mts', "export const go = (app, p) => app.open(p);\n");
  w(url, 'lib/services/pay.js', "export const go = (app) => app.open('/stocks');\n");
  const r5 = run(url, '結合');
  const o5 = r5.stdout;
  const S1 = 'cases/結合/結合-TC-201.e2e.ts';
  check('URL の違反があると 1', r5.status === 1, `終了コード ${r5.status}`);
  check('別のテストケースの始まりの画面を途中で開くと出す', has(o5, `${S1}:3`, '/payments/7(TC-201 が開いてよい URL: /stocks)') && !o5.includes(`${S1}:2: `), o5);
  check('クエリの違う URL と、注記の中だけの clearState のあとのログインの画面を出す', has(o5, `${S1}:4`, '/stocks?sort=new') && has(o5, `${S1}:6`, '/login'), o5);
  check('history.pushState と .navigate の画面を出す', has(o5, `${S1}:7`, 'pushState') && has(o5, `${S1}:8`, '/payments/2'), o5);
  check('origin の違う URL と、第 2 引数を持つ呼び出しを出す', has(o5, `${S1}:9`, 'other.example.com') && has(o5, `${S1}:10`, '{ wait: true }'), o5);
  check('分割代入で名前を変えた形と、添字が 1 つの文字列でない呼び出しを出す', has(o5, `${S1}:11`, 'open: go') && has(o5, `${S1}:12`, "'go' + 'to'"), o5);
  check('外の部品の import、絶対のパス、# で始まるパス、createRequire、テストのファイルの import を出す', has(o5, `${S1}:13`, '../../outside/a.ts') && has(o5, `${S1}:18`, '/abs/parts.ts') && has(o5, `${S1}:19`, '#parts') && has(o5, `${S1}:20`, 'createRequire') && has(o5, `${S1}:21`, 'テストのファイルを部品として読まない'), o5);
  check("window['location'] と location.pathname への代入、evaluate の中の location、setContent を出す", has(o5, `${S1}:14`, "window['location']") && has(o5, `${S1}:22`, 'location.pathname') && has(o5, `${S1}:16`, 'evaluate') && has(o5, `${S1}:17`, 'setContent'), o5);
  // レビュー 3 の 8: const { open } = app; open(...) の違反は、1 行に 1 回だけ出す。
  check('const { open } = app; open(...) の違反を 1 行に 1 回だけ出す', o5.split('\n').filter((l) => l.startsWith(`${S1}:15: `) && l.includes('開いてよい URL')).length === 1, o5);
  check('origin 付きの「画面:」を型にし、受け手の名前によらない呼び出しと角括弧の呼び出しと、${…} の中の ? を出す', !o5.includes('cases/結合/結合-TC-202.e2e.ts:3: ') && has(o5, 'cases/結合/結合-TC-202.e2e.ts:4', '/stocks(TC-202 が開いてよい URL:') && has(o5, 'cases/結合/結合-TC-202.e2e.ts:5', ''), o5);
  check('lib/ の部品と node_modules の中の部品と、cases/<工程>/ の直下でない同じ名前のファイルの呼び出しを出し、型だけの import は出さない', has(o5, 'lib/helpers/nav.ts:1', '(テストケースの ID を持たない部品は URL を開かない)') && has(o5, 'lib/helpers/nav.ts:2', 'const o = app.open;') && !o5.includes('lib/helpers/nav.ts:3: ') && has(o5, 'lib/node_modules/hidden/index.js:1', '') && has(o5, 'cases/結合/sub/結合-TC-201.e2e.ts:1', 'テストケースの ID を持たない部品'), o5);
  check('共有の部品(.mts の式の引数、.js の始まりの画面)の呼び出しを出す', has(o5, 'lib/data.mts:1', 'p(テストケースの ID を持たない部品は URL を開かない)') && has(o5, 'lib/services/pay.js:1', '/stocks(テストケースの ID を持たない部品は URL を開かない)'), o5);

  // 指摘あり(レビュー 3 の 2、例 2 の続き: 在庫の引き当てと決済の順): 直下の nav.ts を読んで別の画面を開くテスト、直下の設定を型でなく読む部品、
  // e2e のフォルダの node_modules のほかのパッケージ、auth.setup の最初で途中の画面を開く形、準備の確かめのファイルの群の外の最上段の呼び出し。
  const top = path.join(tmp, 'top');
  w(top, 'e2e.config.ts', 'export default {};\n');
  w(top, 'info/準備情報.json', INFO({ screens: [['在庫の一覧', '/stocks']] }));
  w(top, '元/テストケース-結合.md', `${HEAD}| TC-201 | だれ: 倉庫係。画面: 在庫の一覧(/stocks)。データ: 在庫が 1 件ある。 | なし | 1. 「在庫」が出る。 |\n`);
  w(top, 'nav.ts', "export const go = (app) => app.open('/payments/7');\n");
  w(top, 'cases/結合/結合-TC-201.e2e.ts', L(
    "import { expect } from 'e2e';",
    "import { go } from '../../nav.ts';",
    "import type config from '../../e2e.config.ts';",
    "await app.open('/stocks');",
    'await go(app);',
    '// 期待結果 1. 「在庫」が出る。',
    "await expect(screen.getByText('在庫')).toBeVisible();",
  ));
  w(top, 'lib/stock.ts', L("import config from '../e2e.config.ts';", "import { pick } from 'stock-helper';", 'export const s = 1;'));
  w(top, 'lib/auth.setup.e2e.ts', "await app.open('/payments/7');\nawait app.open('/login');\n");
  w(top, 'cases/結合/準備の確かめ.e2e.ts', "describe('[準備] 結合-TC-201', () => {\n  test('a', async () => { await app.open('/stocks'); });\n});\nawait app.open('/stocks');\n");
  const r30 = run(top, '結合');
  const o30 = r30.stdout;
  check('直下の nav.ts の import と、直下の設定の型でない import と、ほかのパッケージを出し、型だけの import は出さない', r30.status === 1 && has(o30, 'cases/結合/結合-TC-201.e2e.ts:2', 'import ../../nav.ts(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)') && !o30.includes('cases/結合/結合-TC-201.e2e.ts:3: ') && has(o30, 'lib/stock.ts:1', 'e2e のフォルダの直下は') && has(o30, 'lib/stock.ts:2', 'import stock-helper(パッケージは node: と e2e と @e2e-dev/web だけを読み'), o30);
  check('auth.setup の最初で途中の画面を開く形を出し、準備情報のログインの画面は出さない', has(o30, 'lib/auth.setup.e2e.ts:1', '/payments/7(auth.setup が開いてよい URL: /login、/home)') && !o30.includes('lib/auth.setup.e2e.ts:2: '), o30);
  check('準備の確かめのファイルの、群を閉じたあとの最上段の呼び出しを、ID を持たない呼び出しとして出し、群の中は出さない', has(o30, 'cases/結合/準備の確かめ.e2e.ts:4', '/stocks(テストケースの ID を持たない部品は URL を開かない)') && !o30.includes('cases/結合/準備の確かめ.e2e.ts:2: '), o30);
  // 指摘あり(レビュー 3 の 2): 準備情報の ログイン.urls が 2 つの欄を持たない。
  w(top, 'info/準備情報.json', INFO({ screens: [['在庫の一覧', '/stocks']], login: false }));
  const r31 = run(top, '結合');
  check('準備情報の ログイン.urls の 2 つの欄の抜けを出す', r31.status === 1 && r31.stdout.includes('準備情報.json に、ログイン.urls.loginUrl の値がない') && r31.stdout.includes('準備情報.json に、ログイン.urls.homeUrl の値がない'), r31.stdout);
  // 正常(レビュー 3 の 2 の「起きたこと 3」): データの項目の名前の open と location、URL を開かない部品の関数、環境変数の頭を付けた URL は、違反にしない。
  const fine = path.join(tmp, 'fine');
  w(fine, 'e2e.config.ts', 'export default {};\n');
  w(fine, 'info/準備情報.json', INFO({ screens: [['在庫の一覧', '/stocks']] }));
  w(fine, '元/テストケース-結合.md', `${HEAD}| TC-201 | だれ: 倉庫係。画面: 在庫の一覧(/stocks)。データ: 在庫が 1 件ある。 | なし | 1. 「在庫」が出る。 |\n`);
  w(fine, 'cases/結合/結合-TC-201.e2e.ts', L(
    "import { expect } from 'e2e';",
    "import fs from 'node:fs/promises';",
    "import { open } from '../../lib/services/db.ts';",
    "test('結合-TC-201 在庫', { session: userFor('倉庫係') }, async ({ app, screen, services, stock }) => {",
    "  await app.open(process.env.E2E_BASE_URL + '/stocks');",
    '  const shown = stock.open;',
    '  const { open: isOpen } = stock;',
    "  const location = '受付';",
    '  await services.account.open(stock.id);',
    "  const h = await fs.open('data.txt', 'r');",
    "  const db = await open({ file: 'e2e.db' });",
    '  // 期待結果 1. 「在庫」が出る。',
    "  await expect(screen.getByText('在庫')).toBeVisible();",
    '});',
  ));
  w(fine, 'lib/services/db.ts', 'export const open = async (o) => o;\n');
  w(fine, 'lib/auth.setup.e2e.ts', "await app.open('/login');\n");
  const r32 = run(fine, '結合');
  check('stock.open、{ open: isOpen }、const location、services.account.open、fs.open、部品の open({...})、環境変数の頭を付けた URL を違反にしない', r32.status === 0, r32.stdout);

  // 指摘あり(例 3: 図書の貸し出しと返却): 確かめる文の値と、番号ごとの結び付けの抜け道。
  const exp = path.join(tmp, 'exp');
  w(exp, 'e2e.config.ts', 'export default {};\n');
  w(exp, 'info/準備情報.json', INFO({ screens: [['貸し出しの一覧', '/loans'], ['返却', '/returns']], kinds: [['予約', '取り置きのタイマー(app/jobs/hold.rb:5)。終わったことが分かる値: 予約の一覧の「取り置き済み」。待ちの上限: 5 秒']] }));
  // 古い形の突き合わせが、アプリから埋めた値を持っていても、突き合わせる値に許さない。
  w(exp, 'cases/単体/突き合わせ.md', '## 仮に決めた点ごとの扱い\n\n| 番号 | 埋めた値 | 確かめた場所 |\n|---|---|---|\n| 仮-2 | 返却棚 | src/shelf.ts:3 |\n');
  w(exp, '元/テストケース-単体.md', `${HEAD}`
    + '| TC-101 | だれ: 利用者。画面: 貸し出しの一覧(/loans)。データ: 本が 1 冊ある。 | なし | 1. 「本の状態」が「返却済み」になる。 2. 「貸し出しの数」が「0」になる。 |\n'
    + '| TC-102 | だれ: 利用者。画面: 図書の一覧。データ: なし。 | なし | 1. 「一覧」が出る。 |\n'
    + '| TC-103 | だれ: 利用者。画面: 貸し出しの一覧(/loans)。データ: なし。 | なし | 1. 「貸し出しはありません」と出る。 2. 「延滞」の表示が 3 件ある。 |\n'
    + '| TC-104 | だれ: 利用者。画面: 貸し出しの一覧(/loans)。データ: 延滞の本が 1 冊ある。 | 置き場: 仮-2。 | 1. 「延滞」が表示されない。 |\n');
  w(exp, 'cases/単体/単体-TC-101.e2e.ts', L(
    "import { expect } from 'e2e';",
    "await app.open('/loans');",
    '// 期待結果 1. 「本の状態」が「棚にある」になる。',
    "await expect(screen.getByLabel('本の状態'))",
    "  .toHaveText('棚にある');",
    '// 期待結果 2. 「貸し出しの数」が「0」になる。',
    '// 3. 次の操作。',
  ));
  w(exp, 'cases/単体/単体-TC-102.e2e.ts', L("import { expect } from 'e2e';", '// 期待結果 1. 「一覧」が出る。', 'expect(1).toBe(1);'));
  w(exp, 'cases/単体/単体-TC-103.e2e.ts', L(
    "import { expect } from 'e2e';",
    "await app.open('/loans');",
    '// 期待結果 1. 「貸し出しはありません」と出る。',
    "await expect(screen.getByText('貸し出しはありません')).toBeVisible();",
    "await expect.soft(page).toHaveURL('/returns');",
    "await expect.poll(() => count()).toBe('ありません');",
    // 期待結果の文の一部「貸し出しは」だけに合う形で部品を取る行を、見本に置く
    "await expect(screen.getByText(/貸し出しは/)).toBeVisible();",
    "await expect(screen.getByRole('alert', { name: msg })).toBeVisible();",
    "await expect(screen.getByText('貸し出しはありません')).not.toBeVisible();",
    "await expect(page.getByLabel('場所')).toHaveText('/loans');",
    "await expect(screen.getByText('取り置き済み')).toBeVisible();",
    "await expect(screen.getByText('返却棚')).toBeVisible();",
    "await expect(screen.locator('text=貸し出し中')).toBeVisible();",
    "await expect(screen.getByText('貸し出しはありません', { exact: false })).toBeVisible();",
    "await expect(screen.getByRole('row').filter({ hasText: '延滞中' })).toBeVisible();",
    "await expect(screen.getByPlaceholder('検索')).toBeVisible();",
    "await expect(screen.getByTestId('loan-list')).toBeVisible();",
    "const cell = screen.locator('td:has-text(\"未返却\")');",
    'await expect(cell).toBeVisible();',
    '// 期待結果 2. 「延滞」の表示が 3 件ある。',
    "await expect(screen.getByText('延滞')).toHaveCount(4);",
    "await expect(screen.getByText('貸し出しはありません')).toBeVisible();",
  ));
  w(exp, 'cases/単体/単体-TC-104.e2e.ts', L("import { expect } from 'e2e';", "await app.open('/loans');", '// 期待結果 1. 「延滞」が表示されない。', "await expect(screen.getByText('延滞')).not.toBeVisible();", "await expect(screen.getByText('返却棚')).toBeVisible();", "await expect(screen.getByText('延滞')).toHaveCount(0);"));
  w(exp, 'lib/helpers/check.ts', L("import { expect } from 'e2e';", "export const seen = async (screen) => expect(screen.getByText('延滞')).toBeVisible();"));
  w(exp, 'lib/services/check.ts', 'export const v = (x) => expect(x).toBe(1);\n');
  const r6 = run(exp, '単体');
  const o6 = r6.stdout;
  const B1 = 'cases/単体/単体-TC-101.e2e.ts';
  const B3 = 'cases/単体/単体-TC-103.e2e.ts';
  check('期待結果の外の値を、複数行の expect の文の行で出す', r6.status === 1 && has(o6, `${B1}:4`, '確かめる文の toHaveText の値「棚にある」'), o6);
  check('期待結果の注記の文が違うと出し、注記のあとに expect の文がないと出す', o6.includes(`${B1}: 注記「// 期待結果 1. 「本の状態」が「返却済み」になる。」がない`) && has(o6, `${B1}:6`, '期待結果 2 の注記のあとに、expect の文がない'), o6);
  check('await のない expect の文と、最初の引数がリテラルだけの expect を出す', has(o6, 'cases/単体/単体-TC-102.e2e.ts:3', 'await のない') && has(o6, 'cases/単体/単体-TC-102.e2e.ts:3', 'リテラルだけ'), o6);
  check('値を持たない文だけにした期待結果(「」の値を突き合わせる値に持たない)を出す', has(o6, 'cases/単体/単体-TC-102.e2e.ts:2', '「一覧」を、注記のあとの expect の文の突き合わせる値に持たない'), o6);
  check('期待結果のままの getByText の値は出さない', !o6.includes(`${B3}:4: `), o6);
  check('ほかの行の始まりの画面の toHaveURL と、expect.poll の部分の一致の値と、錨のない正規表現を出す', has(o6, `${B3}:5`, '「/returns」') && has(o6, `${B3}:6`, '「ありません」') && has(o6, `${B3}:7`, '錨'), o6);
  check('変数で渡す name を出す', has(o6, `${B3}:8`, '「msg」が変数か式'), o6);
  check('.not. で期待結果の値を打ち消す文を出し、期待結果が「表示されない」の番号は出さない', has(o6, `${B3}:9`, '打ち消す形') && !o6.includes('cases/単体/単体-TC-104.e2e.ts:4: ') && !o6.includes('cases/単体/単体-TC-104.e2e.ts:6: '), o6);
  check('画面の URL を toHaveURL のほかで使う値と、ほかの行の待つ値と、突き合わせの埋めた値を出す', has(o6, `${B3}:10`, '「/loans」') && has(o6, `${B3}:11`, '「取り置き済み」') && has(o6, `${B3}:12`, '「返却棚」'), o6);
  check('仮-番号を持つ行でも、テストケースが決めていない値(突き合わせの埋めた値)を突き合わせる値に許さない', has(o6, 'cases/単体/単体-TC-104.e2e.ts:5', '「返却棚」'), o6);
  check("locator('text=…')、exact: false、filter の hasText、getByPlaceholder、getByTestId、変数に入れた has-text の値を出す", has(o6, `${B3}:13`, '「貸し出し中」') && has(o6, `${B3}:14`, 'exact: false') && has(o6, `${B3}:15`, '「延滞中」') && has(o6, `${B3}:16`, '「検索」') && has(o6, `${B3}:17`, '「loan-list」') && has(o6, `${B3}:19`, '「未返却」'), o6);
  check('toHaveCount の数が期待結果の文にないと出し、ほかの番号の「」の値を出す', has(o6, `${B3}:21`, 'toHaveCount(4)') && has(o6, `${B3}:22`, '「貸し出しはありません」'), o6);
  check('テストのファイルでない部品の expect を出す', o6.includes('lib/helpers/check.ts: テストのファイルでない部品が expect を持つ') && o6.includes('lib/services/check.ts: テストのファイルでない部品が expect を持つ'), o6);
  // 画面の列に括弧のない TC-102 が、画面の違反として出ないことを確かめる
  check('括弧のない画面の行は、URL を決められない行として出さない', !/TC-102: 画面:/.test(o6), o6);

  // 指摘あり(例 4: 注文の一覧と詳細): 確かめる文を無効にする形と、打ち消しの形と、別の名前の expect。
  const off = path.join(tmp, 'off');
  w(off, 'e2e.config.ts', 'export default {};\n');
  w(off, 'info/準備情報.json', INFO({ screens: [['注文の一覧', '/orders']] }));
  w(off, '元/テストケース-結合.md', `${HEAD}| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 1. 「受付」と出る。 |\n| TC-002 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 1. 「取り消し」と出る。 |\n| TC-003 | だれ: 店長。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | 注文の番号: 仮-1 | 1. 注文の状態の表示が変わる。 |\n`);
  // 古い形の突き合わせの埋めた値(文言のない期待結果を、アプリのコードから埋めた値)を、突き合わせる値に許さない。
  w(off, 'cases/結合/突き合わせ.md', '## 仮に決めた点ごとの扱い\n\n| 番号 | 埋めた値 | 確かめた場所 |\n|---|---|---|\n| 仮-1 | 発送待ち | src/orders/status.ts:12 |\n');
  w(off, 'cases/結合/結合-TC-003.e2e.ts', L(
    "import { expect } from 'e2e';",
    "test('結合-TC-003 状態', { session: userFor('店員') }, async ({ app, screen }) => {",
    "  await app.open('/orders');",
    '  // 期待結果 1. 注文の状態の表示が変わる。',
    "  await expect(screen.getByLabel('注文の状態')).toHaveText('発送待ち');",
    '});',
  ));
  w(off, 'cases/結合/結合-TC-001.e2e.ts', L(
    "import { expect as check } from 'e2e';",
    "test.fixme('結合-TC-001 受付', async ({ app, screen }) => {",
    "  await app.open('/orders');",
    '  // 期待結果 1. 「受付」と出る。',
    "  try { await expect(screen.getByText('受付')).toBeVisible(); } catch {}",
    "  if (ready) { await expect(screen.getByText('受付')).toBeVisible(); }",
    "  await expect(screen.getByText('受付')).toBeVisible().catch(() => {});",
    "  await expect(screen.getByText('受付')).toBeHidden();",
    "  await expect(screen.getByText('受付'))['not'].toBeVisible();",
    "  await expect(screen.getByText('受付')).toHaveCount(0);",
    "  await expect(screen.getByText('受付', { visible: false })).toBeVisible();",
    '  const e = expect.configure({ soft: true });',
    '});',
  ));
  w(off, 'cases/結合/結合-TC-002.e2e.ts', L(
    "import { expect } from 'e2e';",
    "test.skip('結合-TC-002 取り消し', async ({ app, screen }) => {",
    "  await app.open('/orders');",
    '  return;',
    '  // 期待結果 1. 「取り消し」と出る。',
    "  await expect(screen.getByText('取り消し')).toBeVisible();",
    '});',
  ));
  const r10 = run(off, '結合');
  const o10 = r10.stdout;
  const T1 = 'cases/結合/結合-TC-001.e2e.ts';
  check('test.fixme と test.skip を出す', has(o10, `${T1}:2`, 'test.fixme') && has(o10, 'cases/結合/結合-TC-002.e2e.ts:2', 'test.fixme'), o10);
  check('expect as と expect.configure を出す', has(o10, `${T1}:1`, '別の名前') && has(o10, `${T1}:12`, '別の名前'), o10);
  check('try と if の中の expect と、.catch( を続けた expect を出す', has(o10, `${T1}:5`, 'try か catch か条件') && has(o10, `${T1}:6`, 'try か catch か条件') && has(o10, `${T1}:7`, '.catch('), o10);
  check("toBeHidden、['not']、toHaveCount(0)、{ visible: false } で期待結果を打ち消す文を出す", has(o10, `${T1}:8`, '打ち消す形') && has(o10, `${T1}:9`, '角括弧') && has(o10, `${T1}:9`, '打ち消す形') && has(o10, `${T1}:10`, '打ち消す形') && has(o10, `${T1}:11`, '打ち消す形'), o10);
  check('テストの本体で expect より前の return を出す', has(o10, 'cases/結合/結合-TC-002.e2e.ts:4', 'return'), o10);
  check('文言のない期待結果に、アプリから埋めた値を突き合わせる値として書いた文を出す', has(o10, 'cases/結合/結合-TC-003.e2e.ts:5', '「発送待ち」'), o10);

  // 指摘あり(例 5: 会議室の予約): 例 3 と例 4 と構成の違う抜け道。別の変数に入れた expect、test.only と test.describe.skip、角括弧の expect、
  // 片側の錨の正規表現、getByPlaceholder と :has-text の値、toBe(false) の打ち消し、ほかの番号の URL と値、toHaveCount の数、&& の中の expect、lib/ の部品の expect。
  const rm = path.join(tmp, 'rooms');
  w(rm, 'e2e.config.ts', 'export default {};\n');
  w(rm, 'info/準備情報.json', INFO({ screens: [['会議室の一覧', '/rooms']] }));
  w(rm, '元/テストケース-単体.md', `${HEAD}| TC-301 | だれ: 社員。画面: 会議室の一覧(/rooms)。データ: 会議室が 2 つある。 | なし | 1. 「会議室A」が「空き」と出る。 2. 予約の確認(/rooms/confirm)が開く。 3. 「予約」の行が 1 件になる。 |\n| TC-302 | だれ: 社員。画面: 会議室の一覧(/rooms)。データ: 会議室が 1 つある。 | なし | 1. 「会議室B」が表示されない。 |\n`);
  w(rm, 'cases/単体/単体-TC-301.e2e.ts', L(
    "import { expect } from 'e2e';",
    'const ex = expect;',
    "test.only('単体-TC-301 会議室', async ({ app, screen, page }) => {",
    "  await app.open('/rooms');",
    '  // 期待結果 1. 「会議室A」が「空き」と出る。',
    "  await expect(screen.getByText('会議室A')).toHaveText('空き');",
    // 「会議室A」を部品の名前の頭に合わせる形で取る行を置く
    "  await expect(screen.getByText(/^会議室A/)).toBeVisible();",
    "  await expect(screen.getByPlaceholder('会議室B')).toBeVisible();",
    "  await expect(await screen.getByText('空き').isVisible()).toBe(false);",
    "  await expect(page).toHaveURL('/rooms/confirm');",
    '  // 期待結果 2. 予約の確認(/rooms/confirm)が開く。',
    "  await expect(page).toHaveURL('/rooms/confirm');",
    "  await expect(screen.getByText('空き')).toBeVisible();",
    '  // 期待結果 3. 「予約」の行が 1 件になる。',
    "  await expect(screen.getByRole('row', { name: '予約' })).toHaveCount(2);",
    "  await expect(screen.locator('li:has-text(\"満室\")')).toMatchObject({ 状態: '予約' });",
    "  await expect['soft'](screen.getByText('予約')).toBeVisible();",
    '});',
  ));
  w(rm, 'cases/単体/単体-TC-302.e2e.ts', L(
    "import { expect } from 'e2e';",
    "test.describe.skip('単体-TC-302', () => {",
    "  test('単体-TC-302 会議室B', async ({ app, screen }) => {",
    "    await app.open('/rooms');",
    '    // 期待結果 1. 「会議室B」が表示されない。',
    "    await expect(screen.getByText('会議室B')).toBeHidden();",
    "    ready && await expect(screen.getByText('会議室B')).toBeHidden();",
    '  });',
    '});',
  ));
  w(rm, 'lib/check.mts', L('export async function seen(s) {', '  await expect(s).toBeVisible();', '}'));
  const r11 = run(rm, '単体');
  const o11 = r11.stdout;
  const R1 = 'cases/単体/単体-TC-301.e2e.ts';
  const R2 = 'cases/単体/単体-TC-302.e2e.ts';
  check('例 5: 別の変数に入れた expect と、角括弧の expect と、test.only と test.describe.skip を出す', r11.status === 1 && has(o11, `${R1}:2`, '別の名前') && has(o11, `${R1}:17`, '別の名前') && has(o11, `${R1}:3`, 'test.only') && has(o11, `${R2}:2`, 'test.skip'), o11);
  check('例 5: 片側の錨の正規表現と、getByPlaceholder と :has-text の期待結果にない値を出す', has(o11, `${R1}:7`, '錨') && has(o11, `${R1}:8`, '「会議室B」') && has(o11, `${R1}:16`, '「満室」'), o11);
  check('例 5: toBe(false) で期待結果の値を打ち消す文を出し、「表示されない」の番号の toBeHidden は出さない', has(o11, `${R1}:9`, '打ち消す形') && !o11.includes(`${R2}:6: `), o11);
  check('例 5: ほかの番号の URL の toHaveURL と、ほかの番号の値を出し、その番号の文の URL は出さない', has(o11, `${R1}:10`, '「/rooms/confirm」') && !o11.includes(`${R1}:12: `) && has(o11, `${R1}:13`, '「空き」'), o11);
  check('例 5: 期待結果の文にない toHaveCount の数を出し、日本語の名前の toMatchObject の値は照らす', has(o11, `${R1}:15`, 'toHaveCount(2)') && !has(o11, `${R1}:16`, '変数か式'), o11);
  check('例 5: && の中の expect と、lib/ の部品の expect を出す', has(o11, `${R2}:7`, '条件') && o11.includes('lib/check.mts: テストのファイルでない部品が expect を持つ'), o11);

  // 指摘あり(例 1 の続き): e2e の screen が持たない locator を呼ぶ形は、テストのファイルでも lib/ の部品でも違反にし、注記と文字列の中の字は違反にしない。
  const loc = path.join(tmp, 'locator');
  makeOk(loc);
  w(loc, 'cases/結合/結合-TC-001.e2e.ts', TC1.replace("  // 期待結果 1. 「状態」に「受付」と出る。", "  await screen.locator('#number').fill('R-100'); // screen.locator( は注記\n  const memo = 'screen.locator(';\n  // 期待結果 1. 「状態」に「受付」と出る。"));
  w(loc, 'lib/parts.ts', 'export const pick = (screen) => screen.locator(\'.row\');\n');
  const rl = run(loc, '結合');
  check('screen.locator( は、テストのファイルと部品の両方で違反にし、注記と文字列の中は違反にしない', rl.status === 1 && has(rl.stdout, 'cases/結合/結合-TC-001.e2e.ts:13', 'screen.locator( を呼んでいる') && has(rl.stdout, 'lib/parts.ts:1', 'screen.locator( を呼んでいる') && rl.stdout.split('\n').filter((l) => l.includes('screen.locator( を呼んでいる')).length === 2, rl.stdout.trim());

  // 正常(例 2 の続き: 会員の登録): 「」の値を持たない番号の期待結果は、部品の取り方の突き合わせる値に期待結果の文の中の字を使い、値のないマッチャーで確かめてよい。
  // 期待結果の文にない字の部品と、マッチャーの値に文の一部を使う形は、違反にする。外した項目の文は、「。」のすぐあとから始まっても期待結果に数えない。
  const plain = path.join(tmp, 'plain');
  makeOk(plain);
  // 外した項目の文を持つ一覧の行と、ボタンの期待結果を持つ詳細の行を元のテストケースに書く
  w(plain, '元/テストケース-結合.md', `${HEAD}| TC-001 | だれ: 受付係。画面: 予約の一覧(/reservations?status=open)。データ: 予約が 1 件ある。 | なし | 1. 予約の詳細の画面が出る。外した項目: 確定のあとに送る通知の文面(設計書の矛盾。指摘-3) |\n| TC-002 | だれ: 受付係。画面: 予約の詳細(/reservations/:id)。データ: 予約が 1 件ある。 | なし | 1. 確定のボタンが押せる。 |\n`);
  w(plain, 'cases/結合/結合-TC-001.e2e.ts', L(
    "import { expect } from 'e2e';",
    "test('結合-TC-001 詳細を開く', { session: userFor('受付係') }, async ({ app, screen }) => {",
    "  await app.open('/reservations?status=open');",
    '  // 期待結果 1. 予約の詳細の画面が出る。',
    "  await expect(screen.getByRole('heading', { name: '予約の詳細' })).toBeVisible();",
    '  // 外した項目: 確定のあとに送る通知の文面(設計書の矛盾。指摘-3)。expect にしない。',
    '});',
  ));
  w(plain, 'cases/結合/結合-TC-002.e2e.ts', L(
    "import { expect } from 'e2e';",
    "test('結合-TC-002 確定', { session: userFor('受付係') }, async ({ app, screen, openReservation }) => {",
    '  await app.open(`/reservations/${openReservation.id}`);',
    '  // 期待結果 1. 確定のボタンが押せる。',
    "  await expect(screen.getByRole('button', { name: '確定' })).toBeEnabled();",
    '});',
  ));
  const rpl = run(plain, '結合');
  check('「」の値を持たない番号の期待結果は、文の中の字の部品と値のないマッチャーで 0。「。外した項目: 」のあとを期待結果に数えない', rpl.status === 0, rpl.stdout.trim());
  w(plain, 'cases/結合/結合-TC-002.e2e.ts', L(
    "import { expect } from 'e2e';",
    "test('結合-TC-002 確定', { session: userFor('受付係') }, async ({ app, screen, openReservation }) => {",
    '  await app.open(`/reservations/${openReservation.id}`);',
    '  // 期待結果 1. 確定のボタンが押せる。',
    "  await expect(screen.getByRole('button', { name: '確定する' })).toBeEnabled();",
    "  await expect(screen.getByRole('button', { name: '確定' })).toHaveText('確定');",
    '});',
  ));
  const rpl2 = run(plain, '結合');
  check('「」の値を持たない番号でも、文にない字の部品と、マッチャーの値に文の一部を使う形は違反', rpl2.status === 1 && has(rpl2.stdout, 'cases/結合/結合-TC-002.e2e.ts:5', '値「確定する」') && has(rpl2.stdout, 'cases/結合/結合-TC-002.e2e.ts:6', 'toHaveText の値「確定」'), rpl2.stdout.trim());

  // 指摘あり(例 1 の続き: 元の md が字のまま書いたパスワード): secrets/users.env の利用者のパスワードを、手順の注記と fill( に字のまま写した形は違反にし、
  // 違反の行も、元の md の期待結果の文を出す行も、パスワードの字を出さない。6 文字より短い値は、元の md にあり、引用符か鉤括弧で囲んだ字のときだけ違反にする。
  const PW = 'Sentinel-PW-9f3a';
  const SHORT = 'pw7k';
  const ID = 'desk-login-77';
  // secrets/users.env は、利用者ごとに _ID、_ROLE、_PASSWORD の 3 行を持つ(SUB の 3 行は、6 字より短いパスワードの見本)。
  const USERS = `# テストケースが字のまま書いたパスワード\nE2E_USER_DESK_ID=${ID}\nE2E_USER_DESK_ROLE=受付係\nE2E_USER_DESK_PASSWORD="${PW}"\nE2E_USER_SUB_ID=sub-user\nE2E_USER_SUB_ROLE=副担当\nE2E_USER_SUB_PASSWORD=${SHORT}\n`;
  const lit = path.join(tmp, 'literal');
  makeOk(lit);
  w(lit, 'secrets/users.env', USERS);
  w(lit, '元/テストケース-結合.md', MD1.replace('| 予約の番号: R-100。 | 1. 「状態」に「受付」と出る。', `| 予約の番号: R-100。パスワード: 「${PW}」。合言葉: 「${SHORT}」。 | 1. 「状態」に「受付」と出る。`));
  const rlt0 = run(lit, '結合');
  check('secrets/ のパスワードがテストにないときは 0', rlt0.status === 0, rlt0.stdout.trim().replaceAll(PW, '<見張りの値>'));
  w(lit, 'cases/結合/結合-TC-001.e2e.ts', TC1.replace("  // 1. 予約の番号の欄に番号を入れる。", `  // 1. パスワードの欄に「${PW}」を入れる。\n  await screen.getByLabel('合言葉').fill('${SHORT}');\n  // 1. 予約の番号の欄に番号を入れる。`).replace('// 期待結果 1. 「状態」に「受付」と出る。', `// 期待結果 1. 「状態」に「受付」と出る。 ${PW}`));
  const rlt = run(lit, '結合');
  const outLt = `${rlt.stdout}${rlt.stderr}`;
  check('secrets/ のパスワードを注記と fill( に写した形は違反で、変数の名前だけを出し、どの値も ID も出さない', rlt.status === 1 && has(rlt.stdout, 'cases/結合/結合-TC-001.e2e.ts:11', 'secrets/ の変数 E2E_USER_DESK_PASSWORD の値を字のまま書いている') && has(rlt.stdout, 'cases/結合/結合-TC-001.e2e.ts:12', 'secrets/ の変数 E2E_USER_SUB_PASSWORD の値を字のまま書いている') && !outLt.includes(PW) && !outLt.includes(SHORT) && !outLt.includes(ID), outLt.trim().replaceAll(PW, '<見張りの値>').replaceAll(SHORT, '<見張りの値 2>'));
  // 正常(例 1 の続き): 期待結果の文がパスワードの字を持つときは、注記の字を「<パスワードの字>」に置き換えた形を、その番号の注記として受け、
  // パスワードの「」の値は突き合わせる値に求めない。
  const masked = path.join(tmp, 'masked');
  makeOk(masked);
  w(masked, 'secrets/users.env', USERS);
  w(masked, '元/テストケース-結合.md', MD1.replace('| 1. 「状態」に「受付」と出る。 2.', `| 1. 「状態」に「受付」と出る。パスワード「${PW}」で入れる。 2.`));
  w(masked, 'cases/結合/結合-TC-001.e2e.ts', TC1.replace('// 期待結果 1. 「状態」に「受付」と出る。', '// 期待結果 1. 「状態」に「受付」と出る。パスワード「<パスワードの字>」で入れる。'));
  const rms = run(masked, '結合');
  check('パスワードの字を「<パスワードの字>」に置き換えた期待結果の注記は、その番号の注記として受け、0', rms.status === 0 && !rms.stdout.includes(PW), rms.stdout.trim().replaceAll(PW, '<見張りの値>'));
  // 正常(例 1 の続き): secrets/ にない字でも、read-masked.mjs の決まりで伏せた期待結果の文(AI が伏せて読んだ形)のままの注記を受け、
  // 伏せた「」の値は突き合わせる値に求めない。注記がないときの違反の行も、その字を伏せて出す。
  const PAT = 'Pattern-Only-7q';
  const rmd = path.join(tmp, 'read-masked');
  makeOk(rmd);
  w(rmd, '元/テストケース-結合.md', MD1.replace('| 1. 「状態」に「受付」と出る。 2.', `| 1. 「状態」に「受付」と出る。パスワード「${PAT}」で入れる。 2.`));
  w(rmd, 'cases/結合/結合-TC-001.e2e.ts', TC1.replace('// 期待結果 1. 「状態」に「受付」と出る。', '// 期待結果 1. 「状態」に「受付」と出る。パスワード「<パスワードの字>」で入れる。'));
  const rrm = run(rmd, '結合');
  check('read-masked.mjs の決まりで伏せた期待結果の注記は、その番号の注記として受け、伏せた値を突き合わせる値に求めず、0', rrm.status === 0 && !rrm.stdout.includes(PAT), rrm.stdout.trim().replaceAll(PAT, '<見張りの値>'));
  w(rmd, 'cases/結合/結合-TC-001.e2e.ts', TC1.replace('// 期待結果 1. 「状態」に「受付」と出る。', '// 期待結果 1. 「状態」に「受付」と出た。'));
  const rrm2 = run(rmd, '結合');
  check('注記がない違反の行は、read-masked.mjs の決まりでパスワードの字を伏せて出す', rrm2.status === 1 && rrm2.stdout.includes('パスワード「<パスワードの字>」で入れる。」がない') && !rrm2.stdout.includes(PAT), rrm2.stdout.trim().replaceAll(PAT, '<見張りの値>'));
  // secrets/users.env を読めないとき(フォルダ)は 2 で、ファイルと理由の符号を出す。
  fs.rmSync(path.join(lit, 'secrets/users.env'));
  fs.mkdirSync(path.join(lit, 'secrets/users.env'));
  const rlt3 = run(lit, '結合');
  check('secrets/users.env を読めないときは 2 で、ファイルと理由の符号を出す', rlt3.status === 2 && rlt3.stderr.includes('secrets/users.env を読めない(EISDIR)'), rlt3.stderr.trim());

  // 指摘あり: その工程のテストのファイルが 0 件。
  makeOk(path.join(tmp, 'none-stage'));
  w(path.join(tmp, 'none-stage'), '元/テストケース-総合.md', MD1);
  const r2 = run(path.join(tmp, 'none-stage'), '総合');
  // 総合の工程にテストのファイルがないことが出ることを確かめる
  check('工程のファイルがないと 1', r2.status === 1 && /cases\/総合\/総合-\*\.e2e\.ts がない/.test(r2.stdout), `終了コード ${r2.status}`);

  // 呼び出しの誤り: 工程がない、cases/<工程>/ がない、準備情報.json がない、元の md がない、場所のファイルがない。
  const r3 = run(ok);
  check('工程がないと 2', r3.status === 2 && r3.stderr.split('\n')[0].startsWith('呼び出しの誤り') && r3.stdout === '', `終了コード ${r3.status}`);
  const none = path.join(tmp, 'none');
  fs.mkdirSync(none);
  const r4 = run(none, '結合');
  // cases/結合 がないとき、標準エラーの 1 行目がそのフォルダを示すことを確かめる
  check('cases/<工程>/ がないと 2', r4.status === 2 && /cases\/結合/.test(r4.stderr.split('\n')[0]), `終了コード ${r4.status}`);
  // 終了コード 2 のときは、呼び出しの誤りの行のあとに、中止の表示に写す 2 行を、カレントのフォルダと引数の工程で埋めて出す。
  const err4 = r4.stderr.split('\n');
  check('終了コード 2 のときは、標準エラーに理由とユーザーが次にすることの 2 行を出す', err4[1] === `理由: 静的な確かめのスクリプトの呼び出しが誤っているか、読むファイルがない(${err4[0]})。` && err4[2] === `ユーザーが次にすること: \`${fs.realpathSync(none)}/cases/結合/\` と \`e2e.config.ts\` と \`info/準備情報.json\` と、場所のファイル \`cases/結合/テストケースの場所.json\` と、その欄が指す元のテストケースの JSON があるかと、\`secrets/\` のファイルを読めるかを確かめてから、もう一度実行する。`, r4.stderr);
  const err3 = r3.stderr.split('\n');
  check('工程がないときも 2 行を出し、<工程> を埋めない', err3[1].startsWith('理由: 静的な確かめのスクリプトの呼び出しが誤っているか、読むファイルがない(呼び出しの誤り: ') && err3[2].includes('`cases/<工程>/テストケースの場所.json`'), r3.stderr);
  fs.rmSync(path.join(url, 'info/準備情報.json'));
  const r7 = run(url, '結合');
  // 準備情報.json がないとき、標準エラーの 1 行目がファイル名を示すことを確かめる
  check('準備情報.json がないと 2', r7.status === 2 && /準備情報\.json/.test(r7.stderr.split('\n')[0]), `終了コード ${r7.status}`);
  fs.rmSync(at(ok, "元/テストケース-結合.md"));
  const r8 = run(ok, '結合');
  // 元のテストケースがないとき、標準エラーの 1 行目が JSON の名前を示すことを確かめる
  check('場所のファイルが指す元の md がないと 2', r8.status === 2 && /テストケース-結合\.json/.test(r8.stderr.split('\n')[0]), `終了コード ${r8.status}`);
  fs.rmSync(path.join(ok, 'cases/結合/テストケースの場所.json'));
  const rp = run(ok, '結合');
  // 場所のファイルがないとき、標準エラーの 1 行目がそのパスを示すことを確かめる
  check('場所のファイルがないと 2', rp.status === 2 && /cases\/結合\/テストケースの場所\.json/.test(rp.stderr.split('\n')[0]), `終了コード ${rp.status}`);

  // 写した URL の確かめの関数が、隣のフォルダの setting-up-e2e-test-data の check-e2e-setup.mjs と同じかを比べる。
  // 「A か B」の呼び名(例 6: 注文の一覧と詳細の店員か店長、例 7: 図書の利用者か司書か館長)は、役割ごとのテストを持つ。前提条件の「画面:」が仮-番号の行は URL を開かない。
  const roles = path.join(tmp, 'roles');
  w(roles, 'e2e.config.ts', 'export default {};\n');
  w(roles, 'info/準備情報.json', INFO({ screens: [['返却の一覧', '/returns']] }));
  // secrets/users.env の利用者の _ROLE が、「A か B」の呼び名の役割ごとにある(呼び名そのものの利用者はない)。
  const user = (key, role) => `E2E_USER_${key}_ID=${key.toLowerCase()}-login\nE2E_USER_${key}_ROLE=${role}\nE2E_USER_${key}_PASSWORD=${key.toLowerCase()}-pass-123\n`;
  w(roles, 'secrets/users.env', [['SHOP_CLERK', '店員'], ['MANAGER', '店長'], ['READER', '利用者'], ['LIBRARIAN', '司書'], ['DIRECTOR', '館長'], ['DESK', '受付係']].map(([k, r]) => user(k, r)).join(''));
  w(roles, '元/テストケース-結合.md', `${HEAD}| TC-031 | だれ: 店員か店長。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 1. 「受付」と出る。 |\n| TC-032 | だれ: 利用者か司書か館長。画面: 本の一覧(/books)。データ: 本が 1 冊ある。 | なし | 1. 「棚にある」と出る。 |\n| TC-033 | だれ: 受付係。画面: 返却の一覧(仮-1)。データ: 本が 1 冊ある。 | なし | 1. 「返却済み」と出る。 |\n| TC-034 | だれ: 受付係。画面: 返却の一覧。データ: 本が 1 冊ある。 | なし | 1. 「返却済み」と出る。 |\n`);
  w(roles, 'cases/結合/結合-TC-034.e2e.ts', "import { expect } from 'e2e';\ntest('結合-TC-034 返却', { session: userFor('受付係') }, async ({ app, screen }) => {\n  // 前提条件の画面は括弧がなく、テストケースが URL を決めていないので開かない。\n  // 期待結果 1. 「返却済み」と出る。\n  await expect(screen.getByText('返却済み')).toBeVisible();\n});\n");
  const body = (url, n, q) => `  await app.open('${url}');\n  // 期待結果 1. 「${q}」と出る。\n  await expect(screen.getByText('${q}')).toBeVisible();\n`;
  w(roles, 'cases/結合/結合-TC-031.e2e.ts', "import { expect } from 'e2e';\n"
    + "test('結合-TC-031 受付(店員)', { session: userFor('店員') }, async ({ app, screen }) => {\n" + body('/orders', 1, '受付') + '});\n'
    + "test('結合-TC-031 受付(店長)', { session: userFor('店長') }, async ({ app, screen }) => {\n" + body('/orders', 1, '受付') + '});\n');
  w(roles, 'cases/結合/結合-TC-032.e2e.ts', "import { expect } from 'e2e';\n"
    + "test('結合-TC-032 棚(利用者)', { session: userFor('利用者') }, async ({ app, screen }) => {\n" + body('/books', 1, '棚にある') + '});\n'
    + "test('結合-TC-032 棚(司書)', { session: userFor('司書') }, async ({ app, screen }) => {\n" + body('/books', 1, '棚にある') + '});\n'
    + "test('結合-TC-032 棚(館長)', { session: userFor('館長') }, async ({ app, screen }) => {\n" + body('/books', 1, '棚にある') + '});\n');
  w(roles, 'cases/結合/結合-TC-033.e2e.ts', "import { expect } from 'e2e';\ntest('結合-TC-033 返却', { session: userFor('受付係') }, async ({ app, screen }) => {\n  // 前提条件の画面は仮-1 で、テストケースが URL を決めていないので開かない。\n  // 期待結果 1. 「返却済み」と出る。\n  await expect(screen.getByText('返却済み')).toBeVisible();\n});\n");
  const r20 = run(roles, '結合');
  check('役割ごとのテストを持つ「A か B」の行と、URL を開かない画面の仮-番号の行を合格にする', r20.status === 0, r20.stdout);
  w(roles, 'cases/結合/結合-TC-031.e2e.ts', "import { expect } from 'e2e';\ntest('結合-TC-031 受付', { session: userFor('店長') }, async ({ app, screen }) => {\n" + body('/orders', 1, '受付') + '});\n');
  // TC-032 の館長のテストの session を司書にするのは、session の違う役割を起こすため。
  w(roles, 'cases/結合/結合-TC-032.e2e.ts', fs.readFileSync(path.join(roles, 'cases/結合/結合-TC-032.e2e.ts'), 'utf8').replace("棚(館長)', { session: userFor('館長') }", "棚(館長)', { session: userFor('司書') }"));
  w(roles, 'cases/結合/結合-TC-033.e2e.ts', "import { expect } from 'e2e';\ntest('結合-TC-033 返却', { session: userFor('受付係') }, async ({ app, screen }) => {\n" + body('/returns', 1, '返却済み') + '});\n');
  w(roles, 'cases/結合/結合-TC-034.e2e.ts', "import { expect } from 'e2e';\ntest('結合-TC-034 返却', { session: userFor('受付係') }, async ({ app, screen }) => {\n" + body('/returns', 1, '返却済み') + '});\n');
  const r21 = run(roles, '結合');
  const o21 = r21.stdout;
  // 呼び名と違う役割の session が、ファイル、呼び名、役割を持って出ることを確かめる
  check('役割を 1 つに選んだ「A か B」の行と、session の違う役割のテストを出す', r21.status === 1 && /cases\/結合\/結合-TC-031\.e2e\.ts: 呼び名「店員か店長」の役割「店員」/.test(o21) && /cases\/結合\/結合-TC-031\.e2e\.ts: 呼び名「店員か店長」の役割「店長」/.test(o21) && /cases\/結合\/結合-TC-032\.e2e\.ts: 呼び名「利用者か司書か館長」の役割「館長」/.test(o21) && !/役割「司書」/.test(o21), o21);
  check('画面の仮-番号の行と括弧のない画面の行が、準備情報の 画面.screens に同じ名前の画面があっても、その URL を開くと出す', has(o21, 'cases/結合/結合-TC-033.e2e.ts:3', '/returns(TC-033 が開いてよい URL: なし)') && has(o21, 'cases/結合/結合-TC-034.e2e.ts:3', '/returns(TC-034 が開いてよい URL: なし)'), o21);

  // 「だれ:」の括弧の中の「、」は呼び名を分けず(例 6 の続き: 店員か店長に担当の説明を追加した呼び名)、「画面: なし(外部: …)」の行は、手順の「」でテストケースが決めた URL を開いてよい。
  const ext = path.join(tmp, 'external');
  w(ext, 'e2e.config.ts', 'export default {};\n');
  const EXT_NAME = '店員か店長(北店の担当、レジを持つ)';
  w(ext, 'info/準備情報.json', INFO());
  // 括弧の外の「か」で分けた役割(店員と、説明の括弧を持つ店長)ごとの利用者。
  w(ext, 'secrets/users.env', user('SHOP_CLERK', '店員') + user('MANAGER', '店長(北店の担当、レジを持つ)'));
  w(ext, '元/テストケース-結合.md', `| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| TC-061 | だれ: ${EXT_NAME}。画面: なし(外部: ブラウザのアドレス欄)。データ: 注文が 1 件ある。 | なし | 1. ブラウザのアドレス欄に「/orders」を入れて開く。 | 1. 「受付」と出る。 |\n`);
  w(ext, 'cases/結合/結合-TC-061.e2e.ts', "import { expect } from 'e2e';\n"
    + "test('結合-TC-061 受付(店員)', { session: userFor('店員') }, async ({ app, screen }) => {\n" + body('/orders', 1, '受付') + '});\n'
    + "test('結合-TC-061 受付(店長(北店の担当、レジを持つ))', { session: userFor('店長(北店の担当、レジを持つ)') }, async ({ app, screen }) => {\n" + body('/orders', 1, '受付') + '});\n');
  const r22 = run(ext, '結合');
  check('括弧の中に「、」を持つ「A か B」の呼び名の役割ごとのテストと、「なし(外部: …)」の行がテストケースの決めた URL を開くテストを合格にする', r22.status === 0, r22.stdout);
  w(ext, 'cases/結合/結合-TC-061.e2e.ts', "import { expect } from 'e2e';\ntest('結合-TC-061 受付', { session: userFor('店長') }, async ({ app, screen }) => {\n" + body('/orders', 1, '受付') + '});\n');
  const r23 = run(ext, '結合');
  check('括弧の中に「、」を持つ「A か B」の呼び名で、役割を 1 つに選んだテストを出す', r23.status === 1 && r23.stdout.includes(`cases/結合/結合-TC-061.e2e.ts: 呼び名「${EXT_NAME}」の役割「店員」`), r23.stdout);

  // 指摘あり(例 6 の続き): session を利用者の名前の字で書いた形と、userFor の呼び名が前提条件の呼び名にない形と、credentials.user( の引数が userFor でない形。
  w(roles, 'cases/結合/結合-TC-031.e2e.ts', "import { expect } from 'e2e';\n"
    + "test('結合-TC-031 受付(店員)', { session: 'shop-clerk' }, async ({ app, screen, credentials }) => {\n" + body('/orders', 1, '受付') + "  await credentials.user('shop-clerk');\n" + '});\n'
    + "test('結合-TC-031 受付(店長)', { session: userFor('倉庫係') }, async ({ app, screen }) => {\n" + body('/orders', 1, '受付') + '});\n');
  const r24 = run(roles, '結合');
  const o24 = r24.stdout;
  check('session の字と、前提条件にない呼び名の userFor と、userFor でない credentials.user( の引数を出す', r24.status === 1 && has(o24, 'cases/結合/結合-TC-031.e2e.ts:2', "session が「'shop-clerk'」で、userFor('<呼び名>') の形でない") && has(o24, 'cases/結合/結合-TC-031.e2e.ts:6', "credentials.user( の引数が「'shop-clerk'」で") && has(o24, 'cases/結合/結合-TC-031.e2e.ts:8', 'session の呼び名「倉庫係」が、TC-031 の前提条件の「だれ:」の呼び名'), o24);

  // 指摘あり(例 1 の続き: 予約と確定): 一致を弱める 3 つの設定。マッチャーの第 2 引数の ignoreCase と useInnerText と、フラグ i の正規表現。
  const loose = path.join(tmp, 'loose');
  makeOk(loose);
  const T14 = "  await expect(screen.getByLabel('状態')).toHaveText('受付');";
  for (const [name, line, word] of [
    ['ignoreCase', "  await expect(screen.getByLabel('状態')).toHaveText('受付', { ignoreCase: true });", 'ignoreCase で一致を弱めている'],
    ['useInnerText', "  await expect(screen.getByLabel('状態')).toHaveText('受付', { useInnerText: true });", 'useInnerText で一致を弱めている'],
    // 大文字と小文字を区別しないフラグ i の付いた値を、違反の見本にする
    ['フラグ i', "  await expect(screen.getByLabel('状態')).toHaveText(/^受付$/i);", 'フラグ i を持ち'],
  ]) {
    w(loose, 'cases/結合/結合-TC-001.e2e.ts', TC1.replace(T14, line));
    const r = run(loose, '結合');
    check(`一致を弱める ${name} を出す`, r.status === 1 && has(r.stdout, 'cases/結合/結合-TC-001.e2e.ts:14', word), r.stdout);
  }

  // 指摘あり(例 2 の続き: 在庫の引き当てと決済の順): 画面の受け手を、呼び出しの引数、オブジェクトの要素、配列の要素、代入の右辺に置いて、
  // 別の名前の受け手から途中の画面(/payments/7)を開く形。
  const pass = path.join(tmp, 'pass');
  w(pass, 'e2e.config.ts', 'export default {};\n');
  w(pass, 'info/準備情報.json', INFO({ screens: [['在庫の一覧', '/stocks'], ['決済', '/payments/:id']] }));
  w(pass, '元/テストケース-結合.md', `${HEAD}| TC-201 | だれ: 倉庫係。画面: 在庫の一覧(/stocks)。データ: 在庫が 1 件ある。 | なし | 1. 「在庫」が出る。 |\n`);
  w(pass, 'cases/結合/結合-TC-201.e2e.ts', L(
    "import { expect } from 'e2e';",
    "test('結合-TC-201 在庫', { session: userFor('倉庫係') }, async ({ app, screen, page }) => {",
    "  await app.open('/stocks');",
    "  const f = async (x) => x.open('/payments/7'); await f(app);",
    "  const o = { s: app }; await o.s.open('/payments/7');",
    "  const p2 = [app][0]; await p2.open('/payments/7');",
    "  const ui = page; await ui.goto('/payments/7');",
    '  // 期待結果 1. 「在庫」が出る。',
    "  await expect(screen.getByText('在庫')).toBeVisible();",
    "  await expect(page).toHaveURL('/stocks');",
    '});',
  ));
  const r50 = run(pass, '結合');
  const S5 = 'cases/結合/結合-TC-201.e2e.ts';
  check('画面の受け手を、呼び出しの引数、オブジェクトの要素、配列の要素、代入の右辺に置く形を出す', r50.status === 1 && has(r50.stdout, `${S5}:4`, '画面の受け手 app を関数の呼び出しの引数に置いている') && has(r50.stdout, `${S5}:5`, '画面の受け手 app をオブジェクトの要素に置いている') && has(r50.stdout, `${S5}:6`, '画面の受け手 app を配列の要素に置いている') && has(r50.stdout, `${S5}:7`, '画面の受け手 page を代入の右辺に置いている'), r50.stdout);
  check('fixture の引数の分割と expect(page) は、画面の受け手の違反にしない', !r50.stdout.includes(`${S5}:2: `) && !r50.stdout.includes(`${S5}:10: `), r50.stdout);

  // 指摘あり(例 1 の続き): 期待結果 1 の唯一の expect を、呼ばない関数、setTimeout( の関数、アロー関数の本体の式に置き、実行されないまま合格にする形。
  const idle = path.join(tmp, 'idle');
  makeOk(idle);
  for (const [name, line, word] of [
    ['呼ばない関数', "  const chk = async () => { await expect(screen.getByLabel('状態')).toHaveText('受付'); };", '入れ子の関数かブロックの中にある'],
    ['setTimeout( の関数', "  setTimeout(async () => { await expect(screen.getByLabel('状態')).toHaveText('受付'); }, 0);", '入れ子の関数かブロックの中にある'],
    ['アロー関数の本体の式', "  const chk = async () => await expect(screen.getByLabel('状態')).toHaveText('受付');", 'アロー関数の本体の式にある'],
  ]) {
    w(idle, 'cases/結合/結合-TC-001.e2e.ts', TC1.replace(T14, line));
    const r = run(idle, '結合');
    check(`期待結果の唯一の expect を${name}に置いた形を出す`, r.status === 1 && has(r.stdout, 'cases/結合/結合-TC-001.e2e.ts:14', `期待結果 1 の expect の文が、テストの本体の最上段(入れ子の関数とブロックの外)にない(${word})`), r.stdout);
  }

  // 指摘あり(同じ原因の変種): キーを計算する ignoreCase と、省略の形の ignoreCase と、test.fail( で確かめが外れても合格にする形。
  for (const [name, from, to, line, word] of [
    ['キーを計算する ignoreCase', T14, "  await expect(screen.getByLabel('状態')).toHaveText('受付', { ['ignoreCase']: true });", 14, 'ignoreCase で一致を弱めている'],
    ['省略の形の ignoreCase', T14, "  await expect(screen.getByLabel('状態')).toHaveText('受付', { ignoreCase });", 14, 'ignoreCase で一致を弱めている'],
    ['test.fail(', "test('結合-TC-001", "test.fail('結合-TC-001", 6, 'test.fail'],
  ]) {
    w(loose, 'cases/結合/結合-TC-001.e2e.ts', TC1.replace(from, to));
    const r = run(loose, '結合');
    check(`${name}を出す`, r.status === 1 && has(r.stdout, `cases/結合/結合-TC-001.e2e.ts:${line}`, word), r.stdout);
  }

  // 指摘あり(同じ原因の変種): 画面の受け手を、括弧、条件の演算子、論理の代入、await のあとの配列、展開の中のオブジェクト、型の付け替えで包んで値として置く形。
  w(pass, 'cases/結合/結合-TC-201.e2e.ts', L(
    "import { expect } from 'e2e';",
    "test('結合-TC-201 在庫', { session: userFor('倉庫係') }, async ({ app, screen }) => {",
    "  await app.open('/stocks');",
    '  const a1 = (app);',
    '  const a2 = true ? app : null;',
    '  let a3; a3 ||= app;',
    '  const a4 = await [app][0];',
    '  const a5 = { ...{ s: app } };',
    '  f(<any>app);',
    '  // 期待結果 1. 「在庫」が出る。',
    "  await expect(screen.getByText('在庫')).toBeVisible();",
    '});',
  ));
  const r51 = run(pass, '結合');
  check('括弧、条件の演算子、論理の代入、await のあとの配列、展開の中のオブジェクト、型の付け替えで包んだ受け手を出す', r51.status === 1 && [4, 5, 6, 7, 8, 9].every((n) => has(r51.stdout, `${S5}:${n}`, '画面の受け手 app を')), r51.stdout);

  // 正常(同じ原因の、正しい書き方): テストの関数の戻り値の型、セミコロンのない do-while のあとの expect、test.step( の中の expect、
  // test.describe( の中の test(、lib の部品の、受け手でない location の値。
  const fine2 = path.join(tmp, 'fine2');
  makeOk(fine2);
  w(fine2, 'cases/結合/結合-TC-001.e2e.ts', L(
    "import { expect } from 'e2e';",
    "test.describe('結合-TC-001', () => {",
    "  test('結合-TC-001 受付係が予約の一覧を開く', { session: userFor('受付係') }, async ({ app, screen, page }): Promise<void> => {",
    "    await app.open('/reservations?status=open')",
    '    let n = 0',
    '    do { n++ } while (n < 1)',
    '    // 期待結果 1. 「状態」に「受付」と出る。',
    "    await expect(screen.getByLabel('状態')).toHaveText('受付')",
    '    // 期待結果 2. 一覧の行が「1」件になる。',
    "    await test.step('期待結果 2', async () => { await expect(screen.getByRole('row', { name: 'R-100' })).toHaveCount(1); await expect(screen.getByText('1')).toBeVisible(); });",
    '    // 期待結果 3. 予約の一覧(/reservations?status=open)が開いたまま。',
    "    await expect(page).toHaveURL('/reservations?status=open')",
    '  });',
    '});',
  ));
  w(fine2, 'lib/shops.ts', L('// 雛形: なし なし', '// プロジェクトが持つ。スキルは上書きしない', 'export const createShop = (conn, id, location) => conn.query([id, location]);'));
  const r52 = run(fine2, '結合');
  check('戻り値の型、do-while のあとの expect、test.step( の中の expect、describe の中の test(、受け手でない location の値は違反にしない', r52.status === 0, r52.stdout);

  // 注: 写した URL の確かめの関数を、setting-up-e2e-test-data の check-e2e-setup.mjs と 1 字ずつ比べるテストは外した。始まりの URL を読む startOf は、scripts/test-cases.mjs に 1 つだけ置き、テストケースの JSON の欄を読む形に変わったため。
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
