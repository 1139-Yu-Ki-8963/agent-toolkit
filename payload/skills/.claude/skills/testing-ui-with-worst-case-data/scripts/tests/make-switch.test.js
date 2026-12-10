#!/usr/bin/env node
// 目的: make-switch.js のテスト。書き方の決め方(--window、--module、--json、プロジェクトがない)、変数の名前、enabled の式の表、入口の HTML への 3 行の足し込み、import の 4 行、fetch の式、右辺の式の書き換え、中止(const か let、2 か所以上、決められない import)、元との比べ(変わった行が決まった行だけか)、わざと外した記入(形が違う、引用がその行にない、2 回直しても外れる)で止まること、同じ入力で同じ出力を確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node make-switch.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const ms = require('../make-switch.js');
const { make } = require('../make-values.js');

const SAMPLE = path.join(__dirname, '.fixtures', 'switch-sample');
const SCRIPT = path.join(__dirname, '..', 'make-switch.js');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'make-switch-test-'));
let failed = 0, pending = Promise.resolve();
function t(name, fn) {
  pending = pending.then(async () => {
    try { await fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); }
  });
}
let seq = 0;

// 見本を作業フォルダに写し、一時フォルダに target.json、confirmed-input.json、values.json を書く。
function setup(sample, target, items, normal) {
  const base = path.join(root, 'c' + (seq++));
  const work = path.join(base, 'work'), tmp = path.join(base, 'tmp');
  fs.cpSync(path.join(SAMPLE, sample), path.join(work, sample), { recursive: true });
  fs.mkdirSync(tmp, { recursive: true });
  const abs = p => (p ? path.join(sample, p) : null);
  fs.writeFileSync(path.join(tmp, 'target.json'), JSON.stringify({ route: 'ブラウザ側', dataFile: abs(target.dataFile), project: target.hasProject ? 'プロジェクトがある' : 'プロジェクトがない', projectDir: target.hasProject ? sample : null, componentName: target.componentName, entryFiles: (target.entries || []).map(abs) }));
  fs.writeFileSync(path.join(tmp, 'confirmed-input.json'), JSON.stringify({ '対象のパス': abs(target.targetPath), '書く先のパス': abs(target.dest) }));
  fs.writeFileSync(path.join(tmp, 'values.json'), JSON.stringify(make({ items, normal })));
  return { work, tmp, abs, file: p => path.join(work, sample, p), read: p => fs.readFileSync(path.join(work, sample, p), 'utf8') };
}
const it = (name, type, label) => ({ name, type, required: false, stops: false, label });
const lineOf = (text, needle) => text.split('\n').findIndex(l => l.includes(needle)) + 1;
function writeSwitch(c, edits) { fs.writeFileSync(path.join(c.tmp, 'switch.json'), JSON.stringify({ edits })); }
const runSwitch = c => ms.run({ tmp: c.tmp, cwd: c.work });
const wr = (c, n) => fs.readFileSync(path.join(c.tmp, 'write', n), 'utf8');
const MEM = [it('name', '氏名', '名前'), it('role', '文字', '役職')];
const MEM_N = { name: '架空 太郎', role: '見本の役職' };

// ---- enabled の式の表 ----
const HOST = 'location.hostname === "localhost" || location.hostname === "127.0.0.1"';
t('enabled の式: プロジェクトがない、package.json がない、scripts に dev も start もないときは true', () => {
  assert.strictEqual(ms.enabledExpr(false, null, 'plain'), 'true');
  assert.strictEqual(ms.enabledExpr(true, null, 'bundler'), 'true');
  assert.strictEqual(ms.enabledExpr(true, { scripts: { build: 'x' } }, 'plain'), 'true');
});
t('enabled の式: 素の script は、dev か start があれば、バンドラーの有無によらず localhost の式', () => {
  assert.strictEqual(ms.enabledExpr(true, { scripts: { dev: 'x' }, devDependencies: { vite: '5.0.0' } }, 'plain'), HOST);
  assert.strictEqual(ms.enabledExpr(true, { scripts: { start: 'x' } }, 'plain'), HOST);
});
t('enabled の式: バンドラーに通る箇所は、vite、webpack 系、どれもないで 3 つに分かれ、vite が先に当たる', () => {
  assert.strictEqual(ms.enabledExpr(true, { scripts: { dev: 'x' }, devDependencies: { vite: '5.0.0' }, dependencies: { next: '14.0.0' } }, 'bundler'), 'import.meta.env.DEV');
  for (const k of ['webpack', 'next', 'react-scripts', 'parcel']) assert.strictEqual(ms.enabledExpr(true, { scripts: { start: 'x' }, dependencies: { [k]: '1.0.0' } }, 'bundler'), 'process.env.NODE_ENV !== "production"');
  assert.strictEqual(ms.enabledExpr(true, { scripts: { start: 'x' } }, 'bundler'), HOST);
});

