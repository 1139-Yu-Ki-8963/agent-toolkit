#!/usr/bin/env node
// 目的: list-items-and-make-values.js が、items-list.md の全文を標準出力に出して make-values.js に values.json を書かせ、items-list.md がないときと make-values.js が失敗したときは、終了コード 2 と理由の 2 行を標準エラーに出すかを確かめる。make-values.js は偽のスクリプトに置き換える。
// 引数: なし
// 読むもの: ../list-items-and-make-values.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'list-items-and-make-values-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + String(e.message).split('\n')[0] + ')\n'); } }
try {
  const RUNNER = path.join(__dirname, '..', '../../共通/scripts/shared', '順に動かす.mjs');
  // 偽の make-values.js: FAKE_FAIL があれば失敗し、なければ受けた 2 つのパスを values.json に書く。
  fs.writeFileSync(path.join(root, 'make-values.js'), "if(process.env.FAKE_FAIL){process.stderr.write('失敗: items.json に items がない\\n');process.exit(2)}require('fs').writeFileSync(process.argv[3],JSON.stringify(process.argv.slice(2)));\n");
  const tmp = path.join(root, 'tmp');
  fs.mkdirSync(tmp);
  const run = env => spawnSync(process.execPath, [RUNNER, 'list-items-and-make-values', '--tmp', tmp], { encoding: 'utf8', env: Object.assign({}, process.env, { FAKE_FAIL: '', RUN_STEPS_SCRIPTS_DIR: root }, env) });

  t('items-list.md がないときは 2 で、values.json を書かない', () => {
    const r = run({});
    assert.ok(r.status === 2 && /^理由: .*items-list.md を読めない$/m.test(r.stderr) && /^ユーザーが次にすること: OS の一時フォルダを読めるか/m.test(r.stderr), r.stderr);
    assert.ok(!fs.existsSync(path.join(tmp, 'values.json')));
  });
  t('items-list.md の全文を出し、make-values.js に items.json と values.json を渡す', () => {
    fs.writeFileSync(path.join(tmp, 'items-list.md'), '**表示する値の一覧**\n\n**名前**\n- 型: 氏名');
    const r = run({});
    assert.deepStrictEqual([r.status, r.stdout], [0, '**表示する値の一覧**\n\n**名前**\n- 型: 氏名\n'], r.stderr);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'values.json'), 'utf8')), [path.join(tmp, 'items.json'), path.join(tmp, 'values.json')]);
  });
  t('make-values.js が失敗したときは 2 と理由の 2 行', () => {
    const r = run({ FAKE_FAIL: '1' });
    assert.ok(r.status === 2 && /^理由: 点検用の値を作れない\(失敗: items.json に items がない\)$/m.test(r.stderr) && /^ユーザーが次にすること: /m.test(r.stderr), r.stderr);
  });
  t('呼び出しの誤りは 2', () => {
    assert.strictEqual(spawnSync(process.execPath, [RUNNER, 'list-items-and-make-values'], { encoding: 'utf8' }).status, 2);
  });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
