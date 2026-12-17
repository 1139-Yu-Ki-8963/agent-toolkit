#!/usr/bin/env node
// 目的: make-prompt.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PROMPT, fixed, passed, put, setup } from './fixture.mjs';
const p = setup('make-prompt');
try {
  fixed(p);
  passed(p);
  assert.equal(p.run('make-prompt', p.tmp, '--diff').status, 0);
  assert.equal(p.json('差分.json').直し[0].skill, 'sample-listing');
  const check = (value) => {
    p.write('プロンプトの結果.json', value);
    return p.run('make-prompt', path.join(p.tmp, 'プロンプトの結果.json'));
  };
  assert.equal(JSON.parse(check(PROMPT).stdout).次, '7-3');
  const leaked = check({ ...PROMPT, 決まりの直しの案: [p.subject + ' を直す'] });
  assert.equal(JSON.parse(leaked.stdout).次, '7-2', '題材のパスは書けない');
  assert.match(leaked.stderr, /直す箇所/);
  assert.equal(JSON.parse(check({ 理由: [], 決まりの直しの案: [] }).stdout).次, '7-2');
  assert.equal(check({ 理由: [], 決まりの直しの案: [] }).status, 1, '3 回目は中止');
  fs.rmSync(path.join(p.tmp, 'プロンプトの試行.json'));
  put(path.join(p.tmp, 'プロンプトの結果.json'), 'JSON でない');
  const broken = p.run('make-prompt', path.join(p.tmp, 'プロンプトの結果.json'));
  assert.equal(JSON.parse(broken.stdout).次, '7-2', '読めない結果は書き直しに戻す');
  assert.equal(p.run('make-prompt').status, 2);
  console.log('make-prompt.test.mjs: すべて合格');
} finally {
  p.remove();
}
