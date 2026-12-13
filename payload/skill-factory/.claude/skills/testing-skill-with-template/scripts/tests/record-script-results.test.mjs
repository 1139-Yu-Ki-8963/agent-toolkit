#!/usr/bin/env node
// 目的: record-script-results.mjs が、終了コード 0 を合格、0 でないものを不合格、テストのファイルがないケースを判定できないとし、すべて合格で 0、合格でない件があると 3、終了コードが足りないと中止の 2 行と 1 を返すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeWorkspace, runIn, readJson } from './fixture.mjs';

test('終了コードから合否を決め、すべて合格かで終了コードを分ける', () => {
  const w = makeWorkspace();
  try {
    assert.equal(runIn(w, 'read-test-plan.mjs', w.plan, '流すとしたすべての行', w.tmp).status, 0);
    assert.equal(runIn(w, 'record-script-results.mjs', w.tmp, '{"1":0,"2":0}').status, 0, 'すべて合格なら 0');
    assert.deepEqual(readJson(w, 'スクリプトで確かめるテストの合否.json'), [
      { ケース: '1', 合否: '合格', 根拠: '終了コード 0' },
      { ケース: '2', 合否: '合格', 根拠: '終了コード 0' },
    ]);
    assert.equal(runIn(w, 'record-script-results.mjs', w.tmp, '{"1":0,"2":1}').status, 3, '不合格があれば 3');
    assert.equal(readJson(w, 'スクリプトで確かめるテストの合否.json')[1].根拠, '終了コード 1');
    const r = runIn(w, 'record-script-results.mjs', w.tmp, '{"1":0}');
    assert.equal(r.status, 1, '終了コードが足りないときは 1');
    assert.match(r.stderr, /^理由: スクリプトで確かめるケース 2 の終了コードが渡されていない。$/m);
    assert.equal(runIn(w, 'record-script-results.mjs', w.tmp, 'abc').status, 2, 'JSON でないときは 2');
    const c = readJson(w, 'テスト計画書の内容.json');
    c.スクリプトで確かめるケース = [{ ケース: '1', コマンド: null, 根拠: 'テストのファイルがない' }];
    fs.writeFileSync(`${w.tmp}/テスト計画書の内容.json`, JSON.stringify(c));
    assert.equal(runIn(w, 'record-script-results.mjs', w.tmp, '{}').status, 3, 'テストのファイルがないケースは判定できないとし、3');
    assert.equal(readJson(w, 'スクリプトで確かめるテストの合否.json')[0].合否, '判定できない');
    c.スクリプトで確かめるケース = [];
    fs.writeFileSync(`${w.tmp}/テスト計画書の内容.json`, JSON.stringify(c));
    assert.equal(runIn(w, 'record-script-results.mjs', w.tmp, '{}').status, 0, '0 件のときは 0');
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});
