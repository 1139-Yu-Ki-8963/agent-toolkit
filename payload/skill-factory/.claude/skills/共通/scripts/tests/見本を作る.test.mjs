#!/usr/bin/env node
// 目的: 見本を作る.mjs が、scripts/tests/見本/手順.json を持つすべてのスキルの見本を書き、2 回流しても同じ中身で、手順の欄「確かめ」の文を含み、一時フォルダの道を残さないことと、引数の誤りと手順の失敗で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../見本を作る.mjs、スキルが並ぶフォルダの <スキル>/scripts/tests/見本/手順.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '見本を作る.mjs');
const SKILLS = path.join(path.dirname(SCRIPT), '..', '..');
const STEPS = 'scripts/tests/見本/手順.json';
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (cwd, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8' });
const read = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort().map((f) => [f.normalize('NFC'), fs.readFileSync(path.join(dir, f), 'utf8')]));

for (const name of fs.readdirSync(SKILLS).filter((s) => fs.existsSync(path.join(SKILLS, s, STEPS)))) {
  const skill = path.join(SKILLS, name);
  const text = fs.readFileSync(path.join(skill, STEPS), 'utf8');
  // 準備情報の HTML を作るスクリプトは、スキルのツールのフォルダの eta を使う
  const skip = text.includes('build-preparation-info') && !fs.existsSync(path.join(skill, '.tools/node_modules/eta')) ? 'スキルのツールのフォルダに eta がない' : false;
  test(`${name}: 見本を 2 回書いて同じ中身になり、「確かめ」の文を含む`, { skip }, () => {
    const [a, b] = ['a', 'b'].map((x) => {
      const out = path.join(tmp, name, x);
      const r = run(skill, out);
      assert.equal(r.status, 0, r.stderr);
      return read(out);
    });
    assert.ok(Object.keys(a).length > 0);
    assert.deepEqual(a, b);
    for (const [file, body] of Object.entries(a)) assert.ok(!body.includes('make-sample-'), `${file} に一時フォルダの道が残る`);
    for (const c of JSON.parse(text).確かめ ?? []) for (const want of c.含む) assert.ok(a[c.ファイル]?.includes(want), `${c.ファイル} に「${want}」がない`);
  });
}

const fake = (name, 手順) => {
  const dir = path.join(tmp, name);
  fs.mkdirSync(path.join(dir, 'scripts/tests/見本'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), '');
  fs.writeFileSync(path.join(dir, STEPS), JSON.stringify({ 手順 }));
  return dir;
};

test('引数がないときと余分な引数があるときは、2 行の文を出して 2', () => {
  for (const args of [[], ['a', 'b']]) {
    const r = run(fake('引数', []), ...args);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  }
});

test('手順のスクリプトが失敗したときは、標準エラーの全部の行を出して 1 で止まり、続きの手順を行わない', () => {
  const dir = fake('失敗', [{ 書く: '<一時>/x.mjs', 行: ["console.error('形が違う'); console.error('eta を入れていない'); process.exit(3);"] }, { 動かす: ['<一時>/x.mjs'] }, { 書く: '<見本>/後.txt', 行: ['後'] }]);
  const r = run(dir, path.join(dir, 'out'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /終了コード 3[^]*形が違う[^]*eta を入れていない/);
  assert.deepEqual(read(path.join(dir, 'out')), {});
});

test('写す手順の「置き換え」は、写した中身の中の字だけを替え、元のファイルを変えない', () => {
  const dir = fake('置き換え', [{ 書く: '<一時>/元.txt', 行: ['道/a と 道/b'] }, { 写す: '<一時>/元.txt', 先: '<見本>/後.txt', 置き換え: { '道/': 'docs/' } }, { 写す: '<一時>/元.txt', 先: '<見本>/元.txt' }]);
  const r = run(dir, path.join(dir, 'out'));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(read(path.join(dir, 'out')), { '元.txt': '道/a と 道/b\n', '後.txt': 'docs/a と docs/b\n' });
});
