// e2eを動かす.mjs: 表の行の手順でコマンドを動かし、消す先を表の相対パスに限る。部品を一時フォルダに写して、そこの表を読ませる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SKILLS, node, put, tmp } from './部品.mjs';

const 表 = {
  cmd: {
    引数: { 位置: ['code', 'base'] },
    手順: [
      { コマンド: [process.execPath, '-e', 'process.exit(Number(process.argv[1]))', '{{code}}'], 結果: 'r' },
      { もし: { 等しい: ['{{r.終了}}', 0] }, なら: [{ 出す: '成功' }], ほか: [{ 止める: { 終了: 3, 理由: 'コマンドが {{r.終了}} で終わった', 次: '直す' } }] },
    ],
  },
  del: { 引数: { 位置: ['base'] }, 手順: [{ 消す: { 下: '{{base}}', 先: 'sub' }, 失敗: { 終了: 2, 理由: 'x', 次: 'y' } }, { 出す: '消した' }] },
  up: { 引数: { 位置: ['base'] }, 想定外: '消す手順', 手順: [{ 消す: { 下: '{{base}}', 先: '../victim' } }] },
};

function setup(t) {
  const d = tmp(t);
  fs.cpSync(path.join(SKILLS, '共通', 'scripts'), path.join(d, 'scripts'), { recursive: true, filter: (p) => !/[\\/](tests|\.claude)$/.test(p) });
  put(d, 'SKILL.md', '# x');
  put(d, 'scripts/決まり/e2eを動かす.json', 表);
  return { d, run: (...a) => node([path.join(d, 'scripts', 'shared', 'e2eを動かす.mjs'), ...a]) };
}

test('コマンドの終了コードで、次の手順か止め方を選ぶ', (t) => {
  const { d, run } = setup(t);
  const ok = run('cmd', '0', d);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, '成功\n');
  const ng = run('cmd', '5', d);
  assert.equal(ng.status, 3, ng.stderr);
  assert.equal(ng.stderr, '理由: コマンドが 5 で終わった\nユーザーが次にすること: 直す\n');
});

test('表の相対パスは消し、外に出る道は消さずに 2 で止める', (t) => {
  const { d, run } = setup(t);
  put(d, 'base/sub/f', 'x');
  const victim = put(d, 'victim', 'keep');
  const ok = run('del', path.join(d, 'base'));
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(fs.existsSync(path.join(d, 'base', 'sub')), false);
  const ng = run('up', path.join(d, 'base'));
  assert.equal(ng.status, 2, ng.stderr);
  assert.match(ng.stderr, /消す先が、表に字で書いた相対パスでない/);
  assert.equal(fs.readFileSync(victim, 'utf8'), 'keep');
});

test('表にない行は 2', (t) => {
  const r = setup(t).run('none');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /行「none」がない/);
});
