#!/usr/bin/env node
// 目的: 総合の手順の途中で開いてよい URL(手順の注記の下の app.open)が、工程が総合で、手順の文が「」で画面を名指しし、その URL が準備情報の 画面.caseScreens にある 3 つがそろうときだけ、check-test-files.mjs と 決まり/まとめ.sql/始まりのURL.sql で許されることを、架空の資料で確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-test-files.mjs と 決まり/まとめ.sql/始まりのURL.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeCaseSet } from './case-fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'middle-urls-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const runScript = (name, cwd, ...a) => spawnSync(process.execPath, [path.join(here, '..', name), ...a], { cwd, encoding: 'utf8' });
const startUrlsOf = (cwd, stage) => runScript('../../共通/scripts/shared/書き出す.mjs', cwd, '決まり/まとめ.sql/始まりのURL.sql', '--事実', 'e2e-facts.mjs', `始まりの工程:=${stage}`);

const EV = [{ source: { file: 'src/app.ts', line: 1 } }];
// 架空の図書館の貸し出しの資料。画面ごとの URL の一覧(caseScreens)は、「貸し出しの一覧」と「返却の確認」だけを持つ。
const info = (caseScreens) => JSON.stringify({
  meta: { title: '図書館の貸し出し E2E テスト準備情報', subtitle: '架空', app: '図書館', sources: ['設計書.md'] },
  categories: {
    ログイン: { urls: { loginUrl: { value: '/login', evidence: EV }, homeUrl: { value: '/home', evidence: EV } } },
    画面: { caseScreens },
    アカウント: { usersFile: { value: 'e2e/secrets/users.env', evidence: EV }, addMethod: { value: 'e2e の seed で追加する', evidence: EV } },
    データ: { kinds: [] },
  },
}, null, 2);
const SCREENS = [{ name: '貸し出しの一覧', url: '/loans' }, { name: '返却の確認', url: '/returns/confirm' }];
const ROW = (steps) => `| TC-001 | 対象 | 観点 | こと | なし | だれ: 司書。画面: ホーム(/home)。データ: 本が 1 冊ある。 | なし | 値 | ${steps} | 3. 「返却」と出る。 |  |  |  |  |  |`;
const STEPS_NAMED = '1. 「貸し出しの一覧」を開く。 2. 貸出ボタンを押す。 3. 「返却の確認」を開く。';
const STEPS_PLAIN = '1. 貸し出しの一覧を開く。 2. 貸出ボタンを押す。 3. 返却の確認を開く。';
const code = (stage, openAt1, openAt3) => [
  `// ${stage}-TC-001: 司書が返却まで進める`,
  '// 突き合わせ: 種類 一致',
  "import { expect } from 'e2e';",
  '',
  `test('${stage}-TC-001 こと', { session: userFor('司書') }, async ({ app, page }) => {`,
  '  // 1. 一覧を開く。',
  `  await app.open('${openAt1}');`,
  '  // 2. 貸出ボタンを押す。',
  '  // 3. 返却の確認を開く。',
  `  await app.open('${openAt3}');`,
  '  // 期待結果 3. 「返却」と出る。',
  "  await expect(page.getByText('返却')).toBeVisible();",
  '});',
  '',
].join('\n');

// 工程と、手順の文と、画面ごとの URL の一覧と、テストのファイルの中身から、e2e のフォルダを作る。
function make({ stage = '総合', steps = STEPS_NAMED, screens = SCREENS, body }) {
  const e2e = fs.mkdtempSync(path.join(tmp, 'e2e-'));
  writeCaseSet(e2e, [ROW(steps)], { stage });
  fs.mkdirSync(path.join(e2e, 'info'), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'info', '準備情報.json'), info(screens));
  fs.writeFileSync(path.join(e2e, 'e2e.config.ts'), "import { credentialsFromSecrets } from './lib/users.mjs';\nexport default { credentials: credentialsFromSecrets() };\n");
  if (body) fs.writeFileSync(path.join(e2e, 'cases', stage, `${stage}-TC-001.e2e.ts`), body);
  return e2e;
}
// 開いてよい URL の違反の行だけを集める。
const urlViolations = (e2e, stage) => runScript('../../共通/scripts/shared/書き出す.mjs', e2e, '決まり/まとめ.sql/静的な確かめ.sql', '--伏せる', 'e2e-facts.mjs:shownMasked', '--事実', 'e2e-facts.mjs', `静的:=${stage}`).stdout.split('\n').filter((l) => l.includes('開いてよい URL'));

test('総合で 3 つがそろう手順の注記の下では、その画面の URL を開いてよい', () => {
  const e2e = make({ body: code('総合', '/loans', '/returns/confirm') });
  assert.deepEqual(urlViolations(e2e, '総合'), []);
});

test('総合でも、手順の注記が別の番号の下で開く URL は違反にする', () => {
  const e2e = make({ body: code('総合', '/returns/confirm', '/loans') });
  const v = urlViolations(e2e, '総合');
  assert.equal(v.length, 2);
  assert.ok(v.every((l) => l.includes('TC-001 が開いてよい URL: /home')));
});

test('総合でも、手順の文が「」で画面を名指ししないと、始まりの URL のほかは違反にする', () => {
  const e2e = make({ steps: STEPS_PLAIN, body: code('総合', '/loans', '/returns/confirm') });
  assert.equal(urlViolations(e2e, '総合').length, 2);
});

test('総合でも、画面の URL が準備情報の画面ごとの URL の一覧にないと、違反にする', () => {
  const e2e = make({ screens: [{ name: '貸し出しの一覧', url: '/loans' }], body: code('総合', '/loans', '/returns/confirm') });
  const v = urlViolations(e2e, '総合');
  assert.equal(v.length, 1);
  assert.ok(v[0].includes('/returns/confirm'));
});

test('結合では、手順の文が画面を名指ししていて一覧にあっても、途中の URL は違反にする', () => {
  const e2e = make({ stage: '結合', body: code('結合', '/loans', '/returns/confirm') });
  assert.equal(urlViolations(e2e, '結合').length, 2);
});

test('決まり/まとめ.sql/始まりのURL.sql は、総合で 3 つがそろう手順だけ、行ごとの「開いてよい URL」の行を出し、結合と、1 つ欠ける総合では出さない', () => {
  const ok = startUrlsOf(make({}), '総合');
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(ok.stdout.trim().split('\n'), [
    'TC-001: /home',
    'TC-001 の手順 1 の中で開いてよい URL: /loans(「貸し出しの一覧」)',
    'TC-001 の手順 3 の中で開いてよい URL: /returns/confirm(「返却の確認」)',
  ]);
  assert.deepEqual(startUrlsOf(make({ stage: '結合' }), '結合').stdout.trim().split('\n'), ['TC-001: /home']);
  assert.deepEqual(startUrlsOf(make({ steps: STEPS_PLAIN }), '総合').stdout.trim().split('\n'), ['TC-001: /home']);
  assert.deepEqual(startUrlsOf(make({ screens: [{ name: '貸し出しの一覧', url: 'なし' }, SCREENS[1]] }), '総合').stdout.trim().split('\n'), ['TC-001: /home', 'TC-001 の手順 3 の中で開いてよい URL: /returns/confirm(「返却の確認」)']);
});
