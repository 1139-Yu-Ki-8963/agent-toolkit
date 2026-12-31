#!/usr/bin/env node
// 目的: make-values.js のテスト。14 行の決まった値と並び、型の値がない行のふだんの値、型「そのほか」のふだんの値、止まる項目の扱い、必須の項目の空の文字列、処理が止まる値の組、0 件、1 件、1,000 件の組、入れた値の一覧と画面の名前、同じ入力で同じ出力、項目と値の並びが入力の並びによらないこと、形の誤りと引数の誤りでの失敗を確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node make-values.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { TYPES, make, check, dataFile } = require('../make-values.js');

const SCRIPT = path.join(__dirname, '..', 'make-values.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'make-values-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
// メールアドレスの形の値を、ファイルに直に書かずに、実行のときに作るため。
const AT = String.fromCharCode(64);
const it = (name, type, required, stops, label) => ({ name, type, required, stops, label });
const input = () => ({
  items: [it('name', '氏名', true, true, '名前'), it('note', '文字', false, false, '役職'), it('addr', '住所', false, false, '住所'), it('day', '日付', true, false, '入会日'), it('price', '数', false, false, 'ポイント'), it('mail', 'メール', true, false, 'メール'), it('id', 'そのほか', true, false, '番号')],
  // 観点に当たらない項目が、この値のまま残るかを見るため。
  normal: { name: '架空 太郎', note: '見本', addr: '東京都', day: '2024-04-01', price: 1200, mail: 'taro' + AT + 'example.com', id: 'M-001' },
});

try {
  const out = make(input());
  const row = n => out.sets.worst[n - 1];
  t('型は、氏名、文字、住所、日付、数、メール、そのほかの 7 つ', () => assert.deepStrictEqual(TYPES, ['氏名', '文字', '住所', '日付', '数', 'メール', 'そのほか']));
  t('点検用の行は、決まった 14 行を、この並びで持ち、1 行は 1 つの観点に当たる', () => assert.deepStrictEqual(out.rows.worst, ['長い文字', '長い文字', '短い文字', '特殊な文字', '特殊な文字', '特殊な文字', '特殊な文字', '日付と金額', '日付と金額', '折り返す位置', '折り返す位置', '値がない', '大きな数', '大きな数']));
  t('長い文字の行は、氏名、文字、住所、メールの決まった値を持つ', () => {
    assert.deepStrictEqual([row(1).name, row(1).note, row(1).addr], ['小笠原　左近衛門之丞', '一般社団法人全国中小企業情報化推進協議会東日本地域本部', '北海道虻田郡ニセコ町字ニセコ四百八十五番地二十三　ニセコヒルズレジデンス弐番館一二〇三号室']);
    assert.strictEqual(row(1).mail, 'sakonnoemon.nojou.ogasawara.yamada.tarou.hanako' + AT + 'mail.sales.east.example.com');
    // 長い文字の 2 行目の値が入ることを見るため。
    assert.strictEqual(row(2).note, 'インターナショナルビジネスコミュニケーションコーディネーター');
  });
  t('短い文字、特殊な文字、日付と金額、折り返す位置、大きな数の行は、表の値を 1 行に 1 組ずつ持つ', () => {
    // 短い文字の値が入ることを見るため。
    assert.deepStrictEqual([row(3).name, row(3).note], ['乙', '乙']);
    // 特殊な文字の 1 行目の値が入ることを見るため。
    assert.deepStrictEqual([row(4).name, row(4).note], ['吉田　花子', 'ＡＢＣ１２３４５']);
    // 特殊な文字の 2 行目の値が入ることを見るため。
    assert.deepStrictEqual([row(5).name, row(5).note], ['髙橋　一郎', 'ｶﾌﾞｼｷｶﾞｲｼｬﾔﾏﾀﾞｼｮｳｼﾞ']);
    // 特殊な文字の 3 行目の値が入ることを見るため。
    assert.deepStrictEqual([row(6).name, row(6).note], ['\u{1F98A}きつね', '\u{1F469}\u{1F3FD}\u200D\u{1F4BB}']);
    // 特殊な文字の 4 行目の値が入ることを見るため。
    assert.strictEqual(row(7).name, '山田　　太郎');
    // 日付と金額の 2 行の値が入ることを見るため。
    assert.deepStrictEqual([row(8).day, row(8).price, row(9).day, row(9).price], ['令和6年4月1日', '¥12,345,678,900', 'R6.4.1', '1億2,345万円']);
    // 折り返す位置の 2 行の値が入ることを見るため。
    assert.deepStrictEqual([row(10).note, row(11).note], ['「お客さまの声」窓口担当', 'サポートセンター']);
    // 大きな数の 2 行の値が入ることを見るため。
    assert.deepStrictEqual([row(13).price, row(14).price], [99999999999, -42500]);
  });
  t('型の値がない項目と、型「そのほか」の項目は、どの行でもふだんの 1 行の値を持つ', () => {
    // 観点に当たらない項目が変わらないことを見るため。
    assert.deepStrictEqual([row(2).name, row(2).day, row(3).addr, row(10).price], ['架空 太郎', '2024-04-01', '東京都', 1200]);
    assert.ok(out.sets.worst.every(r => r.id === 'M-001'));
    assert.ok(!out.values.some(v => v.item === '番号'));
  });
  // 値がないの行で、止まる項目と必須かによる値の分け方を見るため。
  t('値がないの行は、必須の項目に空の文字列、必須でない項目に表の値を入れ、止まる項目にはふだんの値を入れる', () => assert.deepStrictEqual([row(12).name, row(12).note, row(12).addr, row(12).day, row(12).price, row(12).mail], ['架空 太郎', '', '', '2024-04-01', null, '']));
  t('止まる項目を値なしにした行は、処理が止まる値の組だけに置き、止まる項目がないときは空にする', () => {
    assert.deepStrictEqual(out.sets.stop, [Object.assign({}, input().normal, { name: null })]);
    assert.deepStrictEqual(out.rows.stop, ['名前']);
    assert.ok(out.sets.worst.every(r => r.name !== null));
    const i = input(); i.items[0].stops = false;
    const o = make(i);
    // 値がないの行(worst の 12 行目)で、止まる項目でない必須の項目に空の文字列を入れることを見るため。
    assert.deepStrictEqual([o.sets.stop, o.sets.worst[11].name], [[], '']);
  });
  t('処理が止まる値の値は、値なしにした項目の名前で書く', () => assert.deepStrictEqual(out.values.filter(v => v.state === 'stop').map(v => v.label), ['名前を値なしにした行']));
  t('点検用の値は、ふだんの 1 行と、ふだんの 1 行を 3 回並べたふだんのデータの組を持つ', () => { assert.deepStrictEqual(out.normal, input().normal); assert.deepStrictEqual(out.sets.sample, [input().normal, input().normal, input().normal]); });
  t('0 件、1 件、1,000 件の組は、0 行、ふだんの 1 行、点検用の行を順にくり返した 1,000 行を持つ', () => {
    assert.strictEqual(out.sets.empty.length, 0);
    assert.deepStrictEqual(out.sets.one, [input().normal]);
    assert.strictEqual(out.sets.many.length, 1000);
    // 点検用の 14 行を順にくり返すことを、先頭、15 行目、最後の行(1000 % 14 行目)で見るため。
    assert.deepStrictEqual([out.sets.many[0], out.sets.many[14], out.sets.many[999]], [row(1), row(1), row(1000 % 14)]);
  });
  t('入れた値は、画面の名前、見せる語、探す文字、状態、行の番号を持つ', () => {
    const v = out.values.find(x => x.viewpoint === '大きな数');
    // 入れた値が、レポートに要る項目をすべて持つことを見るため。
    assert.deepStrictEqual(v, { viewpoint: '大きな数', item: 'ポイント', label: '99999999999', search: ['99999999999', '99,999,999,999'], state: 'worst', row: 12 });
    assert.deepStrictEqual(out.values.filter(x => x.viewpoint === '値がない').map(x => x.label), ['値なし', '空の文字列', '空の文字列', '空の文字列']);
  });
  t('当たる項目が 1 つもない行は作らない', () => { const o = make({ items: [it('day', '日付', false, false, '日付')], normal: { day: '2024-04-01' } }); assert.deepStrictEqual(o.rows.worst, ['日付と金額', '日付と金額', '値がない']); });
  t('同じ入力からは、いつも同じ出力を作る', () => assert.strictEqual(JSON.stringify(make(input())), JSON.stringify(make(input()))));
  t('items と normal のキーの並びを入れ替えた入力から、1 字も違わない values.json を作る', () => {
    // ふだんの 1 行のキーの順と記入の順が、DB や API の返す順で変わった場合を作るため。
    const a = input(), b = input();
    b.items.reverse();
    b.normal = Object.fromEntries(Object.entries(b.normal).reverse());
    assert.strictEqual(JSON.stringify(make(b)), JSON.stringify(make(a)));
    // 入れた値の一覧が、観点の順、同じ観点の中は行の番号の順、同じ行の中は値の字の順に並ぶことを見るため。
    const o = make(a), at = v => [...new Set(o.values.map(x => x.viewpoint))].indexOf(v.viewpoint);
    for (let i = 1; i < o.values.length; i++) { const p = o.values[i - 1], q = o.values[i]; assert.ok(at(p) < at(q) || (at(p) === at(q) && ((p.row ?? -1) < (q.row ?? -1) || ((p.row ?? -1) === (q.row ?? -1) && !(q.label < p.label)))), JSON.stringify([p, q])); }
  });
  t('型、必須か、止まる項目か、画面の名前の形の誤りと、ふだんの 1 行にない項目は、形の誤りとする', () => {
    assert.throws(() => check({ items: [it('name', '名前', true, false, 'a')], normal: { name: 'x' } }), /type/);
    assert.throws(() => check({ items: [it('name', '氏名', true, 'no', 'a')], normal: { name: 'x' } }), /stops/);
    assert.throws(() => check({ items: [it('name', '氏名', true, false, '')], normal: { name: 'x' } }), /label/);
    assert.throws(() => check({ items: [it('ない', '氏名', true, false, 'a')], normal: { name: 'x' } }), /normal の項目でない/);
  });
  t('項目の型の一覧に scope があれば、形の誤りとする(項目にも、一覧の頭にも)', () => {
    const a = input(); a.scope = '#list'; assert.throws(() => check(a), /scope/);
    const b = input(); b.items[0].scope = '#list'; assert.throws(() => check(b), /scope/);
  });
  t('画面の名前に、英字の項目の名前の括弧と列の番号を書くと形の誤りとし、日本語の見出しの括弧は通す', () => {
    const run = l => () => check({ items: [it('name', '氏名', true, false, l)], normal: { name: 'x' } });
    assert.throws(run('氏名(fullName)'), /英字/);
    assert.throws(run('氏名（full_name）'), /英字/);
    assert.throws(run('3 列目'), /列の番号/);
    assert.throws(run('第2列'), /列の番号/);
    run('金額(税込)')(); run('入会日(登録日)')(); run('名前')();
  });
  t('点検用のデータのファイルは、sets を値を変えずに、--window、--module、--json の形で書く', () => {
    const o = make(input()), sets = JSON.stringify(o.sets);
    assert.strictEqual(dataFile(o, '--window', 'MEMBERS_WORST_CASE'), 'window.MEMBERS_WORST_CASE = ' + sets + ';\n');
    assert.strictEqual(dataFile(o, '--module', 'membersWorstCase'), 'export const membersWorstCase = ' + sets + ';\n');
    assert.strictEqual(dataFile(o, '--json'), sets + '\n');
    assert.deepStrictEqual(JSON.parse(dataFile(o, '--json')), o.sets);
  });
  t('--window と --module は、変数の名前を要り、sets がない入力は誤りとする', () => {
    const o = make(input());
    assert.throws(() => dataFile(o, '--window'), /--name/);
    assert.throws(() => dataFile(o, '--module', '1abc'), /--name/);
    assert.throws(() => dataFile({}, '--json'), /sets/);
  });
  fs.writeFileSync(path.join(tmp, 'in.json'), JSON.stringify(input()));
  t('コマンドは、点検用の値の JSON を書き、行と値の数を標準出力に出す', () => {
    const r = spawnSync(process.execPath, [SCRIPT, path.join(tmp, 'in.json'), path.join(tmp, 'out.json')], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
    // 決まった形の報告を、書いた先のパスによらずに確かめるため。
    assert.match(r.stdout, /^書いた: .*out\.json\(点検用の行 14 行、処理が止まる値の行 1 行、入れた値 \d+ 件\)\n$/);
  });
  t('--data は、values.json から点検用のデータのファイルを書き、形か変数の名前の誤りは終了コード 2 で止まる', () => {
    const v = path.join(tmp, 'v.json'), run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8' });
    assert.strictEqual(run(path.join(tmp, 'in.json'), v).status, 0);
    const sets = JSON.stringify(JSON.parse(fs.readFileSync(v, 'utf8')).sets);
    const w = run('--data', v, path.join(tmp, 'w.js'), '--window', '--name', 'MEMBERS_WORST_CASE');
    // 決まった形の報告を、書いた先のパスによらずに確かめるため。
    assert.strictEqual(w.status, 0, w.stderr); assert.match(w.stdout, /^書いた: .*w\.js\(window の形\)\n$/);
    assert.strictEqual(fs.readFileSync(path.join(tmp, 'w.js'), 'utf8'), 'window.MEMBERS_WORST_CASE = ' + sets + ';\n');
    assert.strictEqual(run('--data', v, path.join(tmp, 'j.json'), '--json').status, 0);
    assert.strictEqual(fs.readFileSync(path.join(tmp, 'j.json'), 'utf8'), sets + '\n');
    assert.strictEqual(run('--data', '--module', v, path.join(tmp, 'm.js'), '--name', 'x').status, 0);
    assert.strictEqual(fs.readFileSync(path.join(tmp, 'm.js'), 'utf8'), 'export const x = ' + sets + ';\n');
    // 標準エラーの頭の語で、読めないことの誤りと見分けるため。
    const a = run('--data', v, path.join(tmp, 'n.js'), '--window'); assert.strictEqual(a.status, 2); assert.match(a.stderr, /^失敗:/);
    // 標準エラーの頭の語で、使い方の誤りと見分けるため。
    const b = run('--data', v, path.join(tmp, 'n.js')); assert.strictEqual(b.status, 2); assert.match(b.stderr, /^使い方:/);
  });
  t('ふだんの 1 行の値が null か値なしで、型が「そのほか」でも止まる項目でもない項目は、型ごとのふだんの値になり、sample、one、normal、点検用の行の基の値に入る', () => {
    const d = { items: [it('a', '文字', false, false, '説明'), it('b', '氏名', false, false, '氏名'), it('c', '住所', false, false, '住所'), it('d', '数', false, false, '数'), it('e', 'メール', false, false, 'メール'), it('f', '日付', false, false, '日付'), it('g', 'そのほか', false, false, 'コード'), it('h', '文字', false, true, '止まる'), it('i', '文字', false, false, '空'), it('j', '文字', false, false, '既に値あり')], normal: { a: null, b: null, c: null, d: null, e: null, f: null, g: null, h: null, i: '', j: '既存' } };
    const o = make(d);
    // ふだんの値を入れる範囲を見るため。
    assert.deepStrictEqual(o.normal, { a: '見本の説明', b: '山田　太郎', c: '東京都千代田区千代田1-1', d: 100, e: 'sample' + AT + 'example.com', f: '2026-04-01', g: null, h: null, i: '', j: '既存' });
    assert.deepStrictEqual(o.sets.sample, [o.normal, o.normal, o.normal]);
    assert.deepStrictEqual(o.sets.one, [o.normal]);
    // 型が決まらない項目に値を入れないため。
    assert.strictEqual(o.sets.worst[2].g, null);
    // 点検用の行の元が、ふだんの値を入れたふだんの 1 行かを見るため。
    assert.strictEqual(o.sets.worst[2].c, '東京都千代田区千代田1-1');
    assert.strictEqual(o.sets.stop[0].h, null);
    assert.strictEqual(o.sets.stop[0].a, '見本の説明');
    assert.strictEqual(d.normal.a, null);
  });
  t('値がない行は、ふだんの値を入れた項目でも、必須でない項目を null、必須の項目を空の文字列にする', () => {
    const o = make({ items: [it('a', '氏名', false, false, '氏名'), it('b', '氏名', true, false, '必須の氏名')], normal: { a: null, b: null } });
    const r = o.sets.worst[o.rows.worst.indexOf('値がない')];
    assert.deepStrictEqual([r.a, r.b], [null, '']);
  });
  t('値がない行は、必須で型が数か日付の項目に値を入れず、ふだんの値のままにし、入れた値の一覧に載せない。必須でない数と日付は null、必須の文字の型は空の文字列', () => {
    // 必須か型かで値の入れ方が分かれることを、1 度に調べるため。
    const o = make({ items: [it('n', '数', true, false, '表示順'), it('d', '日付', true, false, '開始日'), it('n2', '数', false, false, '任意の数'), it('d2', '日付', false, false, '任意の日付'), it('s', '文字', true, false, '必須の文字')], normal: { n: 3, d: '2024-04-01', n2: 5, d2: '2024-05-01', s: '説明' } });
    const r = o.sets.worst[o.rows.worst.indexOf('値がない')];
    assert.deepStrictEqual([r.n, r.d, r.n2, r.d2, r.s], [3, '2024-04-01', null, null, '']);
    assert.deepStrictEqual(o.values.filter(v => v.viewpoint === '値がない').map(v => v.item), ['任意の数', '任意の日付', '必須の文字']);
  });
  t('ふだんの値を入れる日付は、ふだんの 1 行のほかの日付の項目の書き方に合わせ、分からないときは ISO の形にする', () => {
    const mk = v => make({ items: [it('x', '日付', false, false, '日付 A'), it('y', '日付', false, false, '日付 B')], normal: { x: null, y: v } }).normal.x;
    assert.strictEqual(mk('2024/12/25'), '2026/04/01');
    assert.strictEqual(mk('2024年12月25日'), '2026年04月01日');
    assert.strictEqual(mk('2024.1.5'), '2026.4.1');
    assert.strictEqual(mk(null), '2026-04-01');
    assert.strictEqual(mk('令和6年'), '2026-04-01');
  });
  t('点検用の値の JSON の normal にも、入れたふだんの値を書く', () => {
    const p = path.join(tmp, 'n-in.json'), q = path.join(tmp, 'n-out.json');
    fs.writeFileSync(p, JSON.stringify({ items: [it('a', '文字', false, false, '説明')], normal: { a: null } }));
    assert.strictEqual(spawnSync(process.execPath, [SCRIPT, p, q], { encoding: 'utf8' }).status, 0);
    const j = JSON.parse(fs.readFileSync(q, 'utf8'));
    assert.deepStrictEqual([j.normal.a, j.sets.sample[0].a], ['見本の説明', '見本の説明']);
  });
  t('引数の数の誤りは「使い方:」、読めない JSON は「失敗:」で、終了コード 2 で止まる', () => {
    const a = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
    // 引数の数の誤りを、決まった形で知らせることを見るため。
    assert.strictEqual(a.status, 2); assert.match(a.stderr, /^使い方:/);
    const b = spawnSync(process.execPath, [SCRIPT, path.join(tmp, 'ない.json'), path.join(tmp, 'x.json')], { encoding: 'utf8' });
    // 読めない JSON を、決まった形で知らせることを見るため。
    assert.strictEqual(b.status, 2); assert.match(b.stderr, /^失敗:/);
  });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
