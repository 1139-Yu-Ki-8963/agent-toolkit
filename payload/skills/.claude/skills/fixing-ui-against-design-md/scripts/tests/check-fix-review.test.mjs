#!/usr/bin/env node
// 目的: make-fix-review.mjs の reviewKey と editKey の決まりと、決まり/check-fix-review.sql の、査読の返り値の確かめ(形、つながり、見たファイル、引用、別の決まりに反する問題の決まり)、裏取りへ進むこと、「起きない」だけを外すこと、3 回目の直し方、合格の記録と、査読の間に中身が変わったときに合格にしないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/check-fix-review.sql、make-fix-review.mjs(材料を作る)、apply-fixes.js、sarif-findings.js と、references/ の形のファイルとつながりの一覧と 直しの査読.md、sarif-fixture.jsと、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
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
const skill = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-fix-review-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const node = (name, args, env = {}, dir = skill) => spawnSync(process.execPath, [path.join(dir, 'scripts', name), ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
// 止まるときの 2 行が、理由、次にすることの順に続くことを見る
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
// 決まりの SQL を、書き出すプログラムで動かす引数の頭
const RULE_FILE = ['../../共通/scripts/shared/書き出す.mjs', ['決まり/check-fix-review.sql']];
const save = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v)); };
const json = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));

// page.html の欄にヒントを足す指摘 3 と、app.css の色を変える指摘 8 の材料を、make-fix-review.mjs で作る
function setup({ eol = '\n', name = 'case' } = {}) {
  const root = fs.mkdtempSync(path.join(base, `${name}-`));
  const project = path.join(root, 'project'), folder = path.join(root, '結果'), tmp = path.join(root, 'tmp');
  save(path.join(project, 'DESIGN.md'), '# DESIGN\n\n### Components-01: 欄にヒントを出す\n\n### Components-02: ヒントは「数量を入力」の形にする\n');
  const html = path.join(project, 'page.html'), css = path.join(project, 'app.css');
  save(html, ['<main>', '  <h1>注文</h1>', '', '  <input name="qty">', '</main>', ''].join(eol));
  save(css, '.a { color: red; }\n');
  const list = [
    [html, [{ numbers: [3], quote: '<input name="qty">', occurrence: 1, before: '<input name="qty">', after: '<div class="field">\n    <input name="qty" placeholder="入力してください">\n  </div>' }]],
    [css, [{ numbers: [8], quote: 'color: red;', occurrence: 1, before: 'color: red;', after: 'color: black;' }]],
  ];
  const files = list.map(([p, edits], i) => { const e = path.join(tmp, `直しの組-${i + 1}.json`); save(e, edits); return { path: p, file: path.basename(p), guessed: false, status: '書く', edits: e, fixes: [{ number: edits[0].numbers[0], line: 1, change: '変えた' }] }; });
  save(path.join(tmp, '直しの案.json'), { folder, project, files, unresolved: [], looks: {}, skip: [], no_recommended: [], skip_rows: [] });
  save(path.join(tmp, '選んだ指摘.json'), { fix: [3, 8], skip: [], plans: {} });
  const items = [[3, 0], [8, 1]].map(([n, i]) => legacyItem(n, '直す', { rule_id: 'Components-01', problem: '合成の問題', file: files[i].file, fix_before: list[i][1][0].before, fix_after: list[i][1][0].after }));
  // 選んだ指摘の中身は、決まり/e2eを動かす.json の行 select-findings と同じ部品で、一覧から作る
  save(path.join(tmp, '選んだ指摘の中身.json'), toFindings(toSarif(items, { project })));
  save(path.join(folder, '指摘の一覧.json'), toSarif(items, { project }));
  const c = { root, tmp, html, css, files, round: 0 };
  c.make = () => { const r = node('make-fix-review.mjs', [tmp]); assert.equal(r.status, 0, r.stderr); c.round++; };
  c.at = (...n) => path.join(tmp, '査読', String(c.round), ...n);
  c.review = (one = [], two = []) => { save(c.at('査読-1.json'), body(one)); save(c.at('査読-2.json'), body(two)); };
  c.run = (env) => node(RULE_FILE[0], [...RULE_FILE[1], `一時:=${tmp}`], env);
  c.passed = () => fs.existsSync(path.join(tmp, '査読', '合格.json'));
  c.make();
  return c;
}
const body = (problems) => ({ files: [{ file: 'page.html', checked: '見た' }, { file: 'app.css', checked: '見た' }], problems });
const problem = (extra = {}) => ({ file: 'page.html', quote: '<div class="field">', numbers: [3], kind: '重なる', result: '囲みが 2 重になる', fix: '囲みを 1 つにする', ...extra });
const RULE = { kind: '別の決まりに反する', rule: 'Components-02', quote: '<input name="qty" placeholder="入力してください">' };

