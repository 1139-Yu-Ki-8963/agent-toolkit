#!/usr/bin/env node
// 目的: measure-breaks.js のテスト。ブラウザの中で測る 10 の崩れの種類と除く場合、3 つのまとめ方、要素の名前、点検する範囲、描けない文字を、実際の Chromium で確かめ、崩れの決め方(ページへのまとめ、値によらない崩れ、文字だけ 200% のまとめ、クラスだけ違う要素のまとめ、値の付け方、観点の問い、DB に入らない値、重さ、結論の文、同じ結果)を、合成した測った結果で確かめ、コマンドの終了コードを確かめ、API の道(--config の --api と --storage-state、--capture、行の置き換え、storageState)を、tests/api-sample の見本の画面で確かめ、見えない部品を測らないこと、ふだんの状態からある見た目、点検用の行の値の観点、1,000 件の状態の上限を、tests/members-sample の見本の画面で確かめる。
// 引数: [<ツールのフォルダ>](node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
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
// 3 つ目の引数でツールのフォルダを渡せ、作業のフォルダを一時のフォルダにしても、同じツールのフォルダを指すため。
const TOOLS = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '.tools'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'measure-breaks-test-'));
let failed = 0;
async function t(name, fn) { try { await fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const run = args => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: tmp, encoding: 'utf8' });
// メールのアドレスの形の文字を、ファイルの中にそのままの形で書かないため。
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
// decide に渡す設定を、すべてのテストで同じにするため。
const cfg = { page: '見本/一覧.html', actualWidth: 800, maxWidth: 1280, height: 600 };
const LONG = '小笠原　左近衛門之丞';
// 合字の確かめに使う、文字 "add" が 1 つの絵になる合字を持つ、最小の OpenType フォントを作る。絵は 1000 単位の送り幅の中の 300..700 × 0..400 の四角。
function ligatureFont() {
  // OpenType の表の数を、上位の桁から 2 バイトで書くため。
  const u16 = (...a) => Buffer.from(a.flatMap(v => [(v >> 8) & 255, v & 255]));
  // 負の数を 2 の補数の 2 バイトで書くため。
  const i16 = (...a) => u16(...a.map(v => v & 0xFFFF));
  // 4 バイトの数を、上位の桁から書くため。
  const u32 = (...a) => Buffer.from(a.flatMap(v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]));
  const cat = (...b) => Buffer.concat(b);
  const pad = b => cat(b, Buffer.alloc((4 - (b.length % 4)) % 4));
  // head の表の形のとおりに、1000 単位の大きさと、文字の範囲を決めるため。
  const head = cat(u32(0x00010000, 0x00010000, 0, 0x5F0F3CF5), u16(0, 1000), Buffer.alloc(16), i16(0, 0, 1000, 800), u16(0, 8, 2, 0, 0));
  // hhea の表の形のとおりに、上端 800、下端 -200 の書体の高さと、4 つの字の幅を決めるため。
  const hhea = cat(u32(0x00010000), i16(800, -200, 0), u16(1000), i16(0, 0, 1000, 1, 0, 0, 0, 0, 0, 0, 0), u16(4));
  // maxp の表の形のとおりに、4 つの字と、点が 4 つの輪郭を決めるため。
  const maxp = cat(u32(0x00010000), u16(4, 4, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0));
  // hmtx の表の形のとおりに、字 a と d の幅を 600、合字の絵の幅を 1000 にするため。
  const hmtx = cat(u16(500), i16(0), u16(600), i16(0), u16(600), i16(0), u16(1000), i16(300));
  const seg = (s, e, d) => ({ s, e, d });
  // cmap の区切りで、a を字 1、d を字 2 に当てるため。
  const segs = [seg(97, 97, (1 - 97) & 0xFFFF), seg(100, 100, (2 - 100) & 0xFFFF), seg(0xFFFF, 0xFFFF, 1)];
  // cmap の形式 4 の表の頭と、区切りの数から決まる探す範囲の値を、表の形のとおりに並べるため。
  const cmap4 = cat(u16(4, 16 + segs.length * 8, 0, segs.length * 2, 4, 1, 2), u16(...segs.map(x => x.e)), u16(0), u16(...segs.map(x => x.s)), u16(...segs.map(x => x.d)), u16(...segs.map(() => 0)));
  // Windows の Unicode の当て方の表 1 つを指す cmap の頭を、表の形のとおりに書くため。
  const cmap = cat(u16(0, 1, 3, 1), u32(12), cmap4);
  // glyf の表の形のとおりに、絵を左右 300 から 700、上下 0 から 400 の四角にするため。
  const glyph = pad(cat(i16(1, 300, 0, 700, 400), u16(3), u16(0), Buffer.from([1, 1, 1, 1]), i16(300, 0, 400, 0), i16(0, 400, 0, -400)));
  const glyf = glyph;
  const loca = u16(0, 0, 0, 0, glyf.length / 2);
  const nm = Buffer.from('Lig', 'utf16le').swap16();
  // name の表に、Windows の英語の書体の名前 1 件を、表の形のとおりに書くため。
  const name = cat(u16(0, 1, 18), u16(3, 1, 0x409, 1, nm.length, 0), nm);
  // OS/2 の表の版 4 の欄を、表の形のとおりに並べるため。
  const os2 = cat(u16(4, 600, 400, 5, 0), i16(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0), Buffer.alloc(10), Buffer.alloc(16), Buffer.from('NONE'), u16(0x40, 97, 100), i16(800, -200, 0), u16(800, 200), Buffer.alloc(8), i16(500, 700), u16(0, 32, 3));
  // post の表を、字の名前を持たない版 3 の形で書くため。
  const post2 = cat(u32(0x00030000), u32(0), i16(-100, 50), u32(0, 0, 0, 0, 0));
  // 合字の表の形のとおりに、字 3 の絵に、字 2 を 2 つ続けるため。
  const ligature = cat(u16(3, 3, 2, 2));
  // 合字の組の表に、組を 1 つ置くため。
  const ligSet = cat(u16(1, 4), ligature);
  const coverage = u16(1, 1, 1);
  // 合字の置き換えの表の頭と、対象の字の一覧の位置を、表の形のとおりに書くため。
  const sub = cat(u16(1, 8, 1, 8 + 6), coverage, ligSet);
  // 形式 4 の合字の置き換えを 1 つ持つ lookup を、表の形のとおりに書くため。
  const lookup = cat(u16(4, 0, 1, 8), sub);
  // lookup の一覧に 1 つを置き、その位置を表の形のとおりに書くため。
  const lookupList = cat(u16(1, 4), lookup);
  const feature = u16(0, 1, 0);
  // liga の機能 1 つを置き、その位置を表の形のとおりに書くため。
  const featureList = cat(u16(1), Buffer.from('liga'), u16(8), feature);
  // 決まった機能を持たない言語の組を、表の形のとおりに書くため。
  const langSys = u16(0, 0xFFFF, 1, 0);
  // 既定の言語の組の位置を、表の形のとおりに書くため。
  const script = cat(u16(4, 0), langSys);
  // DFLT の文字の組 1 つを置き、その位置を表の形のとおりに書くため。
  const scriptList = cat(u16(1), Buffer.from('DFLT'), u16(8), script);
  // GSUB の頭の 10 バイトのあとに、各一覧を置く位置を決めるため。
  const gsubHead = 10, sl = gsubHead, fl = sl + scriptList.length, ll = fl + featureList.length;
  const gsub = cat(u16(1, 0, sl, fl, ll), scriptList, featureList, lookupList);
  const tables = { GSUB: gsub, 'OS/2': os2, cmap, glyf, head, hhea, hmtx, loca, maxp, name, post: post2 };
  // フォントの表の目録を、表の名前の順に並べる決まりに合わせるため。
  const tags = Object.keys(tables).sort();
  let off = 12 + tags.length * 16;
  const dir = [], body = [];
  for (const t of tags) {
    const d = pad(tables[t]);
    // 表ごとの検査の値を、4 バイトずつ足した値で書くため。
    let sum = 0; for (let i = 0; i < d.length; i += 4) sum = (sum + d.readUInt32BE(i)) >>> 0;
    // 目録に、4 文字の表の名前、検査の値、位置、長さを並べる形に合わせるため。
    dir.push(cat(Buffer.from(t.padEnd(4)), u32(sum, off, tables[t].length)));
    body.push(d); off += d.length;
  }
  // フォントの頭に、表の数と、11 個の表から決まる探す範囲の値 128 と 3 を、表の形のとおりに書くため。
  return cat(u32(0x00010000), u16(tags.length, 128, 3, tags.length * 16 - 128), ...dir, ...body);
}
const LIG = 'data:font/ttf;base64,' + ligatureFont().toString('base64');

