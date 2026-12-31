#!/usr/bin/env node
// 目的: make-fix-review.mjs が、画面のファイルを変えずに、直しを当てた写しと差分と材料と 2 人の指示文を書くことと、最初の直し.json を 1 回目だけ書くことと、終了コード 1、2、5 の条件と、終了コード 2 の回が回の数に残らないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-fix-review.mjs、apply-fixes.js、sarif-findings.js と、references/ の形のファイルと 直しの査読.md、sarif-fixture.jsと、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { makeDiff } from '../make-fix-review.mjs';
import { reviewKey, editKey } from '../make-fix-review.mjs';

const require = createRequire(import.meta.url);
const { toSarif, legacyItem } = require('../../../共通/scripts/tests/sarif-fixture.js');
// 決まり/指摘の旧欄.sql を、表の手順 {"SQL": …, "渡す": …} と同じ入れ方で動かし、出力 found の list を返す
function toFindings(sarif) {
  const { openSqlite, register } = require('../../../共通/scripts/shared/確かめる.mjs');
  const db = openSqlite(':memory:');
  register(db, process.cwd());
  try {
    db.exec('CREATE TABLE 値(名前 TEXT PRIMARY KEY, 中身 TEXT)');
    db.prepare('INSERT INTO 値 VALUES(?, ?)').run('text', JSON.stringify(JSON.stringify(sarif)));
    db.exec(fs.readFileSync(path.join(import.meta.dirname, '..', '..', '..', '共通', 'scripts', '決まり/指摘の旧欄.sql'), 'utf8'));
    const found = JSON.parse(db.prepare("SELECT 値 FROM 出力 WHERE 名前 = 'found'").get().値);
    if (found.why) throw new Error(found.why);
    return found.list;
  } finally { db.close(); }
}
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-fix-review.mjs');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-fix-review-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (tmp, env = {}) => spawnSync(process.execPath, [script, ...(tmp ? [tmp] : [])], { encoding: 'utf8', env: { ...process.env, ...env } });
// 止まるときの 2 行が、理由、次にすることの順に続くことを見る
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const json = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
const save = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v)); };

const PAGE = '<main>\n  <h1>注文</h1>\n  <p>一覧</p>\n  <input name="qty">\n  <p>合計</p>\n  <p>送料</p>\n  <p>住所</p>\n  <p>電話</p>\n  <button>送る</button>\n</main>\n';
// 指摘 3 は案を 2 つ持ち、案 2 が 2 件目からの変更(app.css)を持つ。指摘 5 は app.css の追加。指摘 7 は、既に直っている done.css
function setup(name = 'case', page = PAGE) {
  const root = fs.mkdtempSync(path.join(base, `${name}-`));
  const project = path.join(root, 'project'), folder = path.join(root, '結果'), tmp = path.join(root, 'tmp');
  save(path.join(project, 'DESIGN.md'), '# DESIGN\n\n### Components-01: 欄にヒントを出す\n\n### Components-02: ヒントは「数量を入力」の形にする\n');
  const html = path.join(project, 'page.html'), css = path.join(project, 'app.css'), done = path.join(project, 'done.css');
  save(html, page); save(css, '.old { color: red; }\n'); save(done, '.d { color: blue; }\n');
  const lists = {
    a: [{ numbers: [3], quote: '<input name="qty">', occurrence: 1, before: '<input name="qty">', after: '<input name="qty" placeholder="数量を入力">' }],
    b: [{ numbers: [3], quote: 'color: red;', occurrence: 1, before: 'color: red;', after: 'color: black;' }, { numbers: [5], kind: 'insert', insert_after: '', after: '.hint { color: gray; }' }],
    c: [{ numbers: [7], quote: 'color: green;', occurrence: 1, before: 'color: green;', after: 'color: blue;' }],
  };
  for (const [k, v] of Object.entries(lists)) save(path.join(tmp, `直しの組-${k}.json`), v);
  const file = (p, k, status) => ({ path: p, file: path.basename(p), guessed: false, status, edits: path.join(tmp, `直しの組-${k}.json`), fixes: [...new Set(lists[k].flatMap((e) => e.numbers))].map((number) => ({ number, line: 1, change: '変えた' })) });
  const plan = { folder, project, files: [file(html, 'a', '書く'), file(css, 'b', '書く'), file(done, 'c', '変更なし')], unresolved: [], looks: { 3: '欄にヒントが出る' }, skip: [], no_recommended: [], skip_rows: [] };
  save(path.join(tmp, '直しの案.json'), plan);
  save(path.join(tmp, '選んだ指摘.json'), { fix: [3, 5, 7], skip: [], plans: { 3: 2 }, changes: { 3: [{ file: 'app.css', before: 'color: red;', occurrence: 1, after: 'color: black;' }] }, looks: { 3: '元の文', 5: 'ヒントが灰色になる' } });
  const item = (n, extra) => legacyItem(n, '直す', { rule_id: 'Components-01', ...extra });
  const items = [
    item(3, { file: 'page.html', problem: 'ヒントがない', fix_before: '<input name="qty">', fix_after: ['<input name="qty" title="数量">', '<input name="qty" placeholder="数量を入力">'] }),
    item(5, { file: 'app.css', problem: 'ヒントの色がない', kind: 'insert', fix_before: '', insert_after: '', fix_after: '.hint { color: gray; }' }),
    item(7, { file: 'done.css', problem: '色が違う', fix_before: 'color: green;', fix_after: 'color: blue;' }),
  ];
  // 選んだ指摘の中身は、決まり/e2eを動かす.json の行 select-findings と同じ部品で、一覧から作る
  save(path.join(tmp, '選んだ指摘の中身.json'), toFindings(toSarif(items, { project })));
  save(path.join(folder, '指摘の一覧.json'), toSarif(items, { project }));
  return { root, project, folder, tmp, plan, html, css, done, savePlan: () => save(path.join(tmp, '直しの案.json'), plan) };
}
// 名前が数字だけのフォルダが、回のフォルダ
const rounds = (c) => { try { return fs.readdirSync(path.join(c.tmp, '査読')).filter((n) => /^\d+$/.test(n)); } catch { return []; } };