test('2 人とも問題 0 件なら合格にし、回と直しの値を記録する', { skip: AJV_SKIP }, () => {
  const c = setup();
  c.review();
  const r = c.run();
  assert.equal(r.status, 0, r.stderr);
  // 標準出力が、合格の行から始まることを見る
  assert.match(r.stdout, /^合格: /);
  assert.deepEqual(json(c.tmp, '査読', '合格.json'), { 回: 1, 直し: reviewKey(json(c.tmp, '直しの案.json')) });
});

test('査読の間に画面のファイルか直しの組が変わるか、読めなくなると、合格にせず終了コード 2', { skip: AJV_SKIP }, () => {
  for (const fn of [(c) => fs.appendFileSync(c.css, '.b { }\n'), (c) => fs.appendFileSync(c.files[0].edits, '\n'), (c) => fs.rmSync(c.css)]) {
    const c = setup();
    c.review();
    fn(c);
    const r = c.run();
    assert.equal(r.status, 2, r.stderr);
    twoLines(r);
    assert.equal(c.passed(), false);
  }
});

test('返り値がない、JSON でない、形に合わない、見ていないファイルがある、2 回あるときは、ファイル名と直し方の行を出して終了コード 1', { skip: AJV_SKIP }, () => {
  const cases = [
    // 外れの行が、直す返り値のファイルの名前から始まり、直し方を持つことを見る(次の 5 行も同じ)
    [(c) => fs.rmSync(c.at('査読-2.json')), /^査読-2\.json: .*がないか、読めない。直し方: /m],
    [(c) => save(c.at('査読-2.json'), '書いた'), /^査読-2\.json: JSON として読めない.*直し方: /m], // 書き方の誤りの行
    [(c) => save(c.at('査読-1.json'), { ...body([]), 感想: 'x' }), /^査読-1\.json: \/感想: 形にない欄がある。直し方: /m], // 形にない欄の場所の行
    [(c) => save(c.at('査読-1.json'), { files: [{ file: 'page.html', checked: '見た' }], problems: [] }), /^査読-1\.json: \/files: 材料の files の app\.css を 0 回持つ。直し方: /m], // 見ていないファイルの名前と回数の行
    [(c) => save(c.at('査読-1.json'), { files: [...body([]).files, body([]).files[0]], problems: [] }), /^査読-1\.json: \/files: 材料の files の page\.html を 2 回持つ。直し方: /m], // 2 回あるファイルの名前と回数の行
    [(c) => save(c.at('査読-1.json'), { files: [...body([]).files, { file: 'ほか.html', checked: '見た' }], problems: [] }), /^査読-1\.json: \/files\/2\/file: 値 ほか\.html が 材料\.json /m], // 材料にないファイルの場所の行
  ];
  for (const [fn, line] of cases) {
    const c = setup();
    c.review();
    fn(c);
    const r = c.run();
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, line);
    twoLines(r);
    assert.equal(c.passed(), false);
  }
});

test('2 人の返り値が両方外れるときは、両方の行を出し、書き直すと次へ進む', { skip: AJV_SKIP }, () => {
  const c = setup();
  const r = c.run();
  assert.equal(r.status, 1);
  // 2 人の返り値の外れが、どちらも出ることを見る(次の行も同じ)
  assert.match(r.stderr, /^査読-1\.json: /m);
  // 2 人目の返り値の行を見る
  assert.match(r.stderr, /^査読-2\.json: /m);
  c.review();
  assert.equal(c.run().status, 0);
});

