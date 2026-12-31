#!/usr/bin/env node
// 目的: 決まり/順に動かす.json の行 check-db-kit が、make-db-tests.js の結果(合格、外れ、進展なし、回す、決まらない、中止)を終了コード 0、1、7、2 にそろえ、--plan で合格したときだけ確認の文面の見出しと箇条書きを出すか、--kit がないときに target.json の kitDir を使うかを確かめる。make-db-tests.js と 書き出す.mjs は、環境変数で結果を決める偽のスクリプトに置き換える。
// 引数: なし
// 読むもの: ../shared/順に動かす.mjs と ../決まり/順に動かす.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

// 決まりの道 ../../共通/scripts/shared が一時フォルダの中に収まるように、スクリプトのフォルダを 2 つ下に置く
const top = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-db-kit-test-'));
const root = path.join(top, 'skill', 'scripts');
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + String(e.message).split('\n')[0] + ')\n'); } }
try {
  // 偽の make-db-tests.js: 環境変数 FAKE_OUT、FAKE_ERR、FAKE_CODE をそのまま返し、受けた引数を args.json に書く。
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'make-db-tests.js'), "require('fs').writeFileSync(require('path').join(__dirname,'args.json'),JSON.stringify(process.argv.slice(2)));process.stdout.write(process.env.FAKE_OUT||'');process.stderr.write(process.env.FAKE_ERR||'');process.exit(Number(process.env.FAKE_CODE||0));\n");
  fs.mkdirSync(path.join(root, '../../共通/scripts/shared'), { recursive: true });
  fs.writeFileSync(path.join(root, '../../共通/scripts/shared', '書き出す.mjs'), "import process from 'node:process';if(process.env.FAKE_TEXT_FAIL){process.stderr.write('失敗: db-plan.json がない\\n');process.exit(2)}process.stdout.write('**テスト用の DB に入れる行**\\n- 入れる表: clients\\n\\nこの表に、点検用の行を入れてよいですか。\\n');\n");
  const run = (args, env) => spawnSync(process.execPath, [path.join(__dirname, '..', '../../共通/scripts/shared', '順に動かす.mjs'), 'check-db-kit', ...args], { encoding: 'utf8', env: Object.assign({}, process.env, { RUN_STEPS_SCRIPTS_DIR: root }, env) });
  const base = ['--tmp', path.join(root, 'tmp'), '--kit', path.join(root, 'kit')];

  t('合格(終了コード 0 で行なし)は 0 で、--plan がないときは何も出さない', () => {
    const r = run(base, { FAKE_OUT: '書いた: x\n', FAKE_CODE: '0' });
    assert.deepStrictEqual([r.status, r.stdout], [0, '']);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(root, 'args.json'), 'utf8')), base);
  });
  t('「外れ:」と「進展なし:」の行は 1 にし、行をそのまま出す', () => {
    const a = run(base, { FAKE_OUT: '外れ: screenPath: x\n', FAKE_CODE: '0' });
    assert.deepStrictEqual([a.status, a.stdout], [1, '外れ: screenPath: x\n']);
    const b = run(base, { FAKE_OUT: '外れ: screenPath: x\n進展なし: kit を 2 回直しても外れた\n', FAKE_CODE: '0' });
    assert.strictEqual(b.status, 1);
  });
  t('終了コード 0 と「回す: 調べて合わせる」の行と、終了コード 7 は、どちらも 7', () => {
    assert.strictEqual(run(base, { FAKE_OUT: '回す: 調べて合わせる\n理由: x\n', FAKE_CODE: '0' }).status, 7);
    const r = run(base, { FAKE_OUT: '回す: 調べて合わせる\n理由: y\n決まらない: authState.value\n', FAKE_CODE: '7' });
    assert.deepStrictEqual([r.status, /^理由: y$/m.test(r.stdout)], [7, true]);
  });
  t('中止は 2 で、理由の行を標準エラーにそのまま出し、理由の行がないときは追加する', () => {
    const a = run(base, { FAKE_ERR: '理由: 準備の一式が足りない\nユーザーが次にすること: 用意する\n', FAKE_CODE: '2' });
    assert.deepStrictEqual([a.status, a.stderr], [2, '理由: 準備の一式が足りない\nユーザーが次にすること: 用意する\n']);
    const b = run(base.concat('--plan'), { FAKE_ERR: '使い方: x\n', FAKE_CODE: '2' });
    assert.ok(b.status === 2 && /^理由: テスト用の DB に入れる行の計画を書けない\(使い方: x\)$/m.test(b.stderr) && /^ユーザーが次にすること: /m.test(b.stderr), b.stderr);
  });
  t('--plan で合格したときは --plan-only で呼び、確認の文面の空行の前だけを出す。文面を作れないときは 2', () => {
    const r = run(base.concat('--plan'), { FAKE_OUT: '書いた: db-plan.json\n', FAKE_CODE: '0' });
    assert.deepStrictEqual([r.status, r.stdout], [0, '**テスト用の DB に入れる行**\n- 入れる表: clients\n']);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(root, 'args.json'), 'utf8'))[0], '--plan-only');
    const f = run(base.concat('--plan'), { FAKE_CODE: '0', FAKE_TEXT_FAIL: '1' });
    assert.ok(f.status === 2 && /^理由: テスト用の DB に入れる行の確認の文面を作れない/m.test(f.stderr), f.stderr);
  });
  t('--kit がないときは、一時フォルダの target.json の kitDir を渡し、kitDir がないときは 2 と理由の 2 行', () => {
    const tmp = path.join(root, 'tmp2');
    fs.mkdirSync(tmp);
    fs.writeFileSync(path.join(tmp, 'target.json'), JSON.stringify({ kitDir: '/x/e2e' }));
    assert.strictEqual(run(['--tmp', tmp], { FAKE_CODE: '0' }).status, 0);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(root, 'args.json'), 'utf8')), ['--tmp', tmp, '--kit', '/x/e2e']);
    fs.writeFileSync(path.join(tmp, 'target.json'), JSON.stringify({ kitDir: 'なし' }));
    const r = run(['--tmp', tmp]);
    assert.ok(r.status === 2 && /^理由: target.json に準備の一式のフォルダ kitDir がない/m.test(r.stderr), r.stderr);
  });
  t('呼び出しの誤りは 2', () => {
    assert.strictEqual(run(['--tmp']).status, 2);
    assert.strictEqual(run(base.concat('--x')).status, 2);
  });
} finally {
  fs.rmSync(top, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
