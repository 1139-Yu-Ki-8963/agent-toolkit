#!/usr/bin/env node
// 目的: 決まり/make-fix-draft.sql の下書きが、選んだ案、変更の組、追加する指摘、直さない指摘の規則と理由を写し、画面のファイルを決められない指摘を分け、下書きのまま 決まり/e2eを動かす.json の行 check-fix-plan に合格し、直す指摘も直さない指摘もないときと読めないファイルで終了コード 1、呼び出しの誤りで 2 になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のフォルダの 決まり/make-fix-draft.sql、受け渡しの止め.sql、shared/、決まり/e2eを動かす.json の行 check-fix-plan、sarif-findings.js と、同じフォルダの sarif-fixture.js、ajv-skip.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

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
const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-fix-draft-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const node = (name, ...args) => spawnSync(process.execPath, [path.join(scripts, name), ...args], { encoding: 'utf8' });
const cli = (...a) => node('../../共通/scripts/shared/書き出す.mjs', '決まり/make-fix-draft.sql', ...a.map((v, i) => `${['一時', '指摘', 'プロジェクト'][i]}:=${v}`));
const json = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));

// 指摘 3 は案 2 が app.css の変更を持つ。5 は app.css への追加。8 は直さない指摘
const ITEMS = [
  legacyItem(3, '直す', { file: 'page.html', fix_before: '<input name="qty">', quote: '<input name="qty">', fix_after: ['<input name="qty" title="数量">', '<input name="qty" placeholder="数量を入力">'], decision_needed: true }),
  legacyItem(5, '直す', { file: 'app.css', kind: 'insert', fix_before: '', insert_after: '', fix_after: '.hint { color: gray; }' }),
  legacyItem(8, 'できれば直す', { file: 'page.html' }),
];
function setup(sel, change = (x) => x) {
  const root = fs.mkdtempSync(path.join(base, 'case-'));
  const [project, folder, tmp] = ['project', '結果', 'tmp'].map((d) => path.join(root, d));
  for (const d of [project, folder, tmp]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(project, 'page.html'), '<main>\n  <input name="qty">\n</main>\n');
  fs.writeFileSync(path.join(project, 'app.css'), '.old { color: red; }\n');
  fs.writeFileSync(path.join(tmp, '選んだ指摘.json'), JSON.stringify(sel));
  fs.writeFileSync(path.join(tmp, '選んだ指摘の中身.json'), JSON.stringify(toFindings(toSarif(ITEMS, { project })).map(change)));
  return { project, folder, tmp, run: () => cli(tmp, folder, project) };
}
const css = (file = 'app.css') => [{ file, before: 'color: red;', occurrence: 1, after: 'color: black;' }];
const SEL = { fix: [3, 5], skip: [{ number: 8, reason: '' }], plans: { 3: 2 }, changes: { 3: css() }, looks: { 3: '欄にヒントが出る' } };
// 標準エラーが、理由と次にすることの行を持つことを確かめるため
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('選んだ案、変更の組、追加する指摘、直さない指摘を写し、下書きのまま直しの案の確かめに合格する', { skip: AJV_SKIP }, () => {
  const c = setup(SEL);
  const r = c.run();
  assert.equal(r.status, 0, r.stderr);
  const plan = json(c.tmp, '直しの案.json');
  assert.deepEqual([plan.folder, plan.project, plan.looks, plan.skip, plan.unresolved], [c.folder, c.project, SEL.looks, [8], []]);
  assert.deepEqual(plan.files.map((f) => [f.file, f.fixes.map((x) => x.number)]), [['page.html', [3]], ['app.css', [3, 5]]]);
  assert.equal(json(plan.files[0].edits)[0].after, '<input name="qty" placeholder="数量を入力">');
  assert.deepEqual(json(plan.files[1].edits), [
    { numbers: [3], kind: 'replace', quote: 'color: red;', occurrence: 1, before: 'color: red;', after: 'color: black;' },
    { numbers: [5], kind: 'insert', insert_after: '', after: '.hint { color: gray; }' },
  ]);
  assert.equal(plan.skip_rows[0].reason, 'ユーザーの返事に理由がない');
  assert.deepEqual(JSON.parse(r.stdout).直すファイル.map((f) => f.numbers), [[3], [3, 5]]);
  const check = node('../../共通/scripts/shared/e2eを動かす.mjs', 'check-fix-plan', c.tmp);
  assert.equal(check.status, 0, check.stderr);
});

test('関係する規則ごとに、返事の理由で、直さない指摘の行を作る', { skip: AJV_SKIP }, () => {
  const related = [{ rule_id: 'Colors-02', rule_line: 0, rule_viewpoint: '色', rule_quote: '', weight: '' }];
  const c = setup({ fix: [], skip: [{ number: 8, reason: '独自の表示' }], plans: {} }, (x) => (x.number === 8 ? { ...x, related_rules: related } : x));
  assert.equal(c.run().status, 0);
  const { files, skip_rows: rows } = json(c.tmp, '直しの案.json');
  assert.deepEqual(files, []);
  assert.deepEqual(rows.map((r) => [r.rule, r.reason]), [[toFindings(toSarif(ITEMS, {}))[2].rule_id, '独自の表示'], ['Colors-02', '独自の表示']]);
});

test('画面のファイルを決められない指摘と、変更のファイルを読めない指摘を、すべての直しの組から外す', { skip: AJV_SKIP }, () => {
  const screen = { url: 'http://localhost/orders', width: [375], photo_area: '右上', file_guessed: true };
  for (const [more, sel, want] of [
    [{ ...screen, file: '' }, SEL, ['file が空', '右上', 'なし']],
    [{ ...screen, fix_before: '' }, SEL, ['quote か fix_before が空', '右上', 'page.html']],
    [{ ...screen, file: 'ない.html' }, SEL, ['推し量ったファイルを読めない', '右上', 'ない.html']],
    [{}, { ...SEL, changes: { 3: css('ない.css') } }, ['直す前の文も直した後の文もファイルにない', null, 'なし']],
  ]) {
    const c = setup(sel, (x) => (x.number === 3 ? { ...x, ...more } : x));
    const r = c.run();
    assert.equal(r.status, 0, r.stderr);
    const { files, unresolved: [u] } = json(c.tmp, '直しの案.json');
    assert.deepEqual([u.number, u.reason, u.guessed_file], [3, want[0], want[2]]);
    // 場所が、ファイルの名前と行の番号の形であることを確かめるため
    if (want[1]) assert.equal(u.where, want[1]); else assert.match(u.where, /^page\.html:\d+$/);
    assert.deepEqual(files.map((f) => f.fixes.map((x) => x.number)), [[5]]);
  }
});

test('直す指摘も直さない指摘もないときと、推し量っていないファイルを読めないときは 1、呼び出しの誤りと中身のない番号は 2 で、2 行を出す', { skip: AJV_SKIP }, () => {
  const none = setup({ fix: [], skip: [], plans: {} }).run();
  assert.equal(none.status, 1);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(none.stderr, /直す指摘も直さない指摘もない/);
  const c = setup(SEL, (x) => (x.number === 3 ? { ...x, file: 'ない.html' } : x));
  const missing = c.run();
  assert.equal(missing.status, 1);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(missing.stderr, /ない\.html を読めない\(指摘 3\)/);
  assert.equal(fs.existsSync(path.join(c.tmp, '直しの案.json')), false);
  const unknown = setup({ ...SEL, fix: [99] }).run();
  const usage = cli(c.tmp);
  assert.deepEqual([unknown.status, usage.status], [2, 2]);
  for (const r of [none, missing, unknown, usage]) twoLines(r);
});
