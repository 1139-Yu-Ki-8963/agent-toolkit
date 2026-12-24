#!/usr/bin/env node
// 目的: parse-answer.mjs が、ユーザーのチャットの答えの文から、直す番号、案の番号、直さない番号と理由を読み取り、読めない文と一覧にない番号と、案の番号がない決めてもらう指摘と、理由のない直さない番号を、読めない答えとして返すことと、一覧の HTML が作る文の頭の行と理由の丸括弧を読むことと、読む部分が fixing-ui-against-design-md の select-findings.js と同じ中身であることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の parse-answer.mjs と、同じ親のフォルダの下の fixing-ui-against-design-md の select-findings.js(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseAnswer } from '../parse-answer.mjs';

const items = [
  { number: 1, weight: 'できれば直す', decision_needed: false, options: 0, recommended: null },
  { number: 2, weight: '直す', decision_needed: false, options: 0, recommended: null },
  { number: 3, weight: '直す', decision_needed: true, options: 2, recommended: 2 },
  { number: 9, weight: '直す', decision_needed: true, options: 3, recommended: null },
];

test('「全部直して」は、選べる指摘のすべてを、重さの重い順に直す。決めてもらう指摘は、勧める案で(勧める案がなければ案 1)', () => {
  const r = parseAnswer('全部直して。決めてもらう指摘は、勧める案で', items);
  assert.deepEqual(r.fix, [{ number: 2 }, { number: 3, plan: 2 }, { number: 9, plan: 1 }, { number: 1 }]);
  assert.equal(r.useRec, true);
});

test('「1、3 を直して。9 は案 2」と「4 は直さない(理由)」と全角の数字を読む', () => {
  const r = parseAnswer('１、２ を直して。9 は案 2。3 は直さない(あとで)', items);
  assert.deepEqual(r.fix, [{ number: 2 }, { number: 9, plan: 2 }, { number: 1 }]);
  assert.deepEqual(r.skip, [{ number: 3, reason: 'あとで' }]);
});

test('「決めてもらう指摘は、案 2 で」は、決めてもらう指摘のすべての案の番号にする', () => {
  const r = parseAnswer('3、9 を直して。決めてもらう指摘は、案 2 で', items);
  assert.deepEqual(r.fix.map((x) => x.plan), [2, 2]);
});

test('読めない文、一覧にない番号、案の番号のない決めてもらう指摘、案の数を超える案、理由のない直さない番号は、読めない答えにする', () => {
  assert.equal(parseAnswer('よろしく', items).ok, false);
  const none = parseAnswer('99 を直して', items);
  assert.deepEqual([none.ok, none.unknown], [false, [99]]);
  // 案の番号のない決めてもらう指摘が、理由に出ることを確かめるため
  assert.match(parseAnswer('全部直して', items).bad.join(), /3 は、決めてもらう指摘なので/);
  // 案の数を超える案が、理由に出ることを確かめるため
  assert.match(parseAnswer('9 は案 5', items).bad.join(), /9 は案 5/);
  // 理由のない直さない番号が、理由に出ることを確かめるため
  assert.match(parseAnswer('2 は直さない', items).bad.join(), /2 は直さない理由が要る/);
});

const VERSION = 'a1b2c3d4e5f6'.padEnd(64, '0');
const HEAD = '/Users/x/結果 (1)。2/3-ui の指摘を直して。\n一覧の版: a1b2c3d4e5f6\n';

test('一覧の HTML が作る文は、パスの中の数字と括弧と句点、版の数字を番号として読まない', () => {
  for (const head of [HEAD, HEAD.replaceAll('\n', '\r\n'), `\uFEFF${HEAD}`, HEAD.replace('/Users/x', 'C:\\x'), HEAD.replace('/Users/x', 'ui-check-results'), HEAD.replace('/Users/x', '"/Users/x'), `${HEAD}画面のパス: /orders/9 /a/3\n`]) {
    const r = parseAnswer(`${head}1、2 を直して。\n9 は案 2。\n3 は直さない(99 を直して。(勧める案で)全部 7 件)。\n`, items, VERSION);
    assert.deepEqual([r.ok, r.fix, r.skip, r.useRec], [true, [{ number: 2 }, { number: 9, plan: 2 }, { number: 1 }], [{ number: 3, reason: '99 を直して。(勧める案で)全部 7 件' }], false], JSON.stringify(r));
  }
});

