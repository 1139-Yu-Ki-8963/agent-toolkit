#!/usr/bin/env node
// 目的: write-fixes.mjs、append-skipped.mjs、show-fix-report.mjs が、選ばれたずれの行だけを書き換え、直さない理由を前の件を残して追加し、承認のあとに変わったファイルを書かず、結果の 3 行と調べ直しの頼み方を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のフォルダの write-fixes.mjs、append-skipped.mjs、show-fix-report.mjs と、同じフォルダの sample-project.mjs、ajv-skip.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { project, row } from './sample-project.mjs';
const skip = AJV_SKIP;
const ready = (reply, numbers, body) => { const p = project({ reply }); try { assert.equal(p.select().status, 0); p.form({ fixes: numbers.map((n) => row(n)), human: [] }); const r = p.run('build-fix-plan.mjs', p.tmp); assert.equal(r.status, 0, r.stderr); body(p); } finally { p.close(); } };

test('選ばれたずれの行だけが変わり、ほかの行は直す前と同じ', { skip }, () => ready('1、3 を直して。4 は直さない(理由)', [1, 3], (p) => {
  const before = fs.readFileSync(p.css, 'utf8');
  const r = p.run('write-fixes.mjs', p.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([r.stdout.match(/^書いた: .*$/gm), JSON.parse(fs.readFileSync(p.skipFile, 'utf8')).記録.map((x) => x.理由)], [[`書いた: ${p.css}`], ['理由']]);
  assert.equal(fs.readFileSync(p.css, 'utf8'), before.replace('4px 44px', '4px 16px').replace('  top: 5px;\n', ''));
}));
test('承認のあとに変わったファイルは、書かずに止まる', { skip }, () => ready('1 を直して', [1], (p) => {
  fs.appendFileSync(p.css, '/* 変えた */\n');
  const now = fs.readFileSync(p.css, 'utf8');
  assert.notEqual(p.run('write-fixes.mjs', p.tmp).status, 0);
  assert.deepEqual([fs.readFileSync(p.css, 'utf8'), fs.existsSync(p.skipFile)], [now, false]);
}));
test('直さない理由を追加し、同じずれは理由だけを替え、ないときは書かない', { skip }, () => {
  ready('1 を直して。4 は直さない(理由 A)', [1], (p) => {
    assert.equal(p.run('append-skipped.mjs', p.tmp).status, 0);
    const first = JSON.parse(fs.readFileSync(p.skipFile, 'utf8')).記録;
    p.put(`${p.tmp}/返事.txt`, '4 は直さない(理由 B)。2 は直さない(理由 C)');
    assert.equal(p.select().status, 0);
    assert.equal(p.run('append-skipped.mjs', p.tmp).status, 0);
    const rows = JSON.parse(fs.readFileSync(p.skipFile, 'utf8')).記録;
    assert.deepEqual(rows.map((x) => [x.番号, x.理由]), [['A001', '理由 B'], ['A002', '理由 C']]);
    assert.equal(rows[0].識別, first[0].識別);
  });
  ready('1 を直して', [1], (p) => { assert.match(p.run('append-skipped.mjs', p.tmp).stdout, /書かなかった/); assert.equal(fs.existsSync(p.skipFile), false); });
});
test('報告は、写真で確かめていないことと、選んだ線と、調べ直しの頼み方を出す', { skip }, () => ready('1 を直して。5 は案 1', [1, 5], (p) => {
  assert.equal(p.run('write-fixes.mjs', p.tmp).status, 0);
  const r = p.run('show-fix-report.mjs', p.tmp, '--checks', '[]');
  assert.equal(r.status, 0, r.stderr);
  for (const x of [/^1、5 を直しました\(写真で確かめていない\)。/, /DESIGN\.md に入れる線の案/, /^直した番号: 1、5$/m, /^選んだ線: 5 は案 1$/m, /直ったかを調べ直して。選んだ線: 5 は案 1/]) assert.match(r.stdout, x);
}));
test('承認の記録は、前の件を残して追記し、承認した中身のハッシュを持つ', { skip }, () => ready('1 を直して。4 は直さない(理由)', [1], (p) => {
  const file = `${p.app}/ui-check-results/整列の直しの承認の記録.json`, approved = p.json('承認する直し');
  assert.equal(p.run('write-fixes.mjs', p.tmp).status, 0);
  const first = JSON.parse(fs.readFileSync(file, 'utf8')).記録;
  assert.deepEqual([first[0].番号, first[0].直す番号, first[0].直さない番号, first[0].ファイル], ['B001', [1], [4], [{ ファイル: 'app/public/orders.css', 直す前のハッシュ: approved[0].before, 直しの組のハッシュ: approved[0].edits }]]);
  p.put(`${p.tmp}/返事.txt`, '2 を直して');
  assert.equal(p.select().status, 0);
  p.form({ fixes: [row(2)], human: [] });
  assert.equal(p.run('build-fix-plan.mjs', p.tmp).status, 0);
  assert.equal(p.run('write-fixes.mjs', p.tmp).status, 0);
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')).記録;
  assert.deepEqual([rows.length, rows[0], rows[1].番号], [2, first[0], 'B002']);
}));
