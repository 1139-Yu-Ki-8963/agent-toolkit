// 確かめる.mjs の 字を替える と ない字、動作を選ぶ.mjs、受け渡しを止める.mjs の読み取りを確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SQLで変わる字, ない字, 字を替える } from '../確かめる.mjs';

test('NUL と片方だけのサロゲートだけを替え、もとからある私用領域の字を避けて、元に戻す', () => {
  const v = { a: 'x\0y\uD800z\uDC00', '欄\0': ['😀\uE000', null, 1, { b: '\0' }] };
  const { 替える, 戻す } = 字を替える(v);
  const sent = 替える(v);
  assert.deepEqual(sent, { a: 'x\uE001y\uE002z\uE003', '欄\0': ['😀\uE000', null, 1, { b: '\uE001' }] });
  assert.deepEqual(戻す(sent), v);
  assert.equal(戻す('文\uE002\uE000'), '文\uD800\uE000');
  assert.equal(替える(undefined), undefined);
});
test('替える字を渡すと、その字を替える', () => {
  const { 替える, 戻す } = 字を替える('😀\u0001', new RegExp(`\\u0001|${SQLで変わる字.source}`, 'g'));
  assert.equal(替える('😀\u0001\0'), '😀\uE000\uE001');
  assert.equal(戻す('\uE000'), '\u0001');
  assert.equal(字を替える('😀', /[\0\uD800-\uDFFF]/g).替える('😀'), '\uE000\uE001');
});
test('ない字は、字か値のどこにもない私用領域の字を返す', () => {
  assert.equal(ない字(['\uE000', { b: '\uE001' }]), '\uE002');
});
test('動作の名前がないか違うときは、動作の一覧を出して 2 で止まり、合うときは、名前を除いた引数で呼ぶ', () => {
  const at = fileURLToPath(new URL('../動作を選ぶ.mjs', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { 動作を選ぶ } from ${JSON.stringify(at)}; process.argv.splice(1, 0, 'x'); 動作を選ぶ({ 甲: () => console.log(process.argv.slice(2).join()), 乙() {} });`, '--', ...args], { encoding: 'utf8' });
  const bad = run('丙');
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /理由: 第 1 引数の動作の名前 丙 がない\nユーザーが次にすること: 甲、乙 のどれかを第 1 引数にして、もう一度実行する\n/);
  assert.match(run().stderr, /動作の名前 \(なし\) がない/);
  assert.equal(run('甲', '1', '2').stdout, '1,2\n');
});
