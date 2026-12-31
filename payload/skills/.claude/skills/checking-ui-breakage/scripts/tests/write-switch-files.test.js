#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/write-switch-files.sql のテスト。比べた結果が「なし」の行を書き、「同じ」の行を書かないこと、「違う」の行があるときは --overwrite がなければ 1 つも書かずに終了コード 4 と書き換える既存のファイルの一覧を出すこと、--overwrite で書き換えること、書けないときと compare.json がないときに終了コード 2 と理由の 2 行で止まることを確かめる。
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

const SCRIPT = path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs');
const args = (tmp, extra) => [SCRIPT, '決まり/まとめ.sql/write-switch-files.sql', 'tmp:=' + tmp, 'compare=' + path.join(tmp, 'compare.json'), ...extra];
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'write-switch-files-test-'));
let failed = 0, seq = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }

// 作業フォルダと一時フォルダを作り、書く中身と compare.json を置く。existing は、書く先に先に置く中身。
function setup(existing) {
  const base = path.join(root, 'c' + (seq++)), tmp = path.join(base, 'tmp'), work = path.join(base, 'work');
  fs.mkdirSync(path.join(tmp, 'write'), { recursive: true });
  fs.mkdirSync(work, { recursive: true });
  const w1 = path.join(tmp, 'write', '1-members.worst-case.js'), w2 = path.join(tmp, 'write', '2-index.html');
  fs.writeFileSync(w1, 'window.M_WORST_CASE = {};\n');
  fs.writeFileSync(w2, '<p>書き換えた全文</p>\n');
  for (const [p, body] of Object.entries(existing)) { fs.mkdirSync(path.dirname(path.join(work, p)), { recursive: true }); fs.writeFileSync(path.join(work, p), body); }
  const result = (p, body) => (existing[p] === undefined ? 'なし' : existing[p] === body ? '同じ' : '違う');
  const cmp = {
    '点検用のデータ': [{ path: 'data/members.worst-case.js', writePath: w1, result: result('data/members.worst-case.js', 'window.M_WORST_CASE = {};\n'), change: '新しく書く' }],
    '切り替えの組み込み': [{ path: 'index.html', writePath: w2, result: result('index.html', '<p>書き換えた全文</p>\n'), change: '読み込む行の直後に 3 行を追加する' }],
    'ほかの最終出力': [{ path: 'ほか.html', writePath: w2, result: 'なし', change: '' }],
  };
  fs.writeFileSync(path.join(tmp, 'compare.json'), JSON.stringify(cmp));
  return { tmp, work, run: (...a) => spawnSync(process.execPath, args(tmp, a), { cwd: work, encoding: 'utf8' }) };
}

try {
  t('切り替えを組み込む元のファイルを、書き換える前に写し、originals.json にパスの組を書く。新しく書くファイルは写さない', () => {
    const c = setup({ 'index.html': '<p>前の全文</p>\n' });
    const f = path.join(c.tmp, 'compare.json');
    const cmp = JSON.parse(fs.readFileSync(f, 'utf8'));
    cmp['切り替えの組み込み'][0].edits = [{ 前: '', 後: 'x' }];
    fs.writeFileSync(f, JSON.stringify(cmp));
    const r = c.run('overwrite:=yes');
    assert.strictEqual(r.status, 0, r.stderr);
    const map = JSON.parse(fs.readFileSync(path.join(c.tmp, 'originals.json'), 'utf8'));
    assert.deepStrictEqual(Object.keys(map), ['index.html']);
    assert.strictEqual(fs.readFileSync(map['index.html'], 'utf8'), '<p>前の全文</p>\n');
  });
  t('「なし」の行は、書く先のフォルダを作って書き、「同じ」の行は書かずに「変更なし:」を出す(終了コード 0)。ほかの最終出力の行は書かない', () => {
    const c = setup({ 'index.html': '<p>書き換えた全文</p>\n' });
    const r = c.run();
    assert.strictEqual(r.status, 0, r.stderr);
    assert.strictEqual(r.stdout, '書いた: data/members.worst-case.js\n変更なし: index.html\n');
    assert.strictEqual(fs.readFileSync(path.join(c.work, 'data/members.worst-case.js'), 'utf8'), 'window.M_WORST_CASE = {};\n');
    assert.ok(!fs.existsSync(path.join(c.work, 'ほか.html')));
  });
  t('「違う」の行があるときは、--overwrite がなければ 1 つも書かずに、終了コード 4 と書き換える既存のファイルの一覧を出す', () => {
    const c = setup({ 'index.html': '<p>元の全文</p>\n' });
    const r = c.run();
    assert.strictEqual(r.status, 4);
    assert.strictEqual(r.stdout, '**書き換える既存のファイル**\n- index.html: 読み込む行の直後に 3 行を追加する\n');
    assert.ok(!fs.existsSync(path.join(c.work, 'data/members.worst-case.js')));
    assert.strictEqual(fs.readFileSync(path.join(c.work, 'index.html'), 'utf8'), '<p>元の全文</p>\n');
  });
  t('--overwrite では、「違う」の行も書き換え、終了コード 0 で終える', () => {
    const c = setup({ 'index.html': '<p>元の全文</p>\n' });
    const r = c.run('overwrite:=yes');
    assert.strictEqual(r.status, 0, r.stderr);
    assert.strictEqual(fs.readFileSync(path.join(c.work, 'index.html'), 'utf8'), '<p>書き換えた全文</p>\n');
    assert.ok(fs.existsSync(path.join(c.work, 'data/members.worst-case.js')));
  });
  t('書けないとき(書く中身のファイルがない)は、終了コード 2 と、書けなかったパスを持つ理由の 2 行で止まる', () => {
    const c = setup({});
    fs.rmSync(path.join(c.tmp, 'write', '2-index.html'));
    const r = c.run();
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /^理由: index\.html を書けない\(この実行で書いたファイル: data\/members\.worst-case\.js\)。\nユーザーが次にすること: そのファイルのフォルダの権限を確かめてから、もう一度実行する。\n$/);
  });
  t('書き換える前の元のファイルがないときは、そのファイルを理由に出し、終了コード 2 で、何も書かない', () => {
    const c = setup({ 'index.html': '<p>前の全文</p>\n' });
    const f = path.join(c.tmp, 'compare.json');
    const cmp = JSON.parse(fs.readFileSync(f, 'utf8'));
    cmp['切り替えの組み込み'][0].edits = [];
    fs.writeFileSync(f, JSON.stringify(cmp));
    fs.rmSync(path.join(c.work, 'index.html'));
    const r = c.run('overwrite:=yes');
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /^理由: index\.html を読めない.*\nユーザーが次にすること: .+\n$/);
    assert.ok(!fs.existsSync(path.join(c.work, 'data/members.worst-case.js')));
  });
  t('compare.json がないときは、終了コード 2 と理由の 2 行で止まる', () => {
    const c = setup({});
    fs.rmSync(path.join(c.tmp, 'compare.json'));
    const r = c.run();
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /^理由: .*compare\.json を読めない/);
  });
  t('引数の誤りは、終了コード 2 と理由の 2 行で止まる', () => {
    const r = spawnSync(process.execPath, [SCRIPT, '決まり/まとめ.sql/write-switch-files.sql', '--force'], { encoding: 'utf8' });
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /^理由: 引数が/);
  });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
