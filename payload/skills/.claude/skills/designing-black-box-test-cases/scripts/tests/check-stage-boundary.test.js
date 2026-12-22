#!/usr/bin/env node
// 目的: check-stage-boundary.js が、テストケースの JSON の工程の範囲と書き方の決まりを、工程ごとに確かめることを確かめる。
// 引数: なし
// 読むもの: ../check-stage-boundary.js、見本の JSON/テストケース-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validate: validateRules } = require('../check-test-cases-json.js');
const { refreshIdentities } = require('./enrich-fixtures.js');
// 見本を書き換えた JSON でも、識別の食い違いでなく、形から外れた箇所だけを見るため、識別を作り直してから確かめる
const validate = (o) => validateRules(refreshIdentities(JSON.parse(JSON.stringify(o))));
const { checkBoundary } = require('../check-stage-boundary.js');

const SCRIPT = path.join(__dirname, '..', 'check-stage-boundary.js');
const SAMPLE = path.join(__dirname, '見本の JSON', 'テストケース-単体.json');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-boundary-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let seq = 0;
const write = (name, obj, d = tmp) => { fs.mkdirSync(d, { recursive: true }); const p = path.join(d, name); fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2)); return p; };
const run = p => spawnSync(process.execPath, [SCRIPT, p], { encoding: 'utf8' });
const clone = o => JSON.parse(JSON.stringify(o));
const lines = r => r.stdout.trim().split('\n');

// 見本(単体)。節「トレーサビリティ」が見出しの行を 1 行しか持たないときは、節「見出しの分け方」と数が合う形にして使う
function unit() {
  const o = JSON.parse(fs.readFileSync(SAMPLE, 'utf8'));
  const tr = o['節']['トレーサビリティ'];
  const i = tr.findIndex(r => r['扱い'] === '候補の外' && r['開始行'] === 3 && r['終了行'] === 5);
  if (i >= 0 && tr.filter(r => r['扱い'] === '見出し').length < o['節']['見出しの分け方'].length) {
    tr.splice(i, 1, { ...tr[i], 扱い: '見出し', 開始行: 3, 終了行: 3, 期待結果の導き方か理由: '' }, { ...tr[i], 開始行: 4, 終了行: 5 });
  }
  return o;
}
const setTech = (o, cond, tech, judge) => { o['節']['テスト技法の選定'].forEach(r => { r['技法'][tech] = { 判定: judge, 理由: '理由', 指摘: '' }; }); return o; };
// 見本の単体を元に、結合の JSON を作る(対象に「→」を持たせ、シナリオテストを使い、業務の流れ(主要業務)の行を足す)
function joint() {
  const o = unit();
  o['工程'] = '結合';
  o['テストケース'].forEach(t => { t['対象'] = '画面：会員登録の入力画面の登録のボタン→API：登録 API'; t['テストの種類'] = 'インターフェーステスト'; });
  o['節']['テスト技法の選定'].forEach(r => { r['技法']['境界値分析'] = { 判定: '見送った', 理由: '単体で確かめる', 指摘: '' }; r['技法']['同値分割法'] = { 判定: '見送った', 理由: '単体で確かめる', 指摘: '' }; r['技法']['シナリオテスト'] = { 判定: '使った', 理由: '流れがある', 指摘: '' }; });
  o['節']['網羅'].push({ 確かめるべきもの: '主要業務: 会員登録から本登録まで', 種類: '業務の流れ(主要業務)', テストケース: ['TC-001'], 網羅: '○', 確かめていない理由: '' });
  return o;
}
// 総合の JSON(境界値分析を使わず、シナリオテストを使い、業務の流れの行を持つ)
function overall() {
  const o = joint();
  o['工程'] = '総合';
  o['テストケース'].forEach(t => { t['対象'] = '業務：会員登録から利用開始まで'; t['テストの種類'] = '業務シナリオ'; });
  return o;
}
const issues = (o, name) => { const p = write(name, o, path.join(tmp, 'd' + (++seq))); const r = run(p); return { r, p }; };
const has = (r, text) => assert.ok(r.stdout.includes(text), `「${text}」が標準出力にない: ${r.stdout}`);

