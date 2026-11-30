// render-html.js と check-html.js のテスト。流し方: node scripts/tests/render-html.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const fixtures = require('./worst-case-fixtures');

const RENDER = path.join(__dirname, '..', 'render-html.js');
const CHECK = path.join(__dirname, '..', 'check-html.js');
const EXAMPLE = path.join(__dirname, '..', '..', 'references', 'テストケースの例.md');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'render-html-test-'));
const run = (script, ...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const html = dir => fs.readFileSync(path.join(dir, 'テスト仕様書.html'), 'utf8');
const dataOf = dir => JSON.parse(html(dir).match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
let n = 0;
function test(name, fn) { fn(); n++; console.log('成功: ' + name); }

// 見本の md(3 つの工程)を、出力先のフォルダに置く
const ex = path.join(root, 'ex');
fs.mkdirSync(ex);
if (fs.existsSync(EXAMPLE)) {
  const blocks = fs.readFileSync(EXAMPLE, 'utf8').split('````markdown\n').slice(1).map(b => b.split('\n````')[0]);
  ['単体', '結合', '総合'].forEach((s, i) => fs.writeFileSync(path.join(ex, 'テストケース-' + s + '.md'), blocks[i] + '\n'));
} else {
  fixtures.write(root);
  fs.cpSync(path.join(root, 'one'), ex, { recursive: true });
}
const f = (key, extra = {}) => Object.assign({ key, same: '', kind: '欠落', place: 'docs/a.md の節 1(3 行)', problem: '画面のパスがない', fix: '画面のパスを書き足す', ask: '画面定義書の作成者', impact: '仮-1(TC-001 の前提)', file: 'docs/a.md', line: 3 }, extra);
const input = (name, stage, list) => { const p = path.join(root, name); fs.writeFileSync(p, JSON.stringify({ stage, base: ['docs/a.md', 'docs/b.md'], findings: list })); return p; };

test('フォルダの md から 1 つの HTML「テスト仕様書.html」を書き、ほかの HTML を書かない', () => {
  const r = run(RENDER, ex);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(fs.readdirSync(ex).filter(x => x.endsWith('.html')), ['テスト仕様書.html']);
});

test('画面の切り替えは、テスト仕様書、網羅表、テストベースへの指摘の順', () => {
  const h = html(ex);
  const nav = h.match(/<nav aria-label="画面">([\s\S]*?)<\/nav>/)[1];
  assert.ok(nav.indexOf('テスト仕様書') < nav.indexOf('網羅表') && nav.indexOf('網羅表') < nav.indexOf('テストベースへの指摘'));
});

if (fs.existsSync(EXAMPLE)) test('見本の md から、今回の状態、カード、網羅表の 3 つのカード、ファイルごとのトレーサビリティを出す', () => {
  const h = html(ex);
  for (const s of ['前の回の md はない。調べた候補は、ユーザーが選んだ。', '<article id="単体-tc-001"', 'この手順では見ない', '<span class="off">画面の外</span>',
    'この工程で見るのは 4 マス(機能性の行)。確かめた 2、仕様に決まりがない 2(指摘-5、指摘-6)', 'この工程では見ない(結合と総合で見る)', '<tr class="file"><th colspan="7">docs/会員登録の仕様.md</th></tr>',
    'id="spec-結合"', 'id="coverage-総合"', 'id="findings"']) assert.ok(h.includes(s), s);
});

test('テストベースのパスは、数と、開く一覧の 1 か所にだけ出す', () => {
  const h = html(ex);
  assert.ok(/<details class="bases box" id="bases"><summary><b>テストベース \d+ ファイル<\/b>/.test(h));
});

test('指摘のデータを入れ替え、番号の対応と前の回との差を返す。表は番号の順に並ぶ', () => {
  const r1 = run(RENDER, ex, '--findings', input('u.json', '単体', [f('新-1', { file: 'docs/b.md', line: 1 }), f('新-2', { line: 9 }), f('新-3', { line: 1 })]));
  assert.strictEqual(r1.status, 0, r1.stderr);
  const o = JSON.parse(r1.stdout);
  assert.deepStrictEqual(o.numbers, { '新-1': '指摘-1', '新-2': '指摘-2', '新-3': '指摘-3' });
  assert.deepStrictEqual(o.diff, { removed: [], added: ['指摘-1', '指摘-2', '指摘-3'], kept: [] });
  const order = (html(ex).match(/<tr id="指摘-(\d+)">/g) || []).map(x => +x.match(/\d+/)[0]);
  assert.deepStrictEqual(order, [1, 2, 3]);
});

test('別の工程の同じ指摘は同じ番号、同じ工程を流し直すと見つからなかった指摘は消え、番号は使い回さない', () => {
  const r = run(RENDER, ex, '--findings', input('i.json', '結合', [f('新-1', { same: '指摘-1' })]));
  assert.strictEqual(r.status, 0, r.stderr);
  const r2 = run(RENDER, ex, '--findings', input('u2.json', '単体', [f('新-1', { same: '指摘-1' }), f('新-2', { problem: '別の欠け' })]));
  const o = JSON.parse(r2.stdout);
  assert.deepStrictEqual(o.diff, { removed: ['指摘-2', '指摘-3'], added: ['指摘-4'], kept: ['指摘-1'] });
  assert.deepStrictEqual(dataOf(ex).findings.map(x => x.no), ['指摘-1', '指摘-4']);
});

test('--list は、既にある指摘の番号と工程を返す。HTML がないフォルダは空の配列を返す', () => {
  const r = run(RENDER, '--list', ex);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(r.stdout).map(x => x.no), ['指摘-1', '指摘-4']);
  const empty = path.join(root, 'none'); fs.mkdirSync(empty);
  assert.deepStrictEqual(JSON.parse(run(RENDER, '--list', empty).stdout), []);
});

test('材料の JSON の形が違うと、終了コード 1 と「失敗:」を返す', () => {
  for (const [name, list] of [['k', [f('新-1', { kind: '誤り' })]], ['s', [f('新-1', { same: '指摘-99' })]], ['l', [f('新-1', { line: 0 })]], ['fl', [f('新-1', { file: 'docs/x.md' })]]]) {
    const r = run(RENDER, ex, '--findings', input(name + '.json', '総合', list));
    assert.strictEqual(r.status, 1, name); assert.ok(r.stderr.startsWith('失敗:'), name);
  }
});

test('前の 15 列の md は、終了コード 1 と「失敗:」を返す', () => {
  const d = path.join(root, 'old15'); fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'テストケース-単体.md'), '# 単体のテストケース\n\n| ID | 機能 | 観点 | テスト条件(テスト対象 × テスト観点) | 前提 | 入力 | 手順 | 期待結果 | 使った技法 | 優先度 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|' + '---|'.repeat(15) + '\n');
  const r = run(RENDER, d);
  assert.strictEqual(r.status, 1); assert.ok(r.stderr.startsWith('失敗:'));
});

