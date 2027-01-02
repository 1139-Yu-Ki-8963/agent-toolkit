#!/usr/bin/env node
// 目的: write-test-cases-json.js が、部分の JSON を束ね、番号を振り、節「今回の状態」を作り、外れがあるときは何も書かないことを確かめる。
// 引数: なし
// 読むもの: ../write-test-cases-json.js、見本の JSON/テストケース-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validate } = require('./テストケースの確かめ.js');

const SCRIPT = path.join(__dirname, '..', 'write-test-cases-json.js');
const SAMPLE = path.join(__dirname, '見本の JSON', 'テストケース-単体.json');
// 見本の節「トレーサビリティ」が、見出しの行を 1 行しか持たないとき(節「見出しの分け方」は 2 行)は、見出しの行を足した形にして使う
const sample = () => {
  const o = JSON.parse(fs.readFileSync(SAMPLE, 'utf8'));
  const tr = o['節']['トレーサビリティ'];
  const i = tr.findIndex(r => r['扱い'] === '候補の外' && r['開始行'] === 3 && r['終了行'] === 5);
  if (i >= 0 && tr.filter(r => r['扱い'] === '見出し').length < o['節']['見出しの分け方'].length) {
    tr.splice(i, 1, { ...tr[i], 扱い: '見出し', 開始行: 3, 終了行: 3, 期待結果の導き方か理由: '' }, { ...tr[i], 開始行: 4, 終了行: 5 });
  }
  return o;
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'write-tc-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let seq = 0;
// 見本の指摘が指すテストベースのファイルを、引用の行に引用の文を置いて作る(スクリプトが、ファイルの行から引用を作るため)
const dir = () => {
  const d = path.join(tmp, 'd' + (++seq));
  fs.mkdirSync(d);
  const lines = new Map();
  for (const r of JSON.parse(fs.readFileSync(SAMPLE, 'utf8'))['節']['テストベースへの指摘']) {
    const l = lines.get(r['ファイル']) || [];
    while (l.length < 60) l.push('テストベースの ' + (l.length + 1) + ' 行目の文');
    l[r['行'] - 1] = r['引用'];
    lines.set(r['ファイル'], l);
  }
  for (const [f, l] of lines) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), l.join('\n') + '\n'); }
  return d;
};
const put = (d, name, obj) => { const p = path.join(d, name); fs.writeFileSync(p, JSON.stringify(obj, null, 2)); return p; };
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8' });
const ok = r => { assert.equal(r.status, 0, r.stdout + r.stderr); return JSON.parse(r.stdout); };
const has = (r, text) => assert.ok(r.stderr.includes(text), `「${text}」が標準エラーにない: ${r.stderr}`);

// 見本の最終の JSON を、部分の JSON の形にする。指摘は key と same を持ち、指摘の参照は「新-<番号>」にする
// スクリプトが作る欄(識別、シナリオの識別、引用、指紋)は、部分の JSON に書かない
const SCRIPT_MADE = ['識別', 'シナリオの識別', '引用', '指紋', '指摘の状態'];
const toPartRefs = (v, key) => {
  if (typeof v === 'string') return key === '指摘' && /^指摘-\d+$/.test(v) ? v.replace('指摘-', '新-') : v.replace(/指摘-(\d+)/g, '指摘-新-$1');
  if (Array.isArray(v)) return v.map(x => toPartRefs(x, key));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !SCRIPT_MADE.includes(k)).map(([k, x]) => [k, toPartRefs(x, k)]));
  return v;
};
function wholePart(o = sample()) {
  const p = toPartRefs(o);
  p['節']['今回の状態'] = { 調べた候補: o['節']['今回の状態']['調べた候補'] };
  p['節']['テストベースへの指摘'] = o['節']['テストベースへの指摘'].map(r => {
    const { 番号, ...rest } = r;
    return { key: '新-' + 番号, same: 0, ...toPartRefs(rest) };
  });
  return p;
}
// 部分を、テストケース、技法の節、そのほかの 3 つに分ける
function splitParts(p) {
  const cases = { 工程: p['工程'], テストベース: p['テストベース'], 確かめる範囲: p['確かめる範囲'], テスト環境: p['テスト環境'], テストケース: p['テストケース'] };
  const tech = { 節: { テスト技法の選定: p['節']['テスト技法の選定'], 網羅: p['節']['網羅'], トレーサビリティ: p['節']['トレーサビリティ'] } };
  const restSec = { ...p['節'] };
  for (const k of Object.keys(tech['節'])) delete restSec[k];
  return [cases, tech, { 節: restSec }];
}
const stageOf = o => o['節']['今回の状態'];

