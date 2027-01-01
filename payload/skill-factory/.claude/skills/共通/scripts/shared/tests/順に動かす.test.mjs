// 順に動かす.mjs: 表の行のとおりに引数を確かめ、スクリプトを順に動かす
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { SHARED, node, put, tmp } from './部品.mjs';

const run = path.join(SHARED, '順に動かす.mjs');
const 表 = {
  two: {
    引数: { 並び: ['a'], 誤り: { 終了: 2, 理由: '引数の数が違う', 次: '直す' } },
    手順: [
      { 動かす: 'echo.mjs', 引数: ['{{a}}'], 結果: 'r' },
      { 結果: 'r', 終了がほか: [0], なら: { 終了: '{{r.終了}}', 理由: '失敗: {{r.最初の行}}', 次: '直す' } },
      { 出す: '出力={{r.末尾の改行を除く出力}}' },
    ],
  },
};

function setup(t) {
  const d = tmp(t);
  put(d, 'echo.mjs', "if (process.argv[2] === 'x') { console.error('だめ'); process.exit(7); } console.log('got ' + process.argv[2]);\n");
  return put(d, '決まり/順に動かす.json', 表);
}

test('スクリプトを動かし、出力を行の手順のとおりに出して 0', (t) => {
  const r = node([run, setup(t), 'two', 'y']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '出力=got y\n');
});

test('動かしたスクリプトが失敗したら、その終了コードと理由で止め、続きを出さない', (t) => {
  const r = node([run, setup(t), 'two', 'x']);
  assert.equal(r.status, 7);
  assert.equal(r.stderr, '理由: 失敗: だめ\nユーザーが次にすること: 直す\n');
  assert.equal(r.stdout, '');
});

test('引数の数が違うと 2、表にない行も 2', (t) => {
  const table = setup(t);
  const r = node([run, table, 'two']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /引数の数が違う/);
  const none = node([run, table, 'none']);
  assert.equal(none.status, 2);
  assert.match(none.stderr, /行「none」がない/);
});
