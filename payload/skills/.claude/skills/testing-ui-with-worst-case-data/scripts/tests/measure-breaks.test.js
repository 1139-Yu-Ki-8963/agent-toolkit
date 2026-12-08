#!/usr/bin/env node
// measure-breaks.js のテスト。ブラウザの中で測る 10 の崩れの種類と除く場合、3 つのまとめ方、要素の名前、点検する範囲、描けない文字を、実際の Chromium で確かめ、崩れの決め方(ページへのまとめ、値によらない崩れ、文字だけ 200% のまとめ、クラスだけ違う要素のまとめ、値の付け方、観点の問い、DB に入らない値、重さ、結論の文、同じ結果)を、合成した測った結果で確かめ、コマンドの終了コードを確かめる。
// 使い方: node measure-breaks.test.js [<ツールのフォルダ>](終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const M = require('../measure-breaks.js');
const { make } = require('../make-values.js');

const SCRIPT = path.join(__dirname, '..', 'measure-breaks.js');
const TOOLS = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '.tools'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'measure-breaks-test-'));
let failed = 0;
async function t(name, fn) { try { await fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const run = args => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: tmp, encoding: 'utf8' });
const AT = String.fromCharCode(64);
const doc = make({ items: [{ name: 'name', type: '氏名', required: true, stops: false, label: 'name' }, { name: 'note', type: '文字', required: false, stops: true, label: 'note' }, { name: 'price', type: '数', required: false, stops: false, label: 'price' }], normal: { name: '架空 太郎', note: '見本', price: 1200 } });
const empty = (condition, state) => ({ condition, state, errors: [], hits: [], crossing: [], texts: [], all: {}, missing: [], rowsFound: 1 });
function facts(patch) {
  const runs = [];
  for (const s of M.STATES) for (const c of M.CONDITIONS) runs.push(empty(c.id, s.id));
  for (const r of runs) if (r.condition === 'normal' && ['sample', 'empty'].includes(r.state)) r.texts = ['body > h1'];
  for (const [c, s, p] of patch) Object.assign(runs.find(r => r.condition === c && r.state === s), p);
  return { runs, rejected: [] };
}
const H = (kind, key, texts = [], o = {}) => Object.assign({ kind, key, locs: [[0]], texts, has: true, container: null, containerLoc: null }, o);
const cfg = { page: '見本/一覧.html', actualWidth: 800, maxWidth: 1280, height: 600 };
const LONG = '小笠原　左近衛門之丞';

