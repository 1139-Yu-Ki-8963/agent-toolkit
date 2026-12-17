#!/usr/bin/env node
// 目的: check-findings.js のテスト。
// 引数: なし
// 読むもの: ../check-findings.js
// 書くもの: 一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて成功。0 でないときは失敗
// 流し方: node scripts/tests/check-findings.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'check-findings.js');
const run = p => spawnSync(process.execPath, [SCRIPT, p], { encoding: 'utf8' });
let n = 0;
function test(name, fn) { fn(); n++; console.log('成功: ' + name); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-findings-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
let count = 0;
const writeRaw = text => { const p = path.join(tmp, 'findings-' + (++count) + '.json'); fs.writeFileSync(p, text); return p; };
// 英語の名前の上書き(problem、fix、impact)を、JSON の欄の名前に直して、指摘の 1 行を作る
const NAMES = { problem: '問題', fix: '直し方の案', impact: '影響', ask: '確かめる相手', place: '場所', file: 'ファイル', line: '行', kind: '種類' };
const finding = over => {
  const base = {
    key: '新-1', same: 0, kind: '欠落', place: 'docs/会員登録の仕様.md の節 1 画面定義書(3〜6 行)',
    problem: '「会員登録の入力画面」と画面の名前だけを書き、画面のパスがない。',
    fix: '節 1 に、画面のパス(例: /members/new)を追記する。',
    ask: '画面定義書の作成者',
    impact: '年齢の入力チェックを確かめる 6 件のテストケースで、画面のパスが分からず、画面の名前で書いた(仮-1、TC-001〜TC-006)。',
    file: 'docs/会員登録の仕様.md', line: 3,
  };
  const m = Object.assign(base, over);
  const o = { key: m.key, same: m.same };
  for (const k of ['kind', 'place', 'file', 'line', 'problem', 'fix', 'ask', 'impact']) o[NAMES[k]] = m[k];
  return o;
};
const write = (...findings) => writeRaw(JSON.stringify({ 節: { テストベースへの指摘: findings } }));

test('3 つの欄が 4 つの条件を満たす材料は、問題なしで、終了コード 0 を返す', () => {
  const r = run(write(finding(), finding({ key: '新-2' })));
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.strictEqual(r.stdout, '問題なし: 指摘 2 件の問題、直し方の案、影響が、4 つの条件を満たす\n');
});

test('指摘が 0 件の材料は、問題なしとする', () => {
  const r = run(write());
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.startsWith('問題なし: 指摘 0 件'), r.stdout);
});

test('末尾の空白は除いて、「。」で終わるかを見る', () => {
  assert.strictEqual(run(write(finding({ fix: '節 1 に、画面のパスを追記する。  \n' }))).status, 0);
});

test('末尾が「。」で終わらない欄を、違反とする', () => {
  const r = run(write(finding({ impact: '年齢の入力チェックを確かめる 6 件のテストケースで、画面のパスが分からず、画面の名前で書いた(仮-1、TC-001〜TC-006)' })));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 新-1 の 影響: 末尾が「。」で終わらない: 「年齢の入力チェックを確かめる 6 件のテストケースで、画面のパスが分からず、画面」'), r.stdout);
  assert.strictEqual(r.stdout.trim().split('\n').length, 1, r.stdout);
});

test('「<テストケースの ID>」と「<見出しの名前>」の空欄を、違反とする', () => {
  const r = run(write(finding({ problem: '前の文。「<見出しの名前>」の節に、値がない。', fix: '<テストケースの ID>の手順を追記する。' })));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 新-1 の 問題: 空欄 <見出しの名前> が残っている: 「「<見出しの名前>」の節に、値がない」'), r.stdout);
  assert.ok(r.stdout.includes('違反: 新-1 の 直し方の案: 空欄 <テストケースの ID> が残っている'), r.stdout);
});

test('英字で始まる「<SKILL.md があるフォルダ>」と「<TC-番号>」の空欄を、違反とする', () => {
  const r = run(write(finding({ fix: '<SKILL.md があるフォルダ> に書く。', impact: '<TC-番号> を確かめられない。' })));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('空欄 <SKILL.md があるフォルダ> が残っている'), r.stdout);
  assert.ok(r.stdout.includes('空欄 <TC-番号> が残っている'), r.stdout);
});