test('画面のファイルを変えずに、直す前と直したあとの写し、差分、材料、2 人の指示文を書く', { skip: AJV_SKIP }, () => {
  const c = setup();
  const r = run(c.tmp);
  assert.equal(r.status, 0, r.stderr);
  const dir = path.join(c.tmp, '査読', '1');
  assert.equal(r.stdout, `指示文のファイル: ${path.join(dir, '指示文-1.md')}\n指示文のファイル: ${path.join(dir, '指示文-2.md')}\n`);
  assert.equal(fs.readFileSync(c.html, 'utf8'), PAGE);
  assert.equal(fs.readFileSync(c.css, 'utf8'), '.old { color: red; }\n');
  const m = json(dir, '材料.json');
  assert.equal(m.project, c.project);
  assert.equal(m.design, path.join(c.project, 'DESIGN.md'));
  assert.equal(m.直し, reviewKey(c.plan));
  // 「変更なし」のファイルは、材料に入れない
  assert.deepEqual(m.files.map((f) => [f.file, f.numbers]), [['page.html', [3]], ['app.css', [3, 5]]]);
  assert.equal(fs.readFileSync(m.files[0].before, 'utf8'), PAGE);
  assert.equal(fs.readFileSync(m.files[0].after, 'utf8'), PAGE.replace('name="qty"', 'name="qty" placeholder="数量を入力"'));
  assert.equal(fs.readFileSync(m.files[1].after, 'utf8'), '.old { color: black; }\n.hint { color: gray; }\n');
  // 差分は、変わった行の前後 3 行を持つ
  assert.equal(fs.readFileSync(m.files[0].diff, 'utf8'), '@@ -1,7 +1,7 @@\n <main>\n   <h1>注文</h1>\n   <p>一覧</p>\n-  <input name="qty">\n+  <input name="qty" placeholder="数量を入力">\n   <p>合計</p>\n   <p>送料</p>\n   <p>住所</p>\n');
  // 選んだ案 2 の 1 件目の変更と、2 件目からの変更の全部を持ち、空の値の欄を持たない。look は、直しの案の looks、なければ 選んだ指摘.json の looks
  assert.deepEqual(m.findings, [
    { number: 3, rule: 'Components-01', problem: 'ヒントがない', changes: [{ file: 'page.html', before: '<input name="qty">', after: '<input name="qty" placeholder="数量を入力">' }, { file: 'app.css', before: 'color: red;', after: 'color: black;' }], look: '欄にヒントが出る' },
    { number: 5, rule: 'Components-01', problem: 'ヒントの色がない', changes: [{ file: 'app.css', after: '.hint { color: gray; }' }], look: 'ヒントが灰色になる' },
  ]);
});

