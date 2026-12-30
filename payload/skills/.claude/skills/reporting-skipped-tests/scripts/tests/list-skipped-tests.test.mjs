#!/usr/bin/env node
// 目的: list-skipped-tests.mjs が、飛ばされたテストを理由ごとに数え、不合格を隠さず、読まないフォルダを除き、誤りで止まるかを確かめる
// 引数: なし
// 読むもの: ../list-skipped-tests.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'list-skipped-tests.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skipped-tests-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
function folder(name, files) {
  for (const [file, body] of Object.entries(files)) {
    const full = path.join(tmp, name, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body);
  }
  return path.join(tmp, name);
}
const HEAD = "import test, { describe } from 'node:test';\n";

test('飛ばしを理由ごとに多い順でまとめ、不合格も出す', () => {
  const dir = folder('まとめ', {
    'a.test.mjs': `${HEAD}test('合う', () => {});\ntest('通信', { skip: true }, () => {});\n`,
    'sub/b.test.mjs': `${HEAD}test('開く', { skip: 'ブラウザがない' }, () => {});\ntest('閉じる', { skip: 'ブラウザがない' }, () => {});\ntest('合わない', () => { throw new Error('x'); });\n`,
  });
  const r = run(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `飛ばされたテストの報告
- 調べたフォルダ: ${dir}
- テストのファイル: 2 個
- 合格: 1 件
- 飛ばし: 3 件
- 不合格: 1 件
- 飛ばした理由「ブラウザがない」: 2 件
  - sub/b.test.mjs の「閉じる」
  - sub/b.test.mjs の「開く」
- 飛ばした理由「理由が書かれていない」: 1 件
  - a.test.mjs の「通信」
- 不合格のテスト:
  - sub/b.test.mjs の「合わない」
`);
});

test('飛ばしがないときは、0 件と出し、理由の行を出さない', () => {
  const r = run(folder('なし', { 'a.test.mjs': `${HEAD}test('合う', () => {});\n` }));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^- 飛ばし: 0 件$/m);
  assert.doesNotMatch(r.stdout, /飛ばした理由|不合格のテスト/);
});

test('まとまりは中のテストだけを数え、まとまりごと飛ばしたときは 1 件と数える', () => {
  const r = run(folder('まとまり', {
    'a.test.mjs': `${HEAD}describe('組', () => { test('合う', () => {}); test('違う', () => { throw new Error('x'); }); });\ndescribe('飛ばす組', { skip: '準備がない' }, () => { test('中', () => {}); });\n`,
  }));
  assert.match(r.stdout, /^- 合格: 1 件\n- 飛ばし: 1 件\n- 不合格: 1 件$/m);
  assert.match(r.stdout, /a\.test\.mjs の「飛ばす組」/);
});

test('node:test を使わないファイルと、読み込みで止まるファイルは、ファイル 1 個を 1 件と数える', () => {
  const r = run(folder('ファイル', { 'ok.test.mjs': 'console.log(1);\n', 'ng.test.mjs': "throw new Error('x');\n" }));
  assert.match(r.stdout, /^- 合格: 1 件\n- 飛ばし: 0 件\n- 不合格: 1 件$/m);
  assert.match(r.stdout, /ng\.test\.mjs の全体/);
});

test('node_modules と、名前が . で始まるフォルダの中は流さない', () => {
  const body = `${HEAD}test('外', { skip: '外' }, () => {});\n`;
  const r = run(folder('除く', { 'a.test.mjs': `${HEAD}test('合う', () => {});\n`, 'node_modules/x/x.test.mjs': body, '.tools/y.test.mjs': body }));
  assert.match(r.stdout, /^- テストのファイル: 1 個$/m);
});

test('フォルダがないときと、テストのファイルがないときは 5、引数の誤りは 2 で、理由と次にすることを出す', () => {
  const cases = [[5, [path.join(tmp, 'ない')]], [5, [folder('空', { 'a.txt': 'x' })]], [2, []], [2, ['a', 'b']]];
  for (const [status, args] of cases) {
    const r = run(...args);
    assert.equal(r.status, status, args.join(' '));
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
  }
});

test('全体の時間の上限までに終わらないときは、報告を出さずに 6 で止まり、流していたテストも止める', () => {
  const dir = folder('長い', { 'a.test.mjs': `${HEAD}import fs from 'node:fs';\ntest('長い', () => new Promise((done) => setTimeout(() => { fs.writeFileSync(new URL('./残り.txt', import.meta.url), 'x'); done(); }, 4000)));\n` });
  const r = spawnSync(process.execPath, [script, dir], { encoding: 'utf8', env: { ...process.env, SKIPPED_TESTS_LIMIT_MS: '1000' } });
  assert.equal(r.status, 6, r.stderr);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
  // 流していたテストが残っていれば「残り.txt」を書く時刻(始めてから 4 秒)を過ぎるまで、同期で待つ
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 4000);
  assert.equal(fs.existsSync(path.join(dir, '残り.txt')), false);
});