test('前の回なしで束ねる: 見本と同じ中身の JSON を書き、番号と今回の状態を作る', () => {
  const d = dir();
  const part = put(d, 'p.json', wholePart());
  const out = path.join(d, '出力', 'テストケース-単体.json');
  const r = ok(run(out, part));
  const got = read(out);
  assert.deepEqual(validate(got), []);
  assert.deepEqual(r.numbers, { '新-1': 1, '新-2': 2 });
  assert.deepEqual(r.count, { 欠落: 2, 矛盾: 0, 曖昧: 0 });
  assert.equal(r.total, 2);
  assert.deepEqual(r.diff, { removed: [], added: [1, 2], kept: [] });
  assert.deepEqual(got, sample(), '見本の最終の JSON と同じ中身');
  assert.ok(fs.readFileSync(out, 'utf8').startsWith('{\n  "工程"') && fs.readFileSync(out, 'utf8').endsWith('}\n'), '2 スペースの字下げで末尾に改行');
});

test('部分の分け方が変わっても、同じ出力になる', () => {
  const d = dir();
  const whole = put(d, 'whole.json', wholePart());
  const [a, b, c] = splitParts(wholePart()).map((x, i) => put(d, 'x' + i + '.json', x));
  const o1 = path.join(d, '1', 'テストケース-単体.json');
  const o2 = path.join(d, '2', 'テストケース-単体.json');
  const o3 = path.join(d, '3', 'テストケース-単体.json');
  ok(run(o1, whole));
  ok(run(o2, a, b, c));
  ok(run(o3, c, b, a));
  assert.equal(fs.readFileSync(o2, 'utf8'), fs.readFileSync(o1, 'utf8'));
  assert.equal(fs.readFileSync(o3, 'utf8'), fs.readFileSync(o1, 'utf8'));
});

test('元の部分の JSON は書き換えない', () => {
  const d = dir();
  const part = put(d, 'p.json', wholePart());
  const before = fs.readFileSync(part, 'utf8');
  ok(run(path.join(d, 'テストケース-単体.json'), part));
  assert.equal(fs.readFileSync(part, 'utf8'), before);
});

// 前の回の JSON を作る(見本をそのまま書く)
function writePrev(d, mutate) {
  const o = sample();
  if (mutate) mutate(o);
  return put(d, 'テストケース-単体.json', o);
}

test('前の回ありで差を作る: 追加、消した、中身が変わった、指摘の差、仮の件数、最大の番号', () => {
  const d = dir();
  const prevPath = writePrev(d);
  const w = wholePart();
  // TC-003 を消し、TC-004 を足し、TC-001 の準備を変える
  const txt = JSON.stringify(w).split('TC-001〜TC-003').join('TC-001〜TC-002');
  Object.assign(w, JSON.parse(txt));
  w['テストケース'] = w['テストケース'].filter(t => t['ID'] !== 'TC-003');
  const t4 = JSON.parse(JSON.stringify(w['テストケース'][0]));
  t4['ID'] = 'TC-004'; t4['確かめること'] = '年齢 121 は、エラーになる';
  w['テストケース'][0]['準備'] = '「年齢」欄に入れる値: 17、続けて 16。';
  w['テストケース'].push(t4);
  // 網羅の TC-003 の参照を外す(外さないと validate が外れ)
  w['節']['網羅'] = w['節']['網羅'].filter(r => !r['テストケース'].includes('TC-003'));
  w['節']['トレーサビリティ'].forEach(r => { r['テストケース'] = r['テストケース'].filter(x => x !== 'TC-003'); });
  // 指摘 1 は同じ(same: 1)、指摘 2 は消え、新しい指摘が 1 件。参照も直す
  w['節']['テストベースへの指摘'] = [
    { ...w['節']['テストベースへの指摘'][0], key: '新-1', same: 1 },
    { ...w['節']['テストベースへの指摘'][0], key: '新-2', same: 0, 種類: '曖昧', 場所: 'docs/会員登録の仕様.md の節 1(2 行)', 行: 2 },
  ];
  w['節']['テスト技法の選定'][0]['技法']['状態遷移テスト'] = { 判定: '見送った', 理由: '決まりがない', 指摘: '' };
  w['節']['足りない箇所'][0]['指摘'] = '新-1';
  w['節']['仮に決めた点'] = w['節']['仮に決めた点'].filter(r => r['番号'] !== 4);
  const out = path.join(d, 'out', 'テストケース-単体-2.json');
  const r = ok(run(out, put(d, 'p.json', w), '--prev', prevPath));
  const st = stageOf(read(out));
  assert.deepEqual(r.numbers, { '新-1': 1, '新-2': 3 });
  assert.deepEqual(r.diff, { removed: [2], added: [3], kept: [1] });
  assert.deepEqual(r.count, { 欠落: 1, 矛盾: 0, 曖昧: 1 });
  assert.equal(r.total, 2);
  assert.equal(st['回'], '2 回目以降');
  assert.equal(st['前の回'], path.resolve(prevPath));
  assert.deepEqual(st['消えた指摘'], ['指摘-2']);
  assert.deepEqual(st['増えた指摘'], ['指摘-3']);
  assert.deepEqual(st['残った指摘'], ['指摘-1']);
  assert.deepEqual(st['この工程に影響のある指摘'], ['指摘-1', '指摘-3']);
  assert.deepEqual(st['追加したテストケース'], ['TC-004']);
  assert.deepEqual(st['消したテストケース'], ['TC-003']);
  assert.deepEqual(st['中身が変わったテストケース'], [{ ID: 'TC-001', 作り直した列: ['準備'] }]);
  assert.deepEqual(st['仮に決めた点の件数'], { 前の回: 4, 今回: 3 });
  assert.deepEqual(st['これまでに振った最大の番号'], { TC: 4, 仮: 4 });
});

