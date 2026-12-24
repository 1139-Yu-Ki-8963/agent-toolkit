#!/usr/bin/env node
// 目的: check-stop.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { prepared, setup } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('check-stop.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('check-stop');
  try {
    prepared(p);
    const check = (value) => {
      p.write('見分けの結果.json', value);
      return p.run('check-stop', path.join(p.tmp, '見分けの結果.json'));
    };
    const empty = { 質問: 'q', 表の行: [], 回答: null, 根拠: [] };
    const next = (value) => JSON.parse(check({ ...empty, ...value }).stdout).次;
    const line = fs.readFileSync(p.plan, 'utf8').split('\n').indexOf('架空のskillを確かめる。') + 1;
    const evidence = { パス: p.plan, 行: line, 引用: '架空のskill' };
    assert.equal(next({ 種類: '表の質問', 表の行: [{ 番号: 1 }] }), '4-7');
    assert.equal(fs.readFileSync(path.join(p.tmp, '次の回答.md'), 'utf8'), '新しい職員です\n');
    assert.equal(next({ 種類: '表にない質問', 回答: '架空のskillです', 根拠: [evidence] }), '4-4');
    assert.equal(next({ 種類: '質問でない', 質問: null }), '5-1');
    assert.equal(next({ 種類: '答えられない質問' }), '5-1');
    assert.equal(p.json('回の状況.json').止まりの外れ.length, 1);
    const missing = check({ ...empty, 種類: '表の質問', 表の行: [{ 番号: 9 }] });
    assert.equal(missing.status, 1, '一覧にない番号は直す');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(missing.stderr, /直す箇所:\n- \/表の行\/0\/番号/);
    assert.equal(check({ ...empty, 種類: '表にない質問', 回答: 'x', 根拠: [{ ...evidence, パス: path.join(p.subject, 'app.txt'), 行: 1, 引用: 'app' }] }).status, 1, '根拠は検証計画書だけ');
    const third = check({ 種類: '表の質問' });
    assert.equal(third.status, 5, '3 回目の外れは中止');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(third.stderr, /ユーザーが次にすること: /);
    p.write('回の状況.json', { 往復: 10, 見分けの試行: 0, 判定の試行: 0, 直しの確かめの試行: 0, 直しの試行: 0, 止まりの外れ: [], 会話の記録のハッシュ: null });
    assert.equal(next({ 種類: '表の質問', 表の行: [{ 番号: 1 }] }), '5-1', '往復は 10 回まで');
    assert.equal(check({ ...empty, 種類: '決まらない' }).status, 5);
  } finally {
    p.remove();
  }
});