(async () => {
  try {
    await t('6 つの条件は、ふだんの幅、幅 320px、最大の幅、ブラウザの拡大 200%、文字だけ 200%、暗い配色で、動きを止める', () => {
      const c = { actualWidth: 800, maxWidth: 1280, height: 600 };
      assert.deepStrictEqual(M.CONDITIONS.map(x => x.label), ['ふだんの幅', '狭い画面(幅 320px)', '広い画面', '文字の拡大 200%(ブラウザの拡大)', '文字の拡大 200%(文字だけを拡大)', '暗い配色']);
      assert.deepStrictEqual(['normal', 'narrow', 'wide', 'text', 'dark'].map(k => M.contextOptions(c, k).viewport.width), [800, 320, 1280, 800, 800]);
      const z = M.contextOptions(c, 'zoom');
      assert.deepStrictEqual([z.viewport.width, z.deviceScaleFactor], [400, 2]);
      assert.deepStrictEqual(M.CONDITIONS.map(x => M.contextOptions(c, x.id).colorScheme), ['light', 'light', 'light', 'light', 'light', 'dark']);
      assert.ok(M.CONDITIONS.every(x => M.contextOptions(c, x.id).reducedMotion === 'reduce'));
      assert.ok(M.conditionCss('normal').includes('animation:none') && M.conditionCss('normal').includes('[data-worst-case-switch]{display:none'));
    });
    await t('幅と高さを持たない測る設定でも、条件ごとの画面の大きさは 1280、320、1920、640×450 になる', () => { assert.deepStrictEqual(['normal', 'narrow', 'wide', 'zoom'].map(k => M.contextOptions({}, k).viewport), [{ width: 1280, height: 900 }, { width: 320, height: 900 }, { width: 1920, height: 900 }, { width: 640, height: 450 }]); });
    await t('6 つのデータの状態は、ふだんのデータ、点検用のデータ、0 件、1 件、1,000 件、処理が止まる値', () => assert.deepStrictEqual(M.STATES.map(s => s.label), ['ふだんのデータ', '点検用のデータ', '0 件', '1 件', '1,000 件', '処理が止まる値']));
    await t('崩れの種類ごとの重さは、決めた表のとおり', () => assert.deepStrictEqual(M.KINDS, [['処理が止まる', '使う人が困る'], ['画面の外に出る', '使う人が困る'], ['切れる', '使う人が困る'], ['誤った文字', '使う人が困る'], ['値がないときの文字', '決める'], ['重なる', '読みにくい'], ['枠の外に出る', '読みにくい'], ['つぶれる', '読みにくい'], ['行の先頭の記号', '気になる'], ['何も出ない', '気になる']]));
    await t('観点は 12 で、画面の条件を「値によらない崩れ」と出し、観点ごとの問いを持つ', () => {
      assert.deepStrictEqual(M.VIEWPOINTS.map(v => v.label), ['長い文字', '短い文字', '特殊な文字', '日付と金額', '折り返す位置', '値がない', '大きな数', '0 件', '1 件', '1,000 件', '処理が止まる値', '値によらない崩れ']);
      assert.strictEqual(M.VIEWPOINTS[0].question, '長い値で、列がつぶれたり枠を越えたりしないか');
      assert.deepStrictEqual(M.VIEWPOINTS[2].kinds, ['誤った文字']);
      assert.deepStrictEqual(M.VIEWPOINTS[3].kinds, ['画面の外に出る', '切れる', '重なる', '枠の外に出る', 'つぶれる', '誤った文字']);
    });

    await t('処理が止まる値の状態でページのエラーが出ると、「ページ」の処理が止まるにし、処理が止まる値の観点に付ける', () => {
      const d = M.decide(facts([['normal', 'stop', { errors: ['x is null'] }]]), doc, cfg);
      assert.strictEqual(d.fixes[0].kind, '処理が止まる'); assert.strictEqual(d.fixes[0].place, 'ページ'); assert.strictEqual(d.fixes[0].weight, '使う人が困る');
      assert.strictEqual(d.fixes[0].viewpoint, '処理が止まる値');
      assert.strictEqual(d.viewpoints.find(v => v.id === '処理が止まる値').result.kind, '直す');
    });
    await t('ふだんのデータでもページが横にはみ出す条件では、ふだんのデータでもまたぐ要素を「ページ」の 1 件にし、新しくまたいだ要素だけを要素ごとに数える', () => {
      const old = H('画面の外に出る', 'body > div.list > div.row'), neu = H('画面の外に出る', 'body > div.list > div.row > span.mail', [LONG]);
      const d = M.decide(facts([['narrow', 'sample', { crossing: ['body > div.list', 'body > div.list > div.row'], hits: [old] }], ['narrow', 'worst', { crossing: ['body > div.list', 'body > div.list > div.row', neu.key], hits: [old, neu] }], ['narrow', 'empty', { hits: [H('画面の外に出る', 'body > div.list')] }]]), doc, cfg);
      assert.deepStrictEqual(d.fixes.map(f => f.place + '/' + f.viewpoint), ['ページ/画面の条件', 'div.list > div.row > span.mail/長い文字']);
      assert.deepStrictEqual(d.fixes[0].photo.frames, [[]]);
    });
    await t('ふだんのデータでも同じ条件で出る崩れは、観点「画面の条件」に入れ、入れた値を付けない', () => {
      const h = H('重なる', 'body > div.a', [LONG]);
      const d = M.decide(facts([['normal', 'sample', { hits: [h] }], ['normal', 'worst', { hits: [h] }]]), doc, cfg);
      assert.strictEqual(d.fixes[0].viewpoint, '画面の条件'); assert.deepStrictEqual(d.fixes[0].values, []);
      assert.strictEqual(d.viewpoints.find(v => v.id === '画面の条件').label, '値によらない崩れ');
    });
    await t('文字だけ 200% のときだけ出る崩れは、いちばん内側の表やリストごとの 1 件にまとめ、その表やリストに枠を付け、表やリストの外のものは要素ごとに数える', () => {
      const o = { container: 'body > ul', containerLoc: [0] };
      const d = M.decide(facts([['text', 'worst', { hits: [H('つぶれる', 'body > ul > li > span.a', [], o), H('重なる', 'body > ul > li > span.b', [], o), H('切れる', 'body > div.c', [], { container: null })] }]]), doc, cfg);
      assert.deepStrictEqual(d.fixes.map(f => f.kind + '/' + f.place), ['切れる/body > div.c', '重なる/body > ul']);
      assert.deepStrictEqual(d.fixes[1].photo.frames, [[0]]);
    });
    await t('1 件の状態で表やリストが分からない要素も、ほかの状態で決まった表やリストにまとめる', () => { const k = 'body > ul > li > b'; const d = M.decide(facts([['text', 'worst', { hits: [H('重なる', k, [], { container: 'body > ul', containerLoc: [0] })] }], ['text', 'one', { hits: [H('枠の外に出る', k)] }]]), doc, cfg); assert.deepStrictEqual(d.fixes.map(f => f.kind + '/' + f.place), ['重なる/body > ul']); });
    await t('条件によって外側の要素のクラスが変わるだけの同じ要素は 1 件にまとめ、同じ条件に並ぶ別の要素は分ける', () => {
      const d = M.decide(facts([['normal', 'worst', { hits: [H('重なる', 'body > div.wide > span.a', [LONG])] }], ['narrow', 'worst', { hits: [H('重なる', 'body > div.thin > span.a', [LONG])] }]]), doc, cfg);
      assert.strictEqual(d.fixes.length, 1); assert.deepStrictEqual(d.fixes[0].conditions, ['ふだんの幅', '狭い画面(幅 320px)']);
      const e = M.decide(facts([['normal', 'worst', { hits: [H('重なる', 'body > div.x > span.a'), H('重なる', 'body > div.y > span.a')] }]]), doc, cfg);
      assert.strictEqual(e.fixes.length, 2);
    });
    await t('値が 4 文字以上のときは前後が数字や英字でも一致とし、3 文字以下のときは語の途中の一致を数えない', () => { assert.ok(M.holds('012 架空商事', '架空商事') && M.holds('x1234y', '1234') && !M.holds('x123y', '123') && !M.holds('ありがとう', 'あ')); });
    await t('ふだんのデータでも同じ要素が崩れる条件の文字からは、値を付けない', () => {
      const h = H('切れる', 'body > p.a', [LONG]);
      const d = M.decide(facts([['text', 'sample', { hits: [H('切れる', 'body > p.a', ['架空 太郎'])] }], ['text', 'worst', { hits: [h] }], ['narrow', 'worst', { hits: [H('切れる', 'body > p.a', ['乙'])] }]]), doc, cfg);
      assert.ok(d.fixes[0].values.length > 0 && d.fixes[0].values.every(v => v.label === '乙'));
    });
    await t('同じ行に入れた値も、ふだんのデータでも同じ要素が崩れる条件の行からは付けない', () => {
      const row = (s) => H('誤った文字', 'body > p.b', [], { rows: [s] });
      const d = M.decide(facts([['text', 'sample', { hits: [row('架空 太郎')] }], ['text', 'worst', { hits: [row('乙 乙')] }], ['normal', 'worst', { hits: [row('髙橋　一郎 ｶﾌﾞｼｷｶﾞｲｼｬﾔﾏﾀﾞｼｮｳｼﾞ')] }]]), doc, cfg);
      const labels = d.fixes[0].values.map(v => v.label);
      assert.ok(labels.length > 0 && labels.every(l => l !== '乙'));
    });
    await t('DB に入れる点検のテストの雛形は、どの状態でも行を出す操作を呼び、行を入れる関数のつなぎを 1 回にし、行ごとに誤りを捕まえ、採番を入れる行の数の範囲で確かめてぶつかるときは振った ID まで進むと書き、画面の状態で待ち、引数のない evaluate に値なしを渡さない', () => {
      const md = fs.readFileSync(path.join(__dirname, '..', '..', 'references', 'DBに入れる点検のテストの雛形.md'), 'utf8');
      assert.strictEqual((md.match(/await narrow\(screen, browser, mark\)/g) || []).length, 2);
      for (const w of ['つなぎは 1 回だけ開き', '行ごとに誤りを捕まえ', '採番の次の値から、入れる行の数の範囲の ID', '画面の状態(読み込み中の表示が消える', '振った最大の ID まで進むことがある', 'VALUES.sets[state]']) assert.ok(md.includes(w), w);
      assert.strictEqual((md.match(/arg === undefined \? browser\.evaluate\(fn\) : browser\.evaluate\(fn, arg\)/g) || []).length, 2);
    });
    await t('手順書は、題を「極端なデータでの画面の崩れの確かめ」とし、DB に入れる道の列名を対象のファイルから、出どころをサーバーのコードと SQL から集め、見つからないスクリプトをパスの末尾で探し、画面の名前を見出しか <title> から取る', () => {
      const md = fs.readFileSync(path.join(__dirname, '..', '..', 'SKILL.md'), 'utf8');
      assert.match(md, /^# 極端なデータでの画面の崩れの確かめ$/m);
      for (const w of ['画面の列名を対象のファイルから集め', 'サーバーのコードと SQL から集める', '書かれたパスの末尾', 'いちばん上の見出し `<h1>` の文字。ないときは `<title>` の文字']) assert.ok(md.includes(w), w);
    });
    await t('1,000 件の状態で DB が受け付けなかった行は数えず、1,000 件の観点を対象外にしない', () => {
      const f = facts([]); f.rejected = M.rejectedFor(doc, 'many', 0, 'date'); const d = M.decide(f, doc, cfg);
      assert.strictEqual(d.viewpoints.find(v => v.id === '1,000 件').result.kind, '問題なし');
    });
    await t('DB に入れる道では、測る設定の画面の名前を下書きに使い、名前がないときは止まる', () => {
      assert.strictEqual(M.decide(facts([]), doc, { name: '会員の一覧.html' }).target, '会員の一覧.html');
      assert.throws(() => M.check({ tools: 't', outDir: 'o', values: 'v' }, true), /画面の名前 name/);
      M.check({ tools: 't', outDir: 'o', values: 'v', name: 'a.html' }, true);
    });
    await t('画面の中の関数に渡す引数は、値なしの項目を持たない', async () => {
      const deep = (x) => x === undefined || (x && typeof x === 'object' && Object.values(x).some(deep));
      const args = [];
      await M.measureWith({ actualWidth: 1280, maxWidth: 1920, height: 900 }, async (cond, state, fn) => fn({ evaluate: async (f, o) => { args.push(o); return { hits: [] }; } }, []), doc, ['normal']);
      assert.ok(args.length === 6 && args.every(a => !deep(a) && !('scope' in a)));
      assert.deepStrictEqual(M.clean({ a: 1, b: undefined, c: null }), { a: 1, c: null });
    });
    await t('入れた値は、その値の文字を持つ要素が崩れた最初の崩れに付け、語の途中の一致は数えない', () => {
      assert.ok(M.holds(LONG, LONG) && M.holds('あ / 入会', 'あ') && !M.holds('ありがとう', 'あ') && !M.holds('xabcx', 'abc') && M.holds('012 架空商事株式会社東日本支店', '架空商事株式会社東日本支店') && M.holds('A架空商事B', '架空商事') && M.holds('\uD83E', '\u{1F98A}田'));
      const d = M.decide(facts([['normal', 'worst', { hits: [H('切れる', 'body > p.a', [LONG]), H('重なる', 'body > p.b', [LONG])] }]]), doc, cfg);
      assert.deepStrictEqual(d.fixes.map(f => f.values.length), [1, 0]);
      assert.deepStrictEqual(d.fixes[0].values, [{ item: 'name', label: LONG }]);
    });
    await t('値の観点の問いに当たらない崩れに付いた値は、その観点では問題がなかった値にし、問いに当たる観点の崩れにする', () => {
      const sp = doc.values.find(v => v.viewpoint === '特殊な文字' && v.item === 'note').label;
      const d = M.decide(facts([['normal', 'worst', { hits: [H('切れる', 'body > p.note', [sp])] }]]), doc, cfg);
      assert.strictEqual(d.fixes[0].viewpoint, '長い文字');
      assert.strictEqual(d.viewpoints.find(v => v.id === '特殊な文字').result.kind, '問題なし');
      assert.strictEqual(d.viewpoints.find(v => v.id === '長い文字').result.kind, '直す');
    });
    await t('問いに当たる崩れがほかの観点に載ったときは「別の観点に記載 N」とし、答えに番号を書き、同じ観点に直すところと問題なしを並べない', () => {
      const sh = doc.values.find(v => v.viewpoint === '短い文字' && v.item === 'name').label;
      const d = M.decide(facts([['normal', 'worst', { hits: [H('重なる', 'body > p.n', [LONG + ' ' + sh])] }]]), doc, cfg);
      const v = d.viewpoints.find(x => x.id === '短い文字');
      assert.deepStrictEqual(v.result, { kind: '別の観点に記載', n: 1 }); assert.strictEqual(v.answer, 'この観点の値で起きた崩れは、直すところ 1 に載せています。');
      assert.ok(d.viewpoints.every(x => !(x.result.kind === '直す' && x.answer === M.VIEWPOINTS.find(p => p.id === x.id).ok)));
    });
    await t('DB に入らなかった値は、崩れにも問題なしにもせず、その観点に「DB に入らない値」として出す', () => {
      const f = facts([]);
      f.rejected = doc.rows.worst.map((v, i) => (v === '大きな数' ? M.rejectedFor(doc, 'worst', i, 'bigint の範囲の外') : [])).flat();
      const d = M.decide(f, doc, cfg);
      const v = d.viewpoints.find(x => x.id === '大きな数');
      assert.deepStrictEqual(v.result, { kind: '対象外', n: 2 }); assert.deepStrictEqual(v.rejected, [{ item: 'price', label: '99999999999', reason: 'DB に入らない値(bigint の範囲の外)' }, { item: 'price', label: '-42500', reason: 'DB に入らない値(bigint の範囲の外)' }]);
      assert.deepStrictEqual(M.rejectedFor(doc, 'stop', 0, 'NOT NULL'), [{ viewpoint: '処理が止まる値', item: 'note', reason: 'NOT NULL', state: 'stop', row: 0 }]);
    });
    await t('行を入れる前とあとで、表ごとの件数の違いを挙げる', () => { assert.deepStrictEqual(M.countDiff({ a: 3, b: 1 }, { a: 3, b: 1 }), []); assert.deepStrictEqual(M.countDiff({ a: 3 }, { a: 4 }), ['a 3 件から 4 件']); });
    await t('0 件の状態で、文字を出していた要素がなくなり、代わりの文字も出ないときだけ、何も出ないにする', () => {
      const s = { texts: ['body > h1', 'body > ul > li'], all: { 'body > h1': [0], 'body > ul': [1], 'body > ul > li': [1, 0] } };
      const d = M.decide(facts([['normal', 'sample', s], ['normal', 'empty', { texts: ['body > h1'], all: { 'body > h1': [0], 'body > ul': [1] } }]]), doc, cfg);
      assert.strictEqual(d.fixes[0].kind, '何も出ない'); assert.strictEqual(d.fixes[0].place, 'body > ul'); assert.strictEqual(d.fixes[0].weight, '気になる'); assert.deepStrictEqual(d.fixes[0].photo.frames, [[1]]);
      const e = M.decide(facts([['normal', 'sample', s], ['normal', 'empty', { texts: ['body > h1', 'body > p.none'], all: {} }]]), doc, cfg);
      assert.strictEqual(e.fixes.length, 0);
      const tb = { texts: ['body > h1\t会員(0 人)', 'body > table > tbody > tr > td:列1\t架空 太郎', 'body > table > tbody > tr > td:列2\t見本'], all: { 'body > table': [1] } };
      const g = M.decide(facts([['normal', 'sample', tb], ['normal', 'empty', { texts: ['body > h1\t会員(0 人)', 'body > table > tbody > tr > td:列1\t該当なし'], all: { 'body > table': [1] } }]]), doc, cfg);
      assert.strictEqual(g.fixes.length, 0, '同じ名前の要素に出た代わりの文字');
    });
    await t('点検用のデータが入らない状態(0 件、1 件、1,000 件、処理が止まる値)だけで出る崩れは、その状態の観点に載せる', () => {
      const d = M.decide(facts([['normal', 'empty', { hits: [H('切れる', 'body > div.a')] }], ['normal', 'many', { hits: [H('重なる', 'body > div.b')] }]]), doc, cfg);
      assert.deepStrictEqual(d.fixes.map(f => f.viewpoint), ['0 件', '1,000 件']);
      assert.deepStrictEqual(d.viewpoints.find(v => v.id === '長い文字').result.kind, '問題なし');
    });
    await t('0 件、1 件、1,000 件の値は、同じ条件の点検用のデータでも出る崩れに付けない', () => { const h = H('枠の外に出る', 'body > button.menu'); const d = M.decide(facts([['text', 'worst', { hits: [h] }], ['text', 'one', { hits: [h] }]]), doc, cfg); assert.deepStrictEqual(d.fixes[0].values, []); assert.strictEqual(d.viewpoints.find(v => v.id === '1 件').result.kind, '問題なし'); });
    await t('点検用のデータの状態でページのエラーが出るか、点検用の行の値の文字がふだんの幅の画面に 1 つも出ないときは、崩れを決めずに止まる', () => {
      assert.throws(() => M.decide(facts([['normal', 'worst', { errors: ['x is null'] }]]), doc, cfg), /^Error: 点検用のデータの画面が描かれない\(x is null\)/);
      assert.throws(() => M.decide(facts([['normal', 'worst', { rowsFound: 0 }]]), doc, cfg), /点検用のデータの画面が描かれない\(点検用の行の値の文字が/);
      assert.throws(() => M.decide(facts([['dark', 'worst', { errors: ['y'] }]]), doc, cfg), /描かれない\(y\)/, 'ふだんの幅でない条件のエラー');
      const nums = make({ items: [{ name: 'p', type: '数', required: true, stops: false, label: 'p' }], normal: { p: 1 } });
      assert.throws(() => M.decide(facts([]), Object.assign({}, nums, { values: nums.values.map(v => Object.assign({}, v, { search: [] })) }), cfg), /描かれない/, '文字を持つ値がないときは、文字が 1 つもない画面で止まる');
    });
    await t('DB に入れる道では、DB が入れた行の半分を超えて受け付けないときと、画面に出た行が半分より少ないときに止まる', () => {
      const f = facts([]); f.db = true; f.rejected = [0, 1, 2, 3, 4, 5, 6, 7].flatMap(i => M.rejectedFor(doc, 'worst', i, 'x'));
      assert.throws(() => M.decide(f, doc, cfg), /半分を超える 8 行/);
      const g = facts([['normal', 'worst', { rowsFound: 3 }]]); g.db = true;
      assert.throws(() => M.decide(g, doc, cfg), /半分より少ない\(3 行/);
      const h = facts([['normal', 'worst', { rowsFound: 7 }]]); h.db = true; M.decide(h, doc, cfg);
    });
    await t('丸い印が、同じ条件のふだんのデータより幅が 25% を超えて狭く、高さが 1 割の中で変わらないときは、つぶれるにする', () => {
      const sh = (w, h) => ({ 'body > ul > li > i.av': { w, h, loc: [0, 0, 0], left: 10, row: LONG } });
      const d = M.decide(facts([['normal', 'sample', { shapes: sh(32, 32) }], ['normal', 'worst', { shapes: sh(20, 32) }], ['narrow', 'sample', { shapes: sh(32, 32) }], ['narrow', 'worst', { shapes: sh(25, 31) }], ['wide', 'sample', { shapes: sh(32, 32) }], ['wide', 'worst', { shapes: sh(20, 20) }]]), doc, cfg);
      assert.deepStrictEqual(d.fixes.map(f => [f.kind, f.conditions.join('/'), f.photo.frames]), [['つぶれる', 'ふだんの幅', [[0, 0, 0]]]]);
      assert.deepStrictEqual(d.fixes[0].values, [{ item: 'name', label: LONG, sameRow: true }, { item: 'note', label: '一般社団法人全国中小企業情報化推進協議会東日本地域本部', sameRow: true }].slice(0, d.fixes[0].values.length));
    });
    await t('値の文字を持たない誤った文字の崩れには、同じ行の、文字の見え方を問う観点の値を付け、その観点を問題なしにしない', () => {
      const sp = doc.values.find(v => v.viewpoint === '特殊な文字' && v.item === 'name' && v.label.codePointAt(0) === 0x1F98A);
      const d = M.decide(facts([['normal', 'worst', { hits: [H('誤った文字', 'body > ul > li > i.av', ['\uFFFD'], { rows: [sp.label + ' ' + 'ＡＢＣ１２３４５'] })] }]]), doc, cfg);
      assert.strictEqual(d.fixes[0].viewpoint, '特殊な文字');
      assert.ok(d.fixes[0].values.every(v => v.sameRow) && d.fixes[0].values.some(v => v.label === sp.label));
      const e = M.decide(facts([['normal', 'worst', { hits: [H('誤った文字', 'body > ul > li > i.av', ['\uD83E'])] }]]), doc, cfg);
      assert.deepStrictEqual(e.fixes[0].values, [{ item: 'name', label: sp.label, sameRow: true }], '頭文字のように先頭だけが合う値も、同じ行に入れた値として出す');
      assert.strictEqual(d.viewpoints.find(v => v.id === '特殊な文字').result.kind, '直す');
    });
    await t('入れた値が付かない直すところで、同じ行に入れた値があるときは、同じ行に入れた値として出す', () => {
      const d = M.decide(facts([['normal', 'worst', { hits: [H('枠の外に出る', 'body > ul > li > button', ['…'], { rows: [LONG + ' 1200'] })] }]]), doc, cfg);
      assert.deepStrictEqual(d.fixes[0].values, [{ item: 'name', label: LONG, sameRow: true }]);
    });
    await t('短い文字の観点の問いに当たる崩れは、重なるとつぶれるだけ', () => assert.deepStrictEqual(M.VIEWPOINTS.find(v => v.id === '短い文字').kinds, ['重なる', 'つぶれる']));
    await t('ふだんのデータの写真は、点検用のデータで崩れた要素と同じ名前の要素の場所を切り出す', () => {
      const d = M.decide(facts([['normal', 'sample', { all: { 'body > p.a': [3] } }], ['normal', 'worst', { hits: [H('重なる', 'body > p.a', [LONG], { locs: [[5]] })] }]]), doc, cfg);
      assert.deepStrictEqual(d.fixes[0].photo.sampleFrames, [[3]]);
    });
    await t('幅を書かない測る設定は、ふだんの幅 1280、広い画面 1920、高さ 900 にする', () => { const c = { tools: 't', outDir: 'o', values: 'v', page: 'p', root: 'r' }; M.check(c, false); assert.deepStrictEqual([c.actualWidth, c.maxWidth, c.height], [1280, 1920, 900]); const e = { tools: 't', outDir: 'o', values: 'v', page: 'p', root: 'r', actualWidth: 1000 }; M.check(e, false); assert.strictEqual(e.actualWidth, 1000); });
    await t('--facts は、画面を開く設定ごとの facts-<名前>.json を 1 つにまとめる', () => {
      const dir = fs.mkdtempSync(path.join(tmp, 'm-'));
      fs.writeFileSync(path.join(dir, 'facts-web.json'), JSON.stringify({ runs: [{ condition: 'normal' }], rejected: [{ a: 1 }], db: true }));
      fs.writeFileSync(path.join(dir, 'facts-zoom.json'), JSON.stringify({ runs: [{ condition: 'zoom' }], rejected: [{ a: 1 }], db: true }));
      assert.deepStrictEqual(M.mergeFacts(dir), { runs: [{ condition: 'normal' }, { condition: 'zoom' }], rejected: [{ a: 1 }], db: true });
    });
    await t('measureWith は、渡した条件だけを測り、点検用の行ごとの値の文字を渡す', async () => {
      const seen = [];
      const runs = await M.measureWith(cfg, async (cond, state, fn) => fn({ evaluate: async (f, o) => { seen.push(o.probes.length); return { hits: [] }; } }, []), doc, ['zoom']);
      assert.deepStrictEqual([...new Set(runs.map(r => r.condition))], ['zoom']); assert.strictEqual(runs.length, 6); assert.ok(seen.every(n => n === doc.sets.worst.length - 1));
    });
    await t('崩れた要素が画面の外にある条件の記録より、画面の中に写る条件の記録で写真を撮る', () => { const d = M.decide(facts([['narrow', 'worst', { hits: [H('つぶれる', 'body > p', [], { locs: [] })] }], ['zoom', 'worst', { hits: [H('つぶれる', 'body > p', [], { locs: [[0, 1]] })] }]]), doc, cfg); assert.deepStrictEqual([d.fixes[0].photo.condition, d.fixes[0].photo.frames], ['zoom', [[0, 1]]]); });
    await t('写真の条件は、画面の中の要素の記録、画面の外の印を付けた要素の記録、枠のない記録の順に選ぶ', () => { const at = (cond, o) => ['' + cond, 'worst', { hits: [H('つぶれる', 'body > p', [], o)] }]; const pick = list => M.decide(facts(list), doc, cfg).fixes[0].photo.condition; assert.strictEqual(pick([at('narrow', { locs: [[0, 1]], off: true }), at('zoom', { locs: [[0, 2]] })]), 'zoom'); assert.strictEqual(pick([at('narrow', { locs: [[0, 1]], off: true }), at('zoom', { locs: [] })]), 'narrow'); });
    await t('ふだんのデータだけで出る崩れの写真は、同じ条件の点検用のデータで撮る', () => { const d = M.decide(facts([['narrow', 'sample', { hits: [H('重なる', 'body > p')] }]]), doc, cfg); assert.deepStrictEqual([d.fixes[0].photo.condition, d.fixes[0].photo.state], ['narrow', 'worst']); });
    await t('当たる項目がない観点は、対象外 0 にする', () => { const one = make({ items: [{ name: 'name', type: '氏名', required: true, stops: false, label: 'name' }], normal: { name: '架空 太郎' } }); const d = M.decide(facts([]), one, cfg); assert.deepStrictEqual(d.viewpoints.find(v => v.id === '日付と金額').result, { kind: '対象外', n: 0 }); });
    await t('点検する範囲に当たる要素がないときは、崩れを決めずに止まる', () => { const f = facts([]); f.runs[3].noScope = true; assert.throws(() => M.decide(f, doc, Object.assign({ scope: 'main.x' }, cfg)), /点検する範囲 main\.x に当たる要素がない/); });
    await t('隠れた所に文字も画像も入力の部品もない切れるは「気になる」、値がないときの文字は決めてほしいことにする', () => {
      const d = M.decide(facts([['normal', 'worst', { hits: [H('切れる', 'body > div.a', [], { has: false }), H('値がないときの文字', 'body > p.b', ['null'])] }]]), doc, cfg);
      assert.deepStrictEqual([d.fixes[0].weight, d.decisions[0].kind], ['気になる', '値がないときの文字']);
      assert.deepStrictEqual(d.viewpoints.find(v => v.id === '値がない').result, { kind: '決める', n: 1 });
    });
    await t('直すところを重さの順に並べて通し番号を付け、結論の文と 3 つの数と条件ごとの数を作る', () => {
      const d = M.decide(facts([['normal', 'worst', { hits: [H('行の先頭の記号', 'body > p.c', [LONG]), H('重なる', 'body > p.b'), H('切れる', 'body > p.a')] }], ['normal', 'sample', { hits: [H('重なる', 'body > p.b')] }]]), doc, cfg);
      assert.deepStrictEqual(d.fixes.map(f => [f.no, f.weight]), [[1, '使う人が困る'], [2, '読みにくい'], [3, '気になる']]);
      assert.strictEqual(d.conclusion, '直すところが 3 件見つかりました。入れた値で起きる崩れが 2 件、値によらず画面の作りで起きる崩れが 1 件です。決めてほしいことは 0 件です。');
      assert.deepStrictEqual(d.conditions.map(c => c.fixes), [3, 0, 0, 0, 0, 0]);
      assert.ok(d.fixes.every(f => ['title', 'expected', 'actual', 'frameLabel', 'fix', 'where'].every(k => f[k] === '')));
    });
    await t('赤い枠は、1 件につき 3 か所までにする', () => { const d = M.decide(facts([['normal', 'worst', { hits: [H('重なる', 'body > p', [], { locs: [[0], [1], [2], [3]] })] }]]), doc, cfg); assert.deepStrictEqual(d.fixes[0].photo.frames, [[0], [1], [2]]); });
    await t('描けない文字があるときは、崩れを決めずに、その文字を並べて止まる', () => assert.throws(() => M.decide(facts([['normal', 'worst', { missing: ['', ''] }]]), doc, cfg), e => e.message === '描けない文字:  '));
    await t('ふだんのデータでも、ふだんの幅の画面に文字が描かれないか、ページのエラーが出るときは、崩れを決めずに止まる', () => { assert.throws(() => M.decide(facts([['normal', 'sample', { texts: [] }]]), doc, cfg), /ふだんのデータでも/); assert.throws(() => M.decide(facts([['normal', 'sample', { errors: ['x'] }]]), doc, cfg), /\(x\)/); });
    await t('同じ測った結果からは、いつも同じ下書きを作る', () => { const f = facts([['narrow', 'worst', { hits: [H('切れる', 'body > p', [LONG]), H('重なる', 'body > q')] }]]); assert.strictEqual(JSON.stringify(M.decide(f, doc, cfg)), JSON.stringify(M.decide(JSON.parse(JSON.stringify(f)), doc, cfg))); });
    await t('--check はツールがないフォルダで終了コード 1、引数の誤りは終了コード 2 と「使い方:」', () => {
      assert.strictEqual(run(['--check', tmp, 'chromium']).status, 1);
      for (const a of [[], ['a', 'b'], ['--check', tmp, 'firefox']]) { const r = run(a); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^使い方:/); }
    });

    if (!M.hasTool(TOOLS, 'chromium')) { process.stdout.write('不合格: 実際の Chromium での確かめ(' + TOOLS + ' に playwright と chromium がない)\n'); failed++; process.exitCode = 1; return; }
    const { chromium } = require(path.join(TOOLS, 'node_modules', 'playwright'));
    const browser = await chromium.launch();
    const measure = async (body, o = {}, width = 400) => {
      const page = await browser.newPage({ viewport: { width, height: 600 } });
      try { await page.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:0;font:16px/1.5 sans-serif}</style>' + body); return await page.evaluate(M.collect, o); } finally { await page.close(); }
    };
    const kinds = r => r.hits.map(h => h.kind + ' ' + h.key);
    try {
      await t('画面の外に出るは、画面の右の端をまたぐいちばん内側の要素だけで、はみ出しを隠す外側の要素の中は数えない', async () => {
        const r = await measure('<div class="a" style="width:600px"><span class="b">あ</span><p class="c" style="width:550px">い</p></div><div class="d" style="width:200px;overflow:hidden"><p class="e" style="width:500px">う</p></div>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === '画面の外に出る').map(h => h.key), ['body > div.a > p.c']);
        assert.ok(r.crossing.includes('body > div.a') && r.crossing.includes('body > div.a > p.c'));
      });
      await t('切れるは、隠す指定の要素で中身が 1px を超えて隠れるもので、省略の記号と行数の区切りの指定があるものは除く', async () => {
        const r = await measure('<div class="a" style="width:80px;overflow:hidden;white-space:nowrap">ながいながいながいもじ</div><div class="b" style="width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">ながいながいながいもじ</div><div class="c" style="width:80px;height:24px;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1">ながいながいながいもじながいながい</div>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === '切れる').map(h => h.key), ['body > div.a']);
        assert.strictEqual(r.hits.find(h => h.kind === '切れる').has, true);
      });
      await t('切れるのうち、隠れた所に文字も画像も入力の部品もないものは、has を false にする', async () => {
        const r = await measure('<div class="a" style="width:100px;height:40px;overflow:hidden"><p style="margin:0">も</p><div style="height:200px;background:#eee"></div></div>');
        assert.strictEqual(r.hits.find(h => h.kind === '切れる').has, false);
      });
      await t('はみ出しを隠していても、横に送れる別の要素を送ると一緒に動くものは、切れるにしない', async () => {
        const html = '<div class="head" style="width:200px;overflow:hidden;white-space:nowrap"><div style="width:600px">見出し 見出し 見出し</div></div><div class="body" style="width:200px;overflow-x:auto;white-space:nowrap"><div style="width:600px">明細 明細 明細</div></div>';
        const linked = await measure(html + '<script>document.querySelector(".body").addEventListener("scroll",e=>{document.querySelector(".head").scrollLeft=e.target.scrollLeft})</script>');
        assert.ok(!linked.hits.some(h => h.kind === '切れる'));
        const alone = await measure(html);
        assert.deepStrictEqual(alone.hits.filter(h => h.kind === '切れる').map(h => h.key), ['body > div.head']);
      });
      await t('誤った文字は、「�」、同じ単位の記号の連続、「¥…円」、片方だけのサロゲートを持つ文字', async () => {
        const r = await measure('<p class="a">名前�</p><p class="b">100円円</p><p class="c">5%%</p><p class="d">¥1,000円</p><p class="e">\uD842</p><p class="f">1,000円</p><p class="g">5%％</p><p class="h">$$10</p>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === '誤った文字').map(h => h.key), ['body > p.a', 'body > p.b', 'body > p.c', 'body > p.d', 'body > p.e', 'body > p.g', 'body > p.h']);
      });
      await t('値がないときの文字は、取り残された記号(中身のない括弧、文の先頭か末尾の区切りの記号)を出すもの', async () => {
        const r = await measure('<p class="a">( )</p><p class="b"> / 入会 2024</p><p class="c">東京都 ・</p><p class="d">「」</p><p class="e">東京 / 大阪</p>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === '値がないときの文字').map(h => h.key), ['body > p.a', 'body > p.b', 'body > p.c', 'body > p.d']);
      });
      await t('値がないときの文字は、undefined、null、NaN、[object Object]、Invalid Date が語として出るもの', async () => {
        const r = await measure('<p class="a">undefined</p><p class="b">null / 入会</p><p class="c">NaN pt</p><p class="d">[object Object]</p><p class="e">Invalid Date</p><p class="f">nullable</p>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === '値がないときの文字').map(h => h.key), ['body > p.a', 'body > p.b', 'body > p.c', 'body > p.d', 'body > p.e']);
      });
      await t('重なるは、兄弟の要素どうしが縦も横も 1px を超えて重なるもの', async () => {
        const r = await measure('<div style="position:relative;height:100px"><b class="a" style="position:absolute;left:0;top:0;width:50px;height:20px"></b><b class="b" style="position:absolute;left:40px;top:10px;width:50px;height:20px"></b><b class="c" style="position:absolute;left:200px;top:0;width:50px;height:20px"></b><b class="d" style="position:absolute;left:249px;top:0;width:50px;height:20px"></b></div>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === '重なる').map(h => h.key), ['body > div > b.b']);
      });
      await t('枠の外に出るは、子が親の箱から 1px を超えて出るもので、親がはみ出しを送れるときは除く', async () => {
        const r = await measure('<div class="a" style="width:100px"><p class="x" style="width:150px;margin:0">あ</p></div><div class="b" style="width:100px;overflow:auto"><p class="y" style="width:150px;margin:0">い</p></div>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === '枠の外に出る').map(h => h.key), ['body > div.a > p.x']);
      });
      await t('つぶれるは、文字の幅が 4 文字ぶんより狭く、3 行以上に折り返すもの', async () => {
        const r = await measure('<p class="a" style="width:40px">あいうえおかきくけこ</p><p class="b" style="width:80px">あいうえおかきくけこ</p>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === 'つぶれる').map(h => h.key), ['body > p.a']);
      });
      await t('行の先頭の記号は、2 行目より後ろの行の先頭に「、。,.」』)】ー!?」が来るもの', async () => {
        const r = await measure('<p class="a" style="width:80px;line-break:anywhere">あいうえお。かきくけこ</p><p class="b" style="width:80px">あいうえおかきくけこ</p>');
        const h = r.hits.filter(x => x.kind === '行の先頭の記号');
        assert.deepStrictEqual(h.map(x => x.key + ' ' + x.ch), ['body > p.a 。']);
      });
      await t('親からはみ出した要素と、それを隠す外側の要素の切れるは、外側の切れるの 1 件にする', async () => {
        const r = await measure('<div class="out" style="width:100px;overflow:hidden"><div class="mid" style="width:100px"><p class="in" style="width:200px;margin:0">あ</p></div></div>');
        assert.deepStrictEqual(kinds(r), ['切れる body > div.out']);
      });
      await t('入れ子の要素が同じ条件で同じ量だけ切れるものは、外側の 1 件にする', async () => {
        const r = await measure('<div class="a" style="width:100px;overflow:hidden"><div class="b" style="width:200px;overflow:hidden"><p style="width:300px;margin:0">あ</p></div></div>');
        assert.deepStrictEqual(kinds(r), ['切れる body > div.a']);
      });
      await t('画面の外に出る要素を中に持つ要素の枠の外に出るは、数えない', async () => {
        const r = await measure('<div class="a" style="width:100px"><div class="b" style="width:200px"><p class="c" style="width:600px;margin:0">あ</p></div></div>');
        assert.deepStrictEqual(kinds(r).filter(k => k.startsWith('枠の外')), []);
        assert.deepStrictEqual(kinds(r), ['画面の外に出る body > div.a > div.b > p.c']);
      });
      await t('要素の名前は、行の番号と数字を含む id を持たず、表のセルだけ列の番号を持つ', async () => {
        const r = await measure('<table id="t1"><tr id="row-3" class="row-3 r"><td>あ</td><td><span class="v" style="display:inline-block;width:400px">い</span></td></tr></table>', {}, 300);
        assert.deepStrictEqual(r.hits.map(h => h.key), ['body > table > tbody > tr.r > td:列2 > span.v']);
      });
      await t('点検する範囲を 1 つの要素に絞ると、その外の崩れを数えない', async () => {
        const html = '<header style="width:600px">メニュー</header><main><p class="a">null</p></main>';
        assert.deepStrictEqual(kinds(await measure(html, { scope: 'main' })), ['値がないときの文字 main > p.a']);
        assert.strictEqual((await measure(html)).hits.length, 2);
        assert.deepStrictEqual(await measure(html, { scope: 'aside' }), { noScope: true });
      });
      await t('崩れごとに、いちばん内側の表やリストの名前を持つ', async () => {
        const r = await measure('<ul class="l"><li><b class="x">null</b></li><li>い</li></ul>');
        assert.strictEqual(r.hits[0].container, 'body > ul.l');
      });
      await t('文字だけ 200% は、px で決めた文字も含めて、すべての要素の文字の大きさを 2 倍にする', async () => {
        const page = await browser.newPage();
        await page.setContent('<p style="font-size:14px">あ<span style="font-size:0.5em">い</span></p>');
        await M.prepare(page, 'text');
        assert.deepStrictEqual(await page.$$eval('p, span', es => es.map(e => getComputedStyle(e).fontSize)), ['28px', '14px']);
        await page.close();
      });
      await t('文字を持たないか 1 文字で、子を持たず、地の色か枠線を持つ要素の大きさを、要素の名前ごとに返す(表のセルと入力の欄は除く)', async () => {
        const r = await measure('<ul class="l"><li><i class="av" style="display:inline-block;width:30px;height:30px;background:#ccc"></i>あ</li><li><i class="av" style="display:inline-block;width:20px;height:30px;background:#ccc">山</i>い</li></ul><table><tr><td style="background:#eee">x</td></tr></table><input style="background:#eee">');
        assert.deepStrictEqual(Object.keys(r.shapes), ['body > ul.l > li > i.av']);
        assert.deepStrictEqual([r.shapes['body > ul.l > li > i.av'].w, r.shapes['body > ul.l > li > i.av'].row], [20, '山い']);
      });
      await t('点検用の行ごとの値の文字のうち、画面に出た行の数を返す', async () => {
        const r = await measure('<p>小笠原　左近衛門之丞</p><p>乙</p>', { probes: [['小笠原　左近衛門之丞'], ['ない値'], ['乙']] });
        assert.strictEqual(r.rowsFound, 2);
      });
      await t('赤い枠を付ける要素は、崩れの量が大きい順に 3 つまでで、画面の右の外にある要素を選ばず、崩れた要素の行の文字を持つ', async () => {
        const row = (w, l) => '<li style="position:relative;height:20px"><span class="c" style="position:absolute;left:' + l + 'px;width:50px;overflow:hidden;white-space:nowrap"><b style="display:inline-block;width:' + w + 'px">値' + w + '</b></span></li>';
        const r = await measure('<ul class="l" style="margin:0;padding:0;list-style:none">' + row(60, 0) + row(200, 0) + row(120, 0) + row(90, 0) + row(300, 500) + '</ul>');
        const g = r.hits.find(h => h.kind === '切れる');
        assert.deepStrictEqual(g.locs, [[0, 1, 0], [0, 2, 0], [0, 3, 0]]);
        assert.ok(g.rows.includes('値200'));
      });
      await t('崩れた要素がすべて画面の右の外にあるときは、その要素を、画面の外の印を付けて選ぶ', async () => {
        const row = (w, l) => '<li style="position:relative;height:20px"><span class="c" style="position:absolute;left:' + l + 'px;width:50px;overflow:hidden;white-space:nowrap"><b style="display:inline-block;width:' + w + 'px">値' + w + '</b></span></li>';
        const g = (await measure('<ul class="l" style="margin:0;padding:0;list-style:none">' + row(300, 500) + '</ul>')).hits.find(h => h.kind === '切れる');
        assert.deepStrictEqual([g.locs, g.off], [[[0, 0, 0]], true]);
      });
      await t('画面の中の関数が返す測った結果は、値なしの項目を持たない', async () => {
        const r = await measure('<ul class="l"><li><i class="av" style="display:inline-block;width:30px;height:30px;background:#ccc"></i><span style="display:inline-block;width:600px">ながい</span></li><li>い</li></ul>', { probes: [['ながい']] });
        const deep = x => x === undefined || (x && typeof x === 'object' && Object.values(x).some(deep));
        assert.ok(!deep(r) && r.hits.length > 0);
      });
      await t('ブラウザが描けない文字(書体がなく □ で出る文字)を、描けない文字として返す', async () => {
        assert.deepStrictEqual((await measure('<p>あ🦊\u{20BB7}</p>', { glyphs: true })).missing, ['']);
        assert.deepStrictEqual((await measure('<p>あ</p>', { glyphs: false })).missing, []);
      });
    } finally { await browser.close(); }

    const site = path.join(tmp, 'site');
    fs.mkdirSync(site);
    fs.writeFileSync(path.join(site, 'values.json'), JSON.stringify(doc));
    fs.writeFileSync(path.join(site, 'list.html'), '<!doctype html><meta charset="utf-8"><ul id="l"></ul><div data-worst-case-switch>切り替え</div><script>fetch("/values.json").then(r=>r.json()).then(v=>{const s=new URLSearchParams(location.search).get("data");const rows=s&&s!=="sample"?v.sets[s]:[{name:"架空 太郎",note:"見本",price:1200}];document.getElementById("l").innerHTML=rows.map(x=>"<li>"+x.note.charAt(0)+" "+x.name+" "+x.note+"</li>").join("")})</script>');
    const conf = { tools: TOOLS, outDir: tmp, values: path.join(site, 'values.json'), root: site, page: 'list.html', actualWidth: 800, maxWidth: 1280, height: 600 };
    fs.writeFileSync(path.join(tmp, 'm.json'), JSON.stringify(conf));
    const r1 = run(['m.json']);
    await t('コマンドは、その場で配るページを 36 通りに測り、facts.json と draft.json を書く', () => {
      assert.strictEqual(r1.status, 0, r1.stderr);
      assert.match(r1.stdout, /^決めた: 直すところ \d+ 件、決めてほしいこと \d+ 件、問題がなかった値 \d+ 件\(.*draft\.json\)\n$/);
      const f = JSON.parse(fs.readFileSync(path.join(tmp, 'facts.json'), 'utf8'));
      assert.strictEqual(f.runs.length, 36);
      const d = JSON.parse(fs.readFileSync(path.join(tmp, 'draft.json'), 'utf8'));
      assert.ok(d.fixes.some(x => x.kind === '処理が止まる'));
      assert.ok(d.fixes.some(x => x.kind === '何も出ない'));
    });
    await t('同じ画面を 2 回測ると、同じ下書きになる', () => {
      const first = fs.readFileSync(path.join(tmp, 'draft.json'), 'utf8');
      const r2 = run(['m.json']);
      assert.strictEqual(r2.status, 0, r2.stderr);
      assert.strictEqual(fs.readFileSync(path.join(tmp, 'draft.json'), 'utf8'), first);
    });
    await t('--facts は、DB に入れる道で書いた facts.json から、ブラウザを開かずに同じ下書きを作る', () => {
      const first = fs.readFileSync(path.join(tmp, 'draft.json'), 'utf8');
      const r = run(['--facts', 'm.json']);
      assert.strictEqual(r.status, 0, r.stderr);
      assert.strictEqual(fs.readFileSync(path.join(tmp, 'draft.json'), 'utf8'), first);
    });
    await t('描けない文字があるときは、終了コード 1 と「描けない文字:」で止まり、下書きを書かない', () => {
      const f = JSON.parse(fs.readFileSync(path.join(tmp, 'facts.json'), 'utf8'));
      f.runs[0].missing = [''];
      fs.writeFileSync(path.join(tmp, 'facts.json'), JSON.stringify(f));
      fs.rmSync(path.join(tmp, 'draft.json'));
      const r = run(['--facts', 'm.json']);
      assert.strictEqual(r.status, 1); assert.strictEqual(r.stdout, '描けない文字: \n');
      assert.ok(!fs.existsSync(path.join(tmp, 'draft.json')));
    });
    await t('形が違う測る設定は、終了コード 2 と「失敗:」で止まる', () => {
      fs.writeFileSync(path.join(tmp, 'bad.json'), JSON.stringify(Object.assign({}, conf, { page: undefined })));
      const r = run(['bad.json']); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^失敗: url と page/);
    });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  process.exit(failed ? 1 : 0);
})();