test('同じ出力のパスを --prev に渡したときは、--yes があるときだけ上書きする', () => {
  const d = dir();
  const p = writePrev(d);
  const before = fs.readFileSync(p, 'utf8');
  const denied = run(p, put(d, 'p.json', wholePart()), '--prev', p);
  assert.equal(denied.status, 3, denied.stdout + denied.stderr);
  assert.equal(denied.stdout, '上書き: ' + p + '\n');
  assert.equal(fs.readFileSync(p, 'utf8'), before, '承認がないときは書かない');
  ok(run(p, put(d, 'p.json', wholePart()), '--prev', p, '--yes'));
  assert.equal(stageOf(read(p))['回'], '2 回目以降');
  assert.deepEqual(validate(read(p)), []);
});

test('新-N が置き換わる: 欄「指摘」と、文の中の「指摘-新-N」が、振った番号になる', () => {
  const d = dir();
  const prevPath = writePrev(d);
  const w = wholePart();
  // 前の回の指摘は両方消え、新しい 2 件に新しい番号(3、4)が振られる
  w['節']['テストベースへの指摘'].forEach(r => { r['same'] = 0; });
  const out = path.join(d, 'テストケース-単体-2.json');
  const r = ok(run(out, put(d, 'p.json', w), '--prev', prevPath));
  assert.deepEqual(r.numbers, { '新-1': 3, '新-2': 4 });
  const got = read(out);
  assert.equal(got['節']['足りない箇所'][0]['指摘'], '指摘-4');
  assert.equal(got['節']['テスト技法の選定'][0]['技法']['状態遷移テスト']['指摘'], '指摘-4');
  assert.equal(got['節']['仮に決めた点'][0]['指摘'], '指摘-3');
  assert.ok(got['節']['網羅'].some(x => x['確かめていない理由'].includes('指摘-4')), '文の中の「指摘-新-2」');
  assert.ok(!JSON.stringify(got).includes('新-'));
  assert.deepEqual(r.diff, { removed: [1, 2], added: [3, 4], kept: [] });
});

test('same で前の回の指摘の番号を引き継ぐ', () => {
  const d = dir();
  const prevPath = writePrev(d);
  const w = wholePart();
  w['節']['テストベースへの指摘'][0]['same'] = 2;
  w['節']['テストベースへの指摘'][1]['same'] = 1;
  const r = ok(run(path.join(d, 'テストケース-単体-2.json'), put(d, 'p.json', w), '--prev', prevPath));
  assert.deepEqual(r.numbers, { '新-1': 2, '新-2': 1 });
  assert.deepEqual(r.diff, { removed: [], added: [], kept: [1, 2] });
});

