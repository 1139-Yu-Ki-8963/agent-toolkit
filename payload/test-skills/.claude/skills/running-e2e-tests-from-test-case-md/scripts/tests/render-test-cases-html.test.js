// render-test-cases-html.js のテスト。流し方: node scripts/tests/render-test-cases-html.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'render-test-cases-html.js');
const EXAMPLE = path.join(__dirname, '..', '..', 'references', 'テストケースの例.md');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-test-'));
const HEAD14 = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |';
const SEP14 = '|' + '---|'.repeat(14);
const ROW14 = '| TC-001 | 入力画面/年齢欄 | 上限と下限(機能性 × データ) | 年齢 17 は \\| エラー | 境界値分析(17) | 画面(URL は仮-1)が開いている | なし | 1. 入れる。 2. 押す。 | 2. 出る。画面の外: 状態が変わらない | | | | | |';
const STATE = '## 今回の状態\n\n| 項目 | 値 |\n|---|---|\n| 回 | 2 回目以降 |\n| 前の回の md | docs/テストケース-単体.md |\n| 調べた候補 | 前の回の選択を引き継いだ |\n| 消えた指摘 | 指摘-3 |\n| 増えた指摘 | なし |\n| 残った指摘 | 指摘-1、指摘-2 |\n| 仮に決めた点の件数 | 2 件 → 1 件 |\n| この工程に影響のある指摘 | 指摘-1〜指摘-2 |\n';
const COV = '## 網羅\n\n| 確かめるべきもの | 種類 | テストケース | 網羅 | 確かめていない理由 |\n|---|---|---|---|---|\n| 17(下限の外) | 境界の値 | TC-001 | ○ | |\n| 上限と下限(機能性 × データ) | テスト観点 | TC-001 | ○ | |\n| 年齢欄の状態(機能性 × 状態) | テスト観点 | なし | × | 決まりがない(指摘-2) |\n';
const TRACE = '## 仕様のトレーサビリティ\n\n| 行 | 原文 | 扱い | 決まり | 挙げた人 | テストケース | 期待結果の導き方か理由 |\n|---|---|---|---|---|---|---|\n| docs/a.md:1 | # 仕様 | 見出し | | | | |\n| docs/a.md:2 | 年齢は 18 以上 | 決まりを挙げた | 決-1 年齢は 18 以上 | 2 人 | TC-001 | 17 はエラー |\n| docs/a.md:2 | 年齢は 18 以上 | 決まりを挙げた | 決-2 年齢は整数 | 1 人 | なし | 省いた |\n';
const TECH = '## テスト技法の選定\n\n| テスト条件 | 境界値分析 | 同値分割法 | デシジョンテーブルテスト | 状態遷移テスト | 直交表 |\n|---|---|---|---|---|---|\n| 上限と下限 | 使った: 端がある | 見送った: 境界で足りる | 見送った: 独立 | 使えなかった: 状態が読めない(指摘-2) | 見送った: 1 つ |\n| 受け渡し | 掛けない: そのまま | 掛けない: そのまま | 掛けない: そのまま | 掛けない: そのまま | 掛けない: そのまま |\n';
const TMP = '## 仮に決めた点\n\n| 番号 | テストベースのどこが読めなかったか | 仮に決めた中身 | 確かめる相手 | 指摘の番号 |\n|---|---|---|---|---|\n| 仮-1 | 画面のパスがない | 名前で指す | 画面定義書の作成者 | 指摘-1 |\n';
const md = (parts = {}) => {
  const p = Object.assign({ head: HEAD14, sep: SEP14, row: ROW14, state: STATE, cov: COV, trace: TRACE, tech: TECH, tmp: TMP }, parts);
  return `# 単体のテストケース\n\n- テストベース: docs/a.md\n- 確かめる範囲: 年齢欄を確かめる。\n- テスト環境:\n\n${p.head}\n${p.sep}\n${p.row}\n\n${p.state}\n${p.cov}\n${p.trace}\n${p.tech}\n${p.tmp}`;
};
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
const write = (name, text) => { const p = path.join(dir, name); fs.writeFileSync(p, text); return p; };
let n = 0;
function test(name, fn) { fn(); n++; console.log('成功: ' + name); }

const out = path.join(dir, 'out.html');
test('14 列と新しい節を持つ md から HTML を書き、終了コード 0 を返す', () => {
  const r = run(out, write('ok.md', md()));
  assert.strictEqual(r.status, 0, r.stderr);
  const h = fs.readFileSync(out, 'utf8');
  assert.ok(h.includes('年齢 17 は | エラー'), 'セルの中の \\| を縦棒に戻す');
  assert.ok(h.includes('id="v-spec"') && h.includes('id="v-coverage"'), '仕様書と網羅表の 2 つの画面を持つ');
});

test('仕様書の画面は、今回の状態に前の回との差と 2 つの終わりの条件を出す', () => {
  const h = fs.readFileSync(out, 'utf8');
  assert.ok(h.includes('件 消えた(指摘-3)'));
  assert.ok(/終わりの条件 1[\s\S]*?<div class="num">2 <small>件<\/small>/.test(h), '影響のある指摘を、範囲を広げて 2 件と数える');
  assert.ok(/<div class="num">1 <small>件がテストを行う人以外<\/small>/.test(h));
  assert.ok(h.includes('確定してよいかを判定しない'));
  assert.ok(h.includes('前の回の md は docs/テストケース-単体.md。調べた候補は、前の回の選択を引き継いだ。'));
  assert.ok(h.includes('年齢欄を確かめる。'), '副題に確かめる範囲を出す');
});

