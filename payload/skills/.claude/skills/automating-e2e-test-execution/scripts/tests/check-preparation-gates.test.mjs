#!/usr/bin/env node
// check-preparation-gates.mjs のテスト。npm は、PATH の先頭に置いた偽の npm で置き換える。
// 一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-preparation-gates.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-gates-'));
let failed = 0;
const check = (name, ok, diff) => { if (ok) console.log(`合格: ${name}`); else { failed++; console.log(`失敗: ${name}: ${diff}`); } };
const w = (dir, p, s) => { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), s); };
const SECRET = 'secret-value-123';

// 偽の npm: 引数を 1 行の JSON で記録し、引数に合わせて出力と report.json を書く。
const bin = path.join(tmp, 'bin');
const callLog = path.join(tmp, 'npm-calls.txt');
w(bin, 'npm', `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const a = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_NPM_LOG, JSON.stringify(a) + '\\n');
const report = (out, results) => {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ run: { status: 'passed', summary: { selected: results.length, passed: results.length, failed: 0, interrupted: 0, flaky: 0, skipped: 0 }, errors: [], results } }));
};
if (a.includes('telemetry')) { console.log('Status: disabled'); process.exit(0); }
if (a.includes('doctor')) process.exit(Number(process.env.FAKE_NPM_DOCTOR || 0));
if (a[1] === 'prep:check') { report('results/prep', [{ kind: 'test', selected: true, status: 'passed', titlePath: ['[準備] 結合-TC-001', 'a'] }]); process.exit(0); }
const o = a.indexOf('--output');
if (o >= 0) { report(a[o + 1], [{ kind: 'test', selected: true, status: 'passed', titlePath: ['setup'] }]); process.exit(0); }
process.exit(1);
`);
fs.chmodSync(path.join(bin, 'npm'), 0o755);
const run = (cwd, extra, ...a) => {
  fs.rmSync(callLog, { force: true });
  return spawnSync(process.execPath, [script, ...a], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_NPM_LOG: callLog, ...extra },
  });
};
const calls = () => (fs.existsSync(callLog) ? fs.readFileSync(callLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const code = (out, name) => out.match(new RegExp(`^関門 ${name}: 終了コード (\\d)$`, 'm'))?.[1];

// 関門がすべて合格する e2e のフォルダを作る。
function makeOk(dir) {
  w(dir, 'テストケース/テストケース-結合.md', '# 結合のテストケース\n\n| ID | 前提条件 | つながる前の行 |\n|---|---|---|\n| TC-001 | だれ: 管理者。画面: /a。データ: b。 | なし |\n| TC-002 | だれ: 管理者。画面: /a。データ: b。 | TC-001 |\n\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 |\n|---|---|\n| 仮-1 | a |\n');
  w(dir, 'テストデータの計画-結合.md', '| ID | 作るデータ | 消し方 | 読むデータ | fixture |\n|---|---|---|---|---|\n| TC-001 | 会員 1 人 | 消す | 画面 | member |\n| TC-002 | なし | なし | 画面 | なし |\n');
  w(dir, '突き合わせ-結合.md', '| ID | 種類 | 扱い | アプリの実際 | 不具合の候補 | つながり | 根拠 |\n|---|---|---|---|---|---|---|\n| TC-001 | 食い違いなし | 期待結果のまま書く | なし | いいえ | なし | a.ts:1 |\n| TC-002 | 埋める | 期待結果のまま書く | なし | いいえ | 合う | a.ts:2 |\n\n## 仮に決めた点ごとの扱い\n\n| 番号 | 埋めた値 | 確かめた場所 |\n|---|---|---|\n| 仮-1 | 値 | a.ts:3 |\n');
  w(dir, '手引き.md', '## テスト用アカウント\n\n| 名前 | e2e の名前 |\n|---|---|\n| 管理者 | admin |\n');
  w(dir, 'package.json', JSON.stringify({ devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '0.17.2' } }));
  w(dir, 'package-lock.json', JSON.stringify({ packages: { 'node_modules/e2e': { version: '0.26.1' }, 'node_modules/@e2e-dev/web': { version: '0.17.2' } } }));
  w(dir, '.npmrc', 'save-exact=true\nengine-strict=true\n');
  w(dir, '.config/e2e/telemetry.json', JSON.stringify({ enabled: false }));
  w(dir, '.env.local', `E2E_USER_ADMIN_PASSWORD=${SECRET}\n`);
  w(dir, 'e2e.config.ts', 'export default {};\n');
  w(dir, 'tests/auth.setup.e2e.ts', 'export {};\n');
}

try {
  // 正常: 10 個の関門がすべて 0 で、npm を決まった引数の並びで 4 回呼ぶ。
  const ok = path.join(tmp, 'ok');
  makeOk(ok);
  const r0 = run(ok, {}, '結合');
  const names = ['pins', 'telemetry', 'doctor', 'setup', '計画と prep', '突き合わせ', 'つながり', 'アカウント', '秘密の値', '試しのファイル'];
  check('すべて合格なら 0', r0.status === 0, `終了コード ${r0.status}、出力 ${r0.stdout.trim()}`);
  check('関門ごとに終了コード 0 を出す', names.every((n) => code(r0.stdout, n) === '0'), r0.stdout.trim());
  const want = [
    ['run', 'e2e', '--', 'telemetry'],
    ['run', 'e2e', '--', 'doctor', '--json'],
    ['run', 'e2e', '--', 'run', 'tests/auth.setup.e2e.ts', '--output', 'results/setup'],
    ['run', 'prep:check'],
  ];
  check('npm の引数の並び', JSON.stringify(calls()) === JSON.stringify(want), JSON.stringify(calls()));

  // 指摘あり: doctor が落ち、つながりが「合わない」、試しのファイルが残り、秘密の値がテストにある。
  w(ok, '突き合わせ-結合.md', fs.readFileSync(path.join(ok, '突き合わせ-結合.md'), 'utf8').replace('| 合う |', '| 合わない |'));
  w(ok, 'tests/試し-TC-001.e2e.ts', '');
  w(ok, 'tests/a.e2e.ts', `const p = '${SECRET}';\n`);
  const r1 = run(ok, { FAKE_NPM_DOCTOR: '1' }, '結合');
  check('不合格があれば 1', r1.status === 1, `終了コード ${r1.status}`);
  check('doctor は 1', code(r1.stdout, 'doctor') === '1', r1.stdout.trim());
  check('つながりは 1', code(r1.stdout, 'つながり') === '1', r1.stdout.trim());
  check('試しのファイルは 1', code(r1.stdout, '試しのファイル') === '1', r1.stdout.trim());
  check('秘密の値は 1 で、値を出さない', code(r1.stdout, '秘密の値') === '1' && /tests\/a\.e2e\.ts: 秘密の値が 1 種類ある/.test(r1.stdout) && !r1.stdout.includes(SECRET), r1.stdout.trim());
  check('ほかの関門は 0', code(r1.stdout, 'pins') === '0' && code(r1.stdout, 'setup') === '0', r1.stdout.trim());

  // 呼び出しの誤り: 工程がない。読むファイルがない(手引き.md)。
  const r2 = run(ok, {});
  check('工程がないと 2', r2.status === 2 && r2.stdout.split('\n')[0].startsWith('呼び出しの誤り'), `終了コード ${r2.status}`);
  const miss = path.join(tmp, 'miss');
  makeOk(miss);
  fs.rmSync(path.join(miss, '手引き.md'));
  const r3 = run(miss, {}, '結合');
  const first = r3.stdout.split('\n')[0];
  check('手引きがないと 2 で、1 行目に理由', r3.status === 2 && first.includes('アカウント') && first.includes('手引き.md'), `終了コード ${r3.status}、1 行目 ${first}`);
  check('読めない関門だけが 2', code(r3.stdout, 'アカウント') === '2' && code(r3.stdout, 'pins') === '0', r3.stdout.trim());
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