test('外れ: 衝突、書いてはいけない欄、参照の誤り、same の誤りは、何も書かずに終了コード 1', () => {
  const d = dir();
  const out = path.join(d, 'テストケース-単体.json');
  const w = wholePart();
  const [a, b, c] = splitParts(w);
  // 工程の衝突
  let r = run(out, put(d, 'a.json', a), put(d, 'b2.json', { 工程: '結合' }), put(d, 'b.json', b), put(d, 'c.json', c));
  assert.equal(r.status, 1); has(r, '工程 が衝突している');
  // 調べた候補の衝突
  r = run(out, put(d, 'c1.json', { 節: { 今回の状態: { 調べた候補: 'すべての候補' } } }), put(d, 'c2.json', { 節: { 今回の状態: { 調べた候補: '候補がない' } } }));
  assert.equal(r.status, 1); has(r, '調べた候補 が衝突している');
  // 書いてはいけない欄
  const bad = wholePart(); bad['節']['今回の状態']['回'] = '1 回目';
  r = run(out, put(d, 'bad1.json', bad));
  assert.equal(r.status, 1); has(r, '節.今回の状態.回 は、スクリプトが作る欄');
  const bad2 = wholePart(); bad2['節']['テストベースへの指摘'][0]['番号'] = 1;
  r = run(out, put(d, 'bad2.json', bad2));
  assert.equal(r.status, 1); has(r, '番号 は、スクリプトが振る欄');
  // ID の衝突(2 つの部分が同じ ID)
  const dup = { テストケース: [w['テストケース'][0]] };
  r = run(out, put(d, 'w.json', w), put(d, 'dup.json', dup));
  assert.equal(r.status, 1); has(r, 'ID が重複している');
  // 知らない参照
  const ref = wholePart(); ref['節']['足りない箇所'][0]['指摘'] = '新-9';
  r = run(out, put(d, 'ref.json', ref));
  assert.equal(r.status, 1); has(r, '部分の JSON の指摘にない参照: 新-9');
  // 前の回のない指摘を same で引き継ぐ
  const same = wholePart(); same['節']['テストベースへの指摘'][0]['same'] = 5;
  r = run(out, put(d, 'same.json', same));
  assert.equal(r.status, 1); has(r, '前の回の JSON にない指摘の番号');
  assert.ok(!fs.existsSync(out), '外れのときは何も書かない');
});

test('外れ: 新しい ID と仮の番号は、これまでに振った最大の番号より大きくなければならない。前の回にある ID は同じテストケースとして扱う', () => {
  const d = dir();
  const prevPath = writePrev(d, o => { o['節']['今回の状態']['これまでに振った最大の番号'] = { TC: 9, 仮: 7 }; });
  const out = path.join(d, 'テストケース-単体-2.json');
  // 新しい ID TC-004 は、最大の 9 以下
  const w = wholePart();
  const t4 = JSON.parse(JSON.stringify(w['テストケース'][0])); t4['ID'] = 'TC-004';
  w['テストケース'].push(t4);
  let r = run(out, put(d, 'p.json', w), '--prev', prevPath);
  assert.equal(r.status, 1); has(r, 'テストケース TC-004 は、前の回にない新しい ID なのに、これまでに振った最大の番号 9 以下');
  // 新しい仮-5 は、最大の 7 以下
  const w2 = wholePart();
  w2['節']['仮に決めた点'].push({ 番号: 5, テストベースのどこが読めなかったか: 'どこか', 仮に決めた中身: '中身', 確かめる相手: '作成者', 指摘: '' });
  r = run(out, put(d, 'p2.json', w2), '--prev', prevPath);
  assert.equal(r.status, 1); has(r, '仮-5 は、前の回にない新しい番号なのに、これまでに振った最大の番号 7 以下');
  // 最大の番号の次(TC-010、仮-8)は通る。前の回の TC-001 などは、そのまま通る
  const w3 = wholePart();
  const t10 = JSON.parse(JSON.stringify(w3['テストケース'][0])); t10['ID'] = 'TC-010';
  w3['テストケース'].push(t10);
  w3['節']['仮に決めた点'].push({ 番号: 8, テストベースのどこが読めなかったか: 'どこか', 仮に決めた中身: '中身', 確かめる相手: '作成者', 指摘: '' });
  w3['テストケース'][1]['前提条件']['事前のデータ']['仮の番号'] = [8];
  const o = ok(run(out, put(d, 'p3.json', w3), '--prev', prevPath));
  assert.ok(o);
  assert.deepEqual(read(out)['節']['今回の状態']['これまでに振った最大の番号'], { TC: 10, 仮: 8 });
});