test('数字で始まる値の引用「<8 文字以上>」と、HTML のタグ「<script>」は、空欄としない', () => {
  const r = run(write(finding({ problem: '「パスワードは <8 文字以上> とする」とある。', impact: '<script> を入れたときの表示を確かめていない。' })));
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('不等号、「 か 」の書き方、</script> は、空欄としない', () => {
  const r = run(write(finding({
    problem: '「年齢 < 18 のときは登録できない」と「年齢 > 120」の扱いがない。',
    fix: '節 1 に「入力チェックは、<項目を離れたとき か 登録のボタンを押したとき> に動く」と追記する。',
    impact: '入力欄に <script>alert(1)</script> を入れたときの表示を確かめていない(TC-010)。',
  })));
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('「。」で区切った隣り合う 2 文が、空白を除いて同じ欄を、違反とする', () => {
  const r = run(write(finding({ fix: '節 1 に画面のパスを追記する。節 1 に 画面のパスを 追記する。' })));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 新-1 の 直し方の案: 隣り合う 2 文が同じ: 「節1に画面のパスを追記する」'), r.stdout);
});

test('離れた 2 文が同じでも、隣り合わなければ違反としない', () => {
  assert.strictEqual(run(write(finding({ fix: '節 1 に追記する。節 2 も直す。節 1 に追記する。' }))).status, 0);
});

test('影響が部品を画面の上の位置で指す語句を持つと違反とし、「」の中の引用と、問題と直し方の案の語句は違反にしない', () => {
  const r = run(write(finding({ impact: '食い違いのため、1 つ目の入力欄に入れる値を、テストケースで確かめていない(TC-004)。' })));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 新-1 の 影響: 部品を画面の上の位置「1 つ目の入力欄」で指す: 「食い違いのため、1 つ目の入力欄に入れる値を、'), r.stdout);
  assert.strictEqual(r.stdout.trim().split('\n').length, 1, r.stdout);
  const ok = run(write(finding({
    problem: '節 1 は「1 つ目の入力欄」を会員の番号とし、節 2 は会員の名前とする。',
    fix: '節 2 の 2 番目のボタンの名前を、節 1 に合わせる。',
    impact: '食い違いのため、「1 つ目の入力欄」と書かれた欄に入れる値を、テストケースで確かめていない(仮-2、TC-004)。',
  })));
  assert.strictEqual(ok.status, 0, ok.stdout + ok.stderr);
});

test('read-masked.mjs が伏せた字「<パスワードの字>」を引いた問題は、空欄としない', () => {
  const r = run(write(finding({ problem: '「初期のパスワードは <パスワードの字> とする」とあり、どのアカウントのパスワードかがない。' })));
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('最終の JSON の行(番号を持つ)は、指摘-<番号> の名前で確かめ、節を持たない部分の JSON は 0 件とする', () => {
  const row = finding({ impact: '末尾に句点がない' });
  delete row.key; delete row.same; row['番号'] = 7;
  const r = run(writeRaw(JSON.stringify({ 節: { テストベースへの指摘: [row] } })));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 指摘-7 の 影響: 末尾が「。」で終わらない'), r.stdout);
  const none = run(writeRaw('{"テストケース": []}'));
  assert.strictEqual(none.status, 0, none.stdout + none.stderr);
  assert.ok(none.stdout.startsWith('問題なし: 指摘 0 件'), none.stdout);
});

test('引数なし、壊れた JSON、読めないパス、形の違う JSON は、終了コード 2 を返す', () => {
  const none = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.strictEqual(none.status, 2);
  const broken = run(writeRaw('{"節": ['));
  assert.strictEqual(broken.status, 2);
  assert.ok(broken.stderr.startsWith('失敗:'), broken.stderr);
  assert.strictEqual(run(path.join(tmp, 'ない.json')).status, 2);
  assert.strictEqual(run(writeRaw('[]')).status, 2);
  assert.strictEqual(run(writeRaw('{"節": {"テストベースへの指摘": {}}}')).status, 2);
  const noText = run(write(finding({ impact: 3 })));
  assert.strictEqual(noText.status, 2);
  assert.ok(noText.stderr.includes('影響 が文字でない'), noText.stderr);
});

console.log(n + ' 件が成功');