test('値の形「7 は 80 で直して」を、頭の行のある文でも読む', () => {
  const r = parseAnswer(`${HEAD}7 は 80 で直して。`, [...items, { number: 7, weight: '直す', decision_needed: false, options: 0, recommended: null, needs_value: '値' }], VERSION);
  assert.deepEqual(r.fix, [{ number: 7, value: 80 }]);
});

test('「一覧の版: 」の行が今の一覧の版と合わない文は読まずに理由を返し、行がない文は版によらず読む', () => {
  for (const v of ['ffffffffffff', 'a1b2c3', '', 'A1B2C3D4E5F6', `a1b2c3d4e5f6\n一覧の版: ffffffffffff`]) {
    const r = parseAnswer(`一覧の版: ${v}\n1 を直して。`, items, VERSION);
    assert.equal(r.ok, false, v);
    assert.ok(r.stale.includes('今の一覧の版 a1b2c3d4e5f6 と合わない'));
  }
  assert.deepEqual(parseAnswer('1 を直して', items).fix, [{ number: 1 }]);
  assert.deepEqual(parseAnswer('1、2 の指摘を直して。', items, VERSION).fix, [{ number: 2 }, { number: 1 }]);
});

test('理由の丸括弧の対が崩れても、行の最後の「)」までを理由として読み、次の行の番号を理由に入れない', () => {
  for (const reason of ['顔文字 :) のまま', '(1 つだけ開く', '3) の項目 2', '全角（だけ']) {
    const r = parseAnswer(`2 は直さない(${reason})。\n1 を直して。`, items);
    assert.deepEqual([r.ok, r.fix, r.skip], [true, [{ number: 1 }], [{ number: 2, reason: reason.normalize('NFKC') }]], JSON.stringify(r));
  }
});

test('理由の終わりが 1 つに決まらない文は、番号を読み落とさずに、読めない答えにする', () => {
  for (const text of ['2 は直さない(あとで\n1 を直して。', '2 は直さない(あとで', '2 は直さない(a))。1 を直して。9 は直さない(b)。']) {
    const r = parseAnswer(text, items);
    assert.equal(r.ok, false, text);
    assert.ok(r.bad.join().includes('理由の丸括弧の対が合わない'), r.bad.join());
  }
  // 理由の途中で改行した文は、閉じるまでを 1 つの理由として読む
  assert.deepEqual(parseAnswer('2 は直さない(あとで\n見る)。1 を直して', items).skip, [{ number: 2, reason: 'あとで\n見る' }]);
});

const SKILL = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
const theirs = path.join(path.dirname(SKILL), 'fixing-ui-against-design-md', 'scripts', 'select-findings.js');
test('頭の行、版、丸括弧を読む部分は、fixing-ui-against-design-md の select-findings.js と 1 字も違わない', { skip: !fs.existsSync(theirs) && 'fixing-ui-against-design-md のフォルダがない' }, () => {
  const part = (f) => { const s = fs.readFileSync(f, 'utf8'); return s.slice(s.indexOf('// 貼られた文の頭の行('), s.indexOf('// 直さない理由(丸括弧の中)の')).trim(); };
  const mine = part(path.join(SKILL, 'scripts', 'parse-answer.mjs'));
  assert.ok(mine.length > 1000);
  assert.equal(mine, part(theirs));
});

test('シンボリックリンク越しに読み込んでも、同じ答えを返す', async (t) => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'parse-answer-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const link = path.join(dir, 'リンク');
  fs.symlinkSync(path.join(SKILL, 'scripts'), link, 'dir');
  const linked = await import(pathToFileURL(path.join(link, 'parse-answer.mjs')).href);
  assert.deepEqual(linked.parseAnswer('1 を直して', items), parseAnswer('1 を直して', items));
});

test('版の行がない文で、パスのあとに番号があるときは、番号を捨てずに、読めない答えにする', () => {
  const r = parseAnswer('/x/results の 1、2 の指摘を直して。9 は案 2。', items, VERSION);
  assert.equal(r.ok, false);
  assert.ok(r.bad.join().includes('パスの行と分けて'));
  assert.deepEqual(parseAnswer('/x/results-3 の指摘を直して。1 を直して。', items, VERSION).fix, [{ number: 1 }]);
});
