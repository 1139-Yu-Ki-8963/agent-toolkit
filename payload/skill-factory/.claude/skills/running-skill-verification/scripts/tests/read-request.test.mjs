#!/usr/bin/env node
// 目的: read-request.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('read-request.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('read-request');
  try {
    // 章 2 にも「- 題材: 」の行がある検証計画書で、章 5 の行だけを読むかを確かめるため、章 2 に行を追加する
    fs.writeFileSync(p.plan, fs.readFileSync(p.plan, 'utf8').replace('あなたは、検証役である。', 'あなたは、検証役である。\n\n- 題材: 検証で使う架空のフォルダ'));
    const found = p.run('read-request', p.root, 'この検証計画書で検証を進めて verification/検証計画.md');
    assert.equal(found.status, 0, found.stderr);
    assert.equal(JSON.parse(found.stdout).検証計画書のパス, p.plan);
    assert.equal(path.resolve(JSON.parse(found.stdout).検証用のフォルダ), p.verification);
    assert.equal(path.resolve(JSON.parse(found.stdout).題材), p.subject);
    assert.equal(p.run('read-request', p.root, p.plan + 'で検証を進めて').status, 0, '後ろに日本語が続くパス');
    assert.equal(p.run('read-request', p.root, '検証を進めて').status, 1, 'パスがないときは 1');
    assert.equal(p.run('read-request', p.root, 'none.md で検証を進めて').status, 1, 'ファイルがないときは 1');
    assert.equal(p.run('read-request').status, 2);
  } finally {
    p.remove();
  }
});
