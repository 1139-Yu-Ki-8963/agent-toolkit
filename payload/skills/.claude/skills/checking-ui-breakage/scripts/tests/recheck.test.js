#!/usr/bin/env node
// 目的: recheck.js のテスト。実際のブラウザで、点検、崩れの指摘の一覧の作成、画面のファイルの直し、調べ直しを順に行い、直した崩れが「なくなった」、残した崩れが「変わらない」になるかを、元のファイルを書き換える画面と、写しの HTML で測る画面と、API から行を読む画面と、DB から行を読む画面(テストの実行だけを見本に替える)で確かめる
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、ツールのフォルダ
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const F = require('../findings-list.js');
const { compare } = require('../recheck.js');
const { OPS } = require('../make-db-tests.js');

const SCRIPTS = path.join(__dirname, '..');
const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'recheck-test-')));
let failed = 0;
async function t(name, fn) {
  try { await fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); }
}
// API の道の見本のサーバーが、同じプロセスで応答できるように、待たずに実行する。
const run = (script, args, cwd) => new Promise((done) => {
  const p = spawn(process.execPath, [path.join(SCRIPTS, script), ...args], { cwd });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  p.on('close', (status) => done({ status, out, err }));
});
const ok = async (script, args, cwd) => { const r = await run(script, args, cwd); assert.strictEqual(r.status, 0, script + ': ' + r.err + r.out); return r.out; };
const write = (dir, name, v) => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); return f; };

// 名前は決まった幅で切れ、役職は決まった高さで切れる。名前だけを直し、役職は残す。
const CSS = '<style>\nul { list-style: none; padding: 0; margin: 0; }\n.name { width: 120px; overflow: hidden; white-space: nowrap; }\n.role { width: 160px; height: 26px; overflow: hidden; }\n</style>';
const FIX = ['.name { width: 120px; overflow: hidden; white-space: nowrap; }', '.name { overflow-wrap: anywhere; }'];
const DRAW = "rows.forEach(function (m) { var li = document.createElement('li'); ['name', 'role'].forEach(function (k) { var d = document.createElement('div'); d.className = k; d.textContent = m[k] || '未登録'; li.appendChild(d); }); list.appendChild(li); });\nif (!rows.length) list.textContent = '会員はいません';";
const ITEMS = [{ name: 'name', type: '氏名', required: true, stops: false, label: '名前' }, { name: 'role', type: '文字', required: true, stops: false, label: '役職' }];
const NORMAL = { name: '架空 太郎', role: '見本の係' };

const inputOf = (o) => Object.assign({ '対象のパス': 'app/index.html', '書く先のパス': 'なし', '点検の道': 'ブラウザ側', 'ふだんのデータのファイルのパス': 'なし', 'プロジェクトの有無': 'プロジェクトがある', '部品の名前': '会員の一覧', '作る範囲': 'すべての流れ', 'レポートの置き場': 'e2e/reports', '準備の一式のフォルダ': 'なし', 'アダプタの置き場': 'なし' }, o);

// 測った下書きに、点検で AI が書く文と直す場所を入れて、一覧を書く。
function writeList(c, where) {
  const draft = F.readJson(path.join(c.tmp, 'draft.json'));
  draft.fixes.forEach((x) => Object.assign(x, { title: x.place + 'の文字が切れる', expected: '全部読める', actual: '途中で切れる', fix: '折り返す', where: [where(x)] }));
  draft.decisions.forEach((x) => Object.assign(x, { title: x.place + 'の見せ方', expected: '読める', candidates: [], recommend: '' }));
  write(c.tmp, 'report.json', draft);
  const file = path.join(c.work, 'e2e/reports/会員の一覧.崩れの指摘の一覧.json');
  write(c.work, 'e2e/reports/会員の一覧.崩れの指摘の一覧.json', F.build(c.tmp, c.work));
  return { file, list: F.readJson(file) };
}
const whereOf = (file, text) => (x) => { const cls = /role/.test(x.key) ? '.role {' : '.name {'; return { file, line: text.split('\n').findIndex((l) => l.startsWith(cls)) + 1, text: '決まった大きさ' }; };
const edit = (file, pairs) => { let s = fs.readFileSync(file, 'utf8'); for (const [a, b] of pairs) { assert.ok(s.includes(a), a); s = s.replace(a, b); } fs.writeFileSync(file, s); };
async function again(c, list) {
  const r = await run('recheck.js', ['--list', path.relative(c.work, list)], c.work);
  assert.strictEqual(r.status, 0, r.err);
  const out = JSON.parse(r.out);
  return { out, result: F.readJson(path.join(c.work, out.調べ直しの結果)) };
}
function checkResult(result) {
  const by = (cls) => result.指摘.filter((x) => new RegExp('\\.' + cls).test(x.要素)).map((x) => x.結果);
  assert.ok(by('name').length > 0 && by('name').every((x) => x === 'なくなった'), 'name: ' + by('name'));
  assert.ok(by('role').length > 0 && by('role').every((x) => x === '変わらない'), 'role: ' + by('role'));
  assert.strictEqual(result.件数.新しく出た, 0, JSON.stringify(result.指摘.map((x) => [x.結果, x.種類, x.要素, x.条件, x.状態])));
}

