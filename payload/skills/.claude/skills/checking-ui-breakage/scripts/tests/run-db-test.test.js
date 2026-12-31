#!/usr/bin/env node
// 目的: run-db-test.js の --step photos のテスト。db-run.json の photos のコマンドの環境変数と引数の分け方、cwd のフォルダでの実行、テストが通ったときの終了コード 0、失敗したときと db-run.json がないときの終了コード 2 と標準エラーの「理由:」「ユーザーが次にすること:」の 2 行、引数の誤りの「使い方:」を確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { tokenize, parseCommand, firstFailure } = require('../run-db-test.js');

const SCRIPT = path.join(__dirname, '..', 'run-db-test.js');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'take-db-photos-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...(a.length ? ['--step', 'photos', ...a] : a)], { encoding: 'utf8' });

try {
  t('コマンドの行を、先頭の環境変数と、コマンドと引数に分け、二重引用符の中の空白で区切らない', () => {
    assert.deepStrictEqual(tokenize('A="x y" npm run e2e'), ['A=x y', 'npm', 'run', 'e2e']);
    assert.deepStrictEqual(parseCommand('WORST_CASE_SKILL="/架空/スキル" WORST_CASE_OUT="/架空/一時" npm run e2e -- run --config work/worst-case/e2e.config.ts photos.e2e.ts'),
      { env: { WORST_CASE_SKILL: '/架空/スキル', WORST_CASE_OUT: '/架空/一時' }, cmd: 'npm', args: ['run', 'e2e', '--', 'run', '--config', 'work/worst-case/e2e.config.ts', 'photos.e2e.ts'] });
    assert.throws(() => tokenize('A="x npm'), /閉じていない/);
  });
  t('テストの失敗の 1 行目は、失敗を言う最初の行とする', () => {
    assert.strictEqual(firstFailure('1 passed\nError: 頭が WC の行が残っている\n', ''), 'Error: 頭が WC の行が残っている');
  });
  // 本物のテストの代わりに、node で、環境変数と今のフォルダを確かめる 1 行のスクリプトを db-run.json の photos に置く。
  const kit = path.join(root, 'kit'), tmp = path.join(root, 'tmp');
  fs.mkdirSync(kit); fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(kit, 'ok.js'), "require('fs').writeFileSync(process.env.WORST_CASE_OUT + '/photos.json', JSON.stringify({ cwd: process.cwd() }));\n");
  fs.writeFileSync(path.join(kit, 'ng.js'), "console.error('Error: 入れる前とあとで件数が違う'); process.exit(1);\n");
  const node = JSON.stringify(process.execPath);
  t('cwd のフォルダで photos のコマンドを環境変数つきで実行し、通ったら終了コード 0 で終える', () => {
    fs.writeFileSync(path.join(tmp, 'db-run.json'), JSON.stringify({ cwd: kit, photos: 'WORST_CASE_OUT="' + tmp + '" ' + node + ' ok.js' }));
    const r = run('--tmp', tmp);
    assert.strictEqual(r.status, 0, r.stderr);
    assert.strictEqual(fs.realpathSync(JSON.parse(fs.readFileSync(path.join(tmp, 'photos.json'), 'utf8')).cwd), fs.realpathSync(kit));
  });
  t('テストが失敗したときは、終了コード 2 と、失敗の 1 行目を持つ理由の 2 行で止まる', () => {
    fs.writeFileSync(path.join(tmp, 'db-run.json'), JSON.stringify({ cwd: kit, photos: node + ' ng.js' }));
    const r = run('--tmp', tmp);
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /理由: 赤い枠を撮るテストが失敗した\(Error: 入れる前とあとで件数が違う\)。\nユーザーが次にすること: 失敗が「頭が WC の行が」のときは/);
  });
  t('db-run.json がないときは、終了コード 2 と理由の 2 行で止まる', () => {
    fs.rmSync(path.join(tmp, 'db-run.json'));
    const r = run('--tmp', tmp);
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /^理由: 赤い枠を撮るテストのコマンドを読めない\(.*\)。\nユーザーが次にすること: /);
  });
  t('引数の誤りは、終了コード 2 と「使い方:」で止まる', () => { const r = run(); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^使い方:/); });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
