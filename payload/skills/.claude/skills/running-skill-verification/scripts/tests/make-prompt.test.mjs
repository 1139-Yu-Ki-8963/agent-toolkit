#!/usr/bin/env node
// 目的: make-prompt.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PROMPT, fixed, passed, put, setup } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('make-prompt.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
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
    const leaked = check({ 理由: [{ 番号: 1, 理由: p.subject + ' で外れたため' }] });
    assert.equal(leaked.status, 1, '題材のパスは書けない');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(leaked.stderr, /直す箇所/);
    assert.equal(check({ 理由: [{ 番号: 9, 理由: 'x' }] }).status, 1, '差分にない番号は直す');
    assert.equal(check({ 理由: [] }).status, 5, '3 回目は中止');
    fs.rmSync(path.join(p.tmp, 'プロンプトの試行.json'));
    put(path.join(p.tmp, 'プロンプトの結果.json'), 'JSON でない');
    const broken = p.run('make-prompt', path.join(p.tmp, 'プロンプトの結果.json'));
    assert.equal(broken.status, 1, '読めない結果は直す');
    assert.equal(p.run('make-prompt').status, 2);
  } finally {
    p.remove();
  }
});
