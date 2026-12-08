#!/usr/bin/env node
// make-values.js のテスト。型ごとの決まった値、観点ごとに 1 行の決まった並び、必須の項目の値がない行の空の文字列、処理が止まる値の組、0 件、1 件、1,000 件の組、入れた値の一覧、同じ入力で同じ出力、形の誤りと引数の誤りでの失敗を確かめる。
// 使い方: node make-values.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { TYPES, make, check } = require('../make-values.js');

const SCRIPT = path.join(__dirname, '..', 'make-values.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'make-values-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const AT = String.fromCharCode(64);
const input = () => ({
  items: [{ name: 'name', type: '氏名', required: true }, { name: 'mail', type: 'メール', required: true }, { name: 'note', type: '文字', required: false }, { name: 'day', type: '日付', required: true }, { name: 'price', type: '数', required: false }],
  normal: { name: '架空 太郎', mail: 'taro' + AT + 'example.com', note: '見本', day: '2024-04-01', price: 1200 },
});

try {
  const out = make(input());
  t('型は、氏名、文字、住所、日付、数、メール、そのほかの 7 つ', () => assert.deepStrictEqual(TYPES, ['氏名', '文字', '住所', '日付', '数', 'メール', 'そのほか']));
  t('点検用のデータは、観点ごとに 1 行を、長い文字から大きな数までの決まった並びで持つ', () => {
    assert.deepStrictEqual(out.rows.worst, ['長い文字', '短い文字', '特殊な文字', '日付と金額', '折り返す位置', '値がない', '大きな数']);
    assert.strictEqual(out.sets.worst.length, 7);
  });
  t('1 行は、その観点に当たる項目だけを型ごとの値にし、ほかの項目をふだんの 1 行の値のまま持つ', () => {
    const long = out.sets.worst[0];
    assert.strictEqual(long.name, '勘解由小路　左近衛門之丞輔');
    assert.strictEqual(long.day, '2024-04-01');
    assert.strictEqual(long.price, 1200);
    assert.strictEqual(out.sets.worst[3].day, '令和元年12月31日');
    assert.strictEqual(out.sets.worst[6].price, 99999999999999);
    assert.strictEqual(out.sets.worst[6].name, '架空 太郎');
  });
  t('メールアドレスの値は、実行のときに組み立て、example.com のドメインを持つ', () => { assert.ok(out.sets.worst[0].mail.endsWith(AT + 'mail.east.tokyo.example.com')); assert.strictEqual(out.sets.worst[1].mail, 'a' + AT + 'example.com'); });
  t('値がないの行は、必須の項目に空の文字列、必須でない項目に値なしを入れる', () => {
    const none = out.sets.worst[5];
    assert.deepStrictEqual([none.name, none.mail, none.day, none.note, none.price], ['', '', '', null, null]);
  });
  t('特殊な文字の値は、異体字、絵文字、半角カナ、全角の英数字を持つ', () => {
    const s = out.sets.worst[2];
    assert.ok(s.name.includes('\u{20BB7}') && s.name.includes('\u{1F98A}') && s.name.includes('ﾊﾅｺ'));
    assert.ok(s.note.includes('ＡＢＣ１２３') && s.note.includes('ｶﾌﾞｼｷｶﾞｲｼｬ') && s.note.includes('\u200D'));
  });
  t('処理が止まる値の組は、項目ごとに、その項目だけを値なしにした 1 行を持つ', () => {
    assert.deepStrictEqual(out.rows.stop, ['name', 'mail', 'note', 'day', 'price']);
    out.sets.stop.forEach((row, i) => Object.keys(row).forEach(k => assert.strictEqual(row[k] === null, k === out.rows.stop[i])));
  });
  t('0 件、1 件、1,000 件の組は、0 行、ふだんの 1 行、ふだんの 1 行の 1,000 回の並びを持つ', () => {
    assert.strictEqual(out.sets.empty.length, 0);
    assert.deepStrictEqual(out.sets.one, [input().normal]);
    assert.strictEqual(out.sets.many.length, 1000);
    assert.ok(out.sets.many.every(r => r.name === '架空 太郎'));
  });
  t('入れた値の一覧は、値ごとに観点、項目、見せる語、探す文字、状態を持ち、空の値を語で書く', () => {
    const none = out.values.filter(v => v.viewpoint === '値がない');
    assert.deepStrictEqual(none.map(v => v.label), ['空の文字列', '空の文字列', '値なし', '空の文字列', '値なし']);
    assert.ok(none.every(v => v.search.length === 0 && v.state === 'worst'));
    assert.deepStrictEqual(out.values.find(v => v.viewpoint === '大きな数').search, ['99999999999999', '99,999,999,999,999']);
    assert.deepStrictEqual(out.values.filter(v => v.item === 'すべての行').map(v => [v.label, v.state]), [['0 件', 'empty'], ['1 件', 'one'], ['1,000 件', 'many']]);
  });
  t('当たる項目がない観点の行は作らない', () => { const o = make({ items: [{ name: 'day', type: '日付', required: true }], normal: { day: '2024-04-01' } }); assert.deepStrictEqual(o.rows.worst, ['日付と金額', '値がない']); });
  t('同じ入力からは、いつも同じ出力を作る', () => assert.strictEqual(JSON.stringify(make(input())), JSON.stringify(make(input()))));
  t('型が 7 つのどれでもない項目と、必須かが真偽でない項目と、ふだんの 1 行にない項目は、形の誤りとする', () => {
    assert.throws(() => check(Object.assign(input(), { items: [{ name: 'name', type: '名前', required: true }] })), /type/);
    assert.throws(() => check(Object.assign(input(), { items: [{ name: 'name', type: '氏名', required: 'yes' }] })), /required/);
    assert.throws(() => check(Object.assign(input(), { items: [{ name: 'ない', type: '氏名', required: true }] })), /normal の項目でない/);
  });
  fs.writeFileSync(path.join(tmp, 'in.json'), JSON.stringify(input()));
  t('コマンドは、点検用の値の JSON を書き、行と値の数を標準出力に出す', () => {
    const r = spawnSync(process.execPath, [SCRIPT, path.join(tmp, 'in.json'), path.join(tmp, 'out.json')], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
    assert.match(r.stdout, /^書いた: .*out\.json\(点検用の行 7 行、入れた値 \d+ 件\)\n$/);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'out.json'), 'utf8')).rows, out.rows);
  });
  t('引数の数の誤りは「使い方:」、読めない JSON は「失敗:」で、終了コード 2 で止まる', () => {
    const a = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
    assert.strictEqual(a.status, 2); assert.match(a.stderr, /^使い方:/);
    const b = spawnSync(process.execPath, [SCRIPT, path.join(tmp, 'ない.json'), path.join(tmp, 'x.json')], { encoding: 'utf8' });
    assert.strictEqual(b.status, 2); assert.match(b.stderr, /^失敗:/);
  });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