test('外れ: validate の外れと、工程の範囲の外れがあるときは、何も書かず、外れを 1 行 1 件で標準エラーに出す', () => {
  const d = dir();
  const out = path.join(d, 'テストケース-単体.json');
  const w = wholePart(); w['テストケース'][0]['確かめること'] = '';
  let r = run(out, put(d, 'v.json', w));
  assert.equal(r.status, 1); has(r, '/テストケース/0/確かめること: 文字列が 1 文字未満');
  assert.ok(!fs.existsSync(out));
  const w2 = wholePart(); w2['テストケース'][0]['対象'] = '画面：入力画面→API：登録 API';
  r = run(out, put(d, 'v2.json', w2));
  assert.equal(r.status, 1); has(r, '違反: 単体 の TC-001');
  assert.ok(!fs.existsSync(out));
  // 名前の形が違う出力先
  r = run(path.join(d, 'cases.json'), put(d, 'v3.json', wholePart()));
  assert.equal(r.status, 1); has(r, 'テストケース-<工程>.json の形でない');
  assert.ok(!fs.existsSync(path.join(d, 'cases.json')));
});

test('前の回の JSON が形を満たさないときは、外れにする', () => {
  const d = dir();
  const prev = put(d, 'テストケース-単体.json', { 工程: '単体' });
  const r = run(path.join(d, 'テストケース-単体-2.json'), put(d, 'p.json', wholePart()), '--prev', prev);
  assert.equal(r.status, 1); has(r, '前の回の JSON');
});

test('引数の誤りは、終了コード 2 を返す', () => {
  assert.equal(run().status, 2);
  assert.equal(run('a.json').status, 2);
  assert.equal(run('a.json', 'b.json', '--prev').status, 2);
  assert.equal(run(path.join(tmp, 'x', 'テストケース-単体.json'), path.join(tmp, 'ない.json')).status, 1, '読めない部分の JSON は外れ');
});

test('識別と指紋と指摘の状態: 1 回目はすべて「新しく出た」、同じ引用の指摘は、問題の文が同じなら「変わらない」、違えば「変わった」になる', () => {
  const d = dir();
  const out1 = path.join(d, '出力', 'テストケース-単体.json');
  ok(run(out1, put(d, 'p1.json', wholePart())));
  const first = read(out1);
  assert.ok(first['節']['今回の状態']['指摘の状態'].length >= 2);
  assert.ok(first['節']['今回の状態']['指摘の状態'].every((s) => s['状態'] === '新しく出た'));
  assert.ok(first['テストケース'].every((t) => /^[0-9a-f]{16}$/.test(t['識別'])));
  const p2 = wholePart();
  p2['節']['テストベースへの指摘'] = p2['節']['テストベースへの指摘'].map((r, i) => ({ ...r, same: first['節']['テストベースへの指摘'][i]['番号'], 問題: i === 0 ? r['問題'].replace(/。$/, 'ことがある。') : r['問題'] }));
  const out2 = path.join(d, '出力', 'テストケース-単体-2.json');
  ok(run(out2, put(d, 'p2.json', p2), '--prev', out1));
  const second = read(out2);
  assert.deepEqual(second['節']['今回の状態']['指摘の状態'].map((s) => s['状態']), ['変わった', ...second['節']['テストベースへの指摘'].slice(1).map(() => '変わらない')]);
  assert.deepEqual(second['テストケース'].map((t) => t['識別']), first['テストケース'].map((t) => t['識別']), '同じテストケースの識別は、流し直しても変わらない');
});

test('今のファイルと同じ中身のときは、書かずに unchanged: true を出し、終了コード 0 で終わる', () => {
  const d = dir();
  const out = path.join(d, 'テストケース-単体-9.json');
  ok(run(out, put(d, 'p.json', wholePart())));
  const first = fs.readFileSync(out, 'utf8');
  const mtime = fs.statSync(out).mtimeMs;
  const r = ok(run(out, put(d, 'p.json', wholePart())));
  assert.equal(r.unchanged, true);
  assert.equal(fs.readFileSync(out, 'utf8'), first);
  assert.equal(fs.statSync(out).mtimeMs, mtime, '同じ中身のときは書き直さない');
});