test('指示文は、空欄がすべて埋まり、返す書式の章が続き、作業用のフォルダと返り値のファイルが 2 人で違う', { skip: AJV_SKIP }, () => {
  // パスの「$&」と { } を、置き換えの記号や空欄として扱わない
  const c = setup("a$&b$'{材料のパス}");
  const r = run(c.tmp);
  assert.equal(r.status, 0, r.stderr);
  const dir = path.join(c.tmp, '査読', '1');
  const texts = [1, 2].map((k) => fs.readFileSync(path.join(dir, `指示文-${k}.md`), 'utf8'));
  texts.forEach((t, i) => {
    const k = i + 1;
    assert.ok(t.startsWith('画面のファイルに書き込む前の直しを、直した人と別の目で査読してください。'));
    assert.ok(t.includes(`作業用のフォルダ ${path.join(dir, `作業-${k}`)} の中`));
    assert.ok(t.includes(`- 直しの材料: ${path.join(dir, '材料.json')}\n`));
    assert.ok(t.includes(`- プロジェクトのフォルダ: ${c.project}(`));
    assert.ok(t.includes(`- DESIGN.md: ${path.join(c.project, 'DESIGN.md')}(`));
    assert.ok(t.includes(`返り値のファイル: ${path.join(dir, `査読-${k}.json`)}\n`));
    const [head, form] = t.split('\n\n## 返す書式\n\n');
    assert.ok(form.startsWith('```\n{\n  "files": [{ "file": "<材料の files の file>"'));
    // 埋まっていない空欄 { } が残らないことを見る。埋めたパスの中の { } は、先に除く
    assert.doesNotMatch(head.replaceAll(c.root, ''), /\{[^{}\n]*\}/);
    assert.ok(fs.statSync(path.join(dir, `作業-${k}`)).isDirectory());
  });
  assert.equal(texts[0].replaceAll('作業-1', '作業-2').replaceAll('査読-1.json', '査読-2.json'), texts[1]);
});

test('最初の直し.json は、「変更なし」のファイルの組も持ち、2 回目で書き換えない。前の合格の記録は初めに消す', { skip: AJV_SKIP }, () => {
  const c = setup();
  assert.equal(run(c.tmp).status, 0);
  const file = path.join(c.tmp, '査読', '最初の直し.json');
  const first = fs.readFileSync(file, 'utf8');
  const edits = c.plan.files.map((f) => json(f.edits));
  assert.deepEqual(JSON.parse(first), { files: c.plan.files.map((f, i) => ({ path: f.path, edits: edits[i].map((e) => ({ numbers: e.numbers, 中身: editKey(e) })) })) });
  assert.equal(JSON.parse(first).files[2].path, c.done);
  edits[0][0].after = '<input name="qty" placeholder="個数を入力">';
  save(c.plan.files[0].edits, edits[0]);
  save(path.join(c.tmp, '査読', '合格.json'), { 回: 1, 直し: 'a'.repeat(64) });
  const r = run(c.tmp);
  assert.equal(r.status, 0, r.stderr);
  // 2 回目の回のフォルダのパスが出ることを見る
  assert.match(r.stdout, /査読\/2\/指示文-1\.md/);
  assert.equal(fs.readFileSync(file, 'utf8'), first);
  assert.equal(fs.existsSync(path.join(c.tmp, '査読', '合格.json')), false);
});

test('書くファイルが 0 件のときは、回のフォルダを作らずに、前の合格の記録を消して終了コード 5', { skip: AJV_SKIP }, () => {
  const c = setup();
  c.plan.files.forEach((f) => { f.status = '変更なし'; });
  c.savePlan();
  save(path.join(c.tmp, '査読', '合格.json'), {});
  assert.equal(run(c.tmp).status, 5);
  assert.deepEqual(fs.readdirSync(path.join(c.tmp, '査読')), []);
});

test('5 回を超えると終了コード 1 で、最後の回に問題が挙がった番号を理由の行に書く', { skip: AJV_SKIP }, () => {
  const c = setup();
  for (let i = 1; i <= 4; i++) fs.mkdirSync(path.join(c.tmp, '査読', String(i)), { recursive: true });
  assert.equal(run(c.tmp).status, 0);
  save(path.join(c.tmp, '査読', '5', '問題.json'), { problems: [{ id: 1, file: 'app.css', quote: '.hint { color: gray; }', numbers: [5, 3], kind: '重なる', result: '色が 2 つになる', fix: '1 つにする' }] });
  const r = run(c.tmp);
  assert.equal(r.status, 1);
  twoLines(r);
  // 理由の番号が、小さい順に並ぶことを見る
  assert.match(r.stderr, /^理由: .*番号: 3、5/m);
  assert.equal(rounds(c).length, 5);
});

