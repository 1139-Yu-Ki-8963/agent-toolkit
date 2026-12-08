#!/usr/bin/env node
// check-end-conditions.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-end-conditions.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-end-'));
let failed = 0;
const check = (name, ok, diff) => { if (ok) console.log(`合格: ${name}`); else { failed++; console.log(`失敗: ${name}: ${diff}`); } };
const w = (dir, p, s) => { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), s); };
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
const code = (out, name) => out.match(new RegExp(`^終わりの条件 ${name}: 終了コード (\\d)$`, 'm'))?.[1];
const SECRET = 'secret-value-123';
const IDS = ['TC-001', 'TC-002'];

// report.json を書く。status を渡すと、1 件目のテストとその流しを落ちた形にする。
function report(dir, out, ids, status = 'passed') {
  const results = ids.map((id, i) => ({ kind: 'test', selected: true, file: `tests/結合-${id}.e2e.ts`, status: i === 0 ? status : 'passed' }));
  const bad = status === 'passed' ? 0 : 1;
  w(dir, `${out}/report.json`, JSON.stringify({ run: { status: bad ? 'failed' : 'passed', startedAt: '2026-12-05T00:00:00Z', summary: { selected: ids.length, passed: ids.length - bad, failed: bad, interrupted: 0, flaky: 0, skipped: 0 }, errors: [], results } }));
}
// 終わりの条件がすべて合格する e2e のフォルダを作る。
function makeOk(dir) {
  w(dir, 'テストケース/テストケース-結合.md', '# 結合のテストケース\n\n| ID | 前提条件 |\n|---|---|\n| TC-001 | a |\n| TC-002 | b |\n');
  for (const id of IDS) w(dir, `tests/結合-${id}.e2e.ts`, "import { expect } from 'e2e';\nexpect(1).toBe(1);\n");
  w(dir, 'e2e.config.ts', "export default { cache: 'off' };\n");
  report(dir, 'results/all-1', IDS);
  report(dir, 'results/all-2', IDS);
  for (const id of IDS) report(dir, `results/single/結合-${id}`, [id]);
  w(dir, '仕分け-結合.md', '# 結合の失敗の仕分け\n\n| ID | 落ちた流し | 分類 | 原因 | 4 点の点検 | 判定(はいの数/人数) | 根拠 | 直したファイル | 直したか |\n|---|---|---|---|---|---|---|---|---|\n| TC-001 | results/all-1 | コードの誤り | 部品の取り方 | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 外れた | なし | tests/結合-TC-001.e2e.ts:2 | tests/結合-TC-001.e2e.ts | はい |\n');
  w(dir, '.env.local', `E2E_USER_ADMIN_PASSWORD=${SECRET}\n`);
  w(dir, '手引き.md', '## 画面の一覧とたどり方\n\n| 画面 | URL | URL で開いてよい | ログインのあとの最初の画面からのたどり方 |\n|---|---|---|---|\n| 注文の一覧 | /orders | はい | メニューの「注文」 |\n');
}
const SORT_HEAD = '| ID | 落ちた流し | 分類 | 原因 | 4 点の点検 | 判定(はいの数/人数) | 根拠 | 直したファイル | 直したか |\n|---|---|---|---|---|---|---|---|---|\n';
const NAMES = ['all-1 の report', 'all-1 の rows', 'all-2 の report', 'all-2 の rows', 'single の report', 'single の rows', '仕分け', '静的な確かめ', '秘密の値', '試しのファイル'];

