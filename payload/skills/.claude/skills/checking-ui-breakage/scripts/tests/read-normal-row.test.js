#!/usr/bin/env node
// 目的: read-normal-row.js が、測る設定を書いたあとに db-run.json の normalRow のコマンドを環境変数つきで npm で実行し、合格は 0、記入の事実が画面の行と合わない失敗は 7 と「回す: 調べて合わせる」の行、ほかの失敗と測る設定の失敗は 2 と理由の 2 行にするかを確かめる。measure-breaks.js は偽のスクリプトに、テストは npm run e2e で動く偽のスクリプトに置き換える。
// 引数: なし
// 読むもの: ../read-normal-row.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseCommand, normalRowFailure: failureLine } = require('../run-db-test.js');

const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-normal-row-test-'));
// 写しの隣に置く 共通/ も一時フォルダの中に入るように、1 つ下のフォルダをスキルのフォルダにする
const root = path.join(base, 'skill');
fs.mkdirSync(root);
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + String(e.message).split('\n')[0] + ')\n'); } }
try {
  const bin = path.join(root, 'scripts');
  fs.mkdirSync(bin);
  fs.copyFileSync(path.join(__dirname, '..', 'run-db-test.js'), path.join(bin, 'run-db-test.js'));
  // 偽の measure-breaks.js: 環境変数 FAKE_CONFIG_FAIL があれば失敗し、なければ measure.json を書く。
  fs.writeFileSync(path.join(bin, 'measure-breaks.js'), "const p=require('path'),f=require('fs');if(process.env.FAKE_CONFIG_FAIL){process.stderr.write('失敗: target.json が measure を持たない\\n');process.exit(2)}f.writeFileSync(p.join(p.dirname(process.argv[3]),'measure.json'),'{}');\n");
  // 偽のテスト: 受けた引数と環境変数を kit-rows.json に書き、FAKE_TEST の値で失敗の文を出す。
  const kit = path.join(root, 'kit');
  fs.mkdirSync(kit);
  fs.writeFileSync(path.join(kit, 'package.json'), JSON.stringify({ name: 'fake-kit', private: true, scripts: { e2e: 'node fake-e2e.js' } }));
  fs.writeFileSync(path.join(kit, 'fake-e2e.js'), "const f=require('fs'),p=require('path');const m=process.env.FAKE_TEST;if(m){console.error('  Error: '+m);process.exit(1)}f.writeFileSync(p.join(process.env.WORST_CASE_OUT,'kit-rows.json'),JSON.stringify({args:process.argv.slice(2),skill:process.env.WORST_CASE_SKILL}));\n");
  const tmp = path.join(root, 'tmp');
  fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, 'target.json'), '{}');
  fs.writeFileSync(path.join(tmp, 'db-run.json'), JSON.stringify({ cwd: kit, normalRow: 'WORST_CASE_SKILL="' + root + '" WORST_CASE_OUT="' + tmp + '" npm run e2e -- run --config work/worst-case/e2e.config.ts normal-row.e2e.ts' }));
  const run = env => spawnSync(process.execPath, [path.join(bin, 'run-db-test.js'), '--step', 'normal-row', '--tmp', tmp], { encoding: 'utf8', env: Object.assign({}, process.env, { FAKE_TEST: '', FAKE_CONFIG_FAIL: '' }, env) });

  t('コマンドの 1 行を、頭の環境変数と npm の引数に分ける', () => {
    assert.deepStrictEqual(parseCommand('A="x y" B="z" npm run e2e -- run f.ts'), { env: { A: 'x y', B: 'z' }, cmd: 'npm', args: ['run', 'e2e', '--', 'run', 'f.ts'] });
  });
  t('失敗の 1 行目は Error の行で、ないときは最後の行', () => {
    assert.strictEqual(failureLine('a\n  Error: b\nc'), 'Error: b');
    assert.strictEqual(failureLine('a\nb\n'), 'b');
  });
  t('合格のときは 0 で、テストは環境変数と引数を受けて kit-rows.json と measure.json を書く', () => {
    const r = run({});
    assert.strictEqual(r.status, 0, r.stderr);
    const k = JSON.parse(fs.readFileSync(path.join(tmp, 'kit-rows.json'), 'utf8'));
    assert.deepStrictEqual([k.skill, k.args.slice(-3)], [root, ['--config', 'work/worst-case/e2e.config.ts', 'normal-row.e2e.ts']]);
    assert.ok(fs.existsSync(path.join(tmp, 'measure.json')));
  });
  t('記入の事実が画面の行と合わない失敗は、7 と「回す: 調べて合わせる」と「理由:」の行', () => {
    const r = run({ FAKE_TEST: '子の行が結ぶ親の行が 1 行でない(2 行)' });
    assert.strictEqual(r.status, 7, r.stderr);
    assert.deepStrictEqual(r.stdout.split('\n').slice(0, 2), ['回す: 調べて合わせる', '理由: Error: 子の行が結ぶ親の行が 1 行でない(2 行)']);
  });
  t('ほかの失敗は 2 と、理由とユーザーが次にすることの 2 行', () => {
    const r = run({ FAKE_TEST: '頭が WC の行が残っている' });
    assert.strictEqual(r.status, 2);
    assert.ok(/^理由: ふだんの 1 行を読むテストが失敗した\(Error: 頭が WC の行が残っている\)$/m.test(r.stderr) && /^ユーザーが次にすること: 理由の行が挙げた事実を/m.test(r.stderr), r.stderr);
  });
  t('測る設定を書けないときは 2 で、テストを実行しない', () => {
    fs.rmSync(path.join(tmp, 'kit-rows.json'), { force: true });
    const r = run({ FAKE_CONFIG_FAIL: '1' });
    assert.ok(r.status === 2 && /^理由: 測る設定を書けない\(失敗: target.json が measure を持たない\)$/m.test(r.stderr), r.stderr);
    assert.ok(!fs.existsSync(path.join(tmp, 'kit-rows.json')));
  });
  t('normalRow が npm のコマンドでないときは 2', () => {
    fs.writeFileSync(path.join(tmp, 'db-run.json'), JSON.stringify({ cwd: kit, normalRow: 'node x.js' }));
    const r = run({});
    assert.ok(r.status === 2 && /npm のコマンドでない/.test(r.stderr), r.stderr);
  });
  t('呼び出しの誤りは 2', () => {
    assert.strictEqual(spawnSync(process.execPath, [path.join(bin, 'run-db-test.js')], { encoding: 'utf8' }).status, 2);
  });
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