test('DESIGN.md を読めない、直しを当てられない、材料が形に合わない、案の文がないときは終了コード 2 で、回の数を増やさない', { skip: AJV_SKIP }, () => {
  const breaks = {
    design: (c) => fs.rmSync(path.join(c.project, 'DESIGN.md')),
    list: (c) => fs.rmSync(path.join(c.folder, '指摘の一覧.json')),
    apply: (c) => fs.writeFileSync(c.html, '<main></main>\n'),
    screen: (c) => fs.rmSync(c.css),
    shape: (c) => { const p = path.join(c.tmp, '選んだ指摘の中身.json'); const v = json(p); v[0].rule_id = '番号でない'; save(p, v); },
    plan: (c) => { const p = path.join(c.tmp, '選んだ指摘.json'); const v = json(p); v.plans[3] = 9; save(p, v); },
    number: (c) => save(path.join(c.tmp, '選んだ指摘の中身.json'), []),
    first: (c) => save(c.plan.files[2].edits, []),
  };
  for (const [name, fn] of Object.entries(breaks)) {
    const c = setup(name);
    fn(c);
    const r = run(c.tmp);
    assert.equal(r.status, 2, `${name}: ${r.stdout}${r.stderr}`);
    twoLines(r);
    assert.deepEqual(rounds(c), [], name);
    assert.equal(fs.existsSync(path.join(c.tmp, '査読', '最初の直し.json')), false, name);
  }
});

test('引数の誤り、直しの案がないときは終了コード 2、前提ツールがないときは 127', { skip: AJV_SKIP }, () => {
  for (const r of [run(), run(path.join(base, 'ない'))]) { assert.equal(r.status, 2); twoLines(r); }
  const c = setup('tool');
  const noTool = run(c.tmp, { SKILL_DATA_CHECK_TOOLS: path.join(base, 'ない') });
  assert.equal(noTool.status, 127);
  twoLines(noTool);
  // 入れたあとに実行し直せるように、査読の回を増やさない
  assert.deepEqual(rounds(c), []);
});

test('CRLF のファイルは、変えた行だけが差分に出る', { skip: AJV_SKIP }, () => {
  // 改行の種類だけが違うファイルを作る
  const c = setup('crlf', PAGE.replace(/\n/g, '\r\n'));
  assert.equal(run(c.tmp).status, 0);
  const m = json(c.tmp, '査読', '1', '材料.json');
  // 差分の、足した行と消した行だけを数える
  assert.equal(fs.readFileSync(m.files[0].diff, 'utf8').split('\n').filter((l) => /^[+-]/.test(l)).length, 2);
});

test('差分は、離れた変更を別の塊にし、直す前と直したあとの行を戻せる', () => {
  const lines = Array.from({ length: 30 }, (_, i) => `行 ${i % 7}`);
  const next = [...lines]; next.splice(25, 1); next.splice(3, 1, '新 A', '新 B'); next.push('終わり');
  const d = makeDiff(`${lines.join('\n')}\n`, `${next.join('\n')}\n`);
  assert.equal(d.split('\n').filter((l) => l.startsWith('@@')).length, 2);
  // 塊ごとに、行の番号の行が、直す前と直したあとの実際の行を指す
  for (const h of d.split(/^(?=@@)/m)) {
    const [head, ...rows] = h.trimEnd().split('\n');
    // 塊の頭の行から、始めの行の番号と行の数を取り出す
    const [, a, an, b, bn] = /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@$/.exec(head).map(Number);
    assert.deepEqual(rows.filter((l) => l[0] !== '+').map((l) => l.slice(1)), lines.slice(a - 1, a - 1 + an));
    assert.deepEqual(rows.filter((l) => l[0] !== '-').map((l) => l.slice(1)), next.slice(b - 1, b - 1 + bn));
  }
  assert.equal(makeDiff('a\n', 'a\n'), '');
  assert.equal(makeDiff('', '++i;\n'), '@@ -1,0 +1,1 @@\n+++i;\n');
});
