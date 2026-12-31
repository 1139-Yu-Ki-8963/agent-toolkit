#!/usr/bin/env node
// 目的: recheck.mjs のテスト。前の指摘ごとの状態、選んだ線、回の番号を、偽の計測で確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../recheck.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { readList } from '../alignment-list.mjs';
import { fixedMeasure } from '../make-sample.mjs';
import { fixedLists, recheck, recheckAll, savedLines } from '../recheck.mjs';
import { writeOutputs } from '../write-outputs.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { runScript, runWritten, sampleRoot, write } from './fixture.mjs';

const states = ({ 一覧 }) => Object.fromEntries(readList(一覧).results.map((r) => [r.properties.number, r.properties.状態]));
async function first(t) {
  const got = await sampleRoot(t);
  writeOutputs(got.tmp, false);
  return { ...got, file: path.join(got.project, 'e2e/reports/orders.整列の指摘の一覧.json') };
}
test('前の指摘のすべてに状態を付け、新しく出たずれを、続きの番号で追加する', { skip: AJV_SKIP }, async (t) => {
  const { tmp, file, measured } = await first(t);
  const out = await recheck({ file, tmp, open: fixedMeasure(measured) });
  assert.deepEqual(states(out), { 1: 'なくなった', 2: '変わらない', 3: 'なくなった', 4: '変わった', 5: 'なくなった', 6: '新しく出た' });
  assert.equal(path.basename(path.dirname(out.一覧)), '1');
  const again = await recheck({ file: out.一覧, tmp, open: fixedMeasure(measured) });
  assert.equal(path.dirname(path.dirname(again.一覧)), path.dirname(path.dirname(out.一覧)));
  assert.equal(path.basename(path.dirname(again.一覧)), '2');
  assert.deepEqual(states(again), { 2: '変わらない', 4: '変わらない', 6: '変わらない' });
});
test('前の線を、測り直しに渡す。選んだ案は、幅ごとの線になる', { skip: AJV_SKIP }, async (t) => {
  const { tmp, file, measured } = await first(t);
  let given;
  const open = async (x) => { given = x.job.前の線; return fixedMeasure(measured)(); };
  const out = await recheck({ file, tmp, lines: [{ 番号: 5, 案: 2 }], open });
  assert.deepEqual(given.filter((l) => l.根拠 === 'ユーザーが選んだ線').map((l) => [l.幅, l.値]), [[1440, 16], [390, 16]]);
  const list = readList(out.一覧);
  assert.equal(savedLines(list.props, list.results).filter((l) => l.根拠 === 'ユーザーが選んだ線').length, 2);
  await assert.rejects(recheck({ file, tmp, lines: [{ 番号: 5, 案: 9 }], open }), /前の一覧にない/);
});
test('容器がなくなった指摘は、「なくなった」でなく、測れなかったと書いて残す', { skip: AJV_SKIP }, async (t) => {
  const { tmp, file, measured } = await first(t);
  const open = async () => { const r = await fixedMeasure(measured)(); for (const s of r.測った状態) { s.候補 = []; s.容器の一覧 = []; } return r; };
  const { results } = readList((await recheck({ file, tmp, open })).一覧);
  assert.ok(results.length > 0 && results.every((r) => r.properties.状態 === '変わらない' && r.properties.測れなかった === true));
});
test('判定者が「いいえ」とした候補と参考は、新しく出たに数えない', { skip: AJV_SKIP }, async (t) => {
  const { tmp, file, measured } = await first(t);
  const same = async () => ({ ...(await fixedMeasure(measured)()), 測った状態: measured.画面[0].測った状態 });
  assert.deepEqual([...new Set(Object.values(states(await recheck({ file, tmp, open: same }))))], ['変わらない']);
});
test('直しの結果から、直したファイルがある一覧だけを、選んだ線と一緒に選ぶ', { skip: AJV_SKIP }, async (t) => {
  const { tmp } = await sampleRoot(t);
  write(path.join(tmp, '直しの依頼.json'), { 依頼: [{ 番号: 1, 一覧: '/a.json', 文: 'a' }, { 番号: 2, 一覧: '/b.json', 文: 'b' }] });
  assert.throws(() => fixedLists(tmp), /直しの結果-1.json を JSON として読めない/);
  write(path.join(tmp, '直しの結果-1.json'), { 直したファイルがある: false, 選んだ線: [] });
  write(path.join(tmp, '直しの結果-2.json'), { 直したファイルがある: true, 選んだ線: [{ 番号: 5, 案: 2 }, { 番号: 7, 案: 1 }] });
  assert.deepEqual(fixedLists(tmp), [{ file: '/b.json', lines: [{ 番号: 5, 案: 2 }, { 番号: 7, 案: 1 }] }]);
  write(path.join(tmp, '直しの結果-2.json'), { 直したファイルがある: false, 選んだ線: [] });
  assert.equal(runScript('recheck.mjs', '--tmp', tmp, '--fixed', 'yes').code, 6);
});
test('流し直したときに、記録にある一覧を、もう 1 回調べ直さない', { skip: AJV_SKIP }, async (t) => {
  const { tmp, file, measured } = await first(t);
  const args = { tmp, targets: [{ file, lines: [] }], open: fixedMeasure(measured) };
  const one = await recheckAll(args);
  assert.deepEqual(await recheckAll(args), one);
  assert.equal(runWritten(tmp, '調べ直しの記録').code, 0);
  fs.appendFileSync(one[0].レポート, 'x');
  assert.equal(runWritten(tmp, '調べ直しの記録').code, 1);
});
