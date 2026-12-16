#!/usr/bin/env node
// 目的: read-request.js のテスト。引用が依頼の文にあるか、引用からの値の取り出し(パス、URL、幅、範囲)、作る範囲の問い(はい、いいえ、決まらない)、書かれていない項目の「ない」、わざと外した記入(形、引用がない、取り出せない、決まらない)での止まり、同じ入力で同じ出力を確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node read-request.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { askReason, looksLikeFile, confirm, pathIn, urlIn, widthIn, scopeIn } = require('../read-request.js');

const SCRIPT = path.join(__dirname, '..', 'read-request.js');
const tmpRoot = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'read-request-test-'));
let failed = 0, n = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const TEXT = 'テストの見本/会員の一覧.html の画面の崩れを、最悪のデータで確かめて。http://localhost:5173/members を開く。ふだんの幅は 1024px、広い画面は 1600px。書く先は out/data、範囲は `#member-list` で。';
const none = () => ({ target: 'ない', writeTo: 'ない', devUrl: 'ない', scope: 'ない', normalWidth: 'ない', wideWidth: 'ない', noReport: { answer: 'いいえ' } });
const full = () => Object.assign(none(), { target: { quote: 'テストの見本/会員の一覧.html の画面' }, devUrl: { quote: 'http://localhost:5173/members を開く' }, normalWidth: { quote: 'ふだんの幅は 1024px' }, wideWidth: { quote: '広い画面は 1600px' }, writeTo: { quote: '書く先は out/data、' }, scope: { quote: '範囲は `#member-list` で' } });
const run = (data, text) => {
  const dir = path.join(tmpRoot, 'w' + (n++)); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'request.txt'), text === undefined ? TEXT : text);
  fs.writeFileSync(path.join(dir, 'request.json'), typeof data === 'string' ? data : JSON.stringify(data));
  const r = spawnSync(process.execPath, [SCRIPT, '--tmp', dir], { encoding: 'utf8' });
  const f = path.join(dir, 'confirmed-request.json');
  return { code: r.status, out: r.stdout, err: r.stderr, dir, confirmed: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : undefined };
};

