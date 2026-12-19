#!/usr/bin/env node
// render-html.js と check-html.js のテスト。流し方: node scripts/tests/render-html.test.js
// 入力の md は、worst-case-fixtures.js が一時フォルダに作るものだけを使い、終わるときに一時フォルダを消す。
// 終了コード: 0 はすべて成功、1 は失敗がある(標準出力に「失敗:」で始まる行)。
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const fixtures = require('./worst-case-fixtures');

const RENDER = path.join(__dirname, '..', 'render-html.js');
const CHECK = path.join(__dirname, '..', 'check-html.js');
const TOOLS = path.join(fs.realpathSync(path.join(__dirname, '..', '..')), '.tools');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'render-html-test-'));
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
const run = (script, ...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
// グローバル(npm root -g)の先を、ない一時フォルダに向けて動かす。ツールのフォルダにもグローバルにも Playwright がない環境を作るため。
const runNoGlobal = (script, ...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: Object.assign({}, process.env, { npm_config_prefix: path.join(root, 'no-global') }) });
const htmlOf = mdPath => fs.readFileSync(mdPath.replace(/\.md$/, '.html'), 'utf8');
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('成功: ' + name); } catch (e) { failed++; console.log('失敗: ' + name + '(' + String(e.message).split('\n')[0] + ')'); }
}
// 既にある md の中身を変えて、名前を付けた別の md に書く
function variant(name, file, from, to) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, file);
  fs.writeFileSync(p, fs.readFileSync(sets.one.md, 'utf8').replace(from, to));
  return p;
}

const sets = fixtures.write(root);
for (const [name, set] of Object.entries(sets)) {
  test('入力「' + name + '」から、md と同じ名前の HTML を 1 つだけ書き、check-html.js で崩れがない(件数、リンクの先、幅 375px と 1280px)', () => {
    const r = run(RENDER, set.md);
    assert.strictEqual(r.status, 0, r.stderr);
    assert.ok(r.stdout.startsWith('書いた: '), r.stdout);
    assert.deepStrictEqual(fs.readdirSync(set.dir).filter(x => x.endsWith('.html')), [set.file.replace(/\.md$/, '.html')]);
    const c = run(CHECK, set.md, TOOLS);
    if (c.status === 3) { console.log('  (ツールのフォルダにもグローバルにも Playwright がないので、幅の確かめを飛ばした)'); return; }
    assert.strictEqual(c.status, 0, c.stdout + c.stderr);
    assert.ok(c.stdout.startsWith('問題なし:'), c.stdout);
  });
}

test('テストケースが 0 行の md から、カードのない HTML を書く', () => {
  const h = htmlOf(sets.empty.md);
  assert.ok(h.includes('テストケースはありません'));
  assert.ok(!h.includes('<article '));
});

test('HTML は、経験ベースのテスト仕様書と網羅表の 2 つの画面だけを持つ', () => {
  const h = htmlOf(sets.one.md);
  assert.deepStrictEqual([...h.matchAll(/<div class="view" id="([^"]+)"/g)].map(m => m[1]), ['spec-結合', 'coverage-結合']);
  assert.ok(!h.includes('テストベースへの指摘'));
});

test('明るい表示と暗い表示の切り替えの JS(assets/skill-output-theme.js)が、</style> のあとの head の中に入る', () => {
  const h = htmlOf(sets.one.md);
  const js = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'skill-output-theme.js'), 'utf8');
  assert.ok(h.includes('</style>\n<script>\n' + js + '\n</script></head>'));
});

test('セルの中の < と & はエスケープする', () => {
  const h = htmlOf(sets['worst-50-bases'].md);
  assert.ok(h.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!h.includes('<script>alert(1)'));
});

test('名前が経験ベースの形でない md は、終了コード 1 と「失敗:」を返す', () => {
  const r = run(RENDER, variant('name', 'テストケース-結合.md', '', ''));
  assert.strictEqual(r.status, 1); assert.ok(r.stderr.startsWith('失敗:'), r.stderr);
});

