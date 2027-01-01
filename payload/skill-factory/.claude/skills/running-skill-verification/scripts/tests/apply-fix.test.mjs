#!/usr/bin/env node
// 目的: apply-fix.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIX, checkFix, failed, setup, verdict } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('apply-fix.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('apply-fix');
  try {
    failed(p);
    checkFix(p, FIX);
    p.write('直しの判定-1.json', verdict());
    p.write('直しの判定-2.json', verdict('はい', 'いいえ'));
    assert.equal(p.run('apply-fix', p.tmp).status, 6, '割れたら 6');
    // 返り値の前後のコードブロックの印は、除いて読む
    p.write('直しの判定-2.json', '```json\n' + JSON.stringify(verdict()) + '\n```');
    assert.equal(p.run('apply-fix', p.tmp).status, 0);
    assert.equal(p.run('apply-fix', p.tmp, '--verify').status, 1, '書く前は一致しない');
    for (const item of p.json('書く一覧.json').書く一覧) fs.copyFileSync(item.一時フォルダの中のパス, item.書くパス);
    assert.equal(p.run('apply-fix', p.tmp, '--verify').status, 0);
    assert.equal(p.state().直し.length, 1);
    assert.equal(p.state().直し[0].番号, 1);
    // 識別が、16 桁の 16 進数かを見る
    assert.match(p.state().直し[0].識別, /^[0-9a-f]{16}$/);
    const [d] = p.state().直し[0].直し;
    assert.deepEqual([d.番号, d.パス, d.行], [1, path.join(p.copy, 'SKILL.md'), 5]);
    assert.equal(p.state().回[0].有効, false);
    assert.equal(fs.readFileSync(path.join(p.origin, 'SKILL.md'), 'utf8').includes('item'), false, '元のスキルは変わらない');
    const reject = () => {
      p.write('直しの判定-1.json', verdict('はい', 'はい', 'いいえ'));
      p.write('直しの判定-2.json', verdict('はい', 'はい', 'いいえ'));
      return p.run('apply-fix', p.tmp);
    };
    const first = reject();
    assert.equal(first.status, 5, '1 つの問いが「いいえ」なら合わない');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(first.stdout, /問い 3/);
    assert.equal(reject().status, 5);
    const third = reject();
    assert.equal(third.status, 7, '3 回目は直しをやめる');
    assert.equal(JSON.parse(third.stdout).書いたファイル, path.join(p.verification, '状態.json'), '直しをやめるときも、書いたパスを出す');
    assert.ok(p.state().止めた理由);
    p.write('直しの判定-1.json', { 答え: [] });
    p.write('直しの判定-2.json', verdict());
    assert.equal(p.run('apply-fix', p.tmp).status, 1, '形の違う返り値は中止');
  } finally {
    p.remove();
  }
});