test('通る例: 単体、結合、総合の JSON は、validate を通り、問題なしで終了コード 0', () => {
  for (const [st, o] of [['単体', unit()], ['結合', joint()], ['総合', overall()]]) {
    assert.deepEqual(validate(o), [], st + ' の JSON が形を満たす');
    const { r } = issues(o, 'テストケース-' + st + '.json');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(r.stdout.startsWith('問題なし:'), r.stdout);
  }
});

test('単体: 対象が「→」を持つテストケースと、シナリオテストを「使った」にした行を、違反とする', () => {
  const o = unit();
  o['テストケース'][0]['対象'] = '画面：会員登録の入力画面→API：登録 API';
  o['節']['テスト技法の選定'][0]['技法']['シナリオテスト'] = { 判定: '使った', 理由: '流れがある', 指摘: '' };
  const { r } = issues(o, 'テストケース-単体.json');
  assert.equal(r.status, 1);
  has(r, '違反: 単体 の TC-001: 単体のテストケースの対象');
  has(r, '違反: 単体 の テスト技法の選定「年齢の上限と下限」: シナリオテストを「使った」にしている');
});

test('結合: 境界値分析を「使った」にした行、段の形でない対象、シナリオテストと主要業務の行の抜けを、違反とする', () => {
  const o = joint();
  o['節']['テスト技法の選定'][0]['技法']['境界値分析'] = { 判定: '使った', 理由: '端がある', 指摘: '' };
  o['テストケース'][0]['対象'] = '会員登録の入力画面の年齢欄';
  let { r } = issues(o, 'テストケース-結合.json');
  assert.equal(r.status, 1);
  has(r, '違反: 結合 の テスト技法の選定「年齢の上限と下限」: 境界値分析を「使った」にしている');
  has(r, '違反: 結合 の TC-001: 結合のテストケースの対象');
  const o2 = joint();
  o2['節']['テスト技法の選定'].forEach(r => { r['技法']['シナリオテスト'] = { 判定: '見送った', 理由: '流れがない', 指摘: '' }; });
  o2['節']['網羅'].pop();
  ({ r } = issues(o2, 'テストケース-結合.json'));
  assert.equal(r.status, 1);
  has(r, 'シナリオテストを「使った」のテスト条件がない');
  has(r, '種類「業務の流れ(主要業務)」の行が 0 行');
});

test('結合: 業務の流れの本数だけ、主要業務の行を求める', () => {
  const o = joint();
  o['節']['網羅'].push(
    { 確かめるべきもの: '登録 API→確認メール(業務：会員登録)', 種類: '移るところ', テストケース: ['TC-002'], 網羅: '○', 確かめていない理由: '' },
    { 確かめるべきもの: '登録 API→返品処理(業務：返品)', 種類: '移るところ', テストケース: ['TC-003'], 網羅: '○', 確かめていない理由: '' });
  const { r } = issues(o, 'テストケース-結合.json');
  assert.equal(r.status, 1);
  has(r, '種類「業務の流れ(主要業務)」の行が 1 行で、業務の流れ 2 本より少ない');
});

test('総合: 境界値分析を「使った」にした行と、シナリオテストと業務の流れの行の抜けを、違反とする', () => {
  const o = overall();
  o['節']['テスト技法の選定'][0]['技法']['境界値分析'] = { 判定: '使った', 理由: '端がある', 指摘: '' };
  let { r } = issues(o, 'テストケース-総合.json');
  assert.equal(r.status, 1);
  has(r, '違反: 総合 の テスト技法の選定「年齢の上限と下限」: 境界値分析を「使った」にしている');
  const o2 = overall();
  o2['節']['テスト技法の選定'].forEach(r => { r['技法']['シナリオテスト'] = { 判定: '見送った', 理由: '流れがない', 指摘: '' }; });
  o2['節']['網羅'].pop();
  ({ r } = issues(o2, 'テストケース-総合-2.json'));
  assert.equal(r.status, 1);
  has(r, 'シナリオテストを「使った」のテスト条件がない');
  has(r, '「業務の流れ(主要業務)」か「業務の流れ(例外業務)」の行がない');
});

