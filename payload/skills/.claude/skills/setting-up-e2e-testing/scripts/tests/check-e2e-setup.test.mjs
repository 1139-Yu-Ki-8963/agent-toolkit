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
try {
  // 例 1(注文の一覧と詳細): 呼び名「店員か店長」を 1 語として引く。
  w('テストケース/テストケース-結合.md', '| ID | 前提条件 | つながる前の行 |\n|---|---|---|\n| TC-001 | だれ: 店員か店長。画面: a。データ: b。 | なし |\n| TC-002 | だれ: 会員。画面: a。データ: b。 | TC-001 |\n| TC-003 | 注文が 1 件ある | TC-002 |\n');
  w('突き合わせ-結合.md', `# 結合の突き合わせ\n\n| ID | 種類 | つながり |\n|---|---|---|\n| TC-001 | 一致 | なし |\n| TC-002 | 埋める | 合う |\n| TC-003 | 不一致 | 合わない |\n\n${PROPOSAL}| TC-003 | 注文が 1 件ある | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | docs/設計.md:120 | |\n`);
  w('手引き.md', '## テスト用アカウント\n\n| 名前 | テストケースでの呼び名 | e2e の名前 | 確かめ |\n|---|---|---|---|\n| 店員のアカウント | 店員か店長 | clerk | 通った |\n\n## 画面の一覧とたどり方\n\n| 画面 | URL | URL で開いてよい | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|---|\n| 注文の詳細 | `/orders/:id` | はい | 注文の一覧で番号を押す |\n| 注文の一覧 | /orders?page=1 | はい | メニューの「注文」 |\n| 決済 | /orders/:id/pay | いいえ | 詳細の「支払う」 |\n\n## データの作り方\n\n### 要るデータ\n\n| ID | 条件 | 確かめ |\n|---|---|---|\n| TC-002 | 注文が 1 件ある | まだ |\n');
  check('table の keys と正規表現が合う', run('table', '突き合わせ-結合.md', '-', '--keys', 'ID', 'テストケース/テストケース-結合.md', '-', 'ID', 'つながり=^(合う|なし|合わない)$').status === 0);
  check('table の正規表現が合わないと 1', run('table', '突き合わせ-結合.md', '-', '種類=^一致$').status === 1);
  check('table は 0 行の提案の表を --allow-empty で受け、列を確かめる', run('table', '突き合わせ-結合.md', 'テストケースの修正の提案', '--allow-empty', 'ID=.', '元の文=.', '直す案=.', '根拠=.', '承認=^(する|しない)?$').status === 0);
  check('table の要るデータの確かめが「まだ」なら 1', run('table', '手引き.md', '要るデータ', '--allow-empty', '確かめ=^通った$').status === 1);
  check('link は「合わない」と提案の行の組を合格にする', run('link', 'テストケース/テストケース-結合.md', '突き合わせ-結合.md').status === 0);
  w('突き合わせ-単体.md', `| ID | 種類 | つながり |\n|---|---|---|\n| TC-001 | 一致 | なし |\n| TC-002 | 一致 | 合う |\n| TC-003 | 一致 | 合わない |\n\n${PROPOSAL}`);
  const ln = run('link', 'テストケース/テストケース-結合.md', '突き合わせ-単体.md');
  check('link は提案の行のない「合わない」を出す', ln.status === 1 && /TC-003: つながりが「合わない」/.test(ln.stdout));
  const acc = run('accounts', 'テストケース/テストケース-結合.md', '手引き.md');
  check('accounts は列「テストケースでの呼び名」にない呼び名だけを出す', acc.status === 1 && /会員/.test(acc.stdout) && !/店員か店長/.test(acc.stdout));
  // urls: 例 1 は文字列のリテラルと `${…}` の組、例 2(予約と確定)は「いいえ」の画面と式の引数。
  w('tests/注文-TC-001.e2e.ts', "await app.open(`/orders/${order.id}`);\nawait app.open('/orders?page=2', { wait: true });\n");
  w('tests/auth.setup.e2e.ts', "await app.open('/login');\n");
  w('.e2e/try-files/試し-TC-002.e2e.ts', "await page.goto(\"/orders/7\");\n");
  check('urls は「はい」の画面の型に当たる URL を合格にし、auth.setup.e2e.ts を除く', run('urls', '手引き.md').status === 0);
  w('prep/open.ts', "export const go = (app, id) => app.open('/orders/' + id);\n");
  w('services/pay.ts', "\nawait page.goto(`/orders/${id}/pay`);\n");
  const u = run('urls', '手引き.md');
  check('urls は「いいえ」の画面の URL と、式の引数を「<ファイル>:<行>: <URL>」で出す', u.status === 1 && u.stdout.includes('services/pay.ts:2: /orders/${id}/pay') && /prep\/open\.ts:1: '\/orders\/' \+ id/.test(u.stdout) && !/auth\.setup/.test(u.stdout));
  rm('prep');
  rm('services');
  w('results/try/counts.json', JSON.stringify({ before: { orders: 3, order_items: 5, jobs: 0 }, after: { orders: 3, order_items: 5, jobs: 0 } }));
  check('counts は前と後が同じなら合格', run('counts', 'results/try/counts.json').status === 0);
  w('results/try/counts.json', JSON.stringify({ before: { loans: 1, books: 4 }, after: { loans: 3, books: 4, audit_logs: 2 } }));
  const cn = run('counts', 'results/try/counts.json');
  check('counts は数の違う表と、後だけにある表を出す', cn.status === 1 && /loans: 前 1、後 3/.test(cn.stdout) && /audit_logs: 前 なし、後 2/.test(cn.stdout));
  check('counts は counts.json がないときも 1', run('counts', 'results/try/none.json').status === 1);
  // 書く先と関門.md の関門 5、6、8 の正規表現を、表の字のまま流す。
  w('テストデータの計画-結合.md', '| ID | 作るデータ | 消し方 | 読むデータ | fixture |\n|---|---|---|---|---|\n| TC-001 | なし | なし | なし | なし |\n| TC-002 | 注文が 1 件 | 注文の明細、注文の順に消す | なし | oneOrder |\n');
  check('関門 5 の消し方は「残る」を持たない行を合格にする', run('table', 'テストデータの計画-結合.md', '-', '作るデータ=.', '消し方=^(?!.*残る).+$').status === 0);
  w('テストデータの計画-単体.md', '| ID | 作るデータ | 消し方 |\n|---|---|---|\n| BK-01 | 本が 1 冊 | 本を消す。記録の部品の表の行は残る |\n');
  check('関門 5 の消し方は「残る」を持つ行を 1 にする', run('table', 'テストデータの計画-単体.md', '-', '消し方=^(?!.*残る).+$').status === 1);
  const KIND = '種類=^(一致|埋める|できない|不一致)(、(埋める|できない|不一致))*$';
  w('突き合わせ-種類.md', '| ID | 種類 | 扱い |\n|---|---|---|\n| TC-001 | 一致、埋める | 期待結果のまま書く |\n| TC-002 | 埋める、不一致 | 期待結果のまま書く |\n');
  check('関門 6 の種類と扱いの正規表現が合う', run('table', '突き合わせ-種類.md', '-', KIND, '扱い=^期待結果のまま書く$').status === 0);
  w('突き合わせ-古い.md', '| ID | 種類 | 扱い |\n|---|---|---|\n| TC-001 | 食い違う | アプリの実際に合わせて書く |\n');
  const old = run('table', '突き合わせ-古い.md', '-', KIND, '扱い=^期待結果のまま書く$');
  check('関門 6 は古い種類と扱いの値を 1 にする', old.status === 1 && /列「種類」/.test(old.stdout) && /列「扱い」/.test(old.stdout));
  check('関門 8 のテスト用アカウントの確かめが「通った」なら合格', run('table', '手引き.md', 'テスト用アカウント', '--allow-empty', '確かめ=^通った$').status === 0);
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
