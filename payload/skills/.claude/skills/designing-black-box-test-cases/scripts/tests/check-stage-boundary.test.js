#!/usr/bin/env node
// 目的: check-stage-boundary.js のテスト。
// 引数: なし
// 読むもの: ../check-stage-boundary.js と references/テストケースの作り方.md
// 書くもの: 一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて成功。0 でないときは失敗
// 流し方: node scripts/tests/check-stage-boundary.test.js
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
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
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
  const r = run(write('テストケース-結合-3.md', '# 結合のテストケース\n\n| ID | 対象 | テスト観点 |\n|---|---|---|\n\n## 仕様のトレーサビリティ\n\n| 行 | 原文 | 扱い |\n|---|---|---|\n\n## 見出しの分け方\n\n| テストベースのファイル | 見出し | 分け方 |\n|---|---|---|\n'));
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('名前の形が違う md と、読めない md と、引数の誤りは、終了コード 2 を返す', () => {
  assert.strictEqual(run(write('cases.md', sample('結合'))).status, 2);
  assert.strictEqual(run(path.join(tmp, 'テストケース-結合-9.md')).status, 2);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
});

// 範囲の見出しの行の扱いと、網羅の × の行の確かめに使う、テストケースが 0 件の結合の md を作る
const BASE = 'docs/会員の解約の仕様.md';
const OUT = '| 工程の単位: 4 解約日のあと | 工程の単位 | なし | × | どの候補の流れにも入らなかった(' + BASE + ':6、' + BASE + ':7) |\n';
const scopeMd = (cov, kind6, kind7, heads) => '# 結合のテストケース\n\n| ID | 対象 | テスト観点 |\n|---|---|---|\n\n## 網羅\n\n| 確かめるべきもの | 種類 | テストケース | 網羅 | 確かめていない理由 |\n|---|---|---|---|---|\n' + cov
  + '\n## 仕様のトレーサビリティ\n\n| 行 | 原文 | 扱い | 決まり | 挙げた人 | テストケース | 期待結果の導き方か理由 |\n|---|---|---|---|---|---|---|\n'
  + [[1, '見出し'], ['2-3', '決まりを含まない'], [4, '空の行'], [5, '見出し'], [6, kind6], [7, kind7], [8, '空の行'], [9, '見出し'], [10, '参照の見出しの決まり(候補の外)']].map(([l, k]) => '| ' + BASE + ':' + l + ' |  | ' + k + ' |  |  |  |  |\n').join('')
  + '\n## 見出しの分け方\n\n| テストベースのファイル | 見出し | 分け方 | 決め手になった文 | 指摘の番号 |\n|---|---|---|---|---|\n'
  + (heads || [['3 解約の申請', '範囲'], ['4 解約日のあと', '範囲'], ['5 入力欄の共通の決まり', '参照']]).map(([h, k]) => '| ' + BASE + ' | ' + h + ' | ' + k + ' | 決め手 | なし |\n').join('');
const runScope = (...a) => run(write('テストケース-結合-4.md', scopeMd(...a)));

