// render-test-base-findings-html.js のテスト。流し方: node scripts/tests/render-test-base-findings-html.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'render-test-base-findings-html.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'findings-test-'));
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
const f = (key, extra = {}) => Object.assign({ key, same: '', kind: '欠落', place: 'docs/a.md の節 1(3 行)', problem: '画面のパスがない', fix: '画面のパスを書き足す', ask: '画面定義書の作成者', impact: '仮-1(TC-001 の前提)', file: 'docs/a.md', line: 3 }, extra);
const writeInput = (name, stage, findings) => { const p = path.join(dir, name); fs.writeFileSync(p, JSON.stringify({ stage, base: ['docs/a.md'], findings })); return p; };
const dataOf = html => JSON.parse(fs.readFileSync(html, 'utf8').match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
let n = 0;
function test(name, fn) { fn(); n++; console.log('成功: ' + name); }

const html = path.join(dir, 'テストベースへの指摘.html');

test('新しい HTML に指摘を書き、番号の対応を標準出力に返す', () => {
  const r = run(html, writeInput('u.json', '単体', [f('新-1'), f('新-2', { kind: '曖昧', problem: '操作が 2 通りに読める' })]));
  assert.strictEqual(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.deepStrictEqual(o.numbers, { '新-1': '指摘-1', '新-2': '指摘-2' });
  assert.deepStrictEqual(o.count, { 欠落: 1, 矛盾: 0, 曖昧: 1 });
  assert.strictEqual(dataOf(html).findings.length, 2);
});

test('別の工程の同じ指摘は、同じ番号に工程の影響を足す', () => {
  const r = run(html, writeInput('i.json', '結合', [f('新-1', { same: '指摘-1', impact: '仮-1(TC-001〜TC-003)' }), f('新-2', { kind: '矛盾', problem: '節 2 と節 3 で食い違う' })]));
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(r.stdout).numbers, { '新-1': '指摘-1', '新-2': '指摘-3' });
  const d = dataOf(html);
  assert.deepStrictEqual(Object.keys(d.findings[0].impacts), ['単体', '結合']);
});

test('同じ工程を流し直すと、その工程だけの指摘で見つからなかったものは消え、番号は使い回さない', () => {
  const r = run(html, writeInput('u2.json', '単体', [f('新-1', { same: '指摘-1' }), f('新-2', { problem: '別の欠け' })]));
  assert.strictEqual(r.status, 0, r.stderr);
  const d = dataOf(html);
  assert.deepStrictEqual(d.findings.map(x => x.no), ['指摘-1', '指摘-3', '指摘-4']);
  assert.ok(!d.findings.some(x => x.no === '指摘-2'), '単体だけの指摘-2 は消える');
});

test('前の回との差(消えた、増えた、残った指摘)を返す', () => {
  const p = path.join(dir, 'diff.html');
  const r1 = run(p, writeInput('d1.json', '単体', [f('新-1'), f('新-2', { problem: '別の欠け' })]));
  assert.deepStrictEqual(JSON.parse(r1.stdout).diff, { removed: [], added: ['指摘-1', '指摘-2'], kept: [] });
  const r2 = run(p, writeInput('d2.json', '単体', [f('新-1', { same: '指摘-2' }), f('新-2', { problem: '新しい欠け' })]));
  assert.deepStrictEqual(JSON.parse(r2.stdout).diff, { removed: ['指摘-1'], added: ['指摘-3'], kept: ['指摘-2'] });
});

test('--list は、既にある指摘の番号と工程を返す。HTML がないときは空の配列を返す', () => {
  const r = run('--list', html);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(r.stdout).map(x => x.no), ['指摘-1', '指摘-3', '指摘-4']);
  const r2 = run('--list', path.join(dir, 'none.html'));
  assert.strictEqual(r2.status, 0);
  assert.deepStrictEqual(JSON.parse(r2.stdout), []);
});

test('指摘が 0 件でも HTML を書く', () => {
  const p = path.join(dir, 'zero.html');
  const r = run(p, writeInput('z.json', '総合', []));
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.readFileSync(p, 'utf8').includes('指摘はありません'));
});

test('種類が決まった 3 つでないと、終了コード 1 と「失敗:」を返す', () => {
  const r = run(path.join(dir, 'bad.html'), writeInput('b.json', '単体', [f('新-1', { kind: '誤り' })]));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stderr.startsWith('失敗:'));
});

test('same が HTML にない番号を指すと、終了コード 1 を返す', () => {
  assert.strictEqual(run(html, writeInput('s.json', '総合', [f('新-1', { same: '指摘-99' })])).status, 1);
});