t('パス、URL、幅、範囲の取り出し', () => {
  assert.strictEqual(pathIn('テストの見本/会員の一覧.html の画面'), 'テストの見本/会員の一覧.html');
  assert.strictEqual(pathIn('「src/a.tsx」を'), 'src/a.tsx');
  assert.strictEqual(pathIn('members.js を'), 'members.js');
  assert.strictEqual(pathIn('画面の崩れを'), undefined);
  assert.strictEqual(urlIn('http://localhost:5173/members を開く。'), 'http://localhost:5173/members');
  assert.strictEqual(widthIn('幅は 1024 px'), 1024);
  assert.strictEqual(widthIn('広い'), undefined);
  assert.strictEqual(scopeIn('範囲は `#list` で'), '#list');
  assert.strictEqual(scopeIn('表の部分'), '表の部分');
});
t('すべてを書いた依頼から、確定した依頼を書く(終了コード 0)', () => {
  const r = run(full());
  assert.strictEqual(r.code, 0);
  assert.deepStrictEqual(r.confirmed, { target: 'テストの見本/会員の一覧.html', writeTo: 'out/data', devUrl: 'http://localhost:5173/members', scope: '#member-list', normalWidth: 1024, wideWidth: 1600, range: 'すべての流れ' });
  // 後の step のスクリプトが書く中身を置く write/ を、一時フォルダの中に作る。
  assert.ok(fs.statSync(path.join(r.dir, 'write')).isDirectory());
});
t('書かれていない項目は「ない」のまま残し、既定の値で埋めない', () => {
  const r = run(Object.assign(none(), { target: { quote: 'テストの見本/会員の一覧.html' } }));
  assert.deepStrictEqual([r.code, r.confirmed.devUrl, r.confirmed.normalWidth, r.confirmed.scope, r.confirmed.range], [0, 'ない', 'ない', 'ない', 'すべての流れ']);
});
t('作る範囲の問いが はい なら、範囲は「点検用のデータと切り替えだけ」で、確定した依頼はレポートの置き場の欄を持たない', () => {
  const d = Object.assign(none(), { target: { quote: 'テストの見本/会員の一覧.html' }, noReport: { answer: 'はい', quote: 'ふだんの幅' } });
  const r = run(d, 'テストの見本/会員の一覧.html は、レポートは要らず、点検用のデータと切り替えだけ作って。ふだんの幅');
  assert.deepStrictEqual([r.code, r.confirmed.range, Object.hasOwn(r.confirmed, 'reportTo')], [0, '点検用のデータと切り替えだけ', false]);
});
t('対象のパスが依頼の文にないときだけ、終了コード 5 で聞き(確定した依頼は書かない)、リポジトリの根と、ファイルが 100 件を超えるフォルダは、外れ(終了コード 1)にする', () => {
  const none5 = run(none()); assert.strictEqual(none5.code, 5); assert.strictEqual(none5.out, '聞く: 対象のパスが依頼の文にない\n'); assert.strictEqual(none5.confirmed, undefined);
  const root = path.join(tmpRoot, 'repo'); fs.mkdirSync(path.join(root, '.git'), { recursive: true });
  assert.match(askReason(root) || '', /リポジトリの根/);
  const big = path.join(tmpRoot, 'big'); fs.mkdirSync(big);
  for (let i = 0; i < 101; i++) fs.writeFileSync(path.join(big, 'f' + i + '.js'), '');
  assert.match(askReason(big) || '', /100 件を超え/);
  const small = path.join(tmpRoot, 'small'); fs.mkdirSync(small); fs.writeFileSync(path.join(small, 'a.js'), '');
  assert.strictEqual(askReason(small), null);
  assert.strictEqual(askReason(path.join(small, 'a.js')), null);
  assert.strictEqual(askReason(path.join(tmpRoot, '存在しない')), null);
  assert.strictEqual(askReason('ない'), null);
  const ask = dir => run(Object.assign(none(), { target: { quote: dir + ' の画面' } }), dir + ' の画面');
  const r1 = ask(root); assert.strictEqual(r1.code, 1); assert.match(r1.out, /^外れ: target\.quote: .*はリポジトリの根で、対象にできない/m); assert.strictEqual(r1.confirmed, undefined);
  const r2 = ask(big); assert.strictEqual(r2.code, 1); assert.match(r2.out, /^外れ: target\.quote: .*100 件を超え、対象にできない/m);
  const r = run(Object.assign(none(), { target: { quote: 'テストの見本/会員の一覧.html' } }), 'テストの見本/会員の一覧.html'); assert.strictEqual(r.code, 0); assert.ok(!/聞く:/.test(r.out));
});
t('同じ入力からは、同じ出力を書く', () => assert.strictEqual(JSON.stringify(run(full()).confirmed), JSON.stringify(run(full()).confirmed)));

