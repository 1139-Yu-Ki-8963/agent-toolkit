#!/usr/bin/env node
// 目的: show-result.mjs が、修正の結果を型(assets/手順の進め方/修正の結果の表示.md)のとおりに出すことと、直したケースがないときに依頼しない 1 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のスクリプトと scripts/tests/見本/。スクリプトが読む references/ の形のファイルとつながりの一覧と、.tools/ の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepared, run, readTmp, writeTmp, cleanup } from './fixture.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
after(cleanup);

test('直したケースの番号と一覧と、次の依頼の 3 行を出す', { skip: AJV_SKIP }, () => {
  const c = prepared();
  const r = run(c, 'show-result.mjs', c.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, [
    '**修正の結果**', '- 直したケースの番号: 3、5', '',
    '**ユーザーに見せる一覧: ケース 1**', '- 直せない項目: 期待する結果', '- 理由: スクリプトで確かめるケースの期待する結果は、このスキルの範囲の外', '',
    '次に、designing-skill-test-scenarios に「skills/summarizing-logs/tests/テスト計画書.md にシナリオテストの表を追加して。実施するケースの番号は 3、5」と依頼してください。',
    'できたら、testing-skill-with-template に「skills/summarizing-logs/tests/テスト計画書.md を skills/summarizing-logs/tests にテストして」と依頼してください。',
    '直したケースがすべて合格するなら、修正は終わりです。', '',
  ].join('\n'));
});

test('直したケースがないときは、依頼しない 1 行を出す', { skip: AJV_SKIP }, () => {
  const c = prepared();
  const v = readTmp(c, '直しの案.json');
  for (const k of v['ケース']) { k['期待する結果'] = { 直すか: '直さない' }; k['追加するファイル'] = []; }
  v['ユーザーに見せる一覧'] = [];
  writeTmp(c, '直しの案.json', v);
  assert.equal(run(c, 'show-result.mjs', c.tmp).stdout, '**修正の結果**\n- 直したケースの番号: なし\n\nユーザーに見せる一覧: なし\n\n直したケースがないので、シナリオテストの表の作り直しとテストは依頼しません。\n');
  assert.equal(run(c, 'show-result.mjs').status, 2);
});