(async () => {
  try {
    await t('5 つの条件は、ふだんの幅、幅 320px、最大の幅、文字だけ 200%、暗い配色で、ブラウザの拡大(zoom)を持たず、動きを止める', () => {
      // 条件ごとの幅が、設定の幅から決まることを見るため。
      const c = { actualWidth: 800, maxWidth: 1280, height: 600 };
      assert.deepStrictEqual(M.CONDITIONS.map(x => x.label), ['ふだんの幅', '狭い画面(幅 320px)', '広い画面', '文字の拡大 200%(文字だけを拡大)', '暗い配色']);
      assert.ok(!M.CONDITIONS.some(x => x.id === 'zoom') && M.CONDITIONS.length * M.STATES.length === 30);
      assert.deepStrictEqual(['normal', 'narrow', 'wide', 'text', 'dark'].map(k => M.contextOptions(c, k).viewport.width), [800, 320, 1280, 800, 800]);
      assert.ok(M.CONDITIONS.every(x => M.contextOptions(c, x.id).deviceScaleFactor === undefined));
      assert.deepStrictEqual(M.CONDITIONS.map(x => M.contextOptions(c, x.id).colorScheme), ['light', 'light', 'light', 'light', 'dark']);
      assert.ok(M.CONDITIONS.every(x => M.contextOptions(c, x.id).reducedMotion === 'reduce'));
      assert.ok(M.conditionCss('normal').includes('animation:none') && M.conditionCss('normal').includes('[data-worst-case-switch]{display:none'));
    });
    // 幅と高さのない設定で、ふだん、狭い、広いの画面の大きさが 1280、320、1920 になることを見るため。
    await t('幅と高さを持たない測る設定でも、条件ごとの画面の大きさは 1280、320、1920 になる', () => { assert.deepStrictEqual(['normal', 'narrow', 'wide'].map(k => M.contextOptions({}, k).viewport), [{ width: 1280, height: 900 }, { width: 320, height: 900 }, { width: 1920, height: 900 }]); });
    await t('6 つのデータの状態は、ふだんのデータ、点検用のデータ、0 件、1 件、1,000 件、処理が止まる値', () => assert.deepStrictEqual(M.STATES.map(s => s.label), ['ふだんのデータ', '点検用のデータ', '0 件', '1 件', '1,000 件', '処理が止まる値']));
    await t('崩れの種類ごとの重さは、決めた表のとおり', () => assert.deepStrictEqual(M.KINDS, [['処理が止まる', '使う人が困る'], ['画面の外に出る', '使う人が困る'], ['切れる', '使う人が困る'], ['誤った文字', '使う人が困る'], ['値がないときの文字', '決める'], ['重なる', '読みにくい'], ['枠の外に出る', '読みにくい'], ['つぶれる', '読みにくい'], ['行の先頭の記号', '気になる'], ['何も出ない', '気になる']]));
    await t('観点は 12 で、画面の条件を「値によらない崩れ」と出し、観点ごとの問いを持つ', () => {
      assert.deepStrictEqual(M.VIEWPOINTS.map(v => v.label), ['長い文字', '短い文字', '特殊な文字', '日付と金額', '折り返す位置', '値がない', '大きな数', '0 件', '1 件', '1,000 件', '処理が止まる値', '値によらない崩れ']);
      assert.strictEqual(M.VIEWPOINTS[0].question, '長い値で、列がつぶれたり枠を越えたりしないか');
      // 異体字や絵文字の値で起きた形の崩れを、特殊な文字の観点に載せないため。
      assert.deepStrictEqual(M.VIEWPOINTS[2].kinds, ['誤った文字']);
      // 和暦や億と万の書き方で起きる、はみ出しと文字の化けの両方をこの観点に載せるため。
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
      assert.deepStrictEqual(d.fixes[0].photo.frames, []);
    });
    await t('ふだんのデータでも同じ条件で出る崩れで、点検用のデータで大きく崩れた行が点検用の行でないものは、観点「画面の条件」に入れ、入れた値を付けない', () => {
      // ふだんの値の行で大きく崩れたときは、値によらない崩れに残ることを見るため。
      const d = M.decide(facts([['normal', 'sample', { hits: [H('重なる', 'body > div.a', [LONG], { boxes: [[0, 0, 10, 10]], amt: 5, rowAmts: [['架空 太郎', 5]] })], rowTexts: ['架空 太郎'] }], ['normal', 'worst', { hits: [H('重なる', 'body > div.a', [LONG], { boxes: [[0, 40, 10, 10]], amt: 30, rowAmts: [['架空 太郎', 30]] })] }]]), doc, cfg);
      assert.strictEqual(d.fixes[0].viewpoint, '画面の条件'); assert.deepStrictEqual(d.fixes[0].values, []);
      assert.strictEqual(d.viewpoints.find(v => v.id === '画面の条件').label, '値によらない崩れ');
      assert.deepStrictEqual(d.baseline, []);
    });
    await t('ふだんの幅のふだんのデータで出て、ほかの状態でも同じ要素の同じ場所に出る崩れは、直すところにせず、ふだんの状態からある見た目の節に、種類と場所と条件と文字を載せ、結論の文に件数を書く', () => {
      // ふだんのデータの崩れの場所と量を決め、ほかの状態でも同じ場所に出る崩れを作るため。
      const dev = { boxes: [[1200, 800, 44, 44]], amt: 1936 };
      // 重なるの量が相手で変わっても、要素の場所が同じなら同じ崩れとすることを見るため。
      const d = M.decide(facts([['normal', 'sample', { hits: [H('重なる', 'body > button.fab', ['DEV'], dev)] }], ['normal', 'worst', { hits: [H('重なる', 'body > button.fab', ['DEV'], dev)] }], ['normal', 'many', { hits: [H('重なる', 'body > button.fab', ['DEV'], Object.assign({}, dev, { amt: 900 }))] }], ['narrow', 'sample', { hits: [H('重なる', 'body > button.fab', ['DEV'], { boxes: [[260, 800, 44, 44]] })] }], ['narrow', 'worst', { hits: [H('重なる', 'body > button.fab', ['DEV'], { boxes: [[260, 800, 44, 44]] })] }]]), doc, cfg);
      assert.deepStrictEqual(d.fixes, []);
      assert.deepStrictEqual(d.baseline, [{ kind: '重なる', place: 'body > button.fab', conditions: ['ふだんの幅', '狭い画面(幅 320px)'], texts: ['DEV'] }]);
      assert.ok(d.conclusion.endsWith('ふだんの状態からある見た目が 1 件あり、直すところとは別に載せています。'), d.conclusion);
      assert.strictEqual(d.viewpoints.find(v => v.id === '画面の条件').result.kind, '問題なし');
      // 同じ要素でも、上下の位置が違えば別の崩れとすることを見るため。
      const moved = M.decide(facts([['normal', 'sample', { hits: [H('重なる', 'body > button.fab', ['DEV'], dev)] }], ['normal', 'worst', { hits: [H('重なる', 'body > button.fab', ['DEV'], { boxes: [[1200, 700, 44, 44]] })] }]]), doc, cfg);
      assert.deepStrictEqual([moved.fixes.length, moved.baseline.length], [1, 0]);
      const narrowOnly = M.decide(facts([['narrow', 'sample', { hits: [H('重なる', 'body > p', [], dev)] }], ['narrow', 'worst', { hits: [H('重なる', 'body > p', [], dev)] }]]), doc, cfg);
      assert.deepStrictEqual([narrowOnly.fixes.map(f => f.viewpoint), narrowOnly.baseline.length], [['画面の条件'], 0]);
    });
    await t('ふだんのデータでも同じ条件で出る崩れでも、点検用のデータでふだんのデータより大きく崩れた行が点検用の行なら、その行の値の観点に数え、値の文字のない点検用の行は、値がないの観点に数える', () => {
      // ふだんのデータの崩れの量を 4 と小さく置き、点検用のデータの量と比べるため。
      const s = ['normal', 'sample', { hits: [H('重なる', 'body > div.list', [], { boxes: [[0, 0, 300, 400]], amt: 4, rowAmts: [['架空 太郎 メンバー', 4]] })], rowTexts: ['架空 太郎 メンバー'] }];
      // ふだんの量 4 より大きく崩れた、長い値の行を作るため。
      const long = M.decide(facts([s, ['normal', 'worst', { hits: [H('重なる', 'body > div.list', [], { boxes: [[0, 0, 300, 900]], amt: 60, rowAmts: [[LONG + ' メンバー', 60], ['架空 太郎 メンバー', 4]] })] }]]), doc, cfg);
      assert.deepStrictEqual([long.fixes[0].viewpoint, long.fixes[0].values.map(v => v.label + (v.sameRow ? '(同じ行)' : ''))], ['長い文字', ['一般社団法人全国中小企業情報化推進協議会東日本地域本部(同じ行)', LONG + '(同じ行)']]);
      assert.deepStrictEqual([long.counts.byValue, long.counts.byLayout], [1, 0]);
      assert.strictEqual(long.viewpoints.find(v => v.id === '長い文字').result.kind, '直す');
      // 値の文字のない点検用の行で大きく崩れた場合を作るため。
      const none = M.decide(facts([s, ['normal', 'worst', { hits: [H('重なる', 'body > div.list', [], { boxes: [[0, 0, 300, 900]], amt: 30, rowAmts: [['メンバー', 30]] })] }]]), doc, cfg);
      // 値の名前の並びを比べる前にそろえ、値の文字を持たない行を、値がないの観点に数えたことを見るため。
      assert.deepStrictEqual([none.fixes[0].viewpoint, none.fixes[0].values.map(v => v.label).sort()], ['値がない', ['値なし', '空の文字列', '空の文字列']]);
      assert.strictEqual(none.viewpoints.find(v => v.id === '値がない').result.kind, '直す');
      // 一意の列の末尾を番号に置き換えた長い値の行でも、長い文字の観点に数えることを見るため。
      const tail = M.decide(facts([s, ['normal', 'worst', { hits: [H('重なる', 'body > div.list', [], { boxes: [[0, 0, 300, 900]], amt: 60, rowAmts: [['小笠原　左近0001 メンバー', 60]] })] }]]), doc, cfg);
      assert.strictEqual(tail.fixes[0].viewpoint, '長い文字');
      // ふだんの量 4 に近い量 5 では、大きく崩れたとしないことを見るため。
      const same = M.decide(facts([s, ['normal', 'worst', { hits: [H('重なる', 'body > div.list', [], { boxes: [[0, 0, 300, 900]], amt: 5, rowAmts: [['メンバー', 5]] })] }]]), doc, cfg);
      assert.strictEqual(same.fixes[0].viewpoint, '画面の条件');
    });
    await t('ふだんのデータになく点検用のデータで出る崩れで、崩れた行が値の文字のない点検用の行なら、値がないの観点に数える', () => {
      // ふだんのデータになく、値の文字のない点検用の行だけがつぶれた場合を作るため。
      const d = M.decide(facts([['normal', 'sample', { rowTexts: ['架空 太郎 メンバー'] }], ['normal', 'worst', { hits: [H('つぶれる', 'body > div.list > button.row', [], { rowAmts: [['メンバー', 20]] })] }]]), doc, cfg);
      assert.deepStrictEqual([d.fixes[0].viewpoint, d.viewpoints.find(v => v.id === '値がない').result.kind], ['値がない', '直す']);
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
      const h = H('重なる', 'body > p.a', [LONG]);
      const d = M.decide(facts([['text', 'sample', { hits: [H('重なる', 'body > p.a', ['架空 太郎'])] }], ['text', 'worst', { hits: [h] }], ['narrow', 'worst', { hits: [H('重なる', 'body > p.a', ['乙'])] }]]), doc, cfg);
      assert.ok(d.fixes[0].values.length > 0 && d.fixes[0].values.every(v => v.label === '乙'));
    });
    await t('同じ行に入れた値も、ふだんのデータでも同じ要素が崩れる条件の行からは付けない', () => {
      const row = (s) => H('誤った文字', 'body > p.b', [], { rows: [s] });
      const d = M.decide(facts([['text', 'sample', { hits: [row('架空 太郎')] }], ['text', 'worst', { hits: [row('乙 乙')] }], ['normal', 'worst', { hits: [row('髙橋　一郎 ｶﾌﾞｼｷｶﾞｲｼｬﾔﾏﾀﾞｼｮｳｼﾞ')] }]]), doc, cfg);
      const labels = d.fixes[0].values.map(v => v.label);
      assert.ok(labels.length > 0 && labels.every(l => l !== '乙'));
    });
    await t('DB に入れる点検のテストの雛形(assets/)は、measureWith に条件と行ごとの値の文字(共通の部品の rowProbes が作る)と弾かれた行を渡し、引数のない evaluate に値なしを渡さない', () => {
      // 雛形のファイルを読む順を、OS によらず同じにするため。
      const md = fs.readdirSync(path.join(__dirname, '..', '..', 'assets')).filter(f => f.endsWith('.ts')).sort().map(f => fs.readFileSync(path.join(path.join(__dirname, '..', '..', 'assets'), f), 'utf8')).join('\n');
      assert.ok(md.includes('M.measureWith(CONFIG, visit, { conditions: CONDITIONS, rows: rowProbes(VALUES, NORMAL), rejected })'));
      assert.strictEqual((md.match(/arg === undefined \? browser\.evaluate\(fn\) : browser\.evaluate\(fn, arg\)/g) || []).length, 2);
    });
    await t('手順書は、題を「極端なデータでの画面の崩れの確かめ」とし、リファレンスが、DB に入れる道の列名を対象のファイルから、出どころをサーバーのコードと SQL から集めると書く(画面の名前の決め方と、見つからないスクリプトの探し方は、step の本文でなくスクリプトが持つ)', () => {
      const md = fs.readFileSync(path.join(__dirname, '..', '..', 'SKILL.md'), 'utf8');
      // SKILL.md の題の行を、行の頭から終わりまでの一致で見るため。
      assert.match(md, /^# 極端なデータでの画面の崩れの確かめ$/m);
      const ref = fs.readFileSync(path.join(__dirname, '..', '..', 'references', '点検用のデータの作り方.md'), 'utf8');
      for (const w of ['画面の列名を対象のファイルから集め', 'サーバーのコードと SQL から集める']) assert.ok(ref.includes(w), w);
    });
    await t('1,000 件の状態で DB が受け付けなかった行は数えず、1,000 件の観点を対象外にしない', () => {
      const f = facts([]); f.rejected = M.rejectedFor(doc, 'many', 0, 'date'); const d = M.decide(f, doc, cfg);
      assert.strictEqual(d.viewpoints.find(v => v.id === '1,000 件').result.kind, '問題なし');
    });
    await t('DB に入れる道では、測る設定の画面の名前を下書きに使い、名前がないときは止まる', () => {
      assert.strictEqual(M.decide(facts([]), doc, { name: '会員の一覧.html' }).name, '会員の一覧.html');
      assert.throws(() => M.check({ tools: 't', outDir: 'o', values: 'v' }, true), /画面の名前 name/);
      M.check({ tools: 't', outDir: 'o', values: 'v', name: 'a.html' }, true);
    });
    await t('値がない行で記号だけが残った要素は、ふだんのデータで文字を持つ要素なら、値がないときの文字として決めてほしいことにする', () => {
      const K = 'body > main > span', row = [K + '\t#', K + '\t#0', 'body > main > p\t' + '\uD83D\uDC69', 'body > i\t·'];
      const d = M.decide(facts([['normal', 'sample', { texts: ['body > h1', K + '\t#0', 'body > i\t·'] }], ['normal', 'worst', { texts: row, all: { [K]: [0, 1] } }]]), doc, cfg);
      assert.deepStrictEqual(d.decisions.map(x => [x.kind, x.weight, x.place, x.viewpoint]), [['値がないときの文字', '決める', K, '値がない']]);
      assert.match(d.decisions[0].actual, /「#」/);
      assert.deepStrictEqual(d.decisions[0].photo.frames, [[0, 1]]);
      assert.deepStrictEqual(d.viewpoints.find(v => v.id === '値がない').result, { kind: '決める', n: 1 });
    });
    await t('取り残された記号にしないのは、ふだんのデータでも記号だけの要素、点検用の値の文字が入った要素、すでに値がないときの文字になった要素、値がない行のない点検用のデータ', () => {
      const K = 'body > main > span', e = ['normal', 'sample', { texts: ['body > h1', K + '\t#0', 'body > i\t·'] }];
      assert.strictEqual(M.decide(facts([e, ['normal', 'worst', { texts: ['body > i\t·'] }]]), doc, cfg).decisions.length, 0);
      const sp = doc.values.find(v => v.viewpoint === '特殊な文字').label;
      assert.strictEqual(M.decide(facts([e, ['normal', 'worst', { texts: [K + '\t' + sp] }]]), doc, cfg).decisions.length, 0);
      const d = M.decide(facts([e, ['normal', 'worst', { texts: [K + '\t#'], hits: [H('値がないときの文字', K, ['null'])] }]]), doc, cfg);
      assert.strictEqual(d.decisions.length, 1);
      const noBlank = Object.assign({}, doc, { values: doc.values.filter(v => v.viewpoint !== '値がない') });
      assert.strictEqual(M.decide(facts([e, ['normal', 'worst', { texts: [K + '\t#'] }]]), noBlank, cfg).decisions.length, 0);
    });
    await t('画面の中の関数に渡す引数は、値なしの項目を持たない', async () => {
      const deep = (x) => x === undefined || (x && typeof x === 'object' && Object.values(x).some(deep));
      const args = [];
      // 画面の中の関数が受け取る引数を args に集めるため。
      await M.measureWith({ actualWidth: 1280, maxWidth: 1920, height: 900, scope: 'main', name: '画面' }, async (cond, state, fn) => fn({ evaluate: async (f, o) => { args.push(o); return { hits: [] }; } }, []), { conditions: ['normal'], rows: M.rowStrings(doc) });
      assert.ok(args.length === 6 && args.every(a => !deep(a) && a.scope === 'main'));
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
      // 入らなかった値と理由を、読む人が観点の中で見られるようにするため。
      assert.deepStrictEqual(v.result, { kind: '対象外', n: 2 }); assert.deepStrictEqual(v.rejected, [{ item: 'price', label: '99999999999', reason: 'DB に入らない値(bigint の範囲の外)' }, { item: 'price', label: '-42500', reason: 'DB に入らない値(bigint の範囲の外)' }]);
      assert.deepStrictEqual(M.rejectedFor(doc, 'stop', 0, 'NOT NULL'), [{ viewpoint: '処理が止まる値', item: 'note', reason: 'NOT NULL', state: 'stop', row: 0 }]);
    });
    await t('絞り込みの欄がない画面で測らなかった 0 件と 1 件は、測った結果になくても止まらず、その観点を、DB に入らない値と分けて、使う人が読む理由の文を答えにした対象外にし、この点検でしたことの状態から外す', () => {
      const reason = 'この画面は、ログインした人に結ぶ行をすべて出し、絞り込む欄もないので、テスト用の DB にあるほかの行が一緒に出て、0 件と 1 件の状態は作れない';
      const f = facts([]);
      f.runs = f.runs.filter(r => !['empty', 'one'].includes(r.state));
      f.rejected = ['empty', 'one'].flatMap(st => M.unmakeableFor(doc, st, reason));
      assert.ok(f.rejected.every(r => r.unmakeable === true && r.reason === reason));
      const d = M.decide(f, doc, cfg);
      for (const id of ['0 件', '1 件']) {
        const v = d.viewpoints.find(x => x.id === id);
        assert.strictEqual(v.result.kind, '対象外', id);
        assert.strictEqual(v.answer, reason + '。', id);
        assert.ok(v.rejected.length > 0 && v.rejected.every(r => r.reason === '測っていない'), id);
      }
      assert.deepStrictEqual([d.data.made, d.data.unmade], [['1,000 件'], ['0 件', '1 件']]);
      assert.ok(d.viewpoints.filter(x => !['0 件', '1 件'].includes(x.id)).every(x => x.result.kind !== '対象外' || x.rejected.length === 0));
      const g = facts([]); g.rejected = M.rejectedFor(doc, 'one', 0, 'NOT NULL');
      assert.strictEqual(M.decide(g, doc, cfg).viewpoints.find(x => x.id === '1 件').answer, 'この観点の値は、テスト用の DB に入らないため、画面に出ていません(NOT NULL)。');
    });
    await t('1,000 件の状態で、画面の一覧の行が、入れた行(DB が受け付けなかった行を除く)より少ないときは、問題なしにせず「一部だけ点検」とし、一度に出す数に上限があることを書き、実行ごとに変わる画面に出た件数を書かない', () => {
      // 画面の一覧の行が、入れた 1,000 件より少ない場合を作るため。
      const d = M.decide(facts([['normal', 'many', { listRows: 100 }]]), doc, cfg);
      const v = d.viewpoints.find(x => x.id === '1,000 件');
      assert.deepStrictEqual(v.result, { kind: '一部だけ点検', n: 0 });
      assert.strictEqual(v.answer, 'この画面は、一度に出す数に上限がある(ページ分けか API の上限)ため、入れた 1,000 件のすべては画面に出ませんでした。画面に出た行では、形は保たれました。');
      // 画面に出た行の数が違っても、同じ下書きになることを見るため。
      assert.strictEqual(JSON.stringify(M.decide(facts([['normal', 'many', { listRows: 16 }]]), doc, cfg)), JSON.stringify(M.decide(facts([['normal', 'many', { listRows: 61 }]]), doc, cfg)));
      assert.deepStrictEqual(v.values, [{ item: '入れた 1,000 件のうち', label: '一度に出す数の上限までを画面に出した' }]);
      assert.deepStrictEqual(d.data.limit, { state: '1,000 件', reason: M.LIMIT_REASON, inserted: 1000 });
      // 100 件だけが出た画面に、崩れもある場合を作るため。
      const w = M.decide(facts([['normal', 'many', { listRows: 100, hits: [H('重なる', 'body > p')] }]]), doc, cfg).viewpoints.find(x => x.id === '1,000 件');
      assert.ok(w.result.kind === '直す' && w.answer.endsWith('入れた 1,000 件のすべては画面に出ませんでした。'), w.answer);
      // 受け付けなかった 10 行を除くと、画面の 990 行が入れた行と同じになる場合を作るため。
      const h = facts([['normal', 'many', { listRows: 990 }]]); h.rejected = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12].flatMap(i => M.rejectedFor(doc, 'many', i, 'x'));
      assert.strictEqual(M.decide(h, doc, cfg).data.limit, undefined);
      // 入れた 1,000 件より多い行が画面に出る場合を作るため。
      assert.strictEqual(M.decide(facts([['normal', 'many', { listRows: 1003 }]]), doc, cfg).data.limit, undefined);
      assert.strictEqual(M.decide(facts([]), doc, cfg).data.limit, undefined);
      assert.deepStrictEqual(M.rejectedFor(doc, 'many', 7, 'x'), [{ viewpoint: '1,000 件', item: 'すべての行', reason: 'x', state: 'many', row: undefined, index: 7 }]);
    });
    // 行を入れる前とあとの表の件数の違いを、読む人に示すため。
    await t('行を入れる前とあとで、表ごとの件数の違いを挙げる', () => { assert.deepStrictEqual(M.countDiff({ a: 3, b: 1 }, { a: 3, b: 1 }), []); assert.deepStrictEqual(M.countDiff({ a: 3 }, { a: 4 }), ['a 3 件から 4 件']); });
    await t('0 件の状態で、文字を出していた要素がなくなり、代わりの文字も出ないときだけ、何も出ないにする', () => {
      const s = { texts: ['body > h1', 'body > ul > li'], all: { 'body > h1': [0], 'body > ul': [1], 'body > ul > li': [1, 0] } };
      const d = M.decide(facts([['normal', 'sample', s], ['normal', 'empty', { texts: ['body > h1'], all: { 'body > h1': [0], 'body > ul': [1] } }]]), doc, cfg);
      assert.strictEqual(d.fixes[0].kind, '何も出ない'); assert.strictEqual(d.fixes[0].place, 'body > ul'); assert.strictEqual(d.fixes[0].weight, '気になる'); assert.deepStrictEqual(d.fixes[0].photo.frames, []);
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
      // 止まった理由を、呼び出す側に示すため。
      assert.throws(() => M.decide(facts([['normal', 'worst', { errors: ['x is null'] }]]), doc, cfg), /^Error: 点検用のデータの画面が描かれない\(x is null\)/);
      assert.throws(() => M.decide(facts([['normal', 'worst', { rowsFound: 0 }]]), doc, cfg), /点検用のデータの画面が描かれない\(点検用の行の値の文字が/);
      assert.throws(() => M.decide(facts([['dark', 'worst', { errors: ['y'] }]]), doc, cfg), /描かれない\(y\)/, 'ふだんの幅でない条件のエラー');
      const nums = make({ items: [{ name: 'p', type: '数', required: true, stops: false, label: 'p' }], normal: { p: 1 } });
      assert.throws(() => M.decide(facts([]), Object.assign({}, nums, { values: nums.values.map(v => Object.assign({}, v, { search: [] })) }), cfg), /描かれない/, '文字を持つ値がないときは、文字が 1 つもない画面で止まる');
    });
    await t('DB に入れる道では、DB が入れた行の半分を超えて受け付けないときと、画面に出た行が半分より少ないときに止まる', () => {
      // 入れた行の半分を超えて受け付けない場合を作るため。
      const f = facts([]); f.db = true; f.rejected = [0, 1, 2, 3, 4, 5, 6, 7].flatMap(i => M.rejectedFor(doc, 'worst', i, 'x'));
      assert.throws(() => M.decide(f, doc, cfg), /半分を超える 8 行/);
      // 画面に出た行が半分より少ない場合を作るため。
      const g = facts([['normal', 'worst', { rowsFound: 3 }]]); g.db = true;
      assert.throws(() => M.decide(g, doc, cfg), /半分より少ない\(3 行/);
      // 半分以上の行が出た画面を、止めずに点検するため。
      const h = facts([['normal', 'worst', { rowsFound: 7 }]]); h.db = true; M.decide(h, doc, cfg);
    });
    await t('丸い印が、同じ条件のふだんのデータより幅が 25% を超えて狭く、高さが 1 割の中で変わらないときは、つぶれるにする', () => {
      // 条件ごとに、幅と高さだけを変えた丸い印を作るため。
      const sh = (w, h) => ({ 'body > ul > li > i.av': { w, h, loc: [0, 0, 0], left: 10, row: LONG } });
      // 25% を超えて狭くなる場合、25% までの場合、高さも変わる場合を並べるため。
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
      // 2 つの状態で、同じ名前の要素の位置が違う場合を作るため。
      const d = M.decide(facts([['normal', 'sample', { all: { 'body > p.a': [3] } }], ['normal', 'worst', { hits: [H('重なる', 'body > p.a', [LONG], { locs: [[5]] })] }]]), doc, cfg);
      // 点検用のデータの位置ではなく、ふだんのデータで同じ名前の要素を指すため。
      assert.deepStrictEqual(d.fixes[0].photo.sampleFrames, [[3]]);
    });
    // 幅を書かない設定でも、よくある画面の大きさで測るため。
    await t('幅を書かない測る設定は、ふだんの幅 1280、広い画面 1920、高さ 900 にする', () => { const c = { tools: 't', outDir: 'o', values: 'v', page: 'p', root: 'r' }; M.check(c, false); assert.deepStrictEqual([c.actualWidth, c.maxWidth, c.height], [1280, 1920, 900]); const e = { tools: 't', outDir: 'o', values: 'v', page: 'p', root: 'r', actualWidth: 1000 }; M.check(e, false); assert.strictEqual(e.actualWidth, 1000); });
    await t('--facts は、1 つの設定が書いた facts.json だけを読み(mergeFacts と設定ごとの facts-<名前>.json の合成をなくし)、重なった DB に入らない値を 1 つにする', () => {
      const dir = fs.mkdtempSync(path.join(tmp, 'm-'));
      assert.strictEqual(typeof M.mergeFacts, 'undefined');
      assert.throws(() => M.readFacts(dir), /facts\.json がない/);
      fs.writeFileSync(path.join(dir, 'facts.json'), JSON.stringify({ runs: [{ condition: 'normal' }], rejected: [{ a: 1 }, { a: 1 }], db: true }));
      assert.deepStrictEqual(M.readFacts(dir), { runs: [{ condition: 'normal' }], rejected: [{ a: 1 }], db: true });
      fs.writeFileSync(path.join(dir, 'facts.json'), JSON.stringify({ runs: [{ condition: 'normal', scope: '#l' }], scope: '#l' }));
      assert.strictEqual(M.readFacts(dir).scope, '#l');
      fs.writeFileSync(path.join(dir, 'facts.json'), JSON.stringify({ runs: [{ condition: 'normal', scope: '#l' }, { condition: 'dark', scope: 'table' }] }));
      assert.throws(() => M.readFacts(dir), /設定ごとに点検する範囲が違う/);
      fs.writeFileSync(path.join(dir, 'facts.json'), JSON.stringify({ rejected: [] }));
      assert.throws(() => M.readFacts(dir), /runs の配列/);
    });
    await t('measureWith は、渡した条件だけを測り、点検用の行ごとの値の文字を渡す', async () => {
      const seen = [];
      const runs = await M.measureWith(Object.assign({ scope: 'body', name: '画面' }, cfg), async (cond, state, fn) => fn({ evaluate: async (f, o) => { seen.push(o.probes.length); return { hits: [] }; } }, []), { conditions: ['text'], rows: M.rowStrings(doc) });
      assert.deepStrictEqual([...new Set(runs.map(r => r.condition))], ['text']); assert.strictEqual(runs.length, 6); assert.ok(seen.every(n => n === doc.sets.worst.length - 1));
    });
    await t('崩れた要素が画面の外にある条件の記録より、画面の中に写る条件の記録で写真を撮る', () => { const d = M.decide(facts([['narrow', 'worst', { hits: [H('つぶれる', 'body > p', [], { locs: [] })] }], ['text', 'worst', { hits: [H('つぶれる', 'body > p', [], { locs: [[0, 1]] })] }]]), doc, cfg); assert.deepStrictEqual([d.fixes[0].photo.condition, d.fixes[0].photo.frames], ['text', [[0, 1]]]); });
    // 直すところの写真に、赤い枠が入るため。
    await t('写真の条件は、画面の中の要素の記録、画面の外の印を付けた要素の記録、枠のない記録の順に選ぶ', () => { const at = (cond, o) => ['' + cond, 'worst', { hits: [H('つぶれる', 'body > p', [], o)] }]; const pick = list => M.decide(facts(list), doc, cfg).fixes[0].photo.condition; assert.strictEqual(pick([at('narrow', { locs: [[0, 1]], off: true }), at('text', { locs: [[0, 2]] })]), 'text'); assert.strictEqual(pick([at('narrow', { locs: [[0, 1]], off: true }), at('text', { locs: [] })]), 'narrow'); });
    await t('ふだんのデータだけで出る崩れの写真は、同じ条件の点検用のデータで撮る', () => { const d = M.decide(facts([['narrow', 'sample', { hits: [H('重なる', 'body > p')] }]]), doc, cfg); assert.deepStrictEqual([d.fixes[0].photo.condition, d.fixes[0].photo.state], ['narrow', 'worst']); });
    await t('当たる項目がない観点は、対象外 0 にする', () => { const one = make({ items: [{ name: 'name', type: '氏名', required: true, stops: false, label: 'name' }], normal: { name: '架空 太郎' } }); const d = M.decide(facts([]), one, cfg); assert.deepStrictEqual(d.viewpoints.find(v => v.id === '日付と金額').result, { kind: '対象外', n: 0 }); });
    // 範囲を誤った設定のまま、崩れのない下書きを作らないため。
    await t('点検する範囲に当たる要素がないときは、崩れを決めずに止まる', () => { const f = facts([]); f.runs[3].noScope = true; assert.throws(() => M.decide(f, doc, Object.assign({ scope: 'main.x' }, cfg)), /点検する範囲 main\.x に当たる要素がない/); });
    await t('隠れた所に文字も画像も入力の部品もない切れるは「気になる」、値がないときの文字は決めてほしいことにする', () => {
      const d = M.decide(facts([['normal', 'worst', { hits: [H('切れる', 'body > div.a', [], { has: false }), H('値がないときの文字', 'body > p.b', ['null'])] }]]), doc, cfg);
      assert.deepStrictEqual([d.fixes[0].weight, d.decisions[0].kind], ['気になる', '値がないときの文字']);
      assert.deepStrictEqual(d.viewpoints.find(v => v.id === '値がない').result, { kind: '決める', n: 1 });
    });
    await t('直すところを重さの順に並べて通し番号を付け、結論の文と 3 つの数と条件ごとの数を作る', () => {
      // 重さの違う 3 種類の崩れと、ふだんのデータと場所の違う重なりを作るため。
      const d = M.decide(facts([['normal', 'worst', { hits: [H('行の先頭の記号', 'body > p.c', [LONG]), H('重なる', 'body > p.b', [], { boxes: [[0, 40, 10, 10]] }), H('切れる', 'body > p.a')] }], ['normal', 'sample', { hits: [H('重なる', 'body > p.b', [], { boxes: [[0, 0, 10, 10]] })] }]]), doc, cfg);
      // 重い崩れに小さい番号を付けるため。
      assert.deepStrictEqual(d.fixes.map(f => [f.no, f.weight]), [[1, '使う人が困る'], [2, '読みにくい'], [3, '気になる']]);
      assert.strictEqual(d.conclusion, '直すところが 3 件見つかりました。入れた値で起きる崩れが 2 件、値によらず画面の作りで起きる崩れが 1 件です。決めてほしいことは 0 件です。');
      assert.deepStrictEqual(d.conditions.map(c => c.fixes), [3, 0, 0, 0, 0]);
      // AI が書く欄 trouble、form、fix、where と、スクリプトが組み立てる題と本来の表示と赤い枠の呼び名は空で、実際の表示と titleHead と expectedHead と forms は、スクリプトが書く。
      assert.ok(d.fixes.every(f => ['trouble', 'form', 'title', 'expected', 'frameLabel', 'fix', 'where'].every(k => f[k] === '')));
      assert.ok(d.fixes.every(f => f.actual !== '' && typeof f.titleHead === 'string' && f.expectedHead === f.titleHead + 'は、' && Array.isArray(f.forms) && f.forms.length >= 1 && !('expectedCandidates' in f)));
    });
    await t('測った事実 measured は、label、direction、x、y、box、hidden(全文と見えている所の組。3 件まで)を持ち、切れるとき hidden を書く', () => {
      const clips = [1, 2, 3, 4].map(i => ({ full: '株式会社' + i, visible: '株式' }));
      const d = M.decide(facts([['normal', 'worst', { hits: [H('切れる', 'body > p.a', [LONG], { amt: 40, cutXY: [40, 0], clips, boxes: [[0, 0, 120, 24]] })] }]]), doc, cfg);
      const m = d.fixes[0].measured;
      assert.deepStrictEqual(Object.keys(m), ['label', 'direction', 'x', 'y', 'box', 'hidden']);
      assert.deepStrictEqual([m.direction, m.x, m.y, m.box], ['右', 40, 0, { w: 120, h: 24 }]);
      assert.deepStrictEqual(m.hidden, clips.slice(0, 3));
      assert.match(d.fixes[0].actual, /右に 40px 切れる、箱の大きさは幅 120px、高さ 24px、隠れた文字は、全文「株式会社1」のうち、見えているのは「株式」/);
    });
    await t('崩れの向きは、切れるでは右、下、右と下、枠の外に出るでは横、縦、横と縦になり、この 2 つの種類では null にならない', () => {
      const dir = (kind, cutXY) => M.decide(facts([['normal', 'worst', { hits: [H(kind, 'body > p.a', [LONG], { amt: Math.max(...cutXY), cutXY })] }]]), doc, cfg).fixes[0].measured;
      assert.deepStrictEqual([dir('切れる', [40, 0]).direction, dir('切れる', [0, 18]).direction, dir('切れる', [6, 18]).direction], ['右', '下', '右と下']);
      assert.deepStrictEqual([dir('枠の外に出る', [8, 0]).direction, dir('枠の外に出る', [0, 5]).direction, dir('枠の外に出る', [8, 5]).direction], ['横', '縦', '横と縦']);
      const m = dir('枠の外に出る', [8, 5]);
      assert.deepStrictEqual([m.x, m.y], [8, 5]);
    });
    // 赤い枠を 1 件につき 3 か所までにして、写真を読めるようにするため。
    await t('赤い枠は、1 件につき 3 か所までにする', () => { const d = M.decide(facts([['normal', 'worst', { hits: [H('重なる', 'body > p', [], { locs: [[0], [1], [2], [3]] })] }]]), doc, cfg); assert.deepStrictEqual(d.fixes[0].photo.frames, [[0], [1], [2]]); });
    await t('描けない文字があるときは、崩れを決めずに、その文字を並べて止まる', () => assert.throws(() => M.decide(facts([['normal', 'worst', { missing: ['', ''] }]]), doc, cfg), e => e.message === '描けない文字:  '));
    await t('ふだんのデータでも、ふだんの幅の画面に文字が描かれないか、ページのエラーが出るときは、崩れを決めずに止まる', () => { assert.throws(() => M.decide(facts([['normal', 'sample', { texts: [] }]]), doc, cfg), /ふだんのデータでも/); assert.throws(() => M.decide(facts([['normal', 'sample', { errors: ['x'] }]]), doc, cfg), /\(x\)/); });
    await t('同じ測った結果からは、いつも同じ下書きを作る', () => { const f = facts([['narrow', 'worst', { hits: [H('切れる', 'body > p', [LONG]), H('重なる', 'body > q')] }]]); assert.strictEqual(JSON.stringify(M.decide(f, doc, cfg)), JSON.stringify(M.decide(JSON.parse(JSON.stringify(f)), doc, cfg))); });
    await t('--check はツールがないフォルダで終了コード 1、引数の誤りは終了コード 2 と「使い方:」', () => {
      assert.strictEqual(run(['--check', tmp, 'chromium']).status, 1);
      // 呼び出しの誤りに、正しい呼び出し方を示すため。
      for (const a of [[], ['a', 'b'], ['--check', tmp, 'firefox']]) { const r = run(a); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^使い方:/); }
    });

    await t('点検する範囲の要素が 0 件と処理が止まる値の状態で消えても止めず、ほかの状態で消えたとき、設定ごとに範囲が違うときは止める。下書きは範囲を持つ', () => {
      const lost = (st, scope) => ({ noScope: true, hits: [], crossing: [], texts: [], all: {}, shapes: {}, missing: [], rowsFound: 0, scope });
      const ok = facts([['normal', 'empty', lost('empty', '#l')], ['normal', 'stop', lost('stop', '#l')]]);
      ok.runs.forEach(r => { r.scope = '#l'; if (r.noScope) r.scope = '#l'; });
      assert.strictEqual(M.decide(ok, doc, cfg).scope, '#l');
      const bad = facts([['normal', 'one', lost('one', '#l')]]); bad.runs.forEach(r => { r.scope = '#l'; });
      assert.throws(() => M.decide(bad, doc, cfg), /点検する範囲 #l に当たる要素がない/);
      // 設定ごとに範囲が違う材料にするため。
      const diff = facts([]); diff.runs.forEach(r => { r.scope = '#l'; }); diff.runs[7].scope = 'table';
      assert.throws(() => M.decide(diff, doc, cfg), /設定ごとに点検する範囲が違う\(#l と table\)/);
      assert.strictEqual(M.decide(facts([]), doc, Object.assign({ scope: 'main' }, cfg)).scope, 'main');
    });
    await t('点検する範囲が消えた 0 件の状態では、ページの全体に代わりの文字が出ていれば何も出ないにせず、出ていなければ何も出ないにする', () => {
      const s = { texts: ['table\tthead > th\t氏名', 'table > tbody > tr > td:列1\t架空 太郎'], all: {}, pageTexts: ['body > h1\t会員', 'body > table > tbody > tr > td:列1\t架空 太郎'] };
      const gone = { noScope: true, texts: [], all: {}, pageTexts: ['body > h1\t会員'] };
      const none = M.decide(facts([['normal', 'sample', s], ['normal', 'empty', gone]]), doc, cfg);
      assert.deepStrictEqual(none.fixes.map(f => f.kind), ['何も出ない']);
      const shown = M.decide(facts([['normal', 'sample', s], ['normal', 'empty', Object.assign({}, gone, { pageTexts: ['body > h1\t会員', 'body > p.none\t該当なし'] })]]), doc, cfg);
      assert.strictEqual(shown.fixes.length, 0);
    });
    await t('rowStrings は、点検用の行ごとの値の文字を行の順に返す', () => {
      const r = M.rowStrings(doc);
      assert.strictEqual(r.length, doc.sets.worst.length);
      assert.ok(r.every(g => Array.isArray(g)) && r[0].includes(LONG));
      assert.deepStrictEqual(r.map((g, i) => g.length > 0 || doc.values.filter(v => v.state === 'worst' && v.row === i).every(v => v.search.length === 0)), r.map(() => true));
    });
    await t('決めてほしいことの actual は、測った事実から、状態と条件と出た文字を使った文で書く', () => {
      const d = M.decide(facts([['narrow', 'worst', { hits: [H('値がないときの文字', 'body > p.b', ['null', '( )'])] }]]), doc, cfg);
      assert.strictEqual(d.decisions[0].actual, '点検用のデータの画面(狭い画面(幅 320px))に、「null」、「( )」と出る。');
      assert.strictEqual(d.decisions[0].title, '');
    });
    await t('崩れの種類を問わない観点の値は、点検用のデータの崩れに付けず、同じ行の値と、点検用のデータでない状態の値は付ける', () => {
      const note = doc.values.find(v => v.viewpoint === '長い文字' && v.item === 'note').label;
      const d = M.decide(facts([['normal', 'worst', { hits: [H('行の先頭の記号', 'body > p.a', [note])] }]]), doc, cfg);
      assert.deepStrictEqual(d.fixes[0].values, []);
      const row = M.decide(facts([['normal', 'worst', { hits: [H('行の先頭の記号', 'body > p.a', [note], { rows: [LONG + ' ' + note] })] }]]), doc, cfg);
      assert.ok(row.fixes[0].values.length > 0 && row.fixes[0].values.every(v => v.sameRow));
      const one = M.decide(facts([['normal', 'one', { hits: [H('重なる', 'body > p.a')] }]]), doc, cfg);
      assert.deepStrictEqual(one.fixes[0].values, [{ item: 'すべての行', label: '1 件' }]);
    });
    await t('点検用のデータでない状態だけで出る崩れの観点は、その状態の値がないとき、崩れの種類から決める', () => {
      const none = make({ items: [{ name: 'name', type: '氏名', required: true, stops: false, label: 'name' }], normal: { name: '架空 太郎' } });
      const d = M.decide(facts([['normal', 'stop', { hits: [H('折り返す', 'body > p.a')].map(h => Object.assign(h, { kind: '行の先頭の記号' })) }]]), none, cfg);
      assert.strictEqual(d.fixes[0].viewpoint, '折り返す位置');
    });

    await t('--config は、ページを配る道の measure.json を、ツールのフォルダ、outDir、values、幅の既定とともに書き(画面の名前 name は書かず)、--root の外のページは終了コード 2 にする', () => {
      const dir = fs.mkdtempSync(path.join(tmp, 'c-')), root = fs.mkdtempSync(path.join(tmp, 'r-'));
      fs.mkdirSync(path.join(root, 'sub'));
      fs.writeFileSync(path.join(root, 'sub', 'list.html'), '<!doctype html><title>題</title><h1> 会員の <b>一覧</b></h1>');
      fs.writeFileSync(path.join(root, 'plain.html'), '<!doctype html><p>あ</p>');
      const r = run(['--config', dir, '--page', path.join(root, 'sub', 'list.html'), '--root', root]);
      // 書いた先のパスを、実行者に伝えるため。
      assert.strictEqual(r.status, 0, r.stderr); assert.match(r.stdout, /^書いた: .*measure\.json\n$/);
      const c = JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8'));
      // 測る設定が、決めた項目をすべて持ち、余計な項目を持たないようにするため。
      assert.deepStrictEqual(c, { tools: path.resolve(__dirname, '..', '..', '.tools'), outDir: dir, values: path.join(dir, 'values.json'), root: fs.realpathSync(root), page: 'sub/list.html', actualWidth: 1280, maxWidth: 1920, height: 900 });
      const w = run(['--config', dir, '--page', path.join(root, 'plain.html'), '--root', root, '--width', '800', '--max-width', '1600']);
      const c2 = JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8'));
      assert.deepStrictEqual([w.status, c2.name, c2.actualWidth, c2.maxWidth], [0, undefined, 800, 1600]);
      const out = run(['--config', dir, '--page', path.join(tmp, 'm.json'), '--root', root]);
      // 呼び出しの誤りを、決めた形で伝えるため。
      assert.strictEqual(out.status, 2); assert.match(out.stderr, /^失敗: /); assert.match(out.stderr, /\n理由: 測る設定を書けない\(.*\)\nユーザーが次にすること: /);
    });
    await t('--config の DB の道は、対象のファイルの絶対パスを file に書き、name、url、root、page を持たない measure.json を書き、フォルダと引数の誤りは終了コード 2 にする', () => {
      const dir = fs.mkdtempSync(path.join(tmp, 'd-')), t1 = path.join(dir, 'Members.tsx');
      fs.writeFileSync(t1, 'export default () => <main><h1>会員の一覧</h1></main>');
      const r = run(['--config', dir, '--db', t1]);
      assert.strictEqual(r.status, 0, r.stderr);
      const c = JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8'));
      assert.deepStrictEqual([c.name, c.file, 'url' in c, 'root' in c, 'page' in c], [undefined, t1, false, false, false]);
      M.check(Object.assign({}, c), true);
      assert.strictEqual(run(['--config', dir, '--db', dir]).status, 2);
      for (const a of [['--config', dir], ['--config', dir, '--url', 'http://a.example.com/', '--db', t1], ['--config', dir, '--page', t1], ['--config', dir, '--db', t1, '--width', '100']]) assert.strictEqual(run(a).status, 2, a.join(' '));
    });
    await t('--config-from は、target.json の項目(url、page、root、db、api、storageState、file、width、maxWidth)から、--config と同じ measure.json を target.json のフォルダに書き、組が合わない target.json と項目の誤りは終了コード 2 にする', () => {
      const dir = fs.mkdtempSync(path.join(tmp, 'cf-')), root = fs.mkdtempSync(path.join(tmp, 'cr-'));
      fs.mkdirSync(path.join(root, 'sub')); fs.writeFileSync(path.join(root, 'sub', 'list.html'), '<!doctype html><p>あ</p>');
      const t1 = path.join(dir, 'Members.tsx'); fs.writeFileSync(t1, 'export default () => null');
      const cfg = o => { fs.writeFileSync(path.join(dir, 'target.json'), JSON.stringify({ route: 'DB', measure: o })); return run(['--config-from', path.join(dir, 'target.json')]); };
      const read = () => JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8'));
      // 2 つの道の結果の一致を見るため。
      const same = (o, args) => { const r = cfg(o); assert.strictEqual(r.status, 0, r.stderr); assert.match(r.stdout, /^書いた: .*measure\.json\n$/); const a = read(); const r2 = run(['--config', dir, ...args]); assert.strictEqual(r2.status, 0, r2.stderr); assert.deepStrictEqual(a, read()); };
      // --page の道が一致することを確かめるため。
      same({ page: path.join(root, 'sub', 'list.html'), root, width: 800, maxWidth: 1600, route: 'ブラウザ側', dataFile: 'x.js' }, ['--page', path.join(root, 'sub', 'list.html'), '--root', root, '--width', '800', '--max-width', '1600']);
      same({ db: t1, url: null }, ['--db', t1]);
      same({ url: 'http://127.0.0.1:1/x', file: t1, width: '900' }, ['--url', 'http://127.0.0.1:1/x', '--file', t1, '--width', '900']);
      // 幅が 320 より小さい値など、誤った設定の組を並べるため。
      for (const o of [{}, { url: 'http://a.example.com/', db: t1 }, { page: t1 }, { url: 'http://a.example.com/', storageState: t1 }, { db: t1, width: 100 }, { db: dir }, { db: t1, width: 'x' }]) assert.strictEqual(cfg(o).status, 2, JSON.stringify(o));
      assert.strictEqual(run(['--config-from', path.join(dir, 'ない.json')]).status, 2); assert.strictEqual(run(['--config-from']).status, 2); fs.writeFileSync(path.join(dir, 'target.json'), JSON.stringify({ db: t1 })); assert.strictEqual(run(['--config-from', path.join(dir, 'target.json')]).status, 2);
    });
    await t('--config-from は、worstCaseHtml があるとき、confirmed-input.json の書く先のパスと部品の名前から page を決め、root を page を含む祖先まで広げる。scope は measure.json の scope に書く', () => {
      const dir = fs.mkdtempSync(path.join(tmp, 'cw-')), base = fs.mkdtempSync(path.join(tmp, 'cb-'));
      fs.mkdirSync(path.join(base, 'orig'), { recursive: true }); fs.mkdirSync(path.join(base, 'out'), { recursive: true });
      fs.writeFileSync(path.join(base, 'out', 'page.worst-case.html'), '<!doctype html><p>あ</p>');
      const tj = m => fs.writeFileSync(path.join(dir, 'target.json'), JSON.stringify({ measure: m }));
      const read = () => JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8'));
      const m = { root: path.join(base, 'orig'), worstCaseHtml: 'page.worst-case.html', base, scope: '#member-list' };
      tj(m); assert.strictEqual(run(['--config-from', path.join(dir, 'target.json')]).status, 2); // confirmed-input.json がない
      fs.writeFileSync(path.join(dir, 'confirmed-input.json'), JSON.stringify({ '書く先のパス': 'out' }));
      const r = run(['--config-from', path.join(dir, 'target.json')]); assert.strictEqual(r.status, 0, r.stderr);
      // 期待するパスを、元のパスから orig/../ を除いた形で作るため。
      const c = read(); assert.strictEqual(c.page, 'orig/../out/page.worst-case.html'.replace('orig/../', '')); assert.strictEqual(c.root, fs.realpathSync(base).split(path.sep).join('/')); assert.strictEqual(c.scope, '#member-list');
      assert.strictEqual(c.page, 'out/page.worst-case.html');
      tj({ root: path.join(base, 'orig'), worstCaseHtml: 'page.worst-case.html', base: 'rel' }); assert.strictEqual(run(['--config-from', path.join(dir, 'target.json')]).status, 2);
      tj({ root: path.join(base, 'orig'), worstCaseHtml: 'ない.worst-case.html', base }); assert.strictEqual(run(['--config-from', path.join(dir, 'target.json')]).status, 2);
      tj({ db: path.join(dir, 'target.json'), scope: '' }); assert.strictEqual(run(['--config-from', path.join(dir, 'target.json')]).status, 2);
      tj({ db: path.join(dir, 'target.json'), scope: 'table' }); assert.strictEqual(run(['--config-from', path.join(dir, 'target.json')]).status, 0); assert.strictEqual(read().scope, 'table');
    });
    await t('--check は、tools.package.json の 6 つの道具のどれでも、入っていて版が一致するかを見る。版が違う、ないものは終了コード 1、一覧にない名前は 2', () => {
      const fake = fs.mkdtempSync(path.join(tmp, 'ck-')), vers = require('../../assets/tools.package.json').dependencies;
      for (const n of ['mustache', 'ajv', 'parse5', 'es-module-lexer']) {
        assert.strictEqual(run(['--check', fake, n]).status, 1, n + ' ない');
        fs.mkdirSync(path.join(fake, 'node_modules', n), { recursive: true });
        fs.writeFileSync(path.join(fake, 'node_modules', n, 'package.json'), JSON.stringify({ version: '0.0.1' }));
        assert.strictEqual(run(['--check', fake, n]).status, 1, n + ' 版違い');
        fs.writeFileSync(path.join(fake, 'node_modules', n, 'package.json'), JSON.stringify({ version: vers[n] }));
        assert.strictEqual(run(['--check', fake, n]).status, 0, n + ' 一致');
      }
      assert.strictEqual(run(['--check', fake, 'playwright']).status, 1);
      assert.strictEqual(run(['--check', fake, '@playwright/browser-chromium']).status, 1);
      assert.strictEqual(run(['--check', fake, 'lodash']).status, 2);
      for (const n of Object.keys(vers)) assert.strictEqual(run(['--check', TOOLS, n]).status, 0, 'スキルの .tools の ' + n);
    });
    await t('screenName は、いちばん上の見出し、<title>、ファイルの名前の順に画面の名前を決める', () => {
      assert.strictEqual(M.screenName('<h1></h1><h1>見出し</h1><title>題</title>', 'a.html'), '見出し');
      assert.strictEqual(M.screenName('<title>題</title>', 'a.html'), '題');
      assert.strictEqual(M.screenName('<p>あ</p>', 'a.html'), 'a.html');
    });
    await t('screenName は、中身が空の子要素を含む括弧(半角と全角)を括弧ごと除いて前後の空白を詰め、括弧の外の空の子要素はその要素だけを除く', () => {
      assert.strictEqual(M.screenName('<h1>会員の一覧(<span id="count"></span> 人)</h1>', 'a.html'), '会員の一覧');
      assert.strictEqual(M.screenName('<h1>会員の一覧 （<b><i></i></b>件） 画面</h1>', 'a.html'), '会員の一覧 画面');
      assert.strictEqual(M.screenName('<h1>会員の一覧 <span id="n"></span> です(全体)</h1>', 'a.html'), '会員の一覧 です(全体)');
      assert.strictEqual(M.screenName('<h1><span></span></h1><title>題</title>', 'a.html'), '題');
    });

    if (!M.hasTool(TOOLS, 'chromium')) { process.stdout.write('不合格: 実際の Chromium での確かめ(' + TOOLS + ' に playwright と chromium がない)\n'); failed++; process.exitCode = 1; return; }
    const { chromium } = require(path.join(TOOLS, 'node_modules', 'playwright'));
    const browser = await chromium.launch();
    // 崩れの種類ごとに、小さな HTML で測った結果を見るため。
    const measure = async (body, o = {}, width = 400) => {
      // テストごとに、前のテストの HTML が残らないページで測るため。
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
      await t('切れるは、隠れた文字の全文と見えている所の組(clips)と、横と縦の量(cutXY)を持つ', async () => {
        const r = await measure('<div class="a" style="width:80px;overflow:hidden;white-space:nowrap">ながいながいながいもじ</div>');
        const h = r.hits.find(x => x.kind === '切れる');
        assert.strictEqual(h.clips.length, 1);
        assert.strictEqual(h.clips[0].full, 'ながいながいながいもじ');
        assert.ok(h.clips[0].visible.length >= 1 && h.clips[0].visible.length < h.clips[0].full.length && h.clips[0].full.startsWith(h.clips[0].visible));
        assert.ok(h.cutXY[0] > 1 && h.cutXY[1] <= 1);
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
      await t('枠の外に出るは、行の高さが文字の高さより小さくても、行の高さの箱の外に出た文字の描画の箱だけでは数えず、行の高さを超えて出る文字は数える', async () => {
        const r = await measure('<span class="i" style="font-size:24px;line-height:1;display:inline-flex">add</span><div class="t" style="font-size:16px;line-height:1.2">フィールド管理</div><div class="u" style="height:20px;line-height:1.2;font-size:16px">あ<br>い<br>う</div>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === '枠の外に出る').map(h => h.key), ['body > div.u']);
      });
      const measureLig = async (body, o = {}) => {
        const page = await browser.newPage({ viewport: { width: 400, height: 600 } });
        try { await page.setContent('<!doctype html><meta charset="utf-8"><style>@font-face{font-family:Lig;src:url(' + LIG + ')}body{margin:0;font:16px/1.5 sans-serif}.i{font-family:Lig;line-height:1}</style>' + body); await page.evaluate(() => document.fonts.load('44px Lig', 'add').then(() => document.fonts.ready)); return await page.evaluate(M.collect, o); } finally { await page.close(); }
      };
      await t('Chromium の Canvas の measureText は、合字のフォントで文字 add を 1 つの絵として測り、絵の範囲は文字の箱より狭い', async () => {
        const page = await browser.newPage();
        try {
          await page.setContent('<!doctype html><style>@font-face{font-family:Lig;src:url(' + LIG + ')}</style><span style="font:44px Lig">add</span>');
          const m = await page.evaluate(() => document.fonts.load('44px Lig', 'add').then(() => { const c = document.createElement('canvas').getContext('2d'); c.font = '44px Lig'; const x = c.measureText('add'); return { w: x.width, l: x.actualBoundingBoxLeft, r: x.actualBoundingBoxRight, a: x.actualBoundingBoxAscent, d: x.actualBoundingBoxDescent }; }));
          // add が 1 つの絵として測れ、絵が文字の箱より狭いことを見るため。
          assert.ok(Math.abs(m.w - 44) < 0.5 && Math.abs(-m.l - 13.2) < 0.5 && Math.abs(m.r - 30.8) < 0.5 && Math.abs(m.a - 17.6) < 0.5 && Math.abs(m.d) < 0.5, JSON.stringify(m));
        } finally { await page.close(); }
      });
      await t('枠の外に出るは、文字の箱が要素の箱より大きくても、合字の文字の絵の範囲が要素の箱の中にあるときは数えず、絵が箱を越えるときは数える', async () => {
        const wrap = size => '<span class="i" style="display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;font-size:' + size + 'px">add</span>';
        // 文字の箱は 44px で 36px を越えるが、絵は中にあり、数えないことを見るため。
        assert.deepStrictEqual((await measureLig(wrap(44))).hits.filter(h => h.kind === '枠の外に出る').map(h => h.key), []);
        // 絵が越えるときは数えることを見るため。
        assert.deepStrictEqual((await measureLig(wrap(100))).hits.filter(h => h.kind === '枠の外に出る').map(h => h.key), ['body > span.i']);
      });
      await t('枠の外に出るは、背景を持つ文字の要素では、絵が箱の中にあっても、文字の箱が背景の箱の外に出れば数える', async () => {
        const r = await measureLig('<span class="i" style="display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;font-size:44px;background:#ccc">add</span>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === '枠の外に出る').map(h => h.key), ['body > span.i']);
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
        // 数字を含む id とクラスと、表のセルを持つ要素を作るため。
        const r = await measure('<table id="t1"><tr id="row-3" class="row-3 r"><td>あ</td><td><span class="v" style="display:inline-block;width:400px">い</span></td></tr></table>', {}, 300);
        assert.deepStrictEqual(r.hits.map(h => h.key), ['body > table > tbody > tr.r > td:列2 > span.v']);
      });
      await t('点検する範囲を 1 つの要素に絞ると、その外の崩れを数えない', async () => {
        const html = '<header style="width:600px">メニュー</header><main><p class="a">null</p></main>';
        assert.deepStrictEqual(kinds(await measure(html, { scope: 'main' })), ['値がないときの文字 main > p.a']);
        assert.strictEqual((await measure(html)).hits.length, 2);
        const none = await measure(html, { scope: 'aside', pageTexts: true });
        assert.ok(none.noScope && none.hits.length === 0 && none.texts.length === 0 && none.pageTexts.includes('body > header\tメニュー') && none.pageTexts.includes('body > main > p.a\tnull'));
      });
      await t('崩れごとに、いちばん内側の表やリストの名前を持つ', async () => {
        const r = await measure('<ul class="l"><li><b class="x">null</b></li><li>い</li></ul>');
        assert.strictEqual(r.hits[0].container, 'body > ul.l');
      });
      await t('文字だけ 200% は、px で決めた文字も含めて、すべての要素の文字の大きさを 2 倍にする', async () => {
        const page = await browser.newPage();
        await page.setContent('<p style="font-size:14px">あ<span style="font-size:0.5em">い</span></p>');
        await M.prepare(page, 'text');
        assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('p, span')].map(e => getComputedStyle(e).fontSize)), ['28px', '14px']);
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
        // 量の順と、画面の外の要素を選ばないことを見るため。
        const r = await measure('<ul class="l" style="margin:0;padding:0;list-style:none">' + row(60, 0) + row(200, 0) + row(120, 0) + row(90, 0) + row(300, 500) + '</ul>');
        const g = r.hits.find(h => h.kind === '切れる');
        // 画面の外の量 250 の行を選ばずに、見える要素を量の順に選ぶため。
        assert.deepStrictEqual(g.locs, [[0, 1, 0], [0, 2, 0], [0, 3, 0]]);
        assert.ok(g.rows.includes('値200'));
      });
      await t('崩れた要素がすべて画面の右の外にあるときは、その要素を、画面の外の印を付けて選ぶ', async () => {
        const row = (w, l) => '<li style="position:relative;height:20px"><span class="c" style="position:absolute;left:' + l + 'px;width:50px;overflow:hidden;white-space:nowrap"><b style="display:inline-block;width:' + w + 'px">値' + w + '</b></span></li>';
        // 崩れた要素が画面の右の外にしかない画面を作るため。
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
      await t('枠の外に出るは、はみ出した先が横にも縦にも送れる外側の要素(overflow が auto か scroll)の中なら数えない', async () => {
        const r = await measure('<div class="s" style="width:100px;overflow:auto"><div class="m" style="width:100px"><p class="in" style="width:150px;margin:0">あ</p></div></div><div class="t" style="width:100px"><p class="x" style="width:150px;margin:0">い</p></div><div class="v" style="width:100px;height:30px;overflow-y:scroll"><div style="width:100px"><p class="y" style="width:150px;margin:0">う</p></div></div>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === '枠の外に出る').map(h => h.key), ['body > div.t > p.x']);
      });
      await t('表の中の要素(tbody、tr)の崩れは外側の表の 1 件にまとめ、表の枠を付け、値は崩れた行の文字から付ける', async () => {
        const r = await measure('<table class="t" style="width:200px;height:60px"><tbody><tr style="display:block;position:absolute;left:0;top:0;width:50px;height:20px"><td>あ</td></tr><tr style="display:block;position:absolute;left:0;top:10px;width:50px;height:20px"><td>い</td></tr></tbody></table>');
        assert.deepStrictEqual(r.hits.filter(h => h.kind === '重なる').map(h => h.key + ' ' + JSON.stringify(h.locs)), ['body > table.t [[0]]']);
        const m = await measure('<table class="t"><tbody><tr><td>x</td></tr></tbody></table><div class="u" style="width:50px;overflow:hidden;white-space:nowrap">ながいながいながいながいながい</div>');
        assert.deepStrictEqual(m.hits.map(h => h.key), ['body > div.u']);
      });
      await t('点検する範囲は、点検用の行の値の文字を持つ要素と、2 つのページで文字が違う要素のすべてを含むいちばん内側の要素にし、表の中なら外側の table まで上げ、id があれば #id、なければ子の番号のセレクタにし、実行者が決めない', async () => {
        const site2 = path.join(tmp, 'site2');
        fs.mkdirSync(site2);
        const page = (body, js) => '<!doctype html><meta charset="utf-8">' + body + '<script>const s=new URLSearchParams(location.search).get("data");' + js + '</script>';
        fs.writeFileSync(path.join(site2, 'ul.html'), page('<h1>会員</h1><p>注記</p><ul id="l"></ul>', 'document.getElementById("l").innerHTML=(s==="worst"?["小笠原　左近衛門之丞","乙"]:s==="empty"?[]:["架空 太郎"]).map(x=>"<li>"+x+"</li>").join("")'));
        fs.writeFileSync(path.join(site2, 'table.html'), page('<h1>会員</h1><table class="t"><tbody id="b"></tbody></table>', 'document.getElementById("b").innerHTML=(s==="worst"?["小笠原　左近衛門之丞"]:s==="empty"?[]:["架空 太郎"]).map(x=>"<tr><td>"+x+"</td></tr>").join("");if(s==="empty")document.querySelector("table").remove()'));
        const list = 'document.querySelector("ul").innerHTML=(s==="worst"?["小笠原　左近衛門之丞","乙"]:s==="empty"?[]:["架空 太郎"]).map(x=>"<li>"+x+"</li>").join("")';
        fs.writeFileSync(path.join(site2, 'root.html'), page('<div id="root"><div><h1>会員</h1><ul></ul></div></div>', list));
        fs.writeFileSync(path.join(site2, 'dup.html'), page('<div id="root"><p>x</p></div><div id="root"><h1>会員</h1><ul></ul></div>', list));
        fs.writeFileSync(path.join(site2, 'none.html'), page('<h1>会員</h1><p>注記</p>', ''));
        const rows = [['小笠原　左近衛門之丞'], ['乙']];
        // 3 つのページを、同じ手順で測るため。
        const scopeOf = async (file, o = {}) => (await M.withPages({ tools: TOOLS, root: site2, page: file }, visit => M.measureWith({ actualWidth: 800, height: 600 }, visit, Object.assign({ conditions: ['normal'], rows }, o))));
        const u = await scopeOf('ul.html');
        assert.deepStrictEqual([...new Set(u.map(r => r.scope))], ['#l']);
        assert.strictEqual(u.length, 6);
        const tb = await scopeOf('table.html', { rows: [['小笠原　左近衛門之丞']] });
        assert.deepStrictEqual([...new Set(tb.map(r => r.scope))], ['body > table:nth-child(2)']);
        assert.ok(tb.find(r => r.state === 'empty').noScope && !tb.find(r => r.state === 'worst').noScope);
        const rt = await scopeOf('root.html');
        assert.deepStrictEqual([...new Set(rt.map(r => r.scope))], ['#root > div:nth-child(1) > ul:nth-child(2)']);
        const dp = await scopeOf('dup.html');
        assert.deepStrictEqual([...new Set(dp.map(r => r.scope))], ['body > div:nth-child(2) > ul:nth-child(2)']);
        const d = M.decide({ runs: tb, rejected: [] }, doc, { name: 'x' });
        assert.strictEqual(d.scope, 'body > table:nth-child(2)');
        // 値の文字が出ないページを、点検済みとして通さないため。
        await assert.rejects(() => scopeOf('none.html'), /^Error: 点検用のデータの画面が描かれない\(点検用の行の値の文字が/);
        // 手で足した範囲の扱いを見るため。
        const manual = await M.withPages({ tools: TOOLS, root: site2, page: 'ul.html' }, visit => M.measureWith({ actualWidth: 800, height: 600, scope: 'main' }, visit, { conditions: ['normal'], rows }));
        assert.deepStrictEqual([...new Set(manual.map(r => r.scope))], ['main']);
        const rej = [{ state: 'worst', row: 0 }, { state: 'worst', row: 1 }];
        await assert.rejects(() => scopeOf('ul.html', { rejected: rej }), /描かれない/);
      });
      await t('測るときの画面の名前は、開いた画面の最初の <h1> から決め、状態で文字が違う子要素は括弧ごと除き、<h1> がなければ <title>、どちらもなければ対象のファイルの名前にする', async () => {
        const site3 = path.join(tmp, 'site3');
        fs.mkdirSync(site3);
        const pg = (head, js) => '<!doctype html><meta charset="utf-8">' + head + '<p id="x">本文</p><script>const s=new URLSearchParams(location.search).get("data");' + js + '</script>';
        fs.writeFileSync(path.join(site3, 'a.html'), pg('<h1>ログイン</h1>', ''));
        fs.writeFileSync(path.join(site3, 'b.html'), pg('<h1>会員の一覧(<span id="n">0</span> 人) <small>一覧</small></h1>', 'document.getElementById("n").textContent=s==="worst"?"1000":"1"'));
        fs.writeFileSync(path.join(site3, 'c.html'), pg('<title>題名</title>', ''));
        fs.writeFileSync(path.join(site3, 'd.html'), pg('', ''));
        // DB の道の measure.json と同じく file を持つ設定で測るため。
        const nameOf = async (file, c = {}) => (await M.withPages({ tools: TOOLS, root: site3, page: file }, visit => M.measureWith(Object.assign({ actualWidth: 800, height: 600, scope: 'body', file: 'Server.mjs' }, c), visit, { conditions: ['normal'], rows: [] })))[0].name;
        assert.strictEqual(await nameOf('a.html'), 'ログイン');
        assert.strictEqual(await nameOf('b.html'), '会員の一覧 一覧');
        assert.strictEqual(await nameOf('c.html'), '題名');
        assert.strictEqual(await nameOf('d.html'), 'Server.mjs');
        assert.strictEqual(await nameOf('d.html', { file: '/x/y/Server.mjs' }), 'Server.mjs', '絶対パスの file は、名前の最後の手がかりに、ファイルの名前だけを使う');
        assert.strictEqual(await nameOf('a.html', { name: '手で足した名前' }), undefined, '手で足した name があるときは、画面から決めない');
        const fr = facts([]); fr.runs[0].name = 'ログイン';
        const dn = M.decide(fr, doc, { file: '/a/b/Server.mjs' });
        assert.deepStrictEqual([dn.name, dn.target, dn.targetLabel], ['ログイン', 'Server.mjs', '対象のファイル']);
        assert.strictEqual(M.decide(facts([]), doc, { file: '/a/b/Server.mjs' }).name, 'Server.mjs');
        const du = M.decide(fr, doc, { url: 'http://localhost:8001/master/fields', file: '/a/Page.tsx' });
        assert.deepStrictEqual([du.name, du.target, du.targetLabel], ['ログイン', 'http://localhost:8001/master/fields', 'URL']);
        assert.deepStrictEqual([M.decide(fr, doc, { page: 'sub/a.html' }).target, M.decide(fr, doc, { page: 'sub/a.html' }).targetLabel, M.decide(fr, doc, { name: '手で', url: 'http://x.example.com/' }).name], ['sub/a.html', 'ページのパス', '手で']);
      });
      await t('<h1> がない画面の名前は、対象のファイルの title="…" のうち画面に見えている最初のもの、<title>、ファイルの名前の順に決める', async () => {
        const site4 = path.join(tmp, 'site4'); fs.mkdirSync(site4);
        fs.writeFileSync(path.join(site4, 'e.html'), '<!doctype html><meta charset="utf-8"><title>題名</title><div class="hd">フィールド管理</div><h1></h1>');
        fs.writeFileSync(path.join(site4, 'f.html'), '<!doctype html><meta charset="utf-8"><title>題名</title><div>本文</div>');
        fs.writeFileSync(path.join(site4, 'g.html'), '<!doctype html><meta charset="utf-8"><h1>見出し</h1><div>フィールド管理</div>');
        const src = path.join(tmp, 'Page.tsx');
        fs.writeFileSync(src, '<Button data-title="削除" /><Header title={name} /><Icon title="見えない" /><Header title="フィールド管理" /><X title=\'本文\' />');
        assert.deepStrictEqual(M.titleAttrs(src), ['見えない', 'フィールド管理', '本文']);
        assert.deepStrictEqual(M.titleAttrs('Page.tsx'), []);
        // 5 つの場合で同じ手順を使うため。
        const nameIn = async (file, c) => (await M.withPages({ tools: TOOLS, root: site4, page: file }, visit => M.measureWith(Object.assign({ actualWidth: 800, height: 600, scope: 'body' }, c), visit, { conditions: ['normal'], rows: [] })))[0].name;
        assert.strictEqual(await nameIn('e.html', { file: src }), 'フィールド管理');
        assert.strictEqual(await nameIn('f.html', { file: src }), '本文');
        assert.strictEqual(await nameIn('e.html', { file: '/none/Page.tsx' }), '題名');
        assert.strictEqual(await nameIn('g.html', { file: src }), '見出し');
      });
      await t('測り始めに、点検する範囲の見える列の見出し(th と role=columnheader)を集め、items.json の label にない見出しがあれば「止まる: 項目にない見出し <一覧>」で止まり、すべてあれば測り、見えない見出しと範囲の外の見出しは数えない', async () => {
        const site6 = path.join(tmp, 'site6'); fs.mkdirSync(site6);
        fs.writeFileSync(path.join(site6, 'h.html'), '<!doctype html><meta charset="utf-8"><table><thead><tr><th>氏名</th><th style="display:none">隠れた列</th><th> 所属 </th></tr></thead></table><div role="row"><span role="columnheader">金額</span></div><main><p>あ</p></main>');
        // 照合の条件ごとに、同じ手順で測るため。
        const w6 = (labels, scope) => M.withPages({ tools: TOOLS, root: site6, page: 'h.html' }, visit => M.measureWith({ actualWidth: 800, height: 600, scope, name: '画面' }, visit, { conditions: ['normal'], labels }));
        assert.deepStrictEqual((await w6(['氏名', '所属', '金額'], 'body')).length, 6);
        await assert.rejects(() => w6(['氏名'], 'body'), e => e.stop === true && e.message === '止まる: 項目にない見出し 「所属」、「金額」');
        assert.deepStrictEqual((await w6(['氏名'], 'main')).length, 6);
        const out = fs.mkdtempSync(path.join(tmp, 'hd-'));
        fs.writeFileSync(path.join(out, 'items.json'), JSON.stringify({ items: [{ name: 'a', label: '氏名' }], normal: {} }));
        await assert.rejects(() => M.withPages({ tools: TOOLS, root: site6, page: 'h.html' }, visit => M.measureWith({ actualWidth: 800, height: 600, scope: 'body', name: '画面', outDir: out }, visit, { conditions: ['normal'] })), /止まる: 項目にない見出し/);
        assert.deepStrictEqual(M.readLabels(out), ['氏名']); assert.strictEqual(M.readLabels(path.join(out, 'ない')), undefined);
      });
      await t('--config の url の道は、静的な HTML から画面の名前を決めず、--file の絶対パスだけを file に書く', async () => {
        const srv = await M.serve(path.join(tmp, 'site2'));
        try {
          const dir = fs.mkdtempSync(path.join(tmp, 'u-'));
          const r = await new Promise(ok => require('child_process').execFile(process.execPath, [SCRIPT, '--config', dir, '--url', 'http://127.0.0.1:' + srv.address().port + '/ul.html', '--max-width', '1600'], { encoding: 'utf8' }, (e, out, err) => ok({ status: e ? e.code : 0, out, err })));
          assert.strictEqual(r.status, 0, r.err);
          const c = JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8'));
          const fl = path.join(dir, 'Page.tsx'); fs.writeFileSync(fl, '<Header title="一覧" />');
          const r2 = require('child_process').spawnSync(process.execPath, [SCRIPT, '--config', dir, '--url', 'http://127.0.0.1:1/x', '--file', fl], { encoding: 'utf8' });
          assert.strictEqual(r2.status, 0, r2.stderr); assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8')).file, fl);
          for (const a of [['--url', 'http://127.0.0.1:1/x', '--file', 'Page.tsx'], ['--page', fl, '--root', dir, '--file', fl]]) assert.strictEqual(require('child_process').spawnSync(process.execPath, [SCRIPT, '--config', dir, ...a], { encoding: 'utf8' }).status, 2, a.join(' '));
          assert.deepStrictEqual([c.name, c.page, c.root, c.maxWidth, c.actualWidth], [undefined, undefined, undefined, 1600, 1280]);
        } finally { srv.close(); }
      });
    } finally { await browser.close(); }

    const site = path.join(tmp, 'site');
    fs.mkdirSync(site);
    fs.writeFileSync(path.join(site, 'values.json'), JSON.stringify(doc));
    fs.writeFileSync(path.join(site, 'list.html'), '<!doctype html><meta charset="utf-8"><ul id="l"></ul><div data-worst-case-switch>切り替え</div><script>fetch("/values.json").then(r=>r.json()).then(v=>{const s=new URLSearchParams(location.search).get("data");const rows=s&&s!=="sample"?v.sets[s]:[{name:"架空 太郎",note:"見本",price:1200}];document.getElementById("l").innerHTML=rows.map(x=>"<li>"+x.note.charAt(0)+" "+x.name+" "+x.note+"</li>").join("")})</script>');
    // 形の正しい測る設定で、コマンドを動かすため。
    const conf = { tools: TOOLS, outDir: tmp, values: path.join(site, 'values.json'), root: site, page: 'list.html', actualWidth: 800, maxWidth: 1280, height: 600 };
    fs.writeFileSync(path.join(tmp, 'm.json'), JSON.stringify(conf));
    const r1 = run(['m.json']);
    await t('コマンドは、その場で配るページを 30 通りに測り、facts.json と draft.json を書く', () => {
      assert.strictEqual(r1.status, 0, r1.stderr);
      // 呼び出す側が、決めた件数と下書きの場所を 1 行で読めるようにするため。
      assert.match(r1.stdout, /^決めた: 直すところ \d+ 件、決めてほしいこと \d+ 件、問題がなかった値 \d+ 件\(.*draft\.json\)\n$/);
      const f = JSON.parse(fs.readFileSync(path.join(tmp, 'facts.json'), 'utf8'));
      assert.strictEqual(f.runs.length, 30);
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
      // 設定のどの項目が誤りかを、呼び出す側に示すため。
      const r = run(['bad.json']); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^失敗: url と page/);
      // 実行者が中止の表示に写す 2 行を、標準エラーに出すため。
      assert.match(r.stderr, /\n理由: 画面を測れない\(url と page.*\)\nユーザーが次にすること: /);
    });
    // tests/members-sample の見本の画面(固定の「DEV」ボタン、見えない「背景を閉じる」ボタン、画面の下に閉じた編集のシート、下のメニュー、名前の一覧。1,000 件の状態では 100 件だけを出す)を、本当のブラウザで 30 通りに測る。
    const mem = fs.mkdtempSync(path.join(tmp, 'members-'));
    fs.copyFileSync(path.join(__dirname, '.fixtures', 'members-sample', 'members.html'), path.join(mem, 'members.html'));
    const mdoc = make({ items: [{ name: 'name', type: '氏名', required: true, stops: false, label: '名前' }], normal: { name: '架空 太郎' } });
    fs.writeFileSync(path.join(mem, 'values.json'), JSON.stringify(mdoc));
    // 点検する範囲を body にし、固定の部品も範囲に入れるため。
    fs.writeFileSync(path.join(mem, 'm.json'), JSON.stringify({ tools: TOOLS, outDir: mem, values: path.join(mem, 'values.json'), root: mem, page: 'members.html', scope: 'body', name: 'メンバー', actualWidth: 800, maxWidth: 1280, height: 600 }));
    const rm = run([path.join(mem, 'm.json')]);
    await t('見本の画面で、見えない部品と画面の外の固定の部品を測らず、ふだんの状態からある重なりを別の節に分け、入れた値で起きた崩れを値の観点に数え、1,000 件の状態の上限を、画面に出た件数を書かずに書く', () => {
      assert.strictEqual(rm.status, 0, rm.stderr);
      const d = JSON.parse(fs.readFileSync(path.join(mem, 'draft.json'), 'utf8'));
      const f = JSON.parse(fs.readFileSync(path.join(mem, 'facts.json'), 'utf8'));
      const all = d.fixes.map(x => x.place).concat(d.baseline.map(x => x.place)).join(' ');
      // 見えない部品と固定の部品の名前が、どの節の場所にも出ないことを見るため。
      assert.ok(!/overlay|sheet/.test(all), all);
      assert.deepStrictEqual(d.baseline.map(x => x.kind + '/' + x.place), ['重なる/body > button.fab', '重なる/body > nav.foot']);
      assert.deepStrictEqual(d.fixes.filter(x => x.viewpoint === '画面の条件'), []);
      const nm = d.fixes.find(x => x.place.endsWith('span.nm'));
      assert.ok(nm && nm.viewpoint === '長い文字' && nm.values.some(v => v.label === '小笠原　左近衛門之丞'), JSON.stringify(nm));
      const lonely = d.fixes.find(x => x.place.endsWith('span.badge.lonely'));
      assert.ok(lonely && lonely.viewpoint === '値がない' && lonely.values.some(v => v.label === '空の文字列'), JSON.stringify(lonely));
      assert.strictEqual(d.viewpoints.find(v => v.id === '値によらない崩れ' || v.id === '画面の条件').result.kind, '問題なし');
      assert.deepStrictEqual([f.runs.find(r => r.condition === 'normal' && r.state === 'many').listRows, d.data.limit], [100, { state: '1,000 件', reason: M.LIMIT_REASON, inserted: 1000 }]);
      assert.strictEqual(d.viewpoints.find(v => v.id === '1,000 件').result.kind, '一部だけ点検');
      assert.ok(f.runs.filter(r => r.state === 'sample').every(r => r.rowTexts.includes('架空 太郎 メンバー')) && f.runs.filter(r => r.state !== 'sample').every(r => r.rowTexts === undefined));
    });
    const http = require('http');
    const { spawn } = require('child_process');
    const SAMPLE = path.join(__dirname, '.fixtures', 'api-sample');
    const runAsync = args => new Promise(done => { const p = spawn(process.execPath, [SCRIPT, ...args], { cwd: tmp }); let out = '', err = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; }); p.on('close', code => done({ status: code, stdout: out, stderr: err })); });
    const seen = [];
    const app = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1'); seen.push(req.url);
      const send = (type, body) => { res.writeHead(200, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) }); res.end(body); };
      if (u.pathname === '/') send('text/html; charset=utf-8', fs.readFileSync(path.join(SAMPLE, 'index.html'), 'utf8'));
      else if (u.pathname === '/login') send('text/html; charset=utf-8', fs.readFileSync(path.join(SAMPLE, 'login.html'), 'utf8'));
      else if (u.pathname === '/api/members') send('application/json', fs.readFileSync(path.join(SAMPLE, 'members.json'), 'utf8'));
      else if (u.pathname === '/api/plain') send('application/json', '[{"id":1,"name":"架空 次郎"},{"id":2,"name":"架空 三郎"}]');
      else if (u.pathname === '/api/text') send('text/plain', 'ただの文字');
      else if (u.pathname === '/api/none') send('application/json', '{"a":[1,2],"b":[]}');
      else { res.writeHead(404); res.end(); }
    });
    await new Promise(r => app.listen(0, '127.0.0.1', r));
    try {
      const base = 'http://127.0.0.1:' + app.address().port;
      const login = path.join(tmp, 'login-state.json'), nologin = path.join(tmp, 'nologin-state.json');
      fs.writeFileSync(login, JSON.stringify({ cookies: [], origins: [{ origin: base, localStorage: [{ name: 'login', value: '1' }] }] }));
      fs.writeFileSync(nologin, JSON.stringify({ cookies: [], origins: [] }));
      const apiDir = (name) => { const d = fs.mkdtempSync(path.join(tmp, name + '-')); return d; };
      const apiDoc = make({ items: [{ name: 'name', type: '氏名', required: true, stops: false, label: 'name' }, { name: 'note', type: '文字', required: false, stops: true, label: 'note' }], normal: { name: '架空 太郎', note: '見本' } });
      const config = async (dir, url, api, state) => { fs.writeFileSync(path.join(dir, 'values.json'), JSON.stringify(apiDoc)); return runAsync(['--config', dir, '--url', url, '--api', api, '--storage-state', state]); };
      await t('--config の --api と --storage-state は、measure.json に api.path と storageState を書き、--url がないか、クエリを持つか、ファイルがないか、--api がない引数は終了コード 2 にする', async () => {
        const dir = apiDir('a1');
        const r = await config(dir, base + '/', '/api/members', login);
        assert.strictEqual(r.status, 0, r.stderr);
        const c = JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8'));
        assert.deepStrictEqual([c.api, c.storageState, c.url, c.name, 'root' in c, 'file' in c], [{ path: '/api/members' }, login, base + '/', undefined, false, false]);
        const plain = await runAsync(['--config', dir, '--url', base + '/']);
        assert.deepStrictEqual([plain.status, 'api' in JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8'))], [0, false]);
        for (const a of [['--api', '/api/members', '--page', path.join(SAMPLE, 'index.html'), '--root', SAMPLE], ['--url', base + '/', '--storage-state', login], ['--url', base + '/', '--api', '/api/members?a=1'], ['--url', base + '/', '--api', 'api/members'], ['--url', base + '/', '--api', '/api/members', '--storage-state', path.join(tmp, 'ない.json')], ['--url', base + '/', '--api', '/api/members', '--storage-state', 'login-state.json']]) {
          const e = await runAsync(['--config', dir, ...a]);
          // 失敗と使い方のどちらの行でも、呼び出しの誤りとして通すため。
          assert.strictEqual(e.status, 2, a.join(' ')); assert.match(e.stderr, /^(失敗|使い方): /);
        }
      });
      await t('--capture は、api.path に当たる最初の応答を api-sample.json に書き、オブジェクトの配列のうちいちばん長いものの場所を api.rows に書く(応答そのものが配列なら空の文字列)', async () => {
        const dir = apiDir('a2');
        await config(dir, base + '/', '/api/members', login);
        const r = await runAsync(['--capture', path.join(dir, 'measure.json')]);
        // 書いた行の終わりまで、行の配列の場所を含めて一致を見るため。
        assert.strictEqual(r.status, 0, r.stderr); assert.match(r.stdout, /^書いた: .*api-sample\.json\(行の配列の場所: items\)\n$/);
        assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'api-sample.json'), 'utf8')), JSON.parse(fs.readFileSync(path.join(SAMPLE, 'members.json'), 'utf8')));
        const c = JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8'));
        assert.deepStrictEqual([c.api, c.actualWidth], [{ path: '/api/members', rows: 'items' }, 1280]);
        const d2 = apiDir('a3');
        await config(d2, base + '/?api=/api/plain', '/api/plain', login);
        const r2 = await runAsync(['--capture', path.join(d2, 'measure.json')]);
        // 応答そのものが行の配列のときの、行の終わりの書き方を見るため。
        assert.strictEqual(r2.status, 0, r2.stderr); assert.match(r2.stdout, /行の配列の場所: 応答そのもの\)\n$/);
        assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(d2, 'measure.json'), 'utf8')).api, { path: '/api/plain', rows: '' });
      });
      await t('--capture は、ログインの画面に移ったとき、応答が JSON でないとき、オブジェクトの配列がないとき、当たる応答が来ないとき、api がない測る設定のとき、引数の誤りのときに、終了コード 2 で止まる', async () => {
        const dir = apiDir('a4');
        await config(dir, base + '/', '/api/members', nologin);
        const a = await runAsync(['--capture', path.join(dir, 'measure.json')]);
        // ログインの状態で開けないことを、標準エラーの行の頭で見るため。
        assert.strictEqual(a.status, 2); assert.match(a.stderr, /^失敗: ログインの状態で画面を開けない/);
        assert.match(a.stderr, /\n理由: ログインの状態で画面を開けない\(.*\)\nユーザーが次にすること: プロジェクトの E2E の準備/);
        assert.ok(!fs.existsSync(path.join(dir, 'api-sample.json')));
        for (const [api, re] of [['/api/text', /JSON でない/], ['/api/none', /オブジェクトの配列がない/]]) {
          const d = apiDir('a5');
          await config(d, base + '/?api=' + api, api, login);
          const e = await runAsync(['--capture', path.join(d, 'measure.json')]);
          assert.strictEqual(e.status, 2, api); assert.match(e.stderr, re);
        }
        const d6 = apiDir('a6');
        await config(d6, base + '/', '/api/never', login);
        // 0.3 秒で打ち切り、15 秒待たずに確かめるため。
        await assert.rejects(M.capture(path.join(d6, 'measure.json'), 300), /\/api\/never に当たる応答が 0\.3 秒で来ない/);
        const d7 = apiDir('a7');
        await runAsync(['--config', d7, '--url', base + '/']);
        // api のない設定で止まることを、標準エラーの行の頭で見るため。
        assert.match((await runAsync(['--capture', path.join(d7, 'measure.json')])).stderr, /^失敗: 測る設定に api がない/);
        assert.strictEqual((await runAsync(['--capture'])).status, 2);
        assert.strictEqual((await runAsync(['--capture', 'a', 'b'])).status, 2);
      });
      await t('行の配列の場所は、オブジェクトの配列のうち、いちばん長いもの、同じ長さなら道の名前の順で最初とし、行の置き換えは、本当の最初の行に点検用の値を重ねる', () => {
        // 長さの違う配列と、オブジェクトでない配列を並べ、いちばん長いオブジェクトの配列を選ぶかを見るため。
        assert.strictEqual(M.findRows({ a: [{ x: 1 }], b: { c: [{ x: 1 }, { x: 2 }] }, d: [1, 2, 3] }), 'b.c');
        // 同じ長さの配列で、道の名前の順の最初を選ぶかを見るため。
        assert.strictEqual(M.findRows({ b: [{ x: 1 }], a: [{ x: 2 }] }), 'a');
        assert.deepStrictEqual([M.findRows([{ x: 1 }]), M.findRows([]), M.findRows({ a: [] }), M.findRows('文字')], ['', null, null, null]);
        // 行の配列の場所が items で、行が id を持つ応答を作るため。
        const real = { total: 2, items: [{ id: 7, name: '架空 太郎', meta: { rank: 'R1' } }, { id: 8, name: '架空 花子' }] };
        assert.deepStrictEqual(M.replaceRows(JSON.parse(JSON.stringify(real)), 'items', [{ name: null }, { name: 'あ', extra: 1 }]), { total: 2, items: [{ id: 9, name: null, meta: { rank: 'R1' } }, { id: 10, name: 'あ', meta: { rank: 'R1' }, extra: 1 }] });
        // 行が持たない id に、本当の行の最大の値の次を振るかを見るため。
        assert.deepStrictEqual(M.replaceRows([{ id: 1, k: 'a' }], '', [{ k: 'b' }]), [{ id: 2, k: 'b' }]);
        assert.deepStrictEqual(M.replaceRows({ a: { b: [{ id: 1 }] } }, 'a.b', []), { a: { b: [] } });
        assert.strictEqual(M.replaceRows({ a: 1 }, 'items', [{}]), null);
      });
      await t('行の置き換えは、行が持たない id か Id で終わる数と文字列の項目を、行ごとに違う値にする(数は本当の行の最大の値の次から 1 ずつ、文字列は元の値に -wc<行の番号>)。valid、paid、grid は触らない', () => {
        // id や Id で終わる項目と、id でない似た名前の項目を並べるため。
        const real = [{ id: 3, userId: 'u', _id: 'x', fieldId: 5, valid: 'ok', paid: 3, grid: 'g', rank: 9, name: 'a' }, { id: 7, fieldId: 2 }];
        // 点検用の行が持つ項目は、その値を使うかを見るため。
        const out = M.replaceRows(JSON.parse(JSON.stringify(real)), '', [{ name: 'A' }, { name: 'B', fieldId: 1 }, { id: 99 }]);
        // 行が持つ項目は行の値を使い、数は本当の行の最大の値の次から 1 ずつ振り、id でない名前は触らないことを確かめるため。
        assert.deepStrictEqual(out.map(r => [r.id, r.userId, r._id, r.fieldId, r.valid, r.paid, r.grid, r.rank]), [[8, 'u-wc1', 'x-wc1', 6, 'ok', 3, 'g', 9], [9, 'u-wc2', 'x-wc2', 1, 'ok', 3, 'g', 9], [99, 'u-wc3', 'x-wc3', 8, 'ok', 3, 'g', 9]]);
        assert.strictEqual(new Set(M.replaceRows([{ id: 1, name: 'a' }], '', [{}, {}, {}]).map(r => r.id)).size, 3);
        assert.deepStrictEqual(M.replaceRows([{ id: null, name: 'a' }], '', [{}, {}]), [{ id: null, name: 'a' }, { id: null, name: 'a' }]);
      });
      await t('API の道のページは、storageState で開き、?data= を付けず、6 つの状態ごとに、api.rows の行を、本当の最初の行に状態の行を重ねたものに替える', async () => {
        const dir = apiDir('a8');
        await config(dir, base + '/', '/api/members', login);
        await runAsync(['--capture', path.join(dir, 'measure.json')]);
        const c = JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8'));
        const got = {};
        await M.withPages(c, async visit => { for (const s of M.STATES) got[s.id] = await visit('normal', s.id, async (page, errors) => ({ url: page.url(), errors, rows: await page.evaluate(() => [...document.querySelectorAll('li')].map(l => l.textContent)) })); });
        for (const s of M.STATES) {
          // 本当の行の id の最大の次の値から、行ごとに 1 ずつ振った id を期待するため。
          assert.deepStrictEqual(got[s.id].rows, apiDoc.sets[s.id].map((r, i) => (9 + i) + ':' + r.name + ':' + r.note + ':R1'), s.id);
          assert.deepStrictEqual([got[s.id].url, got[s.id].errors], [base + '/', []], s.id);
        }
        assert.deepStrictEqual([got.empty.rows.length, got.one.rows.length, got.many.rows.length], [0, 1, 1000]);
        assert.ok(seen.every(u => !u.includes('data=')));
        assert.deepStrictEqual(M.contextOptions({ storageState: login }, 'normal').storageState, login);
        assert.ok(!('storageState' in M.contextOptions({}, 'normal')));
      });
      await t('API の道のページは、api.rows がない測る設定と、ログインの画面に移る storageState と、行の配列がない応答と、sets にない状態のときに、止まるか理由を持つ', async () => {
        const dir = apiDir('a9');
        await config(dir, base + '/', '/api/members', login);
        const c = JSON.parse(fs.readFileSync(path.join(dir, 'measure.json'), 'utf8'));
        await assert.rejects(M.withPages(c, async () => 1), /api\.rows がない/);
        const bad = Object.assign({}, c, { api: { path: '/api/members', rows: 'items' }, storageState: nologin });
        await assert.rejects(M.withPages(bad, async visit => visit('normal', 'sample', async () => 1)), /ログインの状態で画面を開けない/);
        const none = Object.assign({}, c, { api: { path: '/api/members', rows: 'tags.items' }, storageState: login });
        const r = await M.withPages(none, async visit => visit('normal', 'sample', async (page, errors) => errors));
        // 行の配列がない誤りの文を、行の頭から終わりまでの一致で見るため。
        assert.match(r[0], /^\/api\/members の応答に、行の配列\(場所: tags\.items\)がない$/);
        const nostate = JSON.parse(fs.readFileSync(path.join(dir, 'values.json'), 'utf8')); delete nostate.sets.one; fs.writeFileSync(path.join(dir, 'values.json'), JSON.stringify(nostate));
        await assert.rejects(M.withPages(Object.assign({}, c, { api: { path: '/api/members', rows: 'items' } }), async visit => visit('normal', 'one', async () => 1)), /sets に one の行の配列がない/);
        assert.throws(() => M.check({ tools: 't', outDir: 'o', values: 'v', page: 'p', root: 'r', api: { path: '/a', rows: '' } }, false), /api が/);
      });
      await t('API の道の測る設定は、そのまま測って、決めた結果と下書きを書く', async () => {
        const dir = apiDir('a10');
        await config(dir, base + '/', '/api/members', login);
        await runAsync(['--capture', path.join(dir, 'measure.json')]);
        const r = await runAsync([path.join(dir, 'measure.json')]);
        // 決めた件数の行を、標準出力の行の頭で見るため。
        assert.strictEqual(r.status, 0, r.stderr); assert.match(r.stdout, /^決めた: /);
        const f = JSON.parse(fs.readFileSync(path.join(dir, 'facts.json'), 'utf8'));
        assert.strictEqual(f.runs.length, 30);
        assert.ok(f.runs.every(x => x.errors.length === 0 || x.state === 'stop'));
        assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'draft.json'), 'utf8')).target, base + '/');
      });
    } finally { await new Promise(r => app.close(r)); }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  process.exit(failed ? 1 : 0);
})();