// DB の道の見本のテストが返す、測った結果。画面の測り方は API の道と同じなので、API の道の結果を使う。
const facts = {};
const EV = (file, line, quote) => ({ file, line, quote });
// 準備の一式の見本。テストの実行だけを、行と測った結果を書くスクリプトに置き換える。
function makeKit(dir) {
  write(dir, 'e2e.config.ts', "import { defineConfig } from 'e2e';\nimport { web } from '@e2e-dev/web';\nimport { db } from './lib/services/db.ts';\nexport default defineConfig({\n  services: { db },\n  targets: [\n    {\n      name: 'web',\n      engine: web({ browser: 'chromium' }),\n    },\n  ],\n});\n");
  write(dir, 'package.json', { name: 'sample-kit', private: true, scripts: { e2e: 'node fake-e2e.js' }, devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '0.17.2' } });
  write(dir, 'node_modules/e2e/package.json', '{}');
  write(dir, 'lib/auth.setup.e2e.ts', "test.setup('admin でログインする', { sessions: ['admin'] }, async ({ session }) => {\n  await session.save('admin');\n});\n");
  write(dir, 'lib/users.mjs', 'export const users = [];\nexport function userFor(role) { return role; }\n');
  write(dir, 'lib/services/db.ts', "import { defineService } from 'e2e';\nexport const db = defineService({\n  async *start() {\n    yield {\n" + OPS.map((n) => '      ' + n + ': () => 1,\n').join('') + '    };\n  },\n});\n');
  write(dir, 'info/準備情報.json', '{ "categories": {\n  "画面": { "screens": [{ "id": "clients", "name": "会員の一覧", "url": "/clients" }] },\n  "アカウント": { "usersFile": "e2e/secrets/users.env", "addMethod": "e2e の seed で追加する" } } }\n');
  write(dir, 'client.html', '<input id="q">\n<tbody id="rows">\nCREATE TABLE clients (name, role)\nSELECT * FROM clients WHERE clients.owner_id = $1\n  AND clients.name LIKE $2\n');
  write(dir, 'seed.sql', "-- 見本\nINSERT INTO users (id, mail) VALUES (90417, 'jiro@" + "example.com')\n");
  write(dir, 'fake-e2e.js', "const fs = require('fs'), path = require('path'), out = process.env.WORST_CASE_OUT, file = process.argv.at(-1);\nif (file === 'normal-row.e2e.ts') fs.writeFileSync(path.join(out, 'kit-rows.json'), fs.readFileSync(path.join(__dirname, 'row.json')));\nif (file === 'measure.e2e.ts') fs.writeFileSync(path.join(out, 'facts.json'), fs.readFileSync(path.join(__dirname, 'facts-now.json')));\n");
  write(dir, 'row.json', { row: { id: 5, name: '見本 花子', role: '見本の係', owner_id: 90417 }, built: false, columns: { id: { nullable: false, primaryKey: true }, name: { nullable: false, primaryKey: false }, role: { nullable: false, primaryKey: false }, owner_id: { nullable: false, primaryKey: false } }, marks: [{ name: 'memo', column: 'memo', side: 'child' }], child: { row: { id: 5, name: '見本 花子', role: '見本の係', owner_id: 90417 } } });
}

let seq = 0;
function place() { const base = path.join(root, 'c' + (seq++)); const work = path.join(base, 'work'), tmp = path.join(base, 'tmp'); fs.mkdirSync(work, { recursive: true }); fs.mkdirSync(tmp, { recursive: true }); return { work, tmp }; }