t('わざと外した記入: 引用が依頼の文にない', () => {
  const d = full(); d.target = { quote: 'ない画面.html を' };
  // 外れの行が、出力の行頭から、引用と項目の名前を持つ形で出ることを見るため。
  const r = run(d); assert.strictEqual(r.code, 1); assert.match(r.out, /^外れ: target\.quote: 引用「ない画面\.html を」が依頼の文/);
  assert.strictEqual(r.confirmed, undefined);
});
t('わざと外した記入: 引用から値を取り出せない(パス、URL、幅)', () => {
  const d = Object.assign(none(), { target: { quote: '画面の崩れを' }, devUrl: { quote: '開く。' }, normalWidth: { quote: 'ふだんの幅は' } });
  const r = run(d, '画面の崩れを。開く。ふだんの幅は広い');
  assert.deepStrictEqual(r.out.trim().split('\n').map(l => l.split(':')[1].trim()), ['target.quote', 'devUrl.quote', 'normalWidth.quote']);
});
t('わざと外した記入: 書く先がファイルのパス(拡張子を持つ最後の部分)と、依頼で聞かないレポートの置き場の欄 reportTo', () => {
  const r = run(Object.assign(none(), { writeTo: { quote: 'members.worst-case.js に書き' } }), 'members.worst-case.js に書き、out/report に出して');
  const r2 = run(Object.assign(none(), { reportTo: { quote: 'out/report に出して' } }), 'members.worst-case.js に書き、out/report に出して');
  assert.deepStrictEqual([r.code, r2.code, r2.confirmed], [1, 1, undefined]);
  assert.deepStrictEqual([r.out.trim(), r2.out.trim()], ['外れ: writeTo: フォルダのパスでない(members.worst-case.js)。書く先は、フォルダのパスを書く', '外れ: reportTo: 決まっていない欄「reportTo」がある']);
  assert.strictEqual(r.confirmed, undefined);
});
t('フォルダのパスは通し(拡張子のない最後の部分、末尾の「/」、「.」で始まる名前)、target はファイルのパスのまま通す', () => {
  assert.deepStrictEqual(['out/data', 'out/data/', './out', '\x7e/.cache/x'].map(looksLikeFile), [false, false, false, false]);
  assert.deepStrictEqual(['a.js', 'out/report.html', 'v1.2/x.json'].map(looksLikeFile), [true, true, true]);
  const r = run(Object.assign(none(), { target: { quote: 'テストの見本/会員の一覧.html' }, writeTo: { quote: 'out/data/ に' } }), 'テストの見本/会員の一覧.html を見て、out/data/ に');
  assert.deepStrictEqual([r.code, r.confirmed.target, r.confirmed.writeTo], [0, 'テストの見本/会員の一覧.html', 'out/data/']);
});
t('わざと外した記入: 幅が 320 より小さい', () => {
  const r = run(Object.assign(none(), { wideWidth: { quote: '広い画面は 200px' } }), '広い画面は 200px');
  assert.match(r.out, /wideWidth\.quote: 幅 200 は 320 以上/);
});
t('わざと外した記入: 形が違う(欄がない、はい に引用がない、選択肢の外)', () => {
  const d = none(); delete d.target; d.noReport = { answer: 'はい' }; d.wideWidth = 'たぶん';
  const r = run(d);
  assert.strictEqual(r.code, 1);
  assert.match(r.out, /外れ: target: 欄「target」がない/);
  assert.match(r.out, /noReport\.quote: 欄「quote」がない/);
  assert.match(r.out, /wideWidth: 値は「ない」だけ/);
});
t('わざと外した記入: 作る範囲の問いが 決まらない なら、「決まらない:」を出して終了コード 3', () => {
  const r = run(Object.assign(none(), { noReport: { answer: '決まらない' } }));
  assert.deepStrictEqual([r.code, r.out], [3, '決まらない: noReport.answer\n']);
});
t('2 回直しても外れたら、3 回目で止まる', () => {
  const dir = path.join(tmpRoot, 'again'); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'request.txt'), TEXT);
  fs.writeFileSync(path.join(dir, 'request.json'), '{');
  // 同じ外れで 3 回続けて流し、3 回目だけが終了コード 3 で止まることを見るため。
  const codes = [1, 2, 3].map(() => spawnSync(process.execPath, [SCRIPT, '--tmp', dir], { encoding: 'utf8' }).status);
  assert.deepStrictEqual(codes, [1, 1, 3]);
});
t('引数の誤りと request.txt がないときは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の行を出す', () => {
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
  const r = spawnSync(process.execPath, [SCRIPT, '--tmp', path.join(tmpRoot, 'none')], { encoding: 'utf8' });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /^理由: 依頼を読み取れない\(request\.txt を読めない/m);
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});

fs.rmSync(tmpRoot, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
