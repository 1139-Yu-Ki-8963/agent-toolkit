#!/usr/bin/env node
// 目的: read-plan.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { put, setup } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('read-plan.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('read-plan');
  try {
    assert.equal(p.run('read-plan', p.subject, p.plan, p.tmp).status, 0);
    put(path.join(p.verification, '状態.json'), JSON.stringify({ 完了: true }));
    assert.equal(JSON.parse(p.ok('read-plan', p.subject, p.plan, p.tmp)).書いたファイル, path.join(p.verification, '状態-1.json'), '名前を変えた状態のパスを出す');
    assert.ok(fs.existsSync(path.join(p.verification, '状態-1.json')) && !fs.existsSync(path.join(p.verification, '状態.json')), '終えた検証の状態は数えない');
    assert.equal(p.run('read-plan', p.root, p.plan, p.tmp).status, 1, '作業フォルダが題材でないときは 1');
    const text = fs.readFileSync(p.plan, 'utf8');
    // コマンドと章の名前を置き換えて、扱えない形の検証計画書を作る
    put(p.plan, text.replace('["skill-called","sample-listing"]', 'なし'));
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(p.run('read-plan', p.subject, p.plan, p.tmp).stderr, /コマンドがない/);
    // 章の名前を置き換えて、雛形の形でない検証計画書を作る
    put(p.plan, text.replace('## 7. 確かめる順', '## 7. 順'));
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(p.run('read-plan', p.subject, p.plan, p.tmp).stderr, /章がない\(7\. 確かめる順\)/);
    // 欄の行と表の列の名前を消して、欄が足りない検証計画書を作る
    put(p.plan, text.replace(/- 戻し方: .*\n/, '').replace('- 止める条件: ', '- 条件: ').replace('| 前提条件 | 責務 |', '| 前提条件 | 仕事 |'));
    const lost = p.run('read-plan', p.subject, p.plan, p.tmp);
    assert.equal(lost.status, 1);
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(lost.stderr, /章 5 の「- 戻し方: 」、章 10 の「- 止める条件: 」、章 6 の表の列「責務」/, '抜けた欄の全件の名前を出す');
    // 前の名前の欄を持つ検証計画書を作る
    put(p.plan, text.replace('- 流す役のモデル: なし', '- 流す担当のモデル: haiku'));
    assert.equal(JSON.parse(p.ok('read-plan', p.subject, p.plan, p.tmp)).流す担当のモデル, 'haiku', '前の名前の欄も読む');
    put(p.plan, text);
    put(path.join(p.subject, 'extra.txt'), 'x');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(p.run('read-plan', p.subject, p.plan, p.tmp).stderr, /控えと一致しない/);
    fs.rmSync(path.join(p.subject, 'extra.txt'));
    const skill = path.join(p.copy, 'SKILL.md');
    const original = fs.readFileSync(skill, 'utf8');
    fs.appendFileSync(skill, 'x');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(p.run('read-plan', p.subject, p.plan, p.tmp).stderr, /記録した直しだけを当てた中身と違う/, '元のスキルと違うコピーは止める');
    fs.writeFileSync(skill, original);
    fs.rmSync(p.copy, { recursive: true });
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(p.run('read-plan', p.subject, p.plan, p.tmp).stderr, /コピーしたskill/);
    fs.symlinkSync(p.origin, p.copy);
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(p.run('read-plan', p.subject, p.plan, p.tmp).stderr, /シンボリックリンク/);
    assert.equal(p.run('read-plan', p.subject).status, 2);
  } finally {
    p.remove();
  }
});
