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
try {
  w('テストケース/テストケース-結合.md', '| ID | 前提条件 | つながる前の行 |\n|---|---|---|\n| TC-001 | だれ: 管理者。画面: a。データ: b。 | なし |\n| TC-002 | だれ: 会員。画面: a。データ: b。 | TC-001 |\n');
  w('突き合わせ-結合.md', '| ID | 種類 | つながり |\n|---|---|---|\n| TC-001 | 食い違いなし | なし |\n| TC-002 | 埋める | 合う |\n');
  w('手引き.md', '## テスト用アカウント\n\n| 名前 | e2e の名前 |\n|---|---|\n| 管理者 | admin |\n');
  check('table の keys と正規表現が合う', run('table', '突き合わせ-結合.md', '-', '--keys', 'ID', 'テストケース/テストケース-結合.md', '-', 'ID', 'つながり=^(合う|なし)$').status === 0);
  check('table の正規表現が合わないと 1', run('table', '突き合わせ-結合.md', '-', '種類=^食い違いなし$').status === 1);
  check('link が合う', run('link', 'テストケース/テストケース-結合.md', '突き合わせ-結合.md').status === 0);
  const acc = run('accounts', 'テストケース/テストケース-結合.md', '手引き.md');
  check('accounts は手引きにない名前を出す', acc.status === 1 && /会員/.test(acc.stdout));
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