test('引用が直したあとの中身にないと 1。字下げと空の行の違いは、LF でも CRLF でも無視する', { skip: AJV_SKIP }, () => {
  for (const eol of ['\n', '\r\n']) {
    const c = setup({ eol });
    for (const quote of ['<input name="qty">', '  \n ']) {
      c.review([problem({ quote })]);
      const r = c.run();
      assert.equal(r.status, 1, quote);
      // 外れの行が、問題の引用の場所と、ない中身のファイルを持つことを見る
      assert.match(r.stderr, /^査読-1\.json: \/problems\/0\/quote: 引用が、page\.html の直したあとの中身\(after\)にない。直し方: /m);
    }
    c.review([problem({ quote: `<h1>注文</h1>${eol === '\n' ? '\r\n' : '\n'}      <div class="field">\n` })]);
    assert.equal(c.run().status, 7);
  }
});

test('材料にない番号とファイルは 1 で、外れの行が返り値の中の場所を指す', { skip: AJV_SKIP }, () => {
  const c = setup();
  c.review([problem(), problem({ numbers: [3, 99] })], [problem({ file: 'ない.html' })]);
  const r = c.run();
  assert.equal(r.status, 1);
  // 番号の場所が、写しの場所でなく、返り値の場所に戻ることを見る
  assert.match(r.stderr, /^査読-1\.json: \/problems\/1\/numbers\/1: 値 99 が /m);
  // 材料にないファイルの場所を見る
  assert.match(r.stderr, /^査読-2\.json: \/problems\/0\/file: 値 ない\.html が /m);
});

test('「別の決まりに反する」は、DESIGN.md にある規則と「+」の行の引用を持つときだけ受け付ける。ほかの kind は rule を持たない', { skip: AJV_SKIP }, () => {
  for (const eol of ['\n', '\r\n']) {
    const c = setup({ eol });
    const bad = [
      // 規則の外れの行が、問題の rule か quote の場所と、外れの内容を持つことを見る(次の 4 行も同じ)
      [problem({ ...RULE, rule: 'Components-09' }), /\/problems\/0\/rule: 値 Components-09 が DESIGN\.md に語としてない/],
      [problem({ ...RULE, rule: undefined }), /\/problems\/0\/rule: kind が「別の決まりに反する」なのに rule がない/], // 足りない rule の行
      [problem({ ...RULE, quote: '<h1>注文</h1>' }), /\/problems\/0\/quote: 引用が、差分\(diff\)の「\+」の行を 1 行も持たない/], // 変えていない行の引用の行
      [problem({ ...RULE, quote: 'placeholder="入力してください"' }), /\/problems\/0\/quote: 引用が、差分\(diff\)の「\+」の行を 1 行も持たない/], // 行の途中だけの引用の行
      [problem({ rule: 'Components-02' }), /\/problems\/0\/rule: kind が「重なる」なのに rule がある/], // 要らない rule の行
    ];
    for (const [p, line] of bad) {
      c.review([p]);
      const r = c.run();
      assert.equal(r.status, 1, r.stderr);
      assert.match(r.stderr, line);
    }
    c.review([problem(RULE)]);
    assert.equal(c.run().status, 7);
  }
});

test('1 人でも問題を挙げたら、通しの id の 問題.json と裏取りの指示文を書いて 4', { skip: AJV_SKIP }, () => {
  const c = setup({ name: "p$&{材料のパス}" });
  c.review([], [problem(), problem(RULE)]);
  const r = c.run();
  assert.equal(r.status, 7, r.stderr);
  assert.equal(r.stdout, `裏取りの指示文のファイル: ${c.at('裏取りの指示文.md')}\n`);
  assert.deepEqual(json(c.at('問題.json')).problems, [{ id: 1, ...problem() }, { id: 2, ...problem(RULE) }]);
  const t = fs.readFileSync(c.at('裏取りの指示文.md'), 'utf8');
  for (const s of [`作業用のフォルダ ${c.at('作業-裏取り')} の中`, `- 直しの材料: ${c.at('材料.json')}(`, `- 挙げられた問題: ${c.at('問題.json')}\n`, `返り値のファイル: ${c.at('裏取り.json')}\n`, '\n\n## 返す書式\n\n```\n{\n  "answers": ']) assert.ok(t.includes(s), s);
  // 埋まっていない空欄 { } が残らないことを見る。埋めたパスの中の { } は、先に除く
  assert.doesNotMatch(t.split('\n\n## 返す書式\n\n')[0].replaceAll(c.root, ''), /\{[^{}\n]*\}/);
  assert.ok(fs.statSync(c.at('作業-裏取り')).isDirectory());
  assert.equal(c.passed(), false);
});