test('テストケースの表が 15 列でも古い 14 列でもない md は、終了コード 1 と「失敗:」を返す', () => {
  const r = run(RENDER, variant('cols', 'テストケース-結合-経験ベース.md', '| 証跡と不具合の番号 |', '|'));
  assert.strictEqual(r.status, 1); assert.ok(r.stderr.startsWith('失敗:'), r.stderr);
});

test('節「経験ベースの技法の選定」の表の見出しが違う md は、終了コード 1 と「失敗:」を返す', () => {
  const r = run(RENDER, variant('techs', 'テストケース-結合-経験ベース.md', '| テスト条件 | エラー推測 |', '| テスト条件 | 境界値分析 |'));
  assert.strictEqual(r.status, 1); assert.ok(r.stderr.includes('経験ベースの技法の選定'), r.stderr);
});

test('呼び出しの誤りは、終了コード 2 を返す', () => {
  assert.strictEqual(run(RENDER).status, 2);
  assert.strictEqual(run(RENDER, sets.one.md, sets.one.md).status, 2);
  assert.strictEqual(run(CHECK, sets.one.md).status, 2);
});

test('check-html.js は、件数の食い違いと、ないリンクの先を、Playwright を読まずに見つける', () => {
  const p = sets.one.md.replace(/\.md$/, '.html');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('</body>', '<a href="#結合-tc-999">x</a></body>').replace('"cases":1,', '"cases":2,'));
  const c = run(CHECK, sets.one.md, path.join(root, 'no-tools'));
  assert.strictEqual(c.status, 1, c.stdout + c.stderr);
  assert.ok(c.stdout.includes('リンク: #結合-tc-999 の先がない'), c.stdout);
  assert.ok(c.stdout.includes('件数: テストケースは md 1 件、HTML 2 件'), c.stdout);
});

test('check-html.js は、ツールのフォルダにもグローバルにも Playwright がないとき、終了コード 3 を返す', () => {
  assert.strictEqual(run(RENDER, sets.empty.md).status, 0);
  assert.strictEqual(runNoGlobal(CHECK, sets.empty.md, path.join(root, 'no-tools')).status, 3);
});

test('check-html.js は、ツールのフォルダに Playwright がないとき、グローバルの Playwright で幅を確かめる', () => {
  assert.strictEqual(run(RENDER, sets.empty.md).status, 0);
  const c = run(CHECK, sets.empty.md, path.join(root, 'no-tools'));
  if (c.status === 3) { console.log('  (グローバルに Playwright がないので、幅の確かめを飛ばした)'); return; }
  assert.strictEqual(c.status, 0, c.stdout + c.stderr);
  assert.ok(c.stdout.startsWith('問題なし:'), c.stdout);
});

test('15 列の md のカードは列「つながる前の行」を出し、列「つながる前の行」のない古い 14 列の md もカードにする', () => {
  assert.ok(htmlOf(sets['worst-50-bases'].md).includes('<dt>つながる前の行</dt><dd><a class="mono" href="#単体-tc-001">TC-001</a></dd>'), 'つながる前の行の欄に、TC-001 のカードへのリンクがない');
  const old = variant('old14', 'テストケース-結合-経験ベース.md', /^\|( ID | TC-|---).*$/gm, l => { const c = l.split('|'); c.splice(7, 1); return c.join('|').replace('保留', '未実施'); });
  const r = run(RENDER, old);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(htmlOf(old).includes('<dt>2. 前提条件</dt>') && !htmlOf(old).includes('<dt>つながる前の行</dt>'), '古い 14 列の md のカードが、前提条件の欄を持たないか、つながる前の行の欄を持つ');
});

console.log(passed + ' 件が成功、' + failed + ' 件が失敗');
process.exitCode = failed ? 1 : 0;