test('範囲の見出しの「候補の外」の行のすべてを理由に持つ「工程の単位」の × の行があり、「参照の見出しの決まり(候補の外)」が参照の見出しの行だけにある md は、問題なしとする', () => {
  const r = runScope(OUT, '候補の外', '候補の外');
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('範囲の見出しの行の扱いが「参照の見出しの決まり(候補の外)」の md を、違反とする', () => {
  const r = runScope(OUT, '候補の外', '参照の見出しの決まり(候補の外)');
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 結合 の 仕様のトレーサビリティ「' + BASE + ':7」: 範囲の見出し「4 解約日のあと」'), r.stdout);
  assert.strictEqual(r.stdout.trim().split('\n').length, 1, '参照の見出しの 10 行は違反にしない');
});

test('範囲の見出しが「候補の外」の行を持つのに、「工程の単位」の × の行がない md を、違反とする', () => {
  const r = runScope('', '候補の外', '候補の外');
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('「工程の単位: 4 解約日のあと」の × の行がない'), r.stdout);
});

test('「工程の単位」の × の行の理由が、「候補の外」の行の一部しか持たない md を、違反とする', () => {
  const r = runScope(OUT.replace('、' + BASE + ':7', ''), '候補の外', '候補の外');
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 結合 の 網羅「工程の単位: 4 解約日のあと」: 確かめていない理由の括弧が'), r.stdout);
});

test('参照の見出しの「候補の外」の行には、「工程の単位」の × の行を求めない', () => {
  const r = runScope('', '候補の外', '候補の外', [['3 解約の申請', '範囲'], ['4 解約日のあと', '参照'], ['5 入力欄の共通の決まり', '参照']]);
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('節「見出しの分け方」の行の数が、節「仕様のトレーサビリティ」の扱い「見出し」の行の数と合わない md を、違反とする', () => {
  const r = runScope(OUT, '候補の外', '候補の外', [['3 解約の申請', '範囲'], ['4 解約日のあと', '範囲']]);
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 結合 の 見出しの分け方: ' + BASE + ' の見出しの行が 2 行'), r.stdout);
});

test('節「仕様のトレーサビリティ」の行のファイルが、節「見出しの分け方」に 1 行もない md を、違反とする', () => {
  const t = scopeMd(OUT, '候補の外', '候補の外').replace(/\n## 仕様のトレーサビリティ\n\n([^\n]*\n[^\n]*\n)/, '\n## 仕様のトレーサビリティ\n\n$1| docs/見出しのない仕様.md:1-3 |  | 決まりを含まない |  |  |  |  |\n');
  assert.notStrictEqual(t, scopeMd(OUT, '候補の外', '候補の外'));
  const r = run(write('テストケース-結合-5.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 結合 の 見出しの分け方: docs/見出しのない仕様.md の行が節「仕様のトレーサビリティ」にあるのに'), r.stdout);
  assert.strictEqual(r.stdout.trim().split('\n').length, 1, '同じファイルの見出しの行の数の違反を、重ねて出さない');
});

test('ブラックボックスの md で、節「仕様のトレーサビリティ」か節「見出しの分け方」がないと、違反とする', () => {
  const md = scopeMd(OUT, '候補の外', '候補の外');
  const noTrace = md.replace(/\n## 仕様のトレーサビリティ\n[\s\S]*?(?=\n## 見出しの分け方\n)/, '');
  const noHeads = md.replace(/\n## 見出しの分け方\n[\s\S]*$/, '\n');
  assert.ok(noTrace !== md && noHeads !== md);
  const r1 = run(write('テストケース-結合-6.md', noTrace));
  assert.strictEqual(r1.status, 1);
  assert.ok(r1.stdout.includes('違反: 結合 の 仕様のトレーサビリティ: 節「仕様のトレーサビリティ」の表がない'), r1.stdout);
  const r2 = run(write('テストケース-結合-7.md', noHeads));
  assert.strictEqual(r2.status, 1);
  assert.ok(r2.stdout.includes('違反: 結合 の 見出しの分け方: 節「見出しの分け方」の表がない'), r2.stdout);
});

test('節の案内の文だけを持つ範囲の見出しは、行を「決まりを含まない」とし、「工程の単位」の × の行を求めない', () => {
  const r = runScope('', '決まりを含まない', '決まりを含まない');
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('外部へ渡す行を持つ範囲の見出しは、その行を理由に持つ「工程の単位」の × の行を求める', () => {
  const r1 = runScope('', '決まりを含まない', '候補の外');
  assert.strictEqual(r1.status, 1);
  assert.ok(r1.stdout.includes('「工程の単位: 4 解約日のあと」の × の行がない'), r1.stdout);
  const r2 = runScope(OUT.replace(BASE + ':6、', ''), '決まりを含まない', '候補の外');
  assert.strictEqual(r2.status, 0, r2.stdout + r2.stderr);
});

// 見本の md の、最初の表(テストケースの表)の行のセルを書き換える。k は列の番号(0 から)
const setCell = (md, id, k, v) => md.replace(new RegExp('^\\| ' + id + ' \\|.*$', 'm'), l => { const c = l.split('|'); c[k + 1] = ' ' + v + ' '; return c.join('|'); });

test('列「つながる前の行」のない 14 列のテストケースの表の md を、違反とする', () => {
  const t = sample('結合').split('\n').map(l => /^\| (ID|-|TC-)/.test(l) ? l.split('|').filter((_, k) => k !== 7).join('|') : l).join('\n');
  const r = run(write('テストケース-結合-8.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 結合 の テストケースの表: 列が「ID、対象'), r.stdout);
  assert.strictEqual(r.stdout.trim().split('\n').length, 1, '14 列の md には、行ごとの書き方の違反を重ねて出さない');
});

test('前の行の ID を指す前提条件と、「だれ、画面、データ」の形でない前提条件を、違反とする', () => {
  const t = setCell(setCell(sample('結合'), 'TC-004', 5, 'だれ: ログインしていない。画面: なし(外部: 確認メール)。データ: TC-001 で登録した会員がいる。'), 'TC-005', 5, '会員登録の入力画面(URL は仮-1)が開いていて、登録 API が動いている');
  const r = run(write('テストケース-結合-9.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 結合 の TC-004: 列「前提条件」が、表の行の ID'), r.stdout);
  assert.ok(r.stdout.includes('違反: 結合 の TC-005: 列「前提条件」が「だれ:'), r.stdout);
  assert.strictEqual(r.stdout.trim().split('\n').length, 2, r.stdout);
});

test('表にない行か自分の行を指す「つながる前の行」と、空の準備を、違反とする', () => {
  const t = setCell(setCell(setCell(sample('結合'), 'TC-004', 6, 'TC-001、TC-099'), 'TC-005', 6, 'TC-005'), 'TC-006', 7, '');
  const r = run(write('テストケース-結合-10.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 結合 の TC-004: 列「つながる前の行」'), r.stdout);
  assert.ok(r.stdout.includes('違反: 結合 の TC-005: 列「つながる前の行」'), r.stdout);
  assert.ok(r.stdout.includes('違反: 結合 の TC-006: 列「準備」が空である'), r.stdout);
});

// 見本の md の TC-番号と仮-番号を、f と g で付け替える。前の回から引き継いだ番号と欠番を持つ md を作るため
const renum = (md, f, g) => md.replace(/TC-(\d+)/g, (_, d) => 'TC-' + String(f(+d)).padStart(3, '0')).replace(/仮-(\d+)/g, (_, d) => '仮-' + g(+d));

test('真ん中に欠番を持つ単体の md は、範囲が欠番をまたぐときだけ違反とし、欠番の前と後に分けた範囲は問題なしとする', () => {
  const t = renum(sample('単体'), k => k >= 4 ? k + 1 : k, k => k);
  assert.ok(t.includes('| TC-001〜TC-005 |') && !t.includes('| TC-004 |'));
  const r1 = run(write('テストケース-単体-2.md', t));
  assert.strictEqual(r1.status, 1);
  assert.ok(r1.stdout.includes('違反: 単体 の 範囲「TC-001〜TC-005」: テストケースの表にない TC-004 をまたぐ'), r1.stdout);
  assert.strictEqual(r1.stdout.trim().split('\n').length, 1, r1.stdout);
  const r2 = run(write('テストケース-単体-3.md', t.split('TC-001〜TC-005').join('TC-001〜TC-003、TC-005')));
  assert.strictEqual(r2.status, 0, r2.stdout + r2.stderr);
});

test('先頭に欠番を持ち、仮-番号にも欠番を持つ結合の md は、つながる前の行が表の ID を指せば、問題なしとする', () => {
  const t = renum(sample('結合'), k => k + 2, k => k + 1);
  assert.ok(!t.includes('| TC-001 |') && t.includes('| TC-003 |') && !/仮-1\b/.test(t));
  const r = run(write('テストケース-結合-11.md', t));
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('結合の md で、指摘-番号に書き換えていない作業用の矛-番号を、違反とする', () => {
  const t = setCell(sample('結合'), 'TC-004', 9, '1. 確認メールが届く。 外した項目: 確認メールの件名(設計書の矛盾。矛-1)');
  const r = run(write('テストケース-結合-12.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('作業用の番号「矛-1」が残っている'), r.stdout);
  assert.strictEqual(r.stdout.trim().split('\n').length, 1, r.stdout);
  assert.strictEqual(run(write('テストケース-結合-13.md', t.replace('矛-1', '指摘-1'))).status, 0);
  const quoted = sample('結合').replace(/(\n## 仕様のトレーサビリティ\n\n[^\n]*\n[^\n]*\n\| [^|]*\| )/, '$1矛-2 を引く原文 ');
  assert.ok(quoted !== sample('結合') && quoted.includes('矛-2'));
  assert.strictEqual(run(write('テストケース-結合-14.md', quoted)).status, 0, '列「原文」の矛-番号は、テストベースの文の写しなので違反にしない');
});

test('結合の md で、矛盾の項目の部品を、指摘-番号と画面の上の位置で指した前提条件、準備、手順と、外した項目の文のほかに指摘-番号を持つ期待結果を、違反とする', () => {
  const pre = 'だれ: ログインしていない。画面: なし(外部: 確認メール)。データ: 会員の状態は設計書の矛盾のため書かない(指摘-1)。';
  const exp = '1. 本登録の画面が出る(出る文言は設計書の矛盾のため書かない。指摘-3)。 外した項目: 確認メールの件名(設計書の矛盾。指摘-4)';
  const t = setCell(setCell(setCell(setCell(sample('結合'), 'TC-004', 7, '1 つ目の入力欄に入れる値: 登録した会員を表す値(欄の項目は設計書の矛盾のため書かない。指摘-2)。'), 'TC-004', 8, '1. 1 つ目の入力欄に、準備した値を入れる。 2. 2 番目のボタンを押す。'), 'TC-005', 5, pre), 'TC-006', 9, exp);
  const r = run(write('テストケース-結合-15.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 結合 の TC-004: 列「準備」が指摘-番号「指摘-2」を持つ'), r.stdout);
  assert.ok(r.stdout.includes('違反: 結合 の TC-004: 列「準備」が、部品を画面の上の位置「1 つ目の入力欄」で指す'), r.stdout);
  assert.ok(r.stdout.includes('違反: 結合 の TC-004: 列「手順」が、部品を画面の上の位置「1 つ目の入力欄」で指す'), r.stdout);
  assert.ok(r.stdout.includes('違反: 結合 の TC-004: 列「手順」が、部品を画面の上の位置「2 番目のボタン」で指す'), r.stdout);
  assert.ok(r.stdout.includes('違反: 結合 の TC-005: 列「前提条件」が指摘-番号「指摘-1」を持つ'), r.stdout);
  assert.ok(r.stdout.includes('違反: 結合 の TC-006: 列「期待結果」が、外した項目の文のほかに指摘-番号「指摘-3」を持つ'), r.stdout);
  assert.ok(!r.stdout.includes('指摘-4'), '外した項目の文の指摘-番号は、違反にしない');
  assert.strictEqual(r.stdout.trim().split('\n').length, 6, r.stdout);
  const ok = setCell(setCell(sample('結合'), 'TC-004', 7, '利用者を表す欄(仮-1)に入れる値: 仮-1。'), 'TC-004', 8, '1. 利用者を表す欄(仮-1)に、準備した値を入れる。');
  assert.strictEqual(run(write('テストケース-結合-16.md', ok)).status, 0, '部品と値を呼び名と仮-番号で指す準備と手順は、違反にしない');
});

test('結合の md で、部品を画面の上の位置で指す期待結果を違反とし、外した項目の文の中の語句は違反にしない', () => {
  const t = setCell(sample('結合'), 'TC-004', 9, '1. 1 つ目の入力欄が赤くなる。 外した項目: 2 つ目の入力欄の項目(設計書の矛盾。指摘-4)');
  const r = run(write('テストケース-結合-17.md', t));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stdout.includes('違反: 結合 の TC-004: 列「期待結果」が、部品を画面の上の位置「1 つ目の入力欄」で指す'), r.stdout);
  assert.ok(!r.stdout.includes('2 つ目の入力欄'), '外した項目の文の中の語句は、違反にしない');
  assert.strictEqual(r.stdout.trim().split('\n').length, 1, r.stdout);
  const ok = setCell(sample('結合'), 'TC-004', 9, '1. 利用者を表す欄(仮-1)が赤くなる。 外した項目: 2 つ目の入力欄の項目(設計書の矛盾。指摘-4)');
  assert.strictEqual(run(write('テストケース-結合-18.md', ok)).status, 0, '部品を呼び名と仮-番号で指す期待結果は、違反にしない');
});

// パスワードの字の確かめ: 見本の md の行「- テストベース: docs/会員登録の仕様.md」が指すテストベースを、別のフォルダに書く。見張りの値(Fake- で始まる字)は、違反の行にも出さない
const pwDir = path.join(tmp, 'pw');
fs.mkdirSync(path.join(pwDir, 'docs'), { recursive: true });
fs.writeFileSync(path.join(pwDir, 'docs', '会員登録の仕様.md'), '# 会員登録の仕様\n\n| アカウント | ユーザー名 | パスワード |\n|---|---|---|\n| 一般利用者 | dev-user | Fake-Pw12345 |\n');
const writePw = (name, text) => { const p = path.join(pwDir, name); fs.writeFileSync(p, text); return p; };

test('テストベースが書いたパスワードの字を持つ準備と手順を、値を出さずに違反とする', () => {
  const t = setCell(setCell(sample('単体'), 'TC-001', 7, '「パスワード」欄に入れる値: Fake-Pw12345。'), 'TC-001', 8, '1. 「パスワード」欄に Fake-Pw12345 を入れる。');
  const r = run(writePw('テストケース-単体.md', t));
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  assert.ok(r.stdout.includes('違反: 単体 の TC-001: 列「準備」が、テストベース docs/会員登録の仕様.md の 5 行のパスワードの字を持つ'), r.stdout);
  assert.ok(r.stdout.includes('違反: 単体 の TC-001: 列「手順」が、テストベース docs/会員登録の仕様.md の 5 行のパスワードの字を持つ'), r.stdout);
  const outside = run(writePw('テストケース-単体-4.md', sample('単体').replace('## 今回の状態', 'メモ: Fake-Pw12345\n\n## 今回の状態')));
  assert.strictEqual(outside.status, 1, outside.stdout + outside.stderr);
  assert.ok(/違反: 単体 の \d+ 行: テストベース docs\/会員登録の仕様.md の 5 行のパスワードの字を持つ/.test(outside.stdout), 'テストケースの表の外の行も、行の番号で違反とする: ' + outside.stdout);
  assert.ok(!/Fake-/.test(outside.stdout + outside.stderr), '違反の行に、パスワードの字を出さない');
  assert.ok(!/Fake-/.test(r.stdout + r.stderr), '違反の行に、パスワードの字を出さない');
});

test('伏せた字「<パスワードの字>」を写した準備を、違反とする', () => {
  const r = run(writePw('テストケース-単体-2.md', setCell(sample('単体'), 'TC-001', 7, '「パスワード」欄に入れる値: <パスワードの字>。')));
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  assert.ok(r.stdout.includes('違反: 単体 の TC-001: 列「準備」が、伏せた字「<パスワードの字>」を持つ'), r.stdout);
});

test('アカウントの参照で書いた正しいパスワードと、字のまま書いた不正な値は、違反にしない', () => {
  const t = setCell(setCell(sample('単体'), 'TC-001', 7, '「パスワード」欄に入れる値: 一般利用者 のパスワード。'), 'TC-002', 7, '「パスワード」欄に入れる値(短すぎる値): ab1。');
  const r = run(writePw('テストケース-単体-3.md', t));
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.includes('パスワードの字を比べたテストベース 1 件(行「- テストベース:」の 1 件のうち)'), r.stdout);
});

console.log(n + ' 件が成功');
