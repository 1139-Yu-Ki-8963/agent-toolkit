// HTMLを作る.mjs: 定義と入力から HTML を書き、上書きの確認と、読めない入力と引数の誤りの終了コードを守る
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SHARED, node, put, tmp } from './部品.mjs';

const run = (...a) => node([path.join(SHARED, 'HTMLを作る.mjs'), ...a]);

function setup(t) {
  const d = tmp(t);
  put(d, 'SKILL.md', '# x');
  put(d, 'scripts/a.sql', "CREATE VIEW 出力(json) AS SELECT json_object('名', j ->> '$.名') FROM 入力;");
  put(d, 'scripts/a.html', '<p>{{名}}</p>');
  const def = put(d, 'scripts/画面.json', { SQL: 'a.sql', ひな形: 'a.html', 材料: {} });
  return { d, def, input: put(d, 'in.json', { 名: 'a<b' }), out: path.join(d, 'out.html') };
}

test('値を文字参照にして書き、同じ中身は 0 で書かず、違う中身は --yes のときだけ上書きする', (t) => {
  const s = setup(t);
  const first = run(s.def, s.input, s.out);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(fs.readFileSync(s.out, 'utf8'), '<p>a&lt;b</p>');
  const same = run(s.def, s.input, s.out);
  assert.equal(same.status, 0);
  assert.equal(JSON.parse(same.stdout).変更なし, true);
  fs.writeFileSync(s.out, 'old');
  assert.equal(run(s.def, s.input, s.out).status, 3);
  assert.equal(fs.readFileSync(s.out, 'utf8'), 'old');
  assert.equal(run(s.def, s.input, s.out, '--yes').status, 0);
  assert.equal(fs.readFileSync(s.out, 'utf8'), '<p>a&lt;b</p>');
});

test('入力を読めないと 1 で書かず、引数が足りないと 2', (t) => {
  const s = setup(t);
  const r = run(s.def, path.join(s.d, 'none.json'), s.out);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /を読めない\(ENOENT\)/);
  assert.equal(fs.existsSync(s.out), false);
  assert.equal(run(s.def).status, 2);
});