(async () => {
  const has = fs.existsSync(path.join(SCRIPTS, '..', '.tools', 'node_modules'));
  if (!has) { process.stdout.write('不合格: ツールのフォルダがない\n'); process.exit(1); }

  // 画面ごとに別の一時フォルダを使うので、同時に流す。
  await Promise.all([
  t('元のファイルに切り替えを組み込む画面: 同じファイルを直して行がずれても、直した崩れは「なくなった」、残した崩れは「変わらない」になり、2 回目も最初の一覧と比べる', async () => {
    const c = place();
    const html = '<!doctype html>\n<html lang="ja">\n<head><meta charset="utf-8"><title>架空の会員の一覧</title>\n' + CSS + '\n</head>\n<body>\n<main><ul id="list"></ul></main>\n<script src="data/members.js"></script>\n<script src="app.js"></script>\n</body>\n</html>\n';
    const page = write(c.work, 'app/index.html', html);
    write(c.work, 'app/app.js', "var list = document.getElementById('list'), rows = window.MEMBERS;\n" + DRAW + '\n');
    write(c.work, 'app/data/members.js', 'window.MEMBERS = [\n  ' + JSON.stringify(NORMAL) + ',\n];\n');
    write(c.work, 'app/package.json', { name: 'sample', scripts: { dev: 'serve .' } });
    write(c.tmp, 'confirmed-input.json', inputOf({ '書く先のパス': 'app/data', 'ふだんのデータのファイルのパス': 'app/data/members.js' }));
    write(c.tmp, 'target.json', { route: 'ブラウザ側', dataFile: 'app/data/members.js', project: 'プロジェクトがある', projectDir: 'app', componentName: '会員の一覧', entryFiles: ['app/index.html'], measure: { root: path.join(c.work, 'app'), page } });
    write(c.tmp, 'items.json', { items: ITEMS, normal: NORMAL });
    await ok('make-values.js', [path.join(c.tmp, 'items.json'), path.join(c.tmp, 'values.json')], c.work);
    write(c.tmp, 'switch.json', { edits: [{ file: 'app/index.html', line: html.split('\n').findIndex((l) => l.includes('data/members.js')) + 1, quote: '<script src="data/members.js"></script>' }] });
    await ok('make-switch.js', ['--tmp', c.tmp], c.work);
    await ok('../../共通/scripts/shared/書き出す.mjs', ['決まり/まとめ.sql/write-switch-files.sql', 'tmp:=' + c.tmp, 'compare=' + path.join(c.tmp, 'compare.json'), 'overwrite:=yes'], c.work);
    assert.match(await ok('measure-screen.js', ['--tmp', c.tmp, '--from', 'start'], c.work), /測った/);
    const { file, list } = writeList(c, whereOf('app/index.html', html));
    const first = list.runs[0].results;
    assert.ok(first.some((r) => /\.name/.test(r.properties.要素)) && first.some((r) => /\.role/.test(r.properties.要素)), JSON.stringify(first.map((r) => r.properties.要素)));
    for (const r of first) if (!r.properties.decision_needed) assert.match(r.locations[0].physicalLocation.region.snippet.text, /^\.(name|role) \{/);
    assert.ok(!JSON.stringify(list).includes(c.work), '一覧に絶対パスがある');
    edit(page, [FIX, ['<style>\n', '<style>\n/* 見本の注 */\n']]);
    const a = await again(c, file);
    checkResult(a.result);
    const b = await again(c, path.join(c.work, a.out.今回の指摘の一覧));
    assert.deepStrictEqual(b.result.件数, a.result.件数);
    assert.match(b.out.調べ直しの結果, /調べ直し\/2\//);
    assert.strictEqual(b.result.最初の一覧, 'e2e/reports/会員の一覧.崩れの指摘の一覧.json');
  }),

  t('写しの HTML で測る画面: 元の HTML の直しを、作り直した写しで測る。作り直せないときは、写しを前の中身に戻す', async () => {
    const c = place();
    const html = '<!doctype html>\n<html lang="ja">\n<head><meta charset="utf-8"><title>架空の会員の一覧</title>\n' + CSS + '\n</head>\n<body>\n<main><ul id="list"></ul></main>\n<script>\nwindow.MEMBERS = [\n  ' + JSON.stringify(NORMAL) + ',\n];\n</script>\n<script>\nvar list = document.getElementById("list"), rows = window.MEMBERS;\n' + DRAW + '\n</script>\n</body>\n</html>\n';
    const page = write(c.work, 'index.html', html);
    write(c.tmp, 'confirmed-input.json', inputOf({ '対象のパス': 'index.html', '書く先のパス': 'out', 'プロジェクトの有無': 'プロジェクトがない' }));
    write(c.tmp, 'target.json', { route: 'ブラウザ側', dataFile: 'index.html', project: 'プロジェクトがない', projectDir: null, componentName: '会員の一覧', entryFiles: ['index.html'], measure: { root: c.work, base: c.work, worstCaseHtml: '会員の一覧.worst-case.html' } });
    write(c.tmp, 'items.json', { items: ITEMS, normal: NORMAL });
    await ok('make-values.js', [path.join(c.tmp, 'items.json'), path.join(c.tmp, 'values.json')], c.work);
    const line = html.split('\n').indexOf('window.MEMBERS = [') + 1;
    write(c.tmp, 'switch.json', { edits: [{ file: 'index.html', line, quote: 'window.MEMBERS = [' }] });
    await ok('make-switch.js', ['--tmp', c.tmp], c.work);
    await ok('../../共通/scripts/shared/書き出す.mjs', ['決まり/まとめ.sql/write-switch-files.sql', 'tmp:=' + c.tmp, 'compare=' + path.join(c.tmp, 'compare.json'), 'overwrite:=yes'], c.work);
    await ok('measure-screen.js', ['--tmp', c.tmp, '--from', 'start'], c.work);
    const { file } = writeList(c, whereOf('index.html', html));
    edit(page, [FIX, ['<style>\n', '<style>\n/* 見本の注 */\n']]);
    checkResult((await again(c, file)).result);
    const copy = path.join(c.work, 'out/会員の一覧.worst-case.html');
    assert.ok(fs.readFileSync(copy, 'utf8').includes(FIX[1]), '写しに直しがない');
    checkResult((await again(c, file)).result);
    const kept = fs.readFileSync(copy, 'utf8');
    edit(page, [['window.MEMBERS = [', 'window.PEOPLE = [']]);
    const r = await run('recheck.js', ['--list', file], c.work);
    assert.strictEqual(r.status, 2);
    // 中止の表示に写す 2 行を、行の頭で見るため。
    assert.match(r.err, /^理由: .*\nユーザーが次にすること: /);
    assert.strictEqual(fs.readFileSync(copy, 'utf8'), kept);
  }),

  t('API から行を読む画面: 行の値を一覧に残さず、今の応答から行を読み直して調べ直す', async () => {
    const c = place();
    const html = '<!doctype html>\n<meta charset="utf-8">\n<title>架空の会員の一覧</title>\n' + CSS + '\n<main><ul id="list"></ul></main>\n<script>\nfetch("/api/members").then(r => r.json()).then(d => {\nvar list = document.getElementById("list"), rows = d.items;\n' + DRAW + '\n});\n</script>\n';
    const page = write(c.work, 'app/index.html', html);
    const real = { id: 5, name: '見本 花子', role: '見本の係', mail: 'hanako@' + 'example.com' };
    const app = http.createServer((req, res) => {
      const api = req.url.startsWith('/api/members');
      const body = api ? JSON.stringify({ items: [real] }) : fs.readFileSync(page, 'utf8');
      res.writeHead(200, { 'Content-Type': api ? 'application/json' : 'text/html; charset=utf-8' }); res.end(body);
    });
    await new Promise((r) => app.listen(0, '127.0.0.1', r));
    try {
      write(c.tmp, 'confirmed-input.json', inputOf({ '点検の道': 'API' }));
      write(c.tmp, 'target.json', { route: 'API', project: 'プロジェクトがある', projectDir: 'app', componentName: '会員の一覧', apiPath: '/api/members', entryFiles: [], measure: { url: 'http://127.0.0.1:' + app.address().port + '/', api: '/api/members', file: page } });
      await ok('prepare-items-route.js', ['--tmp', c.tmp], c.work);
      write(c.tmp, 'items.json', { items: ITEMS, normal: Object.assign({}, real, { role: '決まった係' }) });
      await ok('make-values.js', [path.join(c.tmp, 'items.json'), path.join(c.tmp, 'values.json')], c.work);
      await ok('measure-screen.js', ['--tmp', c.tmp, '--from', 'start'], c.work);
      const { file, list } = writeList(c, whereOf('app/index.html', html));
      for (const v of [real.name, real.mail]) assert.ok(!JSON.stringify(list).includes(v), '一覧に行の値がある');
      assert.deepStrictEqual(list.runs[0].properties.点検の材料.JSON['items.json'].記入が決めた値, { role: '決まった係' });
      facts.before = fs.readFileSync(path.join(c.tmp, 'facts.json'));
      edit(page, [FIX]);
      checkResult((await again(c, file)).result);
      await ok('measure-screen.js', ['--tmp', c.tmp, '--from', 'start'], c.work);
      facts.after = fs.readFileSync(path.join(c.tmp, 'facts.json'));
    } finally { app.close(); }
  }),
  ]);

  await t('DB から行を読む画面: 行の値とログインの値を一覧に残さず、根拠の行が動いても読み直して調べ直し、作業用のフォルダを消す', async () => {
    const c = place();
    const kit = path.join(c.work, 'e2e');
    makeKit(kit);
    const page = write(c.work, 'app/index.html', '.name {\n.role {\n');
    write(kit, 'facts-now.json', String(facts.before));
    write(c.tmp, 'confirmed-input.json', inputOf({ '点検の道': 'DB', '準備の一式のフォルダ': 'e2e', 'アダプタの置き場': 'e2e/screens/会員の一覧' }));
    write(c.tmp, 'target.json', { route: 'DB', project: 'プロジェクトがある', projectDir: 'app', componentName: '会員の一覧', kitDir: 'e2e', entryFiles: [], measure: { db: page } });
    write(c.tmp, 'kit.json', { screenPath: { value: '/clients', evidence: EV('info/準備情報.json', 2, '"url": "/clients"') }, authState: { value: '管理者', evidence: EV('lib/users.mjs', 2, 'export function userFor') }, filter: { inputSelector: '#q', submit: 'enter', buttonSelector: 'ない', evidence: EV('client.html', 1, '<input id="q">') }, readyCheck: { waitFor: 'visible', selector: '#rows tr', evidence: EV('client.html', 2, '<tbody id="rows">') } });
    write(c.tmp, 'kit-db.json', { service: { name: 'db', evidence: EV('e2e.config.ts', 5, 'services: { db }') }, child: { table: 'clients', primaryKey: 'id', unique: [], evidence: EV('client.html', 3, 'CREATE TABLE clients') }, parent: 'ない', login: { column: 'owner_id', value: 90417, evidence: EV('client.html', 4, 'clients.owner_id = $1'), valueEvidence: EV('seed.sql', 2, 'VALUES (90417,') }, filterColumn: { table: 'clients', column: 'name', evidence: EV('client.html', 5, 'clients.name LIKE $2') } });
    await ok('make-db-tests.js', ['--tmp', c.tmp, '--kit', kit], c.work);
    await ok('run-db-test.js', ['--step', 'normal-row', '--tmp', c.tmp], c.work);
    write(c.tmp, 'items.json', { items: ITEMS, normal: { name: '見本 花子', role: '見本の係' } });
    await ok('make-values.js', [path.join(c.tmp, 'items.json'), path.join(c.tmp, 'values.json')], c.work);
    await ok('make-db-tests.js', ['--tmp', c.tmp, '--kit', kit], c.work);
    assert.match(await ok('measure-screen.js', ['--tmp', c.tmp, '--from', 'start'], c.work), /測った/);
    const { file, list } = writeList(c, whereOf('app/index.html', fs.readFileSync(page, 'utf8')));
    for (const v of ['見本 花子', '90417', 'jiro@']) assert.ok(!JSON.stringify(list).includes(v), '一覧に「' + v + '」がある');
    fs.rmSync(path.join(kit, 'work'), { recursive: true });
    write(kit, 'facts-now.json', String(facts.after));
    edit(path.join(kit, 'client.html'), [['<input', '<h1>見本</h1>\n<input']]);
    edit(path.join(kit, 'seed.sql'), [['-- 見本\n', '-- 見本\n-- 見本の注\n']]);
    checkResult((await again(c, file)).result);
    assert.ok(!fs.existsSync(path.join(kit, 'work/worst-case')), '作業用のフォルダが残っている');
    assert.match((await run('recheck.js', ['--list', file, '--look'], c.work)).out, /"入れて消す表":\["clients"\]/);
  });

  const R = (no, kind, key, states) => F.resultOf({ no, kind, key, weight: '使う人が困る', title: kind, conditions: ['ふだんの幅'], states: states || ['すべて'], values: [], where: [] }, F.fingerprints([{ kind, key }])[0], 'fixes', 0, []);
  await t('結果の分け方: クラス名だけが違う要素は「変わった」にし、番号を引き継ぎ、新しい崩れには続きの番号を付ける', () => {
    const before = [R(1, '切れる', 'main > p.a'), R(2, '切れる', 'main > b'), R(3, '切れる', 'main > i')];
    const rows = compare(before, [R(1, '切れる', 'main > p.b'), R(2, '重なる', 'nav > a'), R(3, '切れる', 'main > i', ['値がない'])]);
    assert.deepStrictEqual(rows.map((x) => [x.number, x.結果]), [[1, '変わった'], [2, 'なくなった'], [3, '変わった'], [4, '新しく出た']]);
  });
  fs.rmSync(root, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