test('テストケースのカードは、手順と期待結果を番号で対にし、仮に決めた点と画面の外に印を付ける', () => {
  const h = fs.readFileSync(out, 'utf8');
  assert.ok(h.includes('<article id="tc-001"'));
  assert.ok(h.includes('この手順では見ない'), '手順 1 には期待結果がない');
  assert.ok(h.includes('<span class="tmp">仮-1</span> 画面のパスがない。名前で指す。'));
  assert.ok(h.includes('<span class="off">画面の外</span>'));
  assert.ok(h.includes('href="テストベースへの指摘.html#指摘-1"'));
});

test('網羅表の画面は、トレーサビリティ、32 マスの観点表、5 つの技法を出す', () => {
  const h = fs.readFileSync(out, 'utf8');
  assert.ok(h.includes('rowspan="2" title="docs/a.md:2"'), '同じ行の 2 つの決まりを 1 つの行にまとめる');
  assert.ok(h.includes('この工程で見るのは 2 マス(機能性の行)。確かめた 1、仕様に決まりがない 1(指摘-2)。見ない 30'));
  assert.ok(h.includes('この工程では見ない(結合と総合で見る)'), '灰色の行に、見る工程を書く');
  assert.ok(h.includes('見送った 3 技法と、使えなかった 1 技法は、理由つき'));
  assert.ok(h.includes('決まりを挙げた行 1、決まりを含まない行 1'));
  assert.ok(h.includes('どの工程でも見ない(保守性は'), '保守性の行');
  assert.ok(h.includes('<b>使えなかった</b>'));
  assert.ok(h.includes('<b>技法を掛けない</b>'));
  assert.ok(h.includes('1 <span>/ 5 技法を使った</span>'));
});

test('「TC-001〜TC-003」は、範囲のすべての ID をカードへのリンクにする', () => {
  const p = path.join(dir, 'range.html');
  const r = run(p, write('range.md', md({ cov: COV.replace('| 17(下限の外) | 境界の値 | TC-001 |', '| 17(下限の外) | 境界の値 | TC-001〜TC-003 |') })));
  assert.strictEqual(r.status, 0, r.stderr);
  const h = fs.readFileSync(p, 'utf8');
  for (const id of ['tc-001', 'tc-002', 'tc-003']) assert.ok(h.includes('href="#' + id + '"'), id);
});

// 見本の md は designing-black-box-test-cases にだけある。ほかのスキルに写したスクリプトでは、このテストを数えない。
if (fs.existsSync(EXAMPLE)) test('3 つの見本の md は、どれも HTML にできる', () => {
  const text = fs.readFileSync(EXAMPLE, 'utf8');
  const blocks = text.split('````markdown\n').slice(1).map(b => b.split('\n````')[0]);
  assert.strictEqual(blocks.length, 3);
  blocks.forEach((b, i) => {
    const r = run(path.join(dir, 'ex' + i + '.html'), write('ex' + i + '.md', b + '\n'));
    assert.strictEqual(r.status, 0, r.stderr);
  });
});

test('新しい節を持たない古い形の md も、HTML にでき、節がないことを書く', () => {
  const p = path.join(dir, 'old.html');
  const r = run(p, write('oldform.md', md({ state: '', trace: '', tech: '' })));
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.readFileSync(p, 'utf8').includes('古い形の md'));
});

test('前の 15 列の md は、終了コード 1 と「失敗:」を返す', () => {
  const head15 = '| ID | 機能 | 観点 | テスト条件(テスト対象 × テスト観点) | 前提 | 入力 | 手順 | 期待結果 | 使った技法 | 優先度 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |';
  const r = run(path.join(dir, 'x.html'), write('old15.md', md({ head: head15, sep: '|' + '---|'.repeat(15), row: '| TC-001 | a | b | c | d | e | f | g | h | 高 | | | | | |' })));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stderr.startsWith('失敗:'));
});

test('節「網羅」がない md と、節の表の見出しが違う md は、終了コード 1 と「失敗:」を返す', () => {
  const r1 = run(path.join(dir, 'nc.html'), write('nocov.md', md({ cov: '' })));
  assert.strictEqual(r1.status, 1); assert.ok(r1.stderr.startsWith('失敗:'));
  const r2 = run(path.join(dir, 'bt.html'), write('badtech.md', md({ tech: TECH.replace('| 直交表 |', '| 直交 |') })));
  assert.strictEqual(r2.status, 1); assert.ok(r2.stderr.startsWith('失敗:'), r2.stderr);
});

test('ない md は終了コード 1、引数の数が違うと終了コード 2 を返す', () => {
  assert.strictEqual(run(path.join(dir, 'y.html'), path.join(dir, 'none.md')).status, 1);
  assert.strictEqual(run(path.join(dir, 'z.html')).status, 2);
  assert.strictEqual(run(path.join(dir, 'z.html'), path.join(dir, 'ok.md'), path.join(dir, 'ok.md')).status, 2);
});

test('セルの中の < は、エスケープして書く', () => {
  const p = path.join(dir, 'lt.html');
  const r = run(p, write('lt.md', md({ row: ROW14.replace('2. 出る。', '2. </script>が出る。') })));
  assert.strictEqual(r.status, 0, r.stderr);
  const h = fs.readFileSync(p, 'utf8');
  assert.ok(h.includes('&lt;/script&gt;が出る'));
});

console.log(n + ' 件が成功');
