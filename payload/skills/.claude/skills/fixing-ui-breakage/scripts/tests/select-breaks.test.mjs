#!/usr/bin/env node
// 目的: 決まり/e2eを動かす.json の行 select-breaks が、返事の番号、候補、直さない理由を読み、直す指摘、直さない指摘、人が決める件に分けるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 決まり/e2eを動かす.json の行 select-breaks、sample-project.mjs、.tools/node_modules の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import replies from '../../../共通/scripts/parse-reply.js';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { project } from './sample-project.mjs';
const parseReply = (s, fixCount) => replies.parseBreakReply(s, fixCount, '');

test('返事の文を、直す番号、選んだ候補、直さない番号と理由に分ける', () => {
  const read = (s) => { const r = parseReply(s, 9); return { fix: [...r.fix], skip: [...r.skip], chosen: r.chosen, all: r.all }; };
  assert.deepEqual(read('1、3 を直して。決めてほしいこと 1 は候補 2。4 は直さない(DESIGN.md の 8px に合わせるため)'), { fix: [10, 1, 3], skip: [[4, 'DESIGN.md の 8px に合わせるため']], chosen: { 10: '候補 2' }, all: false });
  assert.deepEqual(read('/work/2026/e2e/reports/一覧.崩れの指摘の一覧.json の崩れを直して。\n画面のパス: /members/12\n全部直して。2 は直さない'), { fix: [], skip: [[2, '']], chosen: {}, all: true });
  assert.deepEqual(read('決めてほしいこと 2 は勧める候補で'), { fix: [11], skip: [], chosen: { 11: '勧める候補' }, all: false });
});

test('「全部直して」は、候補を選んでいない指摘を人が決める件に分け、点検のあとに動いた行を今の行で渡す', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '全部直して' });
  try {
    const r = p.select('--screen', '/members');
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.deepEqual(out.fix, [1, 2]);
    assert.deepEqual(out.human.map((x) => [x.number, x.reason]), [[3, '見せ方の候補が選ばれていない']]);
    assert.equal(out.project, p.app);
    assert.equal(out.design, null);
    assert.deepEqual(p.json('選んだ指摘の中身').map((x) => [x.number, x.places[0].line, x.url]), [[1, 2, '/members'], [2, 3, '/members']]);
  } finally { p.close(); }
});

test('選ぶ画面が作った文は、一覧の版が今の一覧と合えば読み、合わなければ終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '' });
  try {
    const version = replies.breakListVersion(fs.readFileSync(p.listPath)).slice(0, 12);
    const text = (v) => `${p.listPath} の崩れを直して。\n一覧の版: ${v}\n1 を直して。`;
    p.put(path.join(p.tmp, '返事.txt'), text(version));
    const ok = p.select();
    assert.equal(ok.status, 0, ok.stderr);
    assert.deepEqual(JSON.parse(ok.stdout).fix, [1]);
    p.put(path.join(p.tmp, '返事.txt'), text('0'.repeat(12)));
    const old = p.select();
    assert.equal(old.status, 1);
    assert.match(old.stderr, /今の一覧の版/);
  } finally { p.close(); }
});

test('候補の番号は、選ぶ画面と同じ分け方の文を添えて渡し、調べ直しが欄「組み込み」を書き換えても一覧の版は変わらない', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '3 は候補 2' });
  try {
    const version = replies.breakListVersion(fs.readFileSync(p.listPath));
    const list = JSON.parse(fs.readFileSync(p.listPath, 'utf8'));
    const three = list.runs[0].results.find((r) => r.properties.number === 3);
    list.runs[0].properties.組み込み = [];
    p.put(p.listPath, list);
    assert.equal(replies.breakListVersion(fs.readFileSync(p.listPath)), version);
    p.put(path.join(p.tmp, '返事.txt'), `${p.listPath} の崩れを直して。\n一覧の版: ${version.slice(0, 12)}\n3 を直して。\n3 は候補 2。`);
    const r = p.select();
    assert.equal(r.status, 0, r.stderr);
    assert.equal(p.json('選んだ指摘の中身')[0].chosen, `候補 2: ${replies.splitCandidates(three.properties.候補)[1]}`);
  } finally { p.close(); }
});

test('調べ直しで新しく出た、直したあとの見た目の文も場所も持たない崩れを、直す崩れとして渡す', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '1 を直して' });
  try {
    const list = JSON.parse(fs.readFileSync(p.listPath, 'utf8'));
    const one = list.runs[0].results[0];
    one.locations = []; one.properties.after_look = '';
    p.put(p.listPath, list);
    assert.equal(p.select().status, 0);
    assert.deepEqual(p.json('選んだ指摘の中身').map((x) => [x.expected, x.places]), [['「会員の名前が切れる」の崩れがなくなる', []]]);
  } finally { p.close(); }
});