test('呼び出しの誤りは終了コード 2、フォルダでないと終了コード 1', () => {
  assert.strictEqual(run(RENDER).status, 2);
  assert.strictEqual(run(RENDER, ex, '--findings').status, 2);
  assert.strictEqual(run(RENDER, path.join(root, 'nothing')).status, 1);
});

test('セルの中の < はエスケープし、データの中の < は \\u003c にする', () => {
  run(RENDER, ex, '--findings', input('lt.json', '総合', [f('新-1', { problem: '</script>が出る' })]));
  const h = html(ex);
  assert.ok(h.includes('&lt;/script&gt;が出る'));
  assert.ok(h.includes('\\u003c/script>が出る'));
});

// 最悪の値の入力(break-ui の CATALOG.md から選んだ値)ごとに、HTML を作って check-html.js で確かめる
const sets = fixtures.write(path.join(root, 'wc'));
for (const [name, set] of Object.entries(sets)) {
  test('最悪の値の入力「' + name + '」で、HTML が崩れない(リンクの先、件数、幅 375px と 1280px)', () => {
    for (const j of set.jsons) { const r = run(RENDER, set.dir, '--findings', j); assert.strictEqual(r.status, 0, r.stderr); }
    const c = run(CHECK, set.dir);
    if (c.status === 3) { console.log('  (Playwright がないので、幅の確かめを飛ばした)'); return; }
    assert.strictEqual(c.status, 0, c.stdout + c.stderr);
  });
}

test('check-html.js は、件数の食い違いと、ないリンクの先を見つける', () => {
  const d = sets.one.dir;
  const p = path.join(d, 'テスト仕様書.html');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('</body>', '<a href="#単体-tc-999">x</a></body>').replace(/"cases":1,/, '"cases":2,'));
  const c = run(CHECK, d);
  if (c.status === 3) return;
  assert.strictEqual(c.status, 1);
  assert.ok(c.stdout.includes('リンク: #単体-tc-999 の先がない'), c.stdout);
  assert.ok(c.stdout.includes('件数: 単体 のテストケースは md 1 件、HTML 2 件'), c.stdout);
});

console.log(n + ' 件が成功');