// ---- 変数の名前と書き方 ----
t('変数の名前: window の定義、var、const、let を見分け、ないときはファイルの名前から英数字以外を _ にして、数字で始まれば _ を足す', () => {
  assert.deepStrictEqual(ms.firstDefinition('window.MEMBERS = [];'), { name: 'MEMBERS', kind: 'window' });
  assert.deepStrictEqual(ms.firstDefinition('// 見出し\nvar ROWS = [];'), { name: 'ROWS', kind: 'var' });
  assert.deepStrictEqual(ms.firstDefinition('const A_B = 1;'), { name: 'A_B', kind: 'const' });
  assert.deepStrictEqual(ms.firstDefinition('let x = 1;'), { name: 'x', kind: 'let' });
  assert.strictEqual(ms.firstDefinition('foo();'), null);
  assert.strictEqual(ms.nameFromFile('my-data.v2'), 'my_data_v2');
  assert.strictEqual(ms.nameFromFile('2024data'), '_2024data');
});
t('書き方: .json は --json、.mjs と .ts と .tsx と .jsx は --module、.js は export があれば --module、なければ --window、プロジェクトがなければ --window', () => {
  assert.strictEqual(ms.dataForm(true, 'a/m.json', false), '--json');
  for (const e of ['.mjs', '.ts', '.tsx', '.jsx']) assert.strictEqual(ms.dataForm(true, 'a/m' + e, false), '--module');
  assert.strictEqual(ms.dataForm(true, 'a/m.js', true), '--module');
  assert.strictEqual(ms.dataForm(true, 'a/m.js', false), '--window');
  assert.strictEqual(ms.dataForm(false, '', false), '--window');
});