test('同じ工程の 2 件が同じ same を指すと、終了コード 1 と「失敗:」を返す', () => {
  const r = run(html, writeInput('d.json', '総合', [f('新-1', { same: '指摘-1' }), f('新-2', { same: '指摘-1', kind: '曖昧' })]));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stderr.startsWith('失敗:'));
});

test('JSON が null か、findings の中に null があると、終了コード 1 と「失敗:」を返す', () => {
  const p1 = path.join(dir, 'null.json'); fs.writeFileSync(p1, 'null');
  const r1 = run(path.join(dir, 'n1.html'), p1);
  assert.strictEqual(r1.status, 1); assert.ok(r1.stderr.startsWith('失敗:'), r1.stderr);
  const r2 = run(path.join(dir, 'n2.html'), writeInput('n.json', '単体', [null]));
  assert.strictEqual(r2.status, 1); assert.ok(r2.stderr.startsWith('失敗:'), r2.stderr);
});

test('データの欄の形が違う HTML は、終了コード 1 と「失敗:」を返す', () => {
  const p = path.join(dir, 'broken.html');
  fs.writeFileSync(p, '<script id="data" type="application/json">{"next":1,"findings":[]}</script>');
  const r = run(p, writeInput('br.json', '単体', []));
  assert.strictEqual(r.status, 1); assert.ok(r.stderr.startsWith('失敗:'), r.stderr);
});

test('表は、テストベースのパスの順、行の順に並び、番号の順ではない', () => {
  const p = path.join(dir, 'order.html');
  const inp = path.join(dir, 'order.json');
  fs.writeFileSync(inp, JSON.stringify({ stage: '単体', base: ['docs/a.md', 'docs/b.md'], findings: [
    f('新-1', { file: 'docs/b.md', line: 2 }), f('新-2', { file: 'docs/a.md', line: 9 }), f('新-3', { file: 'docs/a.md', line: 4 })] }));
  assert.strictEqual(run(p, inp).status, 0);
  assert.deepStrictEqual(dataOf(p).findings.map(x => x.no), ['指摘-3', '指摘-2', '指摘-1']);
});

test('file が base にないか、line が 1 以上の整数でないと、終了コード 1 と「失敗:」を返す', () => {
  const r1 = run(path.join(dir, 'f1.html'), writeInput('f1.json', '単体', [f('新-1', { file: 'docs/x.md' })]));
  assert.strictEqual(r1.status, 1); assert.ok(r1.stderr.startsWith('失敗:'), r1.stderr);
  const r2 = run(path.join(dir, 'f2.html'), writeInput('f2.json', '単体', [f('新-1', { line: 0 })]));
  assert.strictEqual(r2.status, 1); assert.ok(r2.stderr.startsWith('失敗:'), r2.stderr);
});

test('HTML は、選択欄を持たず、工程ごとの欄、確かめる相手ごとの件数、レポートの単位とテストベースの説明を持つ', () => {
  const p = path.join(dir, 'ui.html');
  assert.strictEqual(run(p, writeInput('ui.json', '単体', [f('新-1')])).status, 0);
  const h = fs.readFileSync(p, 'utf8');
  for (const id of ['f-text', 'f-kind', 'f-stage', 'f-group', 'f-ask']) assert.ok(!h.includes('id="' + id + '"'), id);
  for (const s of ['id="単体"', 'id="結合"', 'id="総合"', '確かめる相手ごとの件数', '出力先のフォルダ 1 つに 1 つ', 'テストのために集めた情報']) assert.ok(h.includes(s), s);
});

test('影響の TC-番号は、その工程のテストケースの HTML のカードへのリンクになる', () => {
  const p = path.join(dir, 'link.html');
  assert.strictEqual(run(p, writeInput('ln.json', '結合', [f('新-1', { impact: '3 件で書いた(仮-1、TC-001〜TC-003)' })])).status, 0);
  const h = fs.readFileSync(p, 'utf8');
  assert.ok(h.includes('href="テストケース-結合.html#tc-001"'));
  assert.ok(h.includes('href="テストケース-結合.html#tc-003"'));
});

test('このスクリプトで書いていない HTML は、終了コード 1 を返す', () => {
  const p = path.join(dir, 'other.html');
  fs.writeFileSync(p, '<html></html>');
  assert.strictEqual(run(p, writeInput('o.json', '単体', [])).status, 1);
});

test('引数が足りないと、終了コード 2 を返す', () => {
  assert.strictEqual(run(html).status, 2);
});

test('データの中の < は \\u003c になる', () => {
  const p = path.join(dir, 'lt.html');
  assert.strictEqual(run(p, writeInput('l.json', '単体', [f('新-1', { problem: '</script>が出る' })])).status, 0);
  assert.ok(fs.readFileSync(p, 'utf8').includes('\\u003c/script>が出る'));
});

console.log(n + ' 件が成功');
