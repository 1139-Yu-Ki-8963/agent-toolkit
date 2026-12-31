#!/usr/bin/env node
// 目的: 決まり 決まり/まとめ.sql/confirm-write-to.sql のテスト。書く先のパスを聞かないときに 0 と confirmed-input.json の中身を出すこと、聞くときに 5 と質問の文を出すこと、「候補 <番号>」の回答を候補の語に直すこと、自分で入れたパスをそのまま使うこと、ない候補の番号と引数の誤りで 2 と「理由: 」の行を出すことを確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の 決まり/まとめ.sql/confirm-write-to.sql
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
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'confirm-write-to-test-'));
let failed = 0, seq = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }

// words-for-user.test.js と同じ架空の確定した依頼と target.json。
const REQ = { target: 'sample/members/list.html', writeTo: 'ない', devUrl: 'ない', scope: 'ない', normalWidth: 'ない', wideWidth: 'ない', range: 'すべての流れ' };
const TARGET = { route: 'ブラウザ側', dataFile: 'sample/members/data/members.js', project: 'プロジェクトがある', projectDir: 'sample/members', componentName: 'list', readFiles: ['sample/members/list.html', 'sample/members/data/members.js'], reportsDir: 'e2e/reports' };
function mk(req, target = TARGET) {
  const tmp = path.join(root, 't' + (seq++));
  fs.mkdirSync(tmp, { recursive: true });
  fs.writeFileSync(path.join(tmp, 'confirmed-request.json'), JSON.stringify(req));
  fs.writeFileSync(path.join(tmp, 'target.json'), JSON.stringify(target));
  return tmp;
}
const run = (...a) => spawnSync(process.execPath, [SCRIPT, '決まり/まとめ.sql/confirm-write-to.sql', ...a], { encoding: 'utf8', cwd: root });
const input = (tmp) => JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8'));

try {
  t('依頼の文に書く先のパスがあるときは、聞かずに、終了コード 0 で confirmed-input.json の中身を出す', () => {
    const tmp = mk(Object.assign({}, REQ, { writeTo: './mine/data' }));
    const r = run('tmp:=' + tmp);
    assert.strictEqual(r.status, 0, r.stderr);
    assert.strictEqual(r.stdout, fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8'));
    assert.strictEqual(input(tmp)['書く先のパス'], './mine/data');
  });
  t('書く先のパスを決められないときは、終了コード 5 で、候補を持つ質問の文を出し、confirmed-input.json を書かない', () => {
    const tmp = mk(REQ);
    const r = run('tmp:=' + tmp);
    assert.strictEqual(r.status, 5, r.stderr);
    assert.match(r.stdout, /^点検用のデータを書くフォルダを教えてください。\n候補 1\(推奨\): /);
    assert.ok(!fs.existsSync(path.join(tmp, 'confirmed-input.json')));
  });
  t('回答「候補 2」は、place-question.json の 2 つ目の候補の語に直して、確定した入力を書く', () => {
    const tmp = mk(REQ);
    run('tmp:=' + tmp);
    const r = run('tmp:=' + tmp, 'answer:=' + '候補 2');
    assert.strictEqual(r.status, 0, r.stderr);
    assert.strictEqual(input(tmp)['書く先のパス'], 'sample/members');
  });
  t('回答「候補１」(全角の数字)は、1 つ目の候補の語に直す', () => {
    const tmp = mk(REQ);
    run('tmp:=' + tmp);
    assert.strictEqual(run('tmp:=' + tmp, 'answer:=' + '候補１').status, 0);
    assert.strictEqual(input(tmp)['書く先のパス'], 'sample/members/data');
  });
  t('自分で入れたパスの回答は、そのまま書く先のパスにする', () => {
    const tmp = mk(REQ);
    run('tmp:=' + tmp);
    assert.strictEqual(run('tmp:=' + tmp, 'answer:=' + './out/data').status, 0);
    assert.strictEqual(input(tmp)['書く先のパス'], './out/data');
  });
  t('質問にない候補の番号は、終了コード 2 で、標準エラーに「理由: 」「ユーザーが次にすること: 」の行を出す', () => {
    const tmp = mk(REQ);
    run('tmp:=' + tmp);
    const r = run('tmp:=' + tmp, 'answer:=' + '候補 9');
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /^理由: 書く先のパスの答えを読めない\(回答の候補 9 が、質問の候補にない\)$/m);
    assert.match(r.stderr, /^ユーザーが次にすること: /m);
  });
  t('確定した依頼がないときと、引数の誤りは、終了コード 2 で、標準エラーに「理由: 」の行を出す', () => {
    const tmp = path.join(root, 'empty'); fs.mkdirSync(tmp);
    const r = run('tmp:=' + tmp);
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /^理由: 書く先のパスを聞く質問の文を作れない/m);
    assert.strictEqual(run('tmp', tmp).status, 2);
    assert.strictEqual(run('answer:=x').status, 2);
  });
  // 画面を配るフォルダを持つ target.json。実行するフォルダは root
  const served = () => { const dir = path.join(fs.realpathSync(root), 'sample/members'); return Object.assign({}, TARGET, { measure: { root: dir, page: path.join(dir, 'list.html') } }); };
  t('書く先が、画面を配るフォルダの外のときは、依頼の文でも回答でも、終了コード 2 で、confirmed-input.json を書かない', () => {
    for (const out of ['./out', 'sample/members2', 'sample/members/../x', path.join(root, 'abs')]) {
      const byRequest = mk(Object.assign({}, REQ, { writeTo: out }), served());
      const byAnswer = mk(REQ, served());
      for (const [tmp, args] of [[byRequest, []], [byAnswer, ['answer:=' + out]]]) {
        const r = run('tmp:=' + tmp, ...args);
        assert.strictEqual(r.status, 2, out + ' ' + r.stderr);
        assert.match(r.stderr, /^理由: 確定した入力を作れない\(書く先が、画面を配るフォルダ .+ の外: /m);
        assert.ok(!fs.existsSync(path.join(tmp, 'confirmed-input.json')));
      }
    }
  });
  t('書く先が配るフォルダの中のときと、配るフォルダがないときと、点検用のデータと切り替えだけのときは、止めない', () => {
    for (const out of ['sample/members', 'sample/members/data', path.join(fs.realpathSync(root), 'sample/members/w')]) {
      assert.strictEqual(run('tmp:=' + mk(Object.assign({}, REQ, { writeTo: out }), served())).status, 0, out);
    }
    const noPage = served(); delete noPage.measure.page;
    assert.strictEqual(run('tmp:=' + mk(Object.assign({}, REQ, { writeTo: './out' }), noPage)).status, 0);
    assert.strictEqual(run('tmp:=' + mk(Object.assign({}, REQ, { writeTo: './out', range: '点検用のデータと切り替えだけ' }), served())).status, 0);
  });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