// ---- --window(プロジェクトがある) ----
t('--window: 入口の <script src> の直後に 3 行を足し、点検用のデータは window.<名前>_WORST_CASE で、ほかの行は元のまま', async () => {
  const c = setup('window', { dataFile: 'data/members.js', hasProject: true, componentName: 'index', targetPath: 'index.html', dest: 'data', entries: ['index.html'] }, MEM, MEM_N);
  const html = c.read('index.html');
  writeSwitch(c, [{ file: c.abs('index.html'), line: lineOf(html, 'data/members.js'), quote: '<script src="data/members.js">' }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  const lines = html.split('\n');
  const k = lineOf(html, 'data/members.js');
  const expected = lines.slice(0, k).concat([
    '  <script src="data/worst-case-switch.js"></script>',
    '  <script src="data/members.worst-case.js"></script>',
    '  <script>window.MEMBERS = worstCasePick(window.MEMBERS, window.MEMBERS_WORST_CASE, ' + HOST + ');</script>',
  ], lines.slice(k)).join('\n');
  assert.strictEqual(wr(c, '2-index.html'), expected);
  assert.ok(wr(c, '1-members.worst-case.js').startsWith('window.MEMBERS_WORST_CASE = {"sample":'));
  const plan = JSON.parse(fs.readFileSync(path.join(c.tmp, 'switch-plan.json'), 'utf8'));
  assert.deepStrictEqual([plan.form, plan.name, plan.enabled], ['window', 'MEMBERS_WORST_CASE', HOST]);
});
t('--window: 書く先が入口と別のフォルダのとき、パスは入口から見た相対パスになる', async () => {
  const c = setup('window', { dataFile: 'data/members.js', hasProject: true, componentName: 'index', targetPath: 'index.html', dest: 'data', entries: [] }, MEM, MEM_N);
  const html = c.read('index.html');
  fs.mkdirSync(path.join(c.work, 'window', 'pages'));
  // 入口と別のフォルダ pages/ の HTML から、データを相対パスで読む場合を作るため。
  fs.writeFileSync(path.join(c.work, 'window', 'pages', 'p.html'), html.replace('data/members.js', '../data/members.js'));
  writeSwitch(c, [{ file: c.abs('pages/p.html'), line: lineOf(html, 'data/members.js'), quote: 'src="../data/members.js"' }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  const out = wr(c, '2-p.html');
  assert.ok(out.includes('<script src="../data/worst-case-switch.js"></script>') && out.includes('<script src="../data/members.worst-case.js"></script>'));
});
t('--window: 元との比べの結果と、compare.json の「点検用のデータ」と「切り替えの組み込み」を書く', async () => {
  const c = setup('window', { dataFile: 'data/members.js', hasProject: true, componentName: 'index', targetPath: 'index.html', dest: 'data', entries: [] }, MEM, MEM_N);
  const html = c.read('index.html');
  writeSwitch(c, [{ file: c.abs('index.html'), line: lineOf(html, 'data/members.js'), quote: 'data/members.js' }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  const cmp = JSON.parse(fs.readFileSync(path.join(c.tmp, 'compare.json'), 'utf8'));
  assert.deepStrictEqual(cmp['点検用のデータ'].map(x => [x.path, x.result]), [[path.join('window', 'data', 'members.worst-case.js'), 'なし']]);
  assert.deepStrictEqual(cmp['切り替えの組み込み'].map(x => [x.path, x.result]), [[path.join('window', 'data', 'worst-case-switch.js'), 'なし'], [path.join('window', 'index.html'), '違う']]);
  assert.ok(cmp['切り替えの組み込み'][1].change.includes('3 行'));
  // 書く先に同じ中身が既にあるときは「同じ」
  fs.mkdirSync(path.join(c.work, 'window', 'data'), { recursive: true });
  fs.copyFileSync(path.join(c.tmp, 'write', '1-members.worst-case.js'), path.join(c.work, 'window', 'data', 'members.worst-case.js'));
  fs.rmSync(path.join(c.tmp, 'attempts'), { recursive: true, force: true });
  assert.strictEqual((await runSwitch(c)).code, 0);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(c.tmp, 'compare.json'), 'utf8'))['点検用のデータ'][0].result, '同じ');
});

// ---- --module ----
t('--module: import の文 1 つを 4 行に替え、点検用のデータは export const <名前>_WORST_CASE で、enabled は vite の式', async () => {
  const c = setup('module', { dataFile: 'src/items.js', hasProject: true, componentName: 'main', targetPath: 'src/main.js', dest: 'src' }, [it('title', '文字', '題'), it('note', '文字', '説明')], { title: '架空の題', note: '見本の説明' });
  const js = c.read('src/main.js');
  writeSwitch(c, [{ file: c.abs('src/main.js'), line: lineOf(js, "ITEMS }"), quote: "import { ITEMS } from './items.js';" }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  assert.strictEqual(wr(c, '2-main.js'), [
    "import { render } from './render.js';",
    'import "./worst-case-switch.js";',
    "import { ITEMS as ITEMS_NORMAL } from './items.js';",
    'import { ITEMS_WORST_CASE } from "./items.worst-case.js";',
    'const ITEMS = worstCasePick(ITEMS_NORMAL, ITEMS_WORST_CASE, import.meta.env.DEV);',
    '',
    'render(ITEMS);',
    '',
  // 期待の全文の引用符を、書き換えたファイルの引用符の形に合わせるため。
  ].join('\n').replace('import "./worst-case-switch.js";', "import './worst-case-switch.js';").replace('"./items.worst-case.js"', "'./items.worst-case.js'"));
  assert.ok(wr(c, '1-items.worst-case.js').startsWith('export const ITEMS_WORST_CASE = {'));
});

// ---- --json ----
t('--json の import: 既定の import を 4 行に替え、点検用のデータは .json の既定の import で読む', async () => {
  const c = setup('json-import', { dataFile: 'src/cards.json', hasProject: true, componentName: 'main', targetPath: 'src/main.js', dest: 'src' }, [it('title', '文字', '題')], { title: '架空' });
  const js = c.read('src/main.js');
  writeSwitch(c, [{ file: c.abs('src/main.js'), line: 1, quote: "import cards from './cards.json';" }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  assert.strictEqual(wr(c, '2-main.js'), [
    "import './worst-case-switch.js';",
    "import cards_NORMAL from './cards.json';",
    "import cards_WORST_CASE from './cards.worst-case.json';",
    'const cards = worstCasePick(cards_NORMAL, cards_WORST_CASE, import.meta.env.DEV);',
    '',
    'document.body.textContent = cards.length;',
    '',
  // 期待の全文の引用符を、書き換えたファイルの引用符の形に合わせるため(この行では同じ文字への置き換え)。
  ].join('\n').replace('"./worst-case-switch.js"', '"./worst-case-switch.js"'));
  assert.strictEqual(js.split('\n').length, 4);
  assert.ok(wr(c, '1-cards.worst-case.json').startsWith('{"sample":'));
});
t('--json の fetch(素の script): fetch の式 1 つを書き換え、それを読み込む入口の <script src> の直前に script を 1 行足し、enabled は localhost の式', async () => {
  const c = setup('json-fetch', { dataFile: 'data/members.json', hasProject: true, componentName: 'app', targetPath: 'app.js', dest: 'data', entries: ['index.html'] }, [it('name', '氏名', '名前')], { name: '架空 太郎' });
  writeSwitch(c, [{ file: c.abs('app.js'), line: 1, quote: "fetch('data/members.json')" }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  const u = "'data/members.json'";
  const E = HOST;
  assert.strictEqual(wr(c, '2-app.js').split('\n')[0], 'fetch(' + u + ').then(function (r) { worstCasePick(r, null, ' + E + '); if (window.worstCaseState === null || window.worstCaseState === "sample" || !(' + E + ')) { return r; } return fetch(worstCaseUrl(' + u + ')).then(function (w) { return w.json(); }).then(function (sets) { return new Response(JSON.stringify(sets[window.worstCaseState])); }); })');
  assert.deepStrictEqual(wr(c, '2-app.js').split('\n').slice(1), c.read('app.js').split('\n').slice(1));
  // 期待の HTML を、元の HTML の入口の script の直前に切り替えの script の 1 行を足した形にするため。
  assert.strictEqual(wr(c, '3-index.html'), c.read('index.html').replace('  <script src="app.js">', '  <script src="data/worst-case-switch.js"></script>\n  <script src="app.js">'));
});
t('--json の fetch(ES モジュール): 先頭に worst-case-switch.js の import を 1 行足し、enabled は next の式', async () => {
  const c = setup('json-fetch-module', { dataFile: 'cards.json', hasProject: true, componentName: 'app', targetPath: 'app.mjs', dest: '.' }, [it('title', '文字', '題')], { title: '架空' });
  writeSwitch(c, [{ file: c.abs('app.mjs'), line: 3, quote: "fetch('./cards.json')" }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  const out = wr(c, '2-app.mjs').split('\n');
  assert.strictEqual(out[0], 'import "./worst-case-switch.js";');
  // 足した import の 1 行と元の 2 行のあとの、4 行目が書き換えた fetch の行のため。
  assert.ok(out[3].startsWith("const res = await fetch('./cards.json').then(") && out[3].includes('process.env.NODE_ENV !== "production"'));
  assert.deepStrictEqual(out.slice(1, 3), c.read('app.mjs').split('\n').slice(0, 2));
  // 書き換えた fetch の行のあとの行が、元のまま残ることを見るため。
  assert.strictEqual(out[4], 'show(await res.json());');
});
t('--json の fetch(HTML の素の <script> の中): 全文を JavaScript として読まず、fetch の式を書き換え、その <script> の直前に script を 1 行足す', async () => {
  const c = setup('html-fetch', { dataFile: 'members.json', hasProject: true, componentName: '会員の一覧', targetPath: '会員の一覧.html', dest: '.' }, [it('name', '氏名', '名前')], { name: '架空 太郎' });
  const html = c.read('会員の一覧.html');
  writeSwitch(c, [{ file: c.abs('会員の一覧.html'), line: lineOf(html, "fetch('members.json')"), quote: "fetch('members.json')" }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  const out = wr(c, '2-会員の一覧.html');
  assert.ok(out.includes("    fetch('members.json').then(function (r) { worstCasePick(r, null, " + HOST + ");"));
  assert.ok(out.includes('  <script src="worst-case-switch.js"></script>\n  <script>\n    fetch('));
  assert.strictEqual(out.split('\n').length, html.split('\n').length + 1);
});
t('--json の fetch(HTML の <script type="module"> の中): <script> の中身の先頭に import を 1 行足し、enabled はバンドラーの式', async () => {
  const c = setup('html-fetch-module', { dataFile: 'members.json', hasProject: true, componentName: '会員の一覧', targetPath: '会員の一覧.html', dest: '.' }, [it('name', '氏名', '名前')], { name: '架空 太郎' });
  const html = c.read('会員の一覧.html');
  writeSwitch(c, [{ file: c.abs('会員の一覧.html'), line: lineOf(html, "fetch('members.json')"), quote: "fetch('members.json')" }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  const out = wr(c, '2-会員の一覧.html');
  assert.ok(out.includes('<script type="module">\n    import "./worst-case-switch.js";\n    const res = await fetch('));
  assert.ok(!out.includes('<script src="worst-case-switch.js">'));
  assert.strictEqual(out.split('\n').length, html.split('\n').length + 1);
});

// ---- プロジェクトがない ----
t('プロジェクトがない(window の定義): 定義の <script> の </script> の直後に 3 行を足し、新しいファイル <部品の名前>.worst-case.html に書き、enabled は true', async () => {
  const c = setup('noproject-var', { dataFile: null, hasProject: false, componentName: 'board', targetPath: 'board.html', dest: '.' }, [it('title', '文字', '題'), it('body', '文字', '本文')], { title: '架空の題', body: '見本の本文' });
  const html = c.read('board.html');
  writeSwitch(c, [{ file: c.abs('board.html'), line: lineOf(html, 'window.POSTS ='), quote: 'window.POSTS = [' }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  const lines = html.split('\n'), k = lineOf(html, '</script>');
  assert.strictEqual(wr(c, '2-board.worst-case.html'), lines.slice(0, k).concat(['  <script src="worst-case-switch.js"></script>', '  <script src="board.worst-case.js"></script>', '  <script>window.POSTS = worstCasePick(window.POSTS, window.POSTS_WORST_CASE, true);</script>'], lines.slice(k)).join('\n'));
  assert.ok(wr(c, '1-board.worst-case.js').startsWith('window.POSTS_WORST_CASE = '));
  const cmp = JSON.parse(fs.readFileSync(path.join(c.tmp, 'compare.json'), 'utf8'));
  assert.strictEqual(cmp['切り替えの組み込み'][1].path, path.join('noproject-var', 'board.worst-case.html'));
});
t('プロジェクトがない(const の定義): 右辺の式 1 つを worstCasePick(...) に替え、その <script> の直前に 2 行を足す', async () => {
  const c = setup('noproject-const', { dataFile: null, hasProject: false, componentName: 'board', targetPath: 'board.html', dest: '.' }, [it('title', '文字', '題'), it('body', '文字', '本文')], { title: '架空の題', body: '見本の本文' });
  const html = c.read('board.html');
  writeSwitch(c, [{ file: c.abs('board.html'), line: lineOf(html, 'const POSTS'), quote: 'const POSTS = [' }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  const out = wr(c, '2-board.worst-case.html');
  assert.ok(out.includes('  <script src="worst-case-switch.js"></script>\n  <script src="board.worst-case.js"></script>\n  <script>\n'));
  assert.ok(out.includes("const POSTS = worstCasePick([\n      { title: '架空の題', body: '見本の本文' },\n    ], window.POSTS_WORST_CASE, true);\n"));
  assert.ok(out.includes("document.getElementById('board').textContent = POSTS.length;"));
});
t('右辺の式の終わり: 深さ 0 の ; までと、; がない行末までを式とし、文字列の中の ; と括弧は数えない', () => {
  const a = "x = [1, ';', (2)];\nz";
  // 「x = 」の 4 文字のあとから、右辺の式が始まるため。
  assert.strictEqual(a.slice(4, ms.rhsEnd(a, 4)), "[1, ';', (2)]");
  const b = 'x = [\n 1,\n 2\n]\nnext()';
  // 「x = 」の 4 文字のあとから、右辺の式が始まるため。
  assert.strictEqual(b.slice(4, ms.rhsEnd(b, 4)), '[\n 1,\n 2\n]');
});

// ---- 中止 ----
function stopped(r) { return r instanceof Error; }
async function runCli(c) { return spawnSync(process.execPath, [SCRIPT, '--tmp', c.tmp, '--cwd', c.work], { encoding: 'utf8' }); }
t('中止: ふだんのデータが const のとき(--window、プロジェクトがある)は、理由の 3 行を出して終了コード 2 で止まり、stop.json を書く', async () => {
  const c = setup('window-const', { dataFile: 'data/items.js', hasProject: true, componentName: 'index', targetPath: 'index.html', dest: 'data' }, [it('name', '文字', '名前')], { name: '架空' });
  writeSwitch(c, [{ file: c.abs('index.html'), line: 5, quote: '<script src="data/items.js">' }]);
  const r = await runCli(c);
  assert.strictEqual(r.status, 2);
  // 中止の 3 行の形を、ファイルの名前と次にすることの中身によらずに確かめるため。
  assert.match(r.stdout, /^理由: .*に、切り替えを置く場所を決められない\(ふだんのデータが `const` で、`window\.ITEMS` に読めない\)。\nユーザーが次にすること: .*\n中止までの成果物: なし\n$/);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(c.tmp, 'stop.json'), 'utf8')).step, '5-5');
});
t('中止: --module でふだんのデータを読み込む文が 2 か所のときは、箇所の数とファイルを出して止まる', async () => {
  const c = setup('module', { dataFile: 'src/items.js', hasProject: true, componentName: 'main', targetPath: 'src/main.js', dest: 'src' }, [it('title', '文字', '題')], { title: '架空' });
  writeSwitch(c, [{ file: c.abs('src/main.js'), line: 2, quote: "import { ITEMS } from './items.js';" }, { file: c.abs('src/render.js'), line: 1, quote: 'export function render' }]);
  const r = await runCli(c);
  assert.strictEqual(r.status, 2);
  assert.match(r.stdout, /ふだんのデータを読み込む文が 2 か所ある\(/);
});
t('中止: import の読み込み先がふだんのデータのファイルでないときは、外れとして外れた所を出し、終了コード 0 で終える', async () => {
  const c = setup('module', { dataFile: 'src/items.js', hasProject: true, componentName: 'main', targetPath: 'src/main.js', dest: 'src' }, [it('title', '文字', '題')], { title: '架空' });
  writeSwitch(c, [{ file: c.abs('src/main.js'), line: 1, quote: "import { render } from './render.js';" }]);
  const r = await runCli(c);
  assert.strictEqual(r.status, 0);
  // 外れの 1 行だけが出ることを、行の頭と終わりで確かめるため。
  assert.match(r.stdout, /^外れ: edits\[0\]\.quote: import の読み込み先が、ふだんのデータのファイル items\.js でない\n$/);
});
t('中止: import の名前が 2 つあり、ふだんのデータの変数を決められないときは、外れとして出す', async () => {
  const c = setup('module', { dataFile: 'src/items.js', hasProject: true, componentName: 'main', targetPath: 'src/main.js', dest: 'src' }, [it('title', '文字', '題')], { title: '架空' });
  fs.writeFileSync(c.file('src/main.js'), "import { A, B } from './items.js';\n");
  writeSwitch(c, [{ file: c.abs('src/main.js'), line: 1, quote: "import { A, B } from './items.js';" }]);
  const r = await runCli(c);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /ふだんのデータの変数を決められない/);
});

// ---- わざと外した記入 ----
t('外れ: 形が違う記入(edits がない、line が数でない)は、外れた所を 1 行ずつ出し、終了コード 0 で終える', async () => {
  const c = setup('window', { dataFile: 'data/members.js', hasProject: true, componentName: 'index', targetPath: 'index.html', dest: 'data' }, MEM, MEM_N);
  fs.writeFileSync(path.join(c.tmp, 'switch.json'), JSON.stringify({ edits: [{ file: c.abs('index.html'), line: 'ここ', quote: '<script src="data/members.js">' }] }));
  const r = await runCli(c);
  assert.strictEqual(r.status, 0);
  // 複数行の出力の中の、行の頭の外れの行を合わせるため。
  assert.match(r.stdout, /^外れ: edits\[0\]\.line: 型が違う/m);
  fs.writeFileSync(path.join(c.tmp, 'switch.json'), JSON.stringify({}));
  const r2 = await runCli(c);
  assert.strictEqual(r2.status, 0);
  assert.match(r2.stdout, /外れ: edits: 欄「edits」がない/);
});
t('外れ: 引用がその行にない記入は、外れて終了コード 0 と「外れ:」の行になり、2 回直しても外れると「進展なし:」の行を足す', async () => {
  const c = setup('window', { dataFile: 'data/members.js', hasProject: true, componentName: 'index', targetPath: 'index.html', dest: 'data' }, MEM, MEM_N);
  writeSwitch(c, [{ file: c.abs('index.html'), line: 1, quote: '<script src="data/members.js">' }]);
  const r1 = await runCli(c), r2 = await runCli(c), r3 = await runCli(c);
  assert.deepStrictEqual([r1.status, r2.status, r3.status], [0, 0, 0]);
  assert.ok(!/進展なし: /.test(r2.stdout));
  // 根拠のファイルのパスによらずに、1 行目に引用がない外れの行を確かめるため。
  assert.match(r1.stdout, /外れ: edits\[0\]: .*の 1 行目に引用「<script src="data\/members\.js">」がない/);
  assert.match(r3.stdout, /^外れ: [^\n]*\n(?:外れ: [^\n]*\n)*進展なし: switch を 2 回直しても外れた\n$/);
});
t('外れ: 組み立てで外れる記入(行はあるが <script src> でない)も、同じ記入で 3 回実行すると 3 回目が「進展なし:」の行を出す', async () => {
  const c = setup('window', { dataFile: 'data/members.js', hasProject: true, componentName: 'index', targetPath: 'index.html', dest: 'data' }, MEM, MEM_N);
  const html = c.read('index.html');
  writeSwitch(c, [{ file: c.abs('index.html'), line: lineOf(html, 'app.js'), quote: '<script src="app.js">' }]);
  const r1 = await runCli(c), r2 = await runCli(c), r3 = await runCli(c);
  assert.deepStrictEqual([r1.status, r2.status, r3.status], [0, 0, 0]);
  assert.ok(!/進展なし: /.test(r2.stdout));
  assert.match(r3.stdout, /^外れ: [^\n]*\n(?:外れ: [^\n]*\n)*進展なし: switch を 2 回直しても外れた\n$/);
});
t('外れ: 4 文字に満たない引用と、ファイルがない根拠は外れる', async () => {
  const c = setup('window', { dataFile: 'data/members.js', hasProject: true, componentName: 'index', targetPath: 'index.html', dest: 'data' }, MEM, MEM_N);
  writeSwitch(c, [{ file: c.abs('index.html'), line: 6, quote: '<sc' }]);
  const r0 = await runCli(c); assert.strictEqual(r0.status, 0); assert.match(r0.stdout, /^外れ: /);
  fs.rmSync(path.join(c.tmp, 'attempts'), { recursive: true, force: true });
  writeSwitch(c, [{ file: c.abs('ない.html'), line: 1, quote: 'データ読み' }]);
  const r = await runCli(c);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /を読めない/);
});
t('外れ: <script src> がふだんのデータのファイルを指さない引用は外れる', async () => {
  const c = setup('window', { dataFile: 'data/members.js', hasProject: true, componentName: 'index', targetPath: 'index.html', dest: 'data' }, MEM, MEM_N);
  writeSwitch(c, [{ file: c.abs('index.html'), line: lineOf(c.read('index.html'), 'app.js'), quote: '<script src="app.js">' }]);
  const r = await runCli(c);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /<script src> が、ふだんのデータのファイル members\.js を指さない/);
});

// ---- 変わった行の確かめ ----
t('変わった行の確かめ: 決まった行のほかが変わった全文、決まっていない行を足した全文は、止まる', () => {
  const orig = 'a\nb\nc\nd\n';
  // 「a\n」の 4 文字のあとに 2 行を足す書き換えと、1 文字目を書き換える書き換えを、後ろから並べた順で作るため。
  const edits = [{ start: 4, end: 4, text: 'X\nY\n' }, { start: 0, end: 1, text: 'A' }];
  const next = ms.applyEdits(orig, edits);
  assert.strictEqual(next, 'A\nb\nX\nY\nc\nd\n');
  ms.verifyEdits(orig, next, edits);
  // 決まった行のほかの d を変えた全文を作るため。
  assert.throws(() => ms.verifyEdits(orig, next.replace('d', 'D'), edits), /決まっていない行が変わった/);
  // 決まった行の数を変える、足していない行 Z を入れた全文を作るため。
  assert.throws(() => ms.verifyEdits(orig, next.replace('Y\n', 'Y\nZ\n'), edits), /決まった行/);
  // 書き換えた行 A を、決まった文字と違う文字にした全文を作るため。
  assert.throws(() => ms.verifyEdits(orig, next.replace('A', 'a2'), edits), /書き換えた行が違う/);
  // 足した行 X を、決まった文字と違う文字にした全文を作るため。
  assert.throws(() => ms.verifyEdits(orig, next.replace('X', 'x'), edits), /足した行が違う/);
});
t('変わった行の確かめ: 実際の書き換えで、元と書き換えた全文は、決まった行のほかが 1 行も違わない', async () => {
  const c = setup('window', { dataFile: 'data/members.js', hasProject: true, componentName: 'index', targetPath: 'index.html', dest: 'data' }, MEM, MEM_N);
  const html = c.read('index.html');
  writeSwitch(c, [{ file: c.abs('index.html'), line: lineOf(html, 'data/members.js'), quote: 'data/members.js' }]);
  assert.strictEqual((await runSwitch(c)).code, 0);
  const a = html.split('\n'), b = wr(c, '2-index.html').split('\n');
  assert.strictEqual(b.length, a.length + 3);
  const k = lineOf(html, 'data/members.js');
  assert.deepStrictEqual(b.slice(0, k), a.slice(0, k));
  // 書き換えた行のあとは、足した 3 行の分だけずれて元と同じになるため。
  assert.deepStrictEqual(b.slice(k + 3), a.slice(k));
});
t('同じ入力で、同じ出力(2 回実行した write/ と switch-plan.json が 1 字も変わらない)', async () => {
  const c = setup('module', { dataFile: 'src/items.js', hasProject: true, componentName: 'main', targetPath: 'src/main.js', dest: 'src' }, [it('title', '文字', '題')], { title: '架空' });
  writeSwitch(c, [{ file: c.abs('src/main.js'), line: 2, quote: "import { ITEMS } from './items.js';" }]);
  // ファイルの一覧の順を、OS の読み出しの順によらずに決めるため。
  const snap = () => fs.readdirSync(path.join(c.tmp, 'write')).sort().map(n => n + '\n' + wr(c, n)).join('\n') + fs.readFileSync(path.join(c.tmp, 'switch-plan.json'), 'utf8');
  assert.strictEqual((await runSwitch(c)).code, 0);
  const s1 = snap();
  assert.strictEqual((await runSwitch(c)).code, 0);
  assert.strictEqual(snap(), s1);
});

// ---- es-module-lexer と parse5 で読む所 ----
t('import の文は es-module-lexer で読む: 2 行にまたがる名前付きの import と、with 付きの import も 4 行に替わる', async () => {
  const c = setup('module', { dataFile: 'src/items.js', hasProject: true, componentName: 'main', targetPath: 'src/main.js', dest: 'src' }, [it('title', '文字', '題')], { title: '架空' });
  fs.writeFileSync(c.file('src/main.js'), "import {\n  ITEMS,\n} from './items.js' with { type: 'javascript' };\nrender(ITEMS);\n");
  writeSwitch(c, [{ file: c.abs('src/main.js'), line: 1, quote: 'import {' }]);
  const r = await runSwitch(c);
  assert.strictEqual(r.code, 0, r.out.join('\n'));
  assert.strictEqual(wr(c, '2-main.js'), "import './worst-case-switch.js';\nimport { ITEMS as ITEMS_NORMAL } from './items.js' with { type: 'javascript' };\nimport { ITEMS_WORST_CASE } from './items.worst-case.js';\nconst ITEMS = worstCasePick(ITEMS_NORMAL, ITEMS_WORST_CASE, import.meta.env.DEV);\nrender(ITEMS);\n");
});
t('import の文を es-module-lexer が読めないファイル(括弧が閉じないファイル)は、外れとして出す', async () => {
  const c = setup('module', { dataFile: 'src/items.js', hasProject: true, componentName: 'main', targetPath: 'src/main.js', dest: 'src' }, [it('title', '文字', '題')], { title: '架空' });
  fs.writeFileSync(c.file('src/main.js'), "import { ITEMS } from './items.js';\nconst a = { b: (;\n");
  writeSwitch(c, [{ file: c.abs('src/main.js'), line: 1, quote: "import { ITEMS }" }]);
  const r = await runCli(c);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /外れ: edits\[0\]\.quote: import の文を es-module-lexer で読めない/);
});
t('根拠の行から始まる import の文がないときは、外れとして出す', async () => {
  const c = setup('module', { dataFile: 'src/items.js', hasProject: true, componentName: 'main', targetPath: 'src/main.js', dest: 'src' }, [it('title', '文字', '題')], { title: '架空' });
  writeSwitch(c, [{ file: c.abs('src/main.js'), line: 4, quote: 'render(ITEMS);' }]);
  const r = await runCli(c);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /根拠の行から始まる import の文がない/);
});
t('入口の <script> は parse5 で読む: src を持つ script の開始の行と、日本語の文字のあとの位置が合い、src がない行は外れる', async () => {
  const html = '<!doctype html>\n<title>架空の題名と日本語</title>\n<body>\n<script src="a/b.js?v=1"></script>\n<script>\nvar x = 1;\n</script>\n';
  const list = await ms.scriptsOf(html);
  // 見本の HTML で、src を持つ script が 4 行目、中身を持つ script が 5 行目から 7 行目にあるため。
  assert.deepStrictEqual(list.map(s => [s.src, s.startLine, s.endLine]), [['a/b.js?v=1', 4, 4], [null, 5, 7]]);
  assert.strictEqual(html.slice(list[1].contentStart, list[1].contentEnd), '\nvar x = 1;\n');
  const c = setup('window', { dataFile: 'data/members.js', hasProject: true, componentName: 'index', targetPath: 'index.html', dest: 'data' }, MEM, MEM_N);
  writeSwitch(c, [{ file: c.abs('index.html'), line: lineOf(c.read('index.html'), '<ul id'), quote: '<ul id="list">' }]);
  const r = await runCli(c);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /<script src> の行でない/);
});

pending.then(() => { fs.rmSync(root, { recursive: true, force: true }); process.exit(failed ? 1 : 0); });
