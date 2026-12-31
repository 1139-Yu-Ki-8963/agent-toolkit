#!/usr/bin/env node
// 目的: 決まり/e2eを動かす.json の行 select-misalignments が、返事のとおりに直す指摘と直さない指摘を分け、選べない番号、古い版、動いた行、前に直さないと決めたずれを決まりのとおりに扱うことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のフォルダの 決まり/e2eを動かす.json の行 select-misalignments と、同じフォルダの sample-project.mjs、ajv-skip.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { project } from './sample-project.mjs';
import crypto from 'node:crypto';
const skip = AJV_SKIP;
const using = (options, body) => { const p = project(options); try { body(p); } finally { p.close(); } };
const kept = (p, n) => p.put(p.skipFile, { 記録: [{ 番号: 'A001', 識別: 'a'.repeat(64), 画面のパス: '/orders', 指紋: p.prints[n - 1], 呼び名: 'x', 理由: '次の改修でなくす', 決めた日: '2026-12-26' }] });

test('番号の文から、直す指摘と、理由の付いた直さない指摘を分ける', { skip }, () => using({ reply: '1、3 を直して。4 は直さない(次の改修でなくすため)' }, (p) => {
  const r = p.select();
  assert.equal(r.status, 0, r.stderr);
  const s = p.json('選んだ指摘');
  assert.deepEqual([s.fix, s.skip.map((x) => [x.number, x.reason]), s.screen, s.design], [[1, 3], [[4, '次の改修でなくすため']], '/orders', null]);
  assert.equal(s.skip[0].fingerprint, p.prints[3]);
  assert.equal(p.json('選んだ指摘の中身')[1].places[0].line, 8);
}));
test('線を決める件は、案の番号から線を決める', { skip }, () => using({ reply: '5 は案 2' }, (p) => {
  assert.equal(p.select().status, 0);
  const [x] = p.json('選んだ指摘の中身');
  assert.equal(x.line.plan, 2);
  assert.match(x.expected, /案 2 の線\(幅 1440px は左端 16px/);
}));
test('一覧にない番号は、終了コード 1 で、番号を出して止まる', { skip }, () => using({ reply: '9 を直して' }, (p) => {
  const r = p.select();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /一覧にない番号: 9/);
}));
test('一覧の版が違う文は、選び直しを頼んで止まり、同じ版なら通る', { skip }, () => using({ reply: '1 を直して' }, (p) => {
  const now = crypto.createHash('sha256').update(fs.readFileSync(p.listPath)).digest('hex').slice(0, 12);
  p.put(`${p.tmp}/返事.txt`, '1 を直して\n一覧の版: 000000000000');
  assert.equal(p.select().status, 1);
  p.put(`${p.tmp}/返事.txt`, `1 を直して\n一覧の版: ${now}`);
  assert.equal(p.select().status, 0);
}));
test('行が動いていても、同じ文の行を見つける。文がないときは人が決める件にする', { skip }, () => using({ reply: '1、3 を直して' }, (p) => {
  fs.writeFileSync(p.css, `/* 追加 */\n${fs.readFileSync(p.css, 'utf8').replace('padding: 4px 44px;', 'padding: 4px 40px;')}`);
  assert.equal(p.select().status, 0);
  assert.equal(p.json('選んだ指摘の中身')[0].places[0].line, 9);
  assert.match(p.json('選んだ指摘').human[0].reason, /今のファイルにない/);
}));
test('「全部」には、前に直さないと決めたずれを入れない。番号を名指しすると直す', { skip }, () => {
  using({ reply: '全部直して。5 は案 2' }, (p) => { kept(p, 2); assert.equal(p.select().status, 0); assert.deepEqual([p.json('選んだ指摘').fix, p.json('選んだ指摘').left], [[1, 3, 4, 5], [2]]); });
  using({ reply: '2 を直して' }, (p) => { kept(p, 2); assert.equal(p.select().status, 0); assert.deepEqual(p.json('選んだ指摘').fix, [2]); });
});
test('調べ直しで「なくなった」番号は選べない', { skip }, () => using({ reply: '1 を直して', change: (l) => { l.runs[0].properties.回 = 1; for (const r of l.runs[0].results) r.properties.状態 = r.properties.number === 1 ? 'なくなった' : '変わらない'; return l; } }, (p) => {
  const r = p.select();
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /1 は直っている/);
}));
test('読めない一覧は、終了コード 2 で、次にすることを出して止まる', { skip }, () => using({ reply: '1 を直して' }, (p) => {
  const r = p.run('../../共通/scripts/shared/e2eを動かす.mjs', 'select-misalignments', `${p.listPath}.ない`, p.tmp);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /ユーザーが次にすること: /);
  assert.equal(fs.existsSync(`${p.tmp}/選んだ指摘.json`), false);
}));
test('プロジェクトのフォルダを渡すと、一覧が指すフォルダの代わりに使い、ないフォルダでは止まる', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '1 を直して', change: (l) => { l.runs[0].properties.プロジェクトの場所 = 'nai'; return l; } });
  try {
    assert.equal(p.select().status, 2);
    const r = p.select('--project', p.app);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).project, p.app);
    assert.equal(p.select('--project', `${p.app}/nai`).status, 2);
  } finally { p.close(); }
});
