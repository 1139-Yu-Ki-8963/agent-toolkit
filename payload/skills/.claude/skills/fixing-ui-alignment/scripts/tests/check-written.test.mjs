#!/usr/bin/env node
// 目的: check-written.mjs が、書いたとおりのときに 0、書いたあとに画面のファイル、一覧、承認の記録のどれかが変わったときに 0 でない値で終わることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のフォルダの check-written.mjs と write-fixes.mjs と、同じフォルダの sample-project.mjs、ajv-skip.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { project, row } from './sample-project.mjs';

const wrote = (body) => { const p = project({ reply: '1 を直して。4 は直さない(理由)' }); try { assert.equal(p.select().status, 0); p.form({ fixes: [row(1)], human: [] }); assert.equal(p.run('build-fix-plan.mjs', p.tmp).status, 0); assert.equal(p.run('write-fixes.mjs', p.tmp).status, 0); body(p, () => p.run('check-written.mjs', p.tmp)); } finally { p.close(); } };

test('書いたとおりなら 0', { skip: AJV_SKIP }, () => wrote((p, check) => { const r = check(); assert.equal(r.status, 0, r.stderr); }));
test('画面のファイルが変わったか消えたら 1', { skip: AJV_SKIP }, () => wrote((p, check) => {
  fs.appendFileSync(p.css, ' ');
  assert.match(check().stderr, /この回に書いた中身と違う/);
  fs.rmSync(p.css);
  assert.equal(check().status, 1);
}));
test('直さないと決めたずれか、承認の件がなければ 1', { skip: AJV_SKIP }, () => wrote((p, check) => {
  const file = `${p.app}/ui-check-results/整列の直しの承認の記録.json`, record = JSON.parse(fs.readFileSync(file, 'utf8'));
  record.記録[0].ファイル = [];
  p.put(file, record);
  assert.equal(check().status, 1);
  p.put(p.skipFile, { 記録: [] });
  assert.match(check().stderr, /直さないと決めたずれ 4 がない/);
}));
