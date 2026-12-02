// check-stage-boundary.js のテスト。流し方: node scripts/tests/check-stage-boundary.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'check-stage-boundary.js');
const EXAMPLE = path.join(__dirname, '..', '..', 'references', 'テストケースの作り方.md');
const run = p => spawnSync(process.execPath, [SCRIPT, p], { encoding: 'utf8' });
let n = 0;
function test(name, fn) { fn(); n++; console.log('成功: ' + name); }

const STAGES = ['単体', '結合', '総合'];
// 見本の md は、章「テストケースの例」の ````markdown の囲みの 3 つ。章「テストケースの md の雛形」の囲みは取らない
const exampleText = fs.readFileSync(EXAMPLE, 'utf8');
const exampleAt = exampleText.indexOf('\n## テストケースの例\n');
assert.ok(exampleAt >= 0, 'テストケースの作り方.md が、章「テストケースの例」を持つ');
const blocks = exampleText.slice(exampleAt).split('````markdown\n').slice(1, 4).map(b => b.split('\n````')[0] + '\n');
assert.deepStrictEqual(blocks.map(b => b.split('\n')[0]), ['# 単体のテストケース', '# 結合のテストケース', '# 総合のテストケース']);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-boundary-'));
const write = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return p; };
const sample = st => blocks[STAGES.indexOf(st)];

for (const st of STAGES) {
  test(st + 'の見本の md は、問題なしで、終了コード 0 を返す', () => {
    const r = run(write('テストケース-' + st + '.md', sample(st)));
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.ok(r.stdout.startsWith('問題なし:'));
  });
}

test('結合の md で、境界値分析を「使った」にした行を、違反とする', () => {
  const t = sample('結合').replace('| 見送った: 値の範囲と端は単体で確かめる | 見送った: 値の範囲と端は単体で確かめる | 見送った: 移る先は応答の種類', '| 使った: 18 と 120 がある | 見送った: 値の範囲と端は単体で確かめる | 見送った: 移る先は応答の種類');
  assert.notStrictEqual(t, sample('結合'));
  const r = run(write('テストケース-結合.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(/違反: 結合 の テスト技法の選定.*境界値分析/.test(r.stdout), r.stdout);
});

test('結合の md で、対象が「→」を持たないテストケースを、違反とする', () => {
  const t = sample('結合').replace('| TC-001 | 画面：会員登録の入力画面の登録のボタン→API：登録 API |', '| TC-001 | 画面：会員登録の入力画面の年齢欄 |');
  const r = run(write('テストケース-結合.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 結合 の TC-001'), r.stdout);
});

test('結合の md で、シナリオテストを使ったテスト条件と主要業務の流れの行がないと、違反とする', () => {
  const t = sample('結合').replace('| 使った: 主要業務の並び', '| 見送った: 主要業務の並び').replace(/\| 業務の流れ\(主要業務\) \|/, '| 状態の移り変わり |');
  const r = run(write('テストケース-結合.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('シナリオテストを「使った」のテスト条件がない'), r.stdout);
  assert.ok(r.stdout.includes('業務の流れ(主要業務)」の行が 0 行'), r.stdout);
});

test('単体の md で、対象が「→」を持つテストケースと、シナリオテストを「使った」にした行を、違反とする', () => {
  const t = sample('単体').replace(/\| TC-001 \| ([^|]*) \|/, '| TC-001 | 画面：会員登録の入力画面→API：登録 API |').replace('| 見送った: シナリオテストは結合と総合で使う |', '| 使った: 流れがある |');
  const r = run(write('テストケース-単体.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 単体 の TC-001'), r.stdout);
  assert.ok(r.stdout.includes('シナリオテストを「使った」にしている'), r.stdout);
});

test('総合の md で、境界値分析を「使った」にした行を、違反とする', () => {
  const t = sample('総合').replace(/\| 見送った: 値の範囲と端は単体で確かめる。24 時間ちょうど[^|]*\|/, '| 使った: 24 時間の端がある |');
  assert.notStrictEqual(t, sample('総合'));
  const r = run(write('テストケース-総合.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('境界値分析を「使った」にしている'), r.stdout);
});

test('経験ベースの結合の md は、技法の列を見ずに、対象の「→」だけを見る', () => {
  const head = '# 結合の経験ベースのテストケース\n\n| ID | 対象 | テスト観点 |\n|---|---|---|\n';
  assert.strictEqual(run(write('テストケース-結合-経験ベース.md', head + '| TC-001 | 画面：入力画面→API：登録 API | 誤り |\n')).status, 0);
  const r = run(write('テストケース-結合-経験ベース-2.md', head + '| TC-001 | 画面：入力画面の年齢欄 | 誤り |\n'));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 結合 の TC-001'), r.stdout);
});

test('テストケースが 0 件の md は、問題なしとする', () => {
  const r = run(write('テストケース-結合-3.md', '# 結合のテストケース\n\n| ID | 対象 | テスト観点 |\n|---|---|---|\n'));
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('名前の形が違う md と、読めない md と、引数の誤りは、終了コード 2 を返す', () => {
  assert.strictEqual(run(write('cases.md', sample('結合'))).status, 2);
  assert.strictEqual(run(path.join(tmp, 'テストケース-結合-9.md')).status, 2);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
});

console.log(n + ' 件が成功');