const answers = (...list) => ({ answers: list.map((answer, i) => ({ id: i + 1, answer, reason: '行を見た' })) });

test('「起きない」の問題だけを外し、「起きる」と「決まらない」を「書き直す: 」の行に出して 3', { skip: AJV_SKIP }, () => {
  const c = setup();
  c.review([problem({ result: '囲みが\n2 重になる' }), problem({ kind: '表示が崩れる', result: '寄る' })], [problem({ ...RULE, numbers: [3, 8], result: 'ヒントの形が違う' })]);
  assert.equal(c.run().status, 7);
  save(c.at('裏取り.json'), answers('起きる', '起きない', '決まらない'));
  const r = c.run();
  assert.equal(r.status, 6);
  assert.deepEqual(r.stderr.split('\n').filter((l) => l.startsWith('書き直す: ')), [
    '書き直す: page.html(番号 3)は、重なる: 囲みが 2 重になる(直し方: 囲みを 1 つにする)',
    '書き直す: page.html(番号 3、8)は、別の決まりに反する: ヒントの形が違う(直し方: 囲みを 1 つにする)',
  ]);
  twoLines(r);
  assert.equal(c.passed(), false);
});

test('すべて「起きない」なら合格にする。裏取りの間に中身が変わると合格にしない', { skip: AJV_SKIP }, () => {
  const c = setup();
  c.review([problem()]);
  assert.equal(c.run().status, 7);
  save(c.at('裏取り.json'), answers('起きない'));
  const before = fs.readFileSync(c.css, 'utf8');
  fs.appendFileSync(c.css, '\n');
  assert.equal(c.run().status, 2);
  assert.equal(c.passed(), false);
  fs.writeFileSync(c.css, before);
  assert.equal(c.run().status, 0);
  assert.equal(c.passed(), true);
});

test('裏取りの返り値がない、形に合わない、答えが足りない、重なる、ない id を持つときは 5', { skip: AJV_SKIP }, () => {
  const c = setup();
  c.review([problem()], [problem()]);
  assert.equal(c.run().status, 7);
  const one = answers('起きない', '起きない').answers;
  const cases = [
    // 外れの行が、裏取り.json から始まり、答えの場所か id を持つことを見る(次の 4 行も同じ)
    [null, /^裏取り\.json: .*がないか、読めない/m],
    [{ answers: [{ ...one[0], answer: 'たぶん' }] }, /^裏取り\.json: \/answers\/0\/answer: 値が /m], // 決まった値の外の答えの場所の行
    [{ answers: [one[0]] }, /^裏取り\.json: .*id 2 の答えを 0 件持つ/m], // 足りない答えの id と件数の行
    [{ answers: [one[0], one[1], one[1]] }, /^裏取り\.json: .*id 2 の答えを 2 件持つ/m], // 重なる答えの id と件数の行
    [{ answers: [...one, { ...one[0], id: 7 }] }, /^裏取り\.json: \/answers\/2\/id: 値 7 が /m], // 聞いていない id の場所の行
  ];
  for (const [v, line] of cases) {
    if (v) save(c.at('裏取り.json'), v);
    const r = c.run();
    assert.equal(r.status, 5, r.stderr);
    assert.match(r.stderr, line);
    twoLines(r);
  }
  assert.equal(c.passed(), false);
});

test('3 回目は、直し方が、直しの組から除いて unresolved に入れる文になる', { skip: AJV_SKIP }, () => {
  const c = setup();
  for (let round = 1; round <= 3; round++) {
    if (round > 1) c.make();
    c.review([problem({ numbers: [3, 8] })]);
    assert.equal(c.run().status, 7);
    save(c.at('裏取り.json'), answers('起きる'));
    const r = c.run();
    assert.equal(r.status, 6);
    const fix = round < 3 ? '囲みを 1 つにする' : '番号 3、8 の組をすべての直しの組から除き、unresolved に理由「査読で見つかった問題を直せない」で入れる';
    assert.ok(r.stderr.includes(`(直し方: ${fix})\n`), r.stderr);
  }
});

