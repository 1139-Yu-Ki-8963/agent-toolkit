#!/usr/bin/env node
// 目的: read-plan.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { put, setup } from './fixture.mjs';
const p = setup('read-plan');
try {
  assert.equal(p.run('read-plan', p.subject, p.plan, p.tmp).status, 0);
  put(path.join(p.verification, '状態.json'), JSON.stringify({ 完了: true }));
  p.ok('read-plan', p.subject, p.plan, p.tmp);
  assert.ok(fs.existsSync(path.join(p.verification, '状態-1.json')) && !fs.existsSync(path.join(p.verification, '状態.json')), '終えた検証の状態は数えない');
  assert.equal(p.run('read-plan', p.root, p.plan, p.tmp).status, 1, '作業フォルダが題材でないときは 1');
  const text = fs.readFileSync(p.plan, 'utf8');
  // コマンドと章の名前を置き換えて、扱えない形の検証計画書を作る
  put(p.plan, text.replace('["skill-called","sample-listing"]', 'なし'));
  assert.match(p.run('read-plan', p.subject, p.plan, p.tmp).stderr, /コマンドがない/);
  // 章の名前を置き換えて、雛形の形でない検証計画書を作る
  put(p.plan, text.replace('## 7. 確かめる順', '## 7. 順'));
  assert.match(p.run('read-plan', p.subject, p.plan, p.tmp).stderr, /雛形の章と欄の形でない/);
  put(p.plan, text);
  put(path.join(p.subject, 'extra.txt'), 'x');
  assert.match(p.run('read-plan', p.subject, p.plan, p.tmp).stderr, /控えと一致しない/);
  fs.rmSync(path.join(p.subject, 'extra.txt'));
  fs.rmSync(p.copy, { recursive: true });
  assert.match(p.run('read-plan', p.subject, p.plan, p.tmp).stderr, /コピーしたskill/);
  fs.symlinkSync(p.origin, p.copy);
  assert.match(p.run('read-plan', p.subject, p.plan, p.tmp).stderr, /シンボリックリンク/);
  assert.equal(p.run('read-plan', p.subject).status, 2);
  console.log('read-plan.test.mjs: すべて合格');
} finally {
  p.remove();
}