test('欄「工程」と名前の工程が違う JSON を、違反とする', () => {
  const { r } = issues(unit(), 'テストケース-結合.json');
  assert.equal(r.status, 1);
  has(r, '欄「工程」が「単体」で、名前の工程「結合」と違う');
});

// 範囲の見出しの行の扱いと、網羅の × の行
const BASE = 'docs/会員の解約の仕様.md';
function scope({ out6 = '候補の外', out7 = '候補の外', cov = null, heads = null, extraTrace = [] } = {}) {
  const o = joint();
  const row = (l, k) => ({ ファイル: BASE, 開始行: l[0], 終了行: l[1], 原文: '', 扱い: k, 決まり: null, 挙げた人: '', テストケース: [], 期待結果の導き方か理由: ['見出し', '空の行'].includes(k) ? '' : '理由' });
  o['節']['トレーサビリティ'] = [[[1, 1], '見出し'], [[2, 3], '決まりを含まない'], [[4, 4], '空の行'], [[5, 5], '見出し'], [[6, 6], out6], [[7, 7], out7], [[8, 8], '空の行'], [[9, 9], '見出し'], [[10, 10], '参照の見出しの決まり(候補の外)']].map(([l, k]) => row(l, k)).concat(extraTrace);
  const hs = heads || [['3 解約の申請', '範囲'], ['4 解約日のあと', '範囲'], ['5 入力欄の共通の決まり', '参照']];
  o['節']['見出しの分け方'] = hs.map(([h, k]) => ({ ファイル: BASE, 見出し: h, 分け方: k, 決め手になった文: '決め手', 指摘: '' }));
  o['節']['網羅'] = o['節']['網羅'].filter(r => r['種類'] !== '工程の単位').concat(cov === null ? [{ 確かめるべきもの: '工程の単位: 4 解約日のあと', 種類: '工程の単位', テストケース: [], 網羅: '×', 確かめていない理由: `どの候補の流れにも入らなかった(${BASE}:6、${BASE}:7)` }] : cov);
  o['テストベース'] = [BASE];
  return o;
}
const scoped = (o, name = 'テストケース-結合-4.json') => issues(o, name).r;