test('最後の回は、数として比べて決める(9 より 10)', { skip: AJV_SKIP }, () => {
  const c = setup();
  c.review();
  const to = path.join(c.tmp, '査読', '10');
  fs.cpSync(c.at(), to, { recursive: true });
  fs.renameSync(c.at(), path.join(c.tmp, '査読', '9'));
  const m = json(to, '材料.json');
  m.files.forEach((f) => { for (const k of ['before', 'after', 'diff']) f[k] = f[k].replace(`${path.sep}1${path.sep}`, `${path.sep}10${path.sep}`); });
  save(path.join(to, '材料.json'), m);
  const r = c.run();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(json(c.tmp, '査読', '合格.json').回, 10);
});

test('引数の誤り、回のフォルダがない、DESIGN.md を読めないときは、返り値の外れと分けて 2、前提ツールがないときは 127', { skip: AJV_SKIP }, () => {
  const c = setup();
  c.review();
  const noTool = c.run({ SKILL_DATA_CHECK_TOOLS: path.join(base, 'ない') });
  fs.rmSync(path.join(c.root, 'project', 'DESIGN.md'));
  for (const r of [node(...RULE_FILE), node(RULE_FILE[0], [...RULE_FILE[1], `一時:=${base}`]), c.run()]) { assert.equal(r.status, 2, r.stderr); twoLines(r); }
  assert.equal(noTool.status, 127, noTool.stderr);
  twoLines(noTool);
});

test('スキルのフォルダを symlink 経由で呼んでも、2 つのスクリプトの本体が動く', { skip: AJV_SKIP }, () => {
  const c = setup();
  // スキルのフォルダへのリンクから ../../共通 をたどると、字の計算でリンクの隣になるので、スキルの置き場ごとリンクする
  fs.symlinkSync(path.dirname(skill), path.join(c.root, 'link'));
  const link = path.join(c.root, 'link', path.basename(skill));
  c.review();
  const r = node(RULE_FILE[0], [...RULE_FILE[1], `一時:=${c.tmp}`], {}, link);
  assert.equal(r.status, 0, r.stderr);
  // リンク越しでも、合格の行が出ることを見る
  assert.match(r.stdout, /^合格: /);
  assert.equal(c.passed(), true);
  // リンク越しでも、指示文のファイルの行が出ることを見る
  assert.match(node('make-fix-review.mjs', [c.tmp], {}, link).stdout, /^指示文のファイル: /);
  assert.equal(c.passed(), false);
});

test('reviewKey は、「書く」のファイルのパスと中身だけで変わる', () => {
  const dir = fs.mkdtempSync(path.join(base, 'key-'));
  const p = (n, s) => { const f = path.join(dir, n); fs.writeFileSync(f, s); return f; };
  const plan = { files: [{ path: p('a', '1'), edits: p('e', '[]'), status: '書く' }, { path: p('b', '1'), edits: p('f', '[]'), status: '変更なし' }] };
  const key = reviewKey(plan);
  // 値が、sha256 の 16 進 64 桁であることを見る
  assert.match(key, /^[0-9a-f]{64}$/);
  p('b', '2');
  assert.equal(reviewKey({ ...plan, looks: {} }), key);
  assert.notEqual(reviewKey({ files: [{ ...plan.files[0], path: p('c', '1') }] }), key);
  p('e', '[ ]');
  assert.notEqual(reviewKey(plan), key);
  p('e', '[]'); p('a', '2');
  assert.notEqual(reviewKey(plan), key);
});

test('editKey は、kind と occurrence の省略と改行の違いと numbers を無視し、ほかの欄の違いで変わる', () => {
  const e = { numbers: [1], quote: 'a\nb', occurrence: 1, before: 'a\nb', after: 'c\nd' };
  assert.equal(editKey(e), editKey({ numbers: [1, 2], kind: 'replace', quote: 'a\r\nb', before: 'a\r\nb', after: 'c\r\nd' }));
  for (const x of [{ kind: 'insert' }, { quote: 'a' }, { occurrence: 2 }, { before: 'a' }, { insert_after: 'x' }, { after: 'c' }]) assert.notEqual(editKey({ ...e, ...x }), editKey(e));
});
