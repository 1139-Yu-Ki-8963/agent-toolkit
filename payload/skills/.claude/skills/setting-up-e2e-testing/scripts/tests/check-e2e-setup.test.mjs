#!/usr/bin/env node
// check-e2e-setup.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-e2e-setup.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-test-'));
const failures = [];
const check = (name, ok) => { if (!ok) failures.push(name); };
const run = (...a) => spawnSync(process.execPath, [script, tmp, ...a], { encoding: 'utf8' });
const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(tmp, p)), { recursive: true }); fs.writeFileSync(path.join(tmp, p), s); };
const rm = (p) => fs.rmSync(path.join(tmp, p), { recursive: true, force: true });
const PROPOSAL = '## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n';
const ACC = '## テスト用アカウント\n\n| 名前 | テストケースでの呼び名 | e2e の名前 | 所属 | 使う ID | 確かめ |\n|---|---|---|---|---|---|\n';
const report = (results, startedAt = '2026-12-01T00:00:00.000Z') => JSON.stringify({ run: { status: 'passed', startedAt, summary: {}, errors: [], results: results.map(([titlePath, status]) => ({ selected: true, kind: 'test', titlePath, status })) } });
// URL の確かめだけを、写しと手引きと、tests/ ほかのフォルダのファイルを作り直して流す。
const urls = (copy, guide, files) => {
  for (const d of ['tests', 'prep', 'services', '.e2e/try-files']) rm(d);
  w('テストケース/テストケース-結合.md', copy);
  w('手引き-URL.md', guide);
  for (const [p, s] of Object.entries(files)) w(p, s);
  return run('urls', 'テストケース/テストケース-結合.md', '手引き-URL.md');
};
try {
  // 例 1(注文の一覧と詳細): 呼び名「店員か店長」を 1 語として引き、同じ呼び名「店員」を所属で 2 行に分ける。TC-004 は前提条件が形に合わない。
  const COPY1 = '| ID | 前提条件 | つながる前の行 |\n|---|---|---|\n'
    + '| TC-001 | だれ: 店員か店長。画面: 注文の一覧(/orders?status=open)。データ: 注文が 1 件ある。 | なし |\n'
    + '| TC-002 | だれ: 店員。画面: 注文の詳細(https://shop.example.test/orders/:id、仮-1)。データ: 注文が 2 件ある。 | TC-001 |\n'
    + '| TC-003 | だれ: 店員。画面: 決済(仮-2)。データ: 注文が 2 件ある。 | TC-002 |\n'
    + '| TC-004 | 注文が 1 件ある | TC-003 |\n';
  w('テストケース/テストケース-結合.md', COPY1);
  w('突き合わせ-結合.md', `# 結合の突き合わせ\n\n| ID | 種類 | つながり |\n|---|---|---|\n| TC-001 | 一致 | なし |\n| TC-002 | 埋める | 合う |\n| TC-003 | 一致 | 合う |\n| TC-004 | 不一致 | 合わない |\n\n${PROPOSAL}| TC-004 | 注文が 1 件ある | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | docs/設計.md:120 | |\n`);
  const GUIDE1 = `${ACC}| 店長のアカウント | 店員か店長 | manager | 北店 | TC-001 | 通った |\n| 北店の店員 | 店員 | clerk-n | 北店 | TC-002 | 通った |\n| 南店の店員 | 店員 | clerk-s | 南店 | TC-003 | 通った |\n\n`
    + '## 画面の一覧とたどり方\n\n| 画面 | URL | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|\n| 注文の一覧 | /orders?status=open | メニューの「注文」 |\n| 決済 | `/orders/:id/pay` | 詳細の「支払う」 |\n\n'
    + '## データの作り方\n\n### 要るデータ\n\n| ID | 条件 | 確かめ |\n|---|---|---|\n| TC-001 | 注文が 1 件ある | 通った |\n| TC-002、TC-003 | 注文が 2 件ある | 通った |\n';
  w('手引き.md', GUIDE1);
  check('table の keys と正規表現が合う', run('table', '突き合わせ-結合.md', '-', '--keys', 'ID', 'テストケース/テストケース-結合.md', '-', 'ID', 'つながり=^(合う|なし|合わない)$').status === 0);
  check('table の正規表現が合わないと 1', run('table', '突き合わせ-結合.md', '-', '種類=^一致$').status === 1);
  check('table は 0 行の提案の表を --allow-empty で受け、列を確かめる', run('table', '突き合わせ-結合.md', 'テストケースの修正の提案', '--allow-empty', 'ID=.', '元の文=.', '直す案=.', '根拠=.').status === 0);
  check('link は「合わない」と提案の行の組を合格にする', run('link', 'テストケース/テストケース-結合.md', '突き合わせ-結合.md').status === 0);
  w('突き合わせ-単体.md', `| ID | 種類 | つながり |\n|---|---|---|\n| TC-001 | 一致 | なし |\n| TC-002 | 一致 | 合う |\n| TC-003 | 一致 | 合う |\n| TC-004 | 一致 | 合わない |\n\n${PROPOSAL}`);
  const ln = run('link', 'テストケース/テストケース-結合.md', '突き合わせ-単体.md');
  check('link は提案の行のない「合わない」を出す', ln.status === 1 && /TC-004: つながりが「合わない」/.test(ln.stdout));

  // accounts と needs
  check('accounts は同じ呼び名の 2 行を使う ID で分けた手引きを合格にする', run('accounts', 'テストケース/テストケース-結合.md', '手引き.md').status === 0);
  check('needs は写しから作った呼び名と要るデータに合い、形に合わない行が提案を持つ手引きを合格にする', run('needs', 'テストケース/テストケース-結合.md', '手引き.md', '突き合わせ-結合.md').status === 0);
  const nd0 = run('needs', 'テストケース/テストケース-結合.md', '手引き.md', '突き合わせ-単体.md');
  check('needs は形に合わない前提条件の行で、提案の表にその ID の行がないと出す', nd0.status === 1 && /TC-004: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく/.test(nd0.stdout));
  w('テストケース/テストケース-単体.md', '| ID | 前提条件 |\n|---|---|\n| BK-01 | 本が 1 冊ある |\n| BK-02 | 利用者がいる |\n');
  w('突き合わせ-図書.md', `| ID | 種類 |\n|---|---|\n\n${PROPOSAL}| BK-01 | 本が 1 冊ある | だれ: 利用者。画面: 貸し出し(/loans)。データ: 本が 1 冊ある。 | docs/x.md:1 | |\n| BK-02 | 利用者がいる | だれ: 利用者。画面: 貸し出し(/loans)。データ: なし。 | docs/x.md:2 | |\n`);
  w('手引き-空.md', `${ACC}\n## データの作り方\n\n### 要るデータ\n\n| ID | 条件 | 確かめ |\n|---|---|---|\n`);
  const nd1 = run('needs', 'テストケース/テストケース-単体.md', '手引き-空.md', '突き合わせ-図書.md');
  check('needs は形に合う前提条件の行が 0 行の写しを出す', nd1.status === 1 && /写しに、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない/.test(nd1.stdout));
  w('手引き-重なり.md', GUIDE1.replace('| clerk-s | 南店 | TC-003 |', '| clerk-n | 南店 | TC-002、TC-003 |'));
  const acc = run('accounts', 'テストケース/テストケース-結合.md', '手引き-重なり.md');
  check('accounts は 1 つの ID を持つ同じ呼び名の 2 行と、同じ e2e の名前を出す', acc.status === 1 && /TC-002: 呼び名「店員」で、列「使う ID」にこの ID を持つ行が 2 行ある/.test(acc.stdout) && /e2e の名前「clerk-n」/.test(acc.stdout) && !/店員か店長/.test(acc.stdout));
  w('手引き-抜け.md', GUIDE1.replace('| 南店の店員 | 店員 | clerk-s | 南店 | TC-003 | 通った |\n', '').replace(/\| TC-001 \| 注文が 1 件ある \| 通った \|\n\| TC-002、TC-003 \| 注文が 2 件ある \| 通った \|\n/, ''));
  const nd = run('needs', 'テストケース/テストケース-結合.md', '手引き-抜け.md', '突き合わせ-結合.md');
  check('needs は使う ID の抜けと、0 行の表「要るデータ」を出す', nd.status === 1 && /呼び名「店員」の列「使う ID」が TC-002 で、写しから作った TC-002、TC-003 と違う/.test(nd.stdout) && /要るデータの条件「注文が 2 件ある」の行がない/.test(nd.stdout));

  // verified: 例 1 は根拠のテストがすべて合格。例 2(図書の貸し出しと返却)は、根拠のないアカウントと、落ちた群と、名前の同じ 2 行を出す。
  w('results/setup/report.json', report([[['manager でログインする'], 'passed'], [['clerk-n でログインする'], 'passed']]));
  w('results/prep/report.json', report([[['clerk-s でログインする'], 'passed'], [['[準備] 結合-TC-001', '手順の最初の画面に対象のデータが出る'], 'passed'], [['[準備] 結合-TC-002', '作ったデータを読める'], 'passed'], [['[準備] 結合-TC-002', '手順の最初の画面に対象のデータが出る'], 'passed'], [['[準備] 結合-TC-003', '読む手段で対象のデータを読める'], 'passed']]));
  check('verified は行ごとの根拠のテストが合格した手引きを合格にする', run('verified', '手引き.md', '結合', 'results/setup/report.json', 'results/prep/report.json').status === 0);
  w('手引き-単体.md', `${ACC}| 利用者のアカウント | 利用者 | reader | なし | BK-01 | 通った |\n| 利用者のアカウント | 利用者 | reader | 分館 | BK-03 | 通った |\n| 司書のアカウント | 司書 | librarian | なし | BK-02 | まだ |\n\n## データの作り方\n\n### 要るデータ\n\n| ID | 条件 | 確かめ |\n|---|---|---|\n| BK-01 | 棚にある本が 1 冊ある | 通った |\n`);
  w('results/setup/report-単体.json', report([[['利用者のアカウント でログインする'], 'passed'], [['reader でログインする'], 'passed']]));
  w('results/prep/report-単体.json', report([[['[準備] 単体-BK-01', '作ったデータを読める'], 'passed'], [['[準備] 単体-BK-01', '手順の最初の画面に対象のデータが出る'], 'failed']]));
  const vf = run('verified', '手引き-単体.md', '単体', 'results/setup/report-単体.json', 'results/prep/report-単体.json');
  check('verified は e2e の名前が同じ 2 行と、「まだ」と、落ちた群を出す', vf.status === 1 && /テスト用アカウント reader: e2e の名前が 2 行以上にあり/.test(vf.stdout) && /librarian: 確かめが「まだ」/.test(vf.stdout) && /要るデータ BK-01:/.test(vf.stdout));
  w('results/setup/report-名前.json', report([[['店長のアカウント でログインする'], 'passed']]));
  const vn = run('verified', '手引き.md', '結合', 'results/setup/report-名前.json', 'results/prep/report.json');
  check('verified は列「名前」の題名のテストを、e2e の名前の行の根拠にしない', vn.status === 1 && /テスト用アカウント manager: 確かめが「通った」で、合格した「manager でログインする」のテストが report にない/.test(vn.stdout));

  // proposals: 例 1 は初回(前の写しがない)、例 2(予約と確定)は前の写しの承認を残すか、外したか、消したか。
  check('proposals は前の写しがなく、承認が空なら合格にする', run('proposals', '突き合わせ-結合.md', '.e2e/突き合わせ-結合.前.md').status === 0);
  w('突き合わせ-承認.md', `${PROPOSAL}| TC-004 | 注文が 1 件ある | だれ: 店員。 | docs/設計.md:120 | する |\n`);
  const pr1 = run('proposals', '突き合わせ-承認.md', '.e2e/突き合わせ-結合.前.md');
  check('proposals は前の写しにない行の承認を出す', pr1.status === 1 && /TC-004: 承認が「する」で、前の突き合わせに ID、元の文、直す案が同じ行がない/.test(pr1.stdout));
  const RS = `${PROPOSAL}| RS-03 | データ: 確定前の予約が 1 件ある。 | データ: 確定した予約が 1 件ある。 | docs/設計/予約.md:40 | しない |\n`;
  const RS4 = '| RS-04 | 2. 「確定」と出る。 | 2. 「確定済み」と出る。 | docs/設計/予約.md:52 | する |\n';
  w('.e2e/突き合わせ-予約.前.md', `${RS}${RS4}`);
  w('突き合わせ-予約.md', `${RS}${RS4}| RS-05 | 1. 押す。 | 1. 「確定」を押す。 | docs/設計/予約.md:60 | |\n`);
  check('proposals は前の写しと同じ行の承認を合格にする', run('proposals', '突き合わせ-予約.md', '.e2e/突き合わせ-予約.前.md').status === 0);
  w('突き合わせ-予約.md', `${RS.replace('データ: 確定した予約が 1 件ある。', 'データ: 確定して 1 日たった予約が 1 件ある。')}${RS4}`);
  check('proposals は直す案が変わった行に残った承認を出す', run('proposals', '突き合わせ-予約.md', '.e2e/突き合わせ-予約.前.md').status === 1);
  w('突き合わせ-予約.md', `${RS.replace('データ: 確定した予約が 1 件ある。', 'データ: 確定して 1 日たった予約が 1 件ある。').replace('| しない |', '| |')}${RS4}`);
  const pr2 = run('proposals', '突き合わせ-予約.md', '.e2e/突き合わせ-予約.前.md');
  check('proposals は直す案が変わって承認が空になった行を、違反にせず「承認が外れた提案」に出す', pr2.status === 0 && /承認が外れた提案: RS-03/.test(pr2.stdout));
  w('突き合わせ-予約.md', `${RS.replace('| しない |', '| |')}`);
  const pr3 = run('proposals', '突き合わせ-予約.md', '.e2e/突き合わせ-予約.前.md');
  check('proposals は承認を空に戻した行と、消した行を出す', pr3.status === 1 && /RS-03: 前の突き合わせの承認「しない」の行が、承認を空か別の値にして/.test(pr3.stdout) && /RS-04: 前の突き合わせの承認「する」の行が、消されて/.test(pr3.stdout));

  // urls: 例 1(注文の一覧と詳細)は合格の形。
  const GUIDE_URL = '## 画面の一覧とたどり方\n\n| 画面 | URL | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|\n| 決済 | `/orders/:id/pay` | 詳細の「支払う」 |\n';
  const ok = urls(COPY1, GUIDE_URL, {
    'tests/auth.setup.e2e.ts': "await app.open('/login');\nawait app.open('/home');\n",
    'tests/結合-TC-001.e2e.ts': "import { test } from './fixtures.ts';\nimport { make } from '../prep/data.ts';\n// app.open('/orders/9') はコメントなので拾わない\ntest('結合-TC-002 の名前を持つ題名', async () => {\n  await app.open('/orders?status=open');\n  await app.open(`/orders?status=open`);\n  await clearState();\n  await app.open('/login');\n});\n",
    '.e2e/try-files/試し-TC-002.e2e.ts': "import { test } from './fixtures.ts';\nawait page.goto(`https://shop.example.test/orders/${order.id}`);\n",
    'tests/準備の確かめ-結合.e2e.ts': "describe('[準備] 結合-TC-003', () => {\n  test('x', async () => { await app.open('/orders/5/pay'); });\n});\n",
    'tests/fixtures.ts': "export const f = async ({ request }) => { await request.post('/api/orders'); };\n",
  });
  check('urls は ID ごとの始まりの画面と、clearState のあとのログインの画面と、準備の確かめの群を合格にする', ok.status === 0);
  // 例 1 の違反: 途中で別の行の始まりの画面、クエリ、clearState のないログイン、共有の部品、注記と文字列の目印、helper。
  const u = urls(COPY1, GUIDE_URL, {
    'tests/auth.setup.e2e.ts': "await app.open('/login');\n",
    'tests/結合-TC-001.e2e.ts': "await app.open('/orders?status=open');\nawait screen.tap();\nawait app.open('/orders/7');\nawait app.open('/orders?status=closed');\n// clearState() のあとに入り直す\nconst s = 'credentials.user(';\nawait app.open('/login');\n",
    'tests/fixtures.ts': "export const f = async ({ app }) => { await app.open('/orders?status=open'); };\n",
    'prep/nav.mts': "export const go = (app, id) => app.open('/orders/' + id);\n",
    'services/pay.js': "\nawait page.goto(`/orders/${id}/pay`);\n",
    'tests/helpers/nav.ts': "// 結合-TC-001 の部品\nconst title = '結合-TC-001';\nexport const go = () => ui.open('/orders?status=open');\nconst o = app.open;\nawait app['goto']('/x');\n",
    'tests/準備の確かめ-結合.e2e.ts': "// describe('[準備] 結合-TC-003'\nawait app.open('/orders/5/pay');\n",
  });
  check('urls は別のテストケースの始まりの画面を途中で開くと出す', u.status === 1 && u.stdout.includes('tests/結合-TC-001.e2e.ts:3: /orders/7(TC-001 が開いてよい URL: /orders?status=open)'));
  check('urls はクエリの違う URL と、注記と文字列の中の clearState と credentials.user のあとのログインの画面を出す', u.stdout.includes('tests/結合-TC-001.e2e.ts:4: /orders?status=closed') && u.stdout.includes('tests/結合-TC-001.e2e.ts:7: /login'));
  check('urls は共有の部品(fixtures、prep/、services/)が開く呼び出しを出す', ['tests/fixtures.ts:1:', "prep/nav.mts:1: '/orders/' + id", 'services/pay.js:2: /orders/${id}/pay(テストケースの ID を持たない部品は URL を開かない)'].every((x) => u.stdout.includes(x)));
  check('urls は注記と文字列の中の目印を ID にせず、tests/ の部品の呼び出しと参照と角括弧の呼び出しを出す', ['tests/helpers/nav.ts:3:', 'tests/helpers/nav.ts:4: const o = app.open;', 'tests/helpers/nav.ts:5: /x', 'tests/準備の確かめ-結合.e2e.ts:2: /orders/5/pay(テストケースの ID を持たない'].every((x) => u.stdout.includes(x)));
  // 例 2(図書の貸し出しと返却): 拾い方と比べ方と読むファイルの違反。
  const COPY2 = '| ID | 前提条件 |\n|---|---|\n| BK-01 | だれ: 利用者。画面: 図書の一覧。データ: 本が 1 冊ある。 |\n| BK-02 | だれ: 利用者。画面: なし(API: 貸し出しの API)。データ: 本が 1 冊ある。 |\n| BK-03 | だれ: 利用者。画面: 貸し出し(/loans/:id)。データ: 本が 1 冊ある。 |\n';
  const u2 = urls(COPY2.replace(/BK-/g, 'TC-'), '## 画面の一覧とたどり方\n\n| 画面 | URL | たどり方 |\n|---|---|---|\n| 返却 | /returns | メニュー |\n', {
    'tests/結合-TC-02.e2e.ts': "await app.open('/books');\n",
    'tests/結合-TC-03.e2e.ts': [
      "const { open: go } = app;",
      "const { goto: g } = page;",
      "await app[m]('/loans/1');",
      "location.href = '/returns';",
      "window.location.assign('/admin');",
      "await page.navigate('/admin');",
      "await cy.visit('/admin');",
      "await app.open('https://other.example.test/loans/3');",
      "await app.open(`/loans/${a ? '1' : '2'}`);",
      "await app.open(`/loans/${id}?x=1&y=2`);",
      "await app.open('/loans/4', { wait: true });",
      "import { x } from '../tools/x.mjs';",
      "const y = await import(name);",
      "await app.open('/loans/5');",
    ].join('\n') + '\n',
    'tests/node_modules/pkg/index.js': "location.replace('/admin');\n",
    'tests/sessions/x.mjs': "await page.goto('/admin');\n",
  });
  const has = (x) => u2.stdout.includes(x);
  check('urls は括弧のない画面の名前を手引きで引けない行と、API だけの行が開く URL を出す', u2.status === 1 && /TC-01: 画面: 図書の一覧 の URL を決められない/.test(u2.stdout) && has('tests/結合-TC-02.e2e.ts:1: /books(TC-02 が開いてよい URL: なし)'));
  check('urls は名前を変えた分割代入と、添字が文字列でない呼び出しを出す', [1, 2, 3].every((n) => has(`tests/結合-TC-03.e2e.ts:${n}:`)));
  check('urls は location.href、location.assign、.navigate、.visit を拾う', [4, 5, 6, 7].every((n) => has(`tests/結合-TC-03.e2e.ts:${n}:`)));
  check('urls は違う origin、${…} の中の引用符と ? と &、第 2 引数を出す', [8, 9, 10, 11].every((n) => has(`tests/結合-TC-03.e2e.ts:${n}:`)) && !has('tests/結合-TC-03.e2e.ts:14:'));
  check('urls は 4 つのフォルダの外の import と、文字列でない import を出す', has('tests/結合-TC-03.e2e.ts:12: import ../tools/x.mjs') && has('tests/結合-TC-03.e2e.ts:13:'));
  check('urls は tests/ の下の node_modules と sessions のファイルも読む', has('tests/node_modules/pkg/index.js:1:') && has('tests/sessions/x.mjs:1:'));
  for (const d of ['tests', 'prep', 'services', '.e2e/try-files']) rm(d);
  w('テストケース/テストケース-結合.md', COPY1);

  // counts: 例 1 は表の一覧と前と後が同じで、流しの中の時刻。例 2 は数の違う表と、一覧の抜けと、一覧にない表と、整数でない件数と、別の流しの時刻。
  const T0 = '2026-12-01T00:00:00.000Z';
  w('results/try/report.json', report([], T0));
  w('results/try/counts.json', JSON.stringify({ startedAt: '2026-12-01T00:00:01.000Z', tables: ['orders', 'order_items', 'jobs'], before: { orders: 3, order_items: 5, jobs: 0 }, after: { orders: 3, order_items: 5, jobs: 0 } }));
  check('counts は流しの中の時刻で、表の一覧と前と後が同じなら合格', run('counts', 'results/try/counts.json', 'results/try/report.json').status === 0);
  w('results/try/counts.json', JSON.stringify({ startedAt: '2026-11-30T00:00:00.000Z', tables: ['loans', 'books', 'stock_holds', 'notes'], before: { loans: 1, books: 4, notes: -1 }, after: { loans: 3, books: 4, audit_logs: 2, notes: -1 } }));
  const cn = run('counts', 'results/try/counts.json', 'results/try/report.json');
  check('counts は数の違う表と、数えていない表と、一覧にない表と、整数でない件数と、流しの外の時刻を出す', cn.status === 1 && /loans: 前 1、後 3/.test(cn.stdout) && /stock_holds: 表の一覧にあり、before にない/.test(cn.stdout) && /audit_logs: before か after にあり、表の一覧にない/.test(cn.stdout) && /notes: before の件数「-1」が 0 以上の整数でない/.test(cn.stdout) && /startedAt「2026-11-30T00:00:00.000Z」が/.test(cn.stdout));
  w('results/try/counts.json', JSON.stringify({ startedAt: '2026-12-01T00:00:01.000Z', before: { orders: 3 }, after: { orders: 3 } }));
  check('counts は表の一覧がないと 1', run('counts', 'results/try/counts.json', 'results/try/report.json').status === 1);
  check('counts は counts.json がないときも 1', run('counts', 'results/try/none.json', 'results/try/report.json').status === 1);

  // 書く先と関門.md の関門 5 と 6 の正規表現を、表の字のまま流す。
  w('テストデータの計画-結合.md', '| ID | 作るデータ | 消し方 | 読むデータ | fixture |\n|---|---|---|---|---|\n| TC-001 | なし | なし | なし | なし |\n| TC-002 | 注文が 1 件 | 注文の明細、注文の順に消す | なし | oneOrder |\n');
  check('関門 5 の消し方は空でない行を合格にする', run('table', 'テストデータの計画-結合.md', '-', '作るデータ=.', '消し方=.').status === 0);
  w('テストデータの計画-単体.md', '| ID | 作るデータ | 消し方 |\n|---|---|---|\n| BK-01 | 本が 1 冊 | |\n');
  check('関門 5 の消し方は空の行を 1 にする', run('table', 'テストデータの計画-単体.md', '-', '消し方=.').status === 1);
  const KIND = '種類=^(一致|埋める|できない|不一致)(、(埋める|できない|不一致))*$';
  w('突き合わせ-種類.md', '| ID | 種類 | 扱い |\n|---|---|---|\n| TC-001 | 一致、埋める | 期待結果のまま書く |\n| TC-002 | 埋める、不一致 | 期待結果のまま書く |\n');
  check('関門 6 の種類と扱いの正規表現が合う', run('table', '突き合わせ-種類.md', '-', KIND, '扱い=^期待結果のまま書く$').status === 0);
  w('突き合わせ-古い.md', '| ID | 種類 | 扱い |\n|---|---|---|\n| TC-001 | 食い違う | アプリの実際に合わせて書く |\n');
  const old = run('table', '突き合わせ-古い.md', '-', KIND, '扱い=^期待結果のまま書く$');
  check('関門 6 は古い種類と扱いの値を 1 にする', old.status === 1 && /列「種類」/.test(old.stdout) && /列「扱い」/.test(old.stdout));

  w('package.json', JSON.stringify({ devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '^0.17.2' } }));
  w('package-lock.json', JSON.stringify({ packages: { 'node_modules/e2e': { version: '0.26.1' }, 'node_modules/@e2e-dev/web': { version: '0.17.2' } } }));
  w('.npmrc', 'save-exact=true\n');
  const pins = run('pins');
  check('pins は ^ の版と .npmrc の足りない行を出す', pins.status === 1 && /\^0\.17\.2/.test(pins.stdout) && /engine-strict/.test(pins.stdout));
  w('results/setup/report.json', JSON.stringify({ run: { status: 'passed', summary: { selected: 2, passed: 2, failed: 0, interrupted: 0, flaky: 0, skipped: 0 }, errors: [], results: [] } }));
  check('report が合格', run('report', 'results/setup/report.json').status === 0);
  const value = randomBytes(12).toString('base64url');
  w('.env.local', `E2E_USER_ADMIN_PASSWORD=${value}\n`);
  w('tests/a.e2e.ts', `const p = '${value}';\n`);
  const sec = run('secrets');
  check('secrets は値を出さずにファイルを出す', sec.status === 1 && /a\.e2e\.ts/.test(sec.stdout) && !sec.stdout.includes(value));
  w('tests/試し-TC-001.e2e.ts', '');
  check('tryfiles は試しのファイルを出す', run('tryfiles').status === 1);
  check('ない確かめの名前は 2', run('nothing').status === 2);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