test('範囲の見出しの「候補の外」の行のすべてを理由に持つ「工程の単位」の × の行があり、「参照の見出しの決まり(候補の外)」が参照の見出しの行だけにある JSON は、問題なし', () => {
  const o = scope();
  assert.deepEqual(validate(o), []);
  const r = scoped(o);
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('範囲の見出しの行の扱いが「参照の見出しの決まり(候補の外)」の JSON を、違反とする', () => {
  const r = scoped(scope({ out7: '参照の見出しの決まり(候補の外)' }));
  assert.equal(r.status, 1);
  has(r, `違反: 結合 の トレーサビリティ「${BASE}:7」: 範囲の見出し「4 解約日のあと」`);
  assert.equal(lines(r).length, 1, '参照の見出しの 10 行は違反にしない');
});

test('範囲の見出しが「候補の外」の行を持つのに、「工程の単位」の × の行がない JSON を、違反とする', () => {
  const r = scoped(scope({ cov: [] }));
  assert.equal(r.status, 1);
  has(r, '「工程の単位: 4 解約日のあと」の × の行がない');
});

test('「工程の単位」の × の行の理由が、「候補の外」の行の一部しか持たない JSON を、違反とする', () => {
  const r = scoped(scope({ cov: [{ 確かめるべきもの: '工程の単位: 4 解約日のあと', 種類: '工程の単位', テストケース: [], 網羅: '×', 確かめていない理由: `どの候補の流れにも入らなかった(${BASE}:6)` }] }));
  assert.equal(r.status, 1);
  has(r, '違反: 結合 の 網羅「工程の単位: 4 解約日のあと」: 確かめていない理由の括弧が');
});

test('参照の見出しの「候補の外」の行には、「工程の単位」の × の行を求めない', () => {
  const r = scoped(scope({ cov: [], heads: [['3 解約の申請', '範囲'], ['4 解約日のあと', '参照'], ['5 入力欄の共通の決まり', '参照']] }));
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('節「見出しの分け方」の行の数が、節「トレーサビリティ」の扱い「見出し」の行の数と合わない JSON を、違反とする', () => {
  const r = scoped(scope({ heads: [['3 解約の申請', '範囲'], ['4 解約日のあと', '範囲']] }));
  assert.equal(r.status, 1);
  has(r, `違反: 結合 の 見出しの分け方: ${BASE} の見出しの行が 2 行`);
});

test('節「トレーサビリティ」の行のファイルが、節「見出しの分け方」に 1 行もない JSON を、違反とする', () => {
  const extra = { ファイル: 'docs/見出しのない仕様.md', 開始行: 1, 終了行: 3, 原文: '', 扱い: '決まりを含まない', 決まり: null, 挙げた人: '', テストケース: [], 期待結果の導き方か理由: '理由' };
  const r = scoped(scope({ extraTrace: [extra] }));
  assert.equal(r.status, 1);
  has(r, '違反: 結合 の 見出しの分け方: docs/見出しのない仕様.md の行が節「トレーサビリティ」にあるのに');
  assert.equal(lines(r).length, 1, '同じファイルの見出しの行の数の違反を、重ねて出さない');
});

test('外部へ渡す行を持つ範囲の見出しは、その行を理由に持つ「工程の単位」の × の行を求める。節の案内の文だけの見出しは求めない', () => {
  assert.equal(scoped(scope({ out6: '決まりを含まない', out7: '決まりを含まない', cov: [] })).status, 0);
  const r1 = scoped(scope({ out6: '決まりを含まない', cov: [] }));
  assert.equal(r1.status, 1);
  has(r1, '「工程の単位: 4 解約日のあと」の × の行がない');
  const r2 = scoped(scope({ out6: '決まりを含まない', cov: [{ 確かめるべきもの: '工程の単位: 4 解約日のあと', 種類: '工程の単位', テストケース: [], 網羅: '×', 確かめていない理由: `どの候補の流れにも入らなかった(${BASE}:7)` }] }));
  assert.equal(r2.status, 0, r2.stdout + r2.stderr);
});

test('前提条件が、ほかのテストケースの ID か「前の行」の語を持つ JSON を、違反とする', () => {
  const o = unit();
  o['テストケース'][1]['前提条件']['事前のデータ']['内容'] = 'TC-001 で登録した会員がいる';
  o['テストケース'][2]['前提条件']['開始する画面']['名前'] = '前の行の画面';
  const { r } = issues(o, 'テストケース-単体.json');
  assert.equal(r.status, 1);
  has(r, '違反: 単体 の TC-002: 欄「前提条件」の事前のデータの内容が、テストケースの ID');
  has(r, '違反: 単体 の TC-003: 欄「前提条件」の開始する画面の名前が、テストケースの ID');
  assert.equal(lines(r).length, 2, r.stdout);
});

test('欠番をまたぐ「TC-<番号>〜TC-<番号>」の範囲は違反とし、欠番の前と後に分けた範囲は問題なしとする', () => {
  const o = unit();
  o['テストケース'].splice(1, 1);
  o['節']['網羅'].forEach(r => { r['テストケース'] = r['テストケース'].filter(x => x !== 'TC-002'); });
  o['節']['網羅'] = o['節']['網羅'].filter(r => !(r['網羅'] === '○' && r['テストケース'].length === 0));
  o['節']['トレーサビリティ'].forEach(r => { r['テストケース'] = r['テストケース'].filter(x => x !== 'TC-002'); });
  const txt = JSON.stringify(o).split('TC-001〜TC-003').join('TC-001〜TC-003');
  const o1 = JSON.parse(txt);
  o1['節']['テストベースへの指摘'][0]['影響'] = '3 件のテストケース(TC-001〜TC-003)で、画面のパスが分からず、画面の名前で書いた。';
  const { r } = issues(o1, 'テストケース-単体-2.json');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  has(r, '違反: 単体 の 範囲「TC-001〜TC-003」: テストケースにない TC-002 をまたぐ');
  o1['節']['テストベースへの指摘'][0]['影響'] = '2 件のテストケース(TC-001、TC-003)で、画面のパスが分からず、画面の名前で書いた。';
  const ok = issues(o1, 'テストケース-単体-3.json').r;
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
});

test('作業用の矛-番号を、違反とする。節「トレーサビリティ」の「原文」の矛-番号は、テストベースの文の写しなので違反にしない', () => {
  const o = unit();
  o['テストケース'][0]['手順'][1]['期待結果'] += ' 外した項目: 確認メールの件名(設計書の矛盾。矛-1)';
  const { r } = issues(o, 'テストケース-単体.json');
  assert.equal(r.status, 1);
  has(r, '作業用の番号「矛-1」が残っている');
  assert.equal(lines(r).length, 1, r.stdout);
  const o2 = unit();
  o2['節']['トレーサビリティ'][1]['原文'] += ' 矛-2 を引く原文';
  assert.equal(issues(o2, 'テストケース-単体.json').r.status, 0);
});

test('前提条件、準備、手順が指摘-番号を持つこと、期待結果が外した項目の文のほかに指摘-番号を持つことを、違反とする', () => {
  const o = unit();
  const [t1, t2, t3] = o['テストケース'];
  t1['前提条件']['事前のデータ']['内容'] = '会員の状態は設計書の矛盾のため書かない(指摘-1)';
  t1['準備'] = '「年齢」欄に入れる値: 17(欄の項目は設計書の矛盾のため書かない。指摘-2)。';
  t2['手順'][1]['期待結果'] = '本登録の画面が出る(出る文言は書かない。指摘-3)。 外した項目: 確認メールの件名(設計書の矛盾。指摘-4)';
  t3['手順'][0]['手順'] = '「年齢」欄に空を入れる(操作は指摘-1)。';
  const { r } = issues(o, 'テストケース-単体.json');
  assert.equal(r.status, 1);
  has(r, '違反: 単体 の TC-001: 欄「前提条件」が指摘-番号「指摘-1」を持つ');
  has(r, '違反: 単体 の TC-001: 欄「準備」が指摘-番号「指摘-2」を持つ');
  has(r, '違反: 単体 の TC-002: 欄「期待結果」が、外した項目の文のほかに指摘-番号「指摘-3」を持つ');
  has(r, '違反: 単体 の TC-003: 欄「手順」が指摘-番号「指摘-1」を持つ');
  assert.ok(!r.stdout.includes('指摘-4'), '外した項目の文の指摘-番号は、違反にしない');
  assert.equal(lines(r).length, 4, r.stdout);
});

test('準備、手順、期待結果が、部品を画面の上の位置で指す語句を持つことを、違反とし、呼び名と仮-番号で指す文と、外した項目の文の中の語句は違反にしない', () => {
  const o = unit();
  const [t1, t2] = o['テストケース'];
  t1['準備'] = '1 つ目の入力欄に入れる値: 17。';
  t1['手順'][0]['手順'] = '2 番目のボタンを押す。';
  t2['手順'][1]['期待結果'] = '1 つ目の入力欄が赤くなる。 外した項目: 2 つ目の入力欄の項目(設計書の矛盾。指摘-4)';
  const { r } = issues(o, 'テストケース-単体.json');
  assert.equal(r.status, 1);
  has(r, '違反: 単体 の TC-001: 欄「準備」が、部品を画面の上の位置「1 つ目の入力欄」で指す');
  has(r, '違反: 単体 の TC-001: 欄「手順」が、部品を画面の上の位置「2 番目のボタン」で指す');
  has(r, '違反: 単体 の TC-002: 欄「期待結果」が、部品を画面の上の位置「1 つ目の入力欄」で指す');
  assert.ok(!r.stdout.includes('2 つ目の入力欄'), r.stdout);
  assert.equal(lines(r).length, 3, r.stdout);
  const ok = unit();
  ok['テストケース'][0]['準備'] = '利用者を表す欄(仮-1)に入れる値: 17。';
  ok['テストケース'][1]['手順'][1]['期待結果'] = '利用者を表す欄(仮-1)が赤くなる。 外した項目: 2 つ目の入力欄の項目(設計書の矛盾。指摘-4)';
  assert.equal(issues(ok, 'テストケース-単体.json').r.status, 0);
});

// パスワードの字の確かめ: テストベースを別のフォルダに書く。見張りの値(Fake- で始まる字)は、違反の行にも出さない
function withBase() {
  const d = path.join(tmp, 'pw' + (++seq));
  fs.mkdirSync(path.join(d, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(d, 'docs', '会員登録の仕様.md'), '# 会員登録の仕様\n\n| アカウント | ユーザー名 | パスワード |\n|---|---|---|\n| 一般利用者 | dev-user | Fake-Pw12345 |\n');
  return d;
}

test('テストベースが書いたパスワードの字を持つ準備と手順を、値を出さずに違反とする。テストケースの外の文字列も、場所で違反とする', () => {
  const d = withBase();
  const o = unit();
  o['テストケース'][0]['準備'] = '「パスワード」欄に入れる値: Fake-Pw12345。';
  o['テストケース'][0]['手順'][0]['手順'] = '「パスワード」欄に Fake-Pw12345 を入れる。';
  o['確かめる範囲'] += ' メモ: Fake-Pw12345';
  const r = run(write('テストケース-単体.json', o, d));
  assert.equal(r.status, 1, r.stdout + r.stderr);
  has(r, '違反: 単体 の TC-001: 欄「準備」が、テストベース docs/会員登録の仕様.md の 5 行のパスワードの字を持つ');
  has(r, '違反: 単体 の TC-001: 欄「手順」が、テストベース docs/会員登録の仕様.md の 5 行のパスワードの字を持つ');
  has(r, '違反: 単体 の 確かめる範囲: テストベース docs/会員登録の仕様.md の 5 行のパスワードの字を持つ');
  assert.ok(!/Fake-/.test(r.stdout + r.stderr), '違反の行に、パスワードの字を出さない');
});

test('伏せた字「<パスワードの字>」を写した準備を、違反とする', () => {
  const o = unit();
  o['テストケース'][0]['準備'] = '「パスワード」欄に入れる値: <パスワードの字>。';
  const r = run(write('テストケース-単体.json', o, withBase()));
  assert.equal(r.status, 1, r.stdout + r.stderr);
  has(r, '違反: 単体 の TC-001: 欄「準備」が、伏せた字「<パスワードの字>」を持つ');
});

test('アカウントの参照で書いた正しいパスワードと、字のまま書いた短い不正な値は、違反にしない', () => {
  const o = unit();
  o['テストケース'][0]['準備'] = '「パスワード」欄に入れる値: 一般利用者 のパスワード。';
  o['テストケース'][1]['準備'] = '「パスワード」欄に入れる値(短すぎる値): ab1。';
  const r = run(write('テストケース-単体.json', o, withBase()));
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.includes('パスワードの字を比べたテストベース 1 件(欄「テストベース」の 1 件のうち)'), r.stdout);
});

test('名前の形が違う JSON と、読めない JSON と、JSON でないファイルと、引数の誤りは、終了コード 2 を返す', () => {
  assert.equal(run(write('cases.json', unit())).status, 2);
  assert.equal(run(path.join(tmp, 'テストケース-結合-9.json')).status, 2);
  const broken = run(write('テストケース-結合-8.json', '{"工程": '));
  assert.equal(broken.status, 2);
  assert.ok(broken.stderr.startsWith('失敗:'), broken.stderr);
  assert.equal(run(write('テストケース-結合-7.json', '[]')).status, 2);
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
});

test('checkBoundary は、名前か工程の語を受け取り、違反の配列を返す。名前の形が違うと例外', async () => {
  const a = await checkBoundary(unit(), '単体');
  assert.deepEqual(a.problems, []);
  const b = await checkBoundary(unit(), 'テストケース-結合.json');
  assert.ok(b.problems.some(p => p.includes('名前の工程「結合」と違う')), b.problems.join('\n'));
  await assert.rejects(() => checkBoundary(unit(), 'cases.json'), /名前が/);
});