try {
  // 正常: 10 本の条件がすべて 0。
  const ok = path.join(tmp, 'ok');
  makeOk(ok);
  const r0 = run(ok, '結合');
  check('すべて合格なら 0', r0.status === 0, `終了コード ${r0.status}、出力 ${r0.stdout.trim()}`);
  check('条件ごとに終了コード 0 を出す', NAMES.every((n) => code(r0.stdout, n) === '0'), r0.stdout.trim());

  // 正常: 仕分けが 0 行の表でも合格する。
  w(ok, '仕分け-結合.md', '| ID | 落ちた流し | 分類 | 原因 | 4 点の点検 | 判定(はいの数/人数) | 根拠 | 直したファイル | 直したか |\n|---|---|---|---|---|---|---|---|---|\n');
  const r1 = run(ok, '結合');
  check('0 行の仕分けは合格', code(r1.stdout, '仕分け') === '0', r1.stdout.trim());

  // 指摘あり: all-2 が落ち、仕分けが直していない行を持ち、expect がなく、秘密の値があり、試しのファイルの置き場が残る。
  const ng = path.join(tmp, 'ng');
  makeOk(ng);
  report(ng, 'results/all-2', IDS, 'failed');
  w(ng, '仕分け-結合.md', '| ID | 落ちた流し | 分類 | 原因 | 4 点の点検 | 判定(はいの数/人数) | 根拠 | 直したファイル | 直したか |\n|---|---|---|---|---|---|---|---|---|\n| TC-001 | results/all-2 | わからない | a | 操作する人 通る | 3 | a.ts:1 | なし | いいえ |\n');
  w(ng, 'tests/結合-TC-002.e2e.ts', `const p = '${SECRET}';\n`);
  w(ng, 'tests/結合-TC-009.e2e.ts', "expect(1);\n");
  fs.mkdirSync(path.join(ng, '.e2e/try-files'), { recursive: true });
  const r2 = run(ng, '結合');
  check('不合格があれば 1', r2.status === 1, `終了コード ${r2.status}`);
  check('all-2 の report と rows は 1', code(r2.stdout, 'all-2 の report') === '1' && code(r2.stdout, 'all-2 の rows') === '1', r2.stdout.trim());
  check('all-1 の report は 0', code(r2.stdout, 'all-1 の report') === '0', r2.stdout.trim());
  check('表にない行のファイルを出す', /結合-TC-009\.e2e\.ts: テストケースの md にない行のファイル/.test(r2.stdout), r2.stdout.trim());
  check('仕分けは 1', code(r2.stdout, '仕分け') === '1', r2.stdout.trim());
  check('静的な確かめは 1 で、違反の行を出す', code(r2.stdout, '静的な確かめ') === '1' && /結合-TC-002\.e2e\.ts: expect がない/.test(r2.stdout), r2.stdout.trim());
  check('秘密の値は 1 で、値を出さない', code(r2.stdout, '秘密の値') === '1' && !r2.stdout.includes(SECRET), r2.stdout.trim());
  check('試しのファイルは 1', code(r2.stdout, '試しのファイル') === '1', r2.stdout.trim());

  // 正常(例 1: 注文の一覧と詳細): TC-001 は、どの流しでも落ちるが、仕分けの最後の行がアプリの不具合。
  const bug = path.join(tmp, 'bug');
  makeOk(bug);
  for (const out of ['results/all-1', 'results/all-2']) report(bug, out, IDS, 'failed');
  report(bug, 'results/single/結合-TC-001', ['TC-001'], 'failed');
  w(bug, '仕分け-結合.md', `${SORT_HEAD}| TC-001 | results/all-1 | コードの誤り | ボタンの名前の誤り | 操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 見ていない | なし | tests/結合-TC-001.e2e.ts:5 | tests/結合-TC-001.e2e.ts | はい |\n| TC-001 | results/all-1 | アプリの不具合 | 取り消した注文が一覧に残る | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った | 2/2 | src/orders.ts:40 | なし | 不要 |\n`);
  const r5 = run(bug, '結合');
  check('落ちたテストの最後の行がアプリの不具合なら、すべて 0', r5.status === 0 && NAMES.every((n) => code(r5.stdout, n) === '0'), r5.stdout.trim());

  // 正常(例 2: 図書の貸し出しと返却): TC-002 は single だけで落ち、最後の行が保留(設計書への質問)。
  const held = path.join(tmp, 'held');
  makeOk(held);
  report(held, 'results/single/結合-TC-002', ['TC-002'], 'failed');
  w(held, '仕分け-結合.md', `${SORT_HEAD}| TC-002 | results/single/結合-TC-002 | 保留(設計書への質問) | 返却の期限の日数が設計書に書かれていない | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った | なし | docs/設計/貸し出し.md:30 | なし | 不要 |\n`);
  const r6 = run(held, '結合');
  check('落ちたテストの最後の行が保留なら、すべて 0', r6.status === 0, r6.stdout.trim());

  // 指摘あり: 最後の行がコードの誤りのまま落ちている。保留の行の直したかが「はい」。
  w(bug, '仕分け-結合.md', `${SORT_HEAD}| TC-001 | results/all-1 | コードの誤り | ボタンの名前の誤り | 操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 見ていない | なし | tests/結合-TC-001.e2e.ts:5 | tests/結合-TC-001.e2e.ts | はい |\n| TC-002 | results/all-2 | 保留(テストケースの修正の提案) | a | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った | 0/2 | b.md:1 | なし | はい |\n`);
  const r7 = run(bug, '結合');
  check('最後の行がコードの誤りのまま落ちていると、仕分けと report は 1', code(r7.stdout, '仕分け') === '1' && code(r7.stdout, 'all-1 の report') === '1' && code(r7.stdout, 'all-1 の rows') === '1' && /TC-001: 最後の行の分類が「コードの誤り」のまま、results\/all-1\/report\.json で落ちている/.test(r7.stdout), r7.stdout.trim());
  check('4 点の点検と判定の形が違えば出す', /TC-001: 4 点の点検が「操作する人 通る」/.test(r2.stdout) && /TC-001: 判定が「3」/.test(r2.stdout), r2.stdout.trim());

  // 指摘あり(例 1): アプリの不具合の行で、4 点の点検が外れているか、判定のはいが多数でない。
  w(bug, '仕分け-結合.md', `${SORT_HEAD}| TC-001 | results/all-1 | アプリの不具合 | 取り消した注文が一覧に残る | 操作する人 通った、事前データと場面 外れた、手順のとおり 通った、確かめる文 通った | 2/2 | src/orders.ts:40 | なし | 不要 |\n| TC-002 | results/all-1 | アプリの不具合 | 合計が違う | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った | 1/2 | src/orders.ts:9 | なし | 不要 |\n`);
  const r8 = run(bug, '結合');
  check('アプリの不具合の行が 4 点を通っていないか、はいが多数でないと、仕分けは 1', code(r8.stdout, '仕分け') === '1' && /TC-001: 分類がアプリの不具合で、4 点の点検が/.test(r8.stdout) && /TC-002: 分類がアプリの不具合で、[^\n]*判定が「1\/2」/.test(r8.stdout), r8.stdout.trim());
  check('保留の行の直したかが「はい」なら出す', /TC-002: 分類が「保留\(テストケースの修正の提案\)」で、直したかが「はい」/.test(r7.stdout), r7.stdout.trim());

  // 呼び出しの誤り: 工程がない。
  const r3 = run(ok);
  check('工程がないと 2', r3.status === 2 && r3.stdout.split('\n')[0].startsWith('呼び出しの誤り'), `終了コード ${r3.status}`);

  // 読むファイルがない: all-1 の report.json と、1 ファイルずつ流した結果。
  const miss = path.join(tmp, 'miss');
  makeOk(miss);
  fs.rmSync(path.join(miss, 'results/all-1'), { recursive: true });
  fs.rmSync(path.join(miss, 'results/single'), { recursive: true });
  fs.mkdirSync(path.join(miss, 'results/single'));
  const r4 = run(miss, '結合');
  const first = r4.stdout.split('\n')[0];
  check('report.json がないと 2 で、1 行目に理由', r4.status === 2 && first.includes('all-1 の report') && first.includes('results/all-1/report.json'), `終了コード ${r4.status}、1 行目 ${first}`);
  check('1 ファイルずつの結果が 0 件なら 2', code(r4.stdout, 'single の report') === '2' && code(r4.stdout, 'single の rows') === '2', r4.stdout.trim());
  check('ほかの条件は 0', code(r4.stdout, 'all-2 の report') === '0' && code(r4.stdout, '仕分け') === '0', r4.stdout.trim());
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
