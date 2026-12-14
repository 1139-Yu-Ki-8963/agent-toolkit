#!/usr/bin/env node
// 目的: check-fix-plan.mjs が、直しの案の JSON の形、status と reason の選択肢、直しの組の json があるか、選んだ指摘との番号の食い違いを見分け、合格は 0、外れは 1、呼び出しの誤りと読めないファイルは 2 で終わり、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-fix-plan.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-fix-plan.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-fix-plan-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 例(login 画面): 1 と 3 を login.tsx で直し、12 は画面のファイルを決められず、4 は直さない
const make = (plan, sel) => {
  const d = fs.mkdtempSync(path.join(tmp, 'work-'));
  const edits = path.join(d, '直しの組-1.json');
  fs.writeFileSync(edits, '[]');
  const p = plan ?? {
    folder: '/work/ui-check-results/my-app/2026-12-04-1030', project: '/work/my-app',
    files: [{ path: '/work/my-app/src/pages/login.tsx', file: 'src/pages/login.tsx', guessed: false, status: '書く', edits, fixes: [{ number: 1, line: 42, change: '本文の文字の色を colors.text にした' }, { number: 3, line: 58, change: 'ボタンの角の丸みを rounded.md にした' }] }],
    unresolved: [{ number: 12, url: 'http://localhost:3000/login', width: [375], where: '右下のボタン', guessed_file: 'なし', reason: 'file が空' }],
    skip: [4], no_recommended: [],
    skip_rows: [{ number: 4, quote: 'outline: none;', viewpoint: 'Accessibility-03: フォーカスを受ける部品は、フォーカスの表示を持つ', reason: '独自のフォーカスの表示を持つため', exists: false }],
  };
  fs.writeFileSync(path.join(d, '直しの案.json'), typeof p === 'string' ? p : JSON.stringify(p));
  fs.writeFileSync(path.join(d, '選んだ指摘.json'), JSON.stringify(sel ?? { fix: [1, 3, 12], skip: [{ number: 4, reason: '独自のフォーカスの表示を持つため' }], plans: {} }));
  return d;
};
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('正しい直しの案は 0 で、「合格: 」の 1 行を出す', () => {
  const r = run(make());
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^合格: 画面のファイル 1 件、直す指摘 3 件\(決められない 1 件\)、直さない指摘 1 件/);
});

test('指摘の行の範囲の中に、直さない同じ文が残るときは、残る箇所を出して 残った箇所.json に書く', () => {
  const d = make();
  const page = path.join(d, 'save.js');
  // 失敗のときと成功のときに、同じ 1 行がある関数。
  fs.writeFileSync(page, 'function save() {\r\n  post().fail(function () {\r\n    hideLoading(document.body);\r\n  });\r\n  done();\r\n  hideLoading(document.body);\r\n}\r\n');
  const edit = (occurrence) => ({ numbers: [1], quote: 'hideLoading(document.body);', occurrence, before: 'hideLoading(document.body);', after: "hideLoading('#main_form');" });
  const plan = (edits) => { const e = path.join(d, 'e.json'); fs.writeFileSync(e, JSON.stringify(edits)); fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify({ folder: '/r', project: d, files: [{ path: page, file: 'save.js', guessed: false, status: '書く', edits: e, fixes: [{ number: 1, line: 3, change: 'x' }] }], unresolved: [], skip: [], no_recommended: [], skip_rows: [] })); };
  fs.writeFileSync(path.join(d, '選んだ指摘.json'), JSON.stringify({ fix: [1], skip: [], plans: {}, places: { 1: { line: 3, line_end: 6, before: 'hideLoading(document.body);' } } }));
  plan([edit(1)]);
  let r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('残る箇所: 指摘 1 の範囲(3〜6 行目)の save.js の 6 行目'), r.stdout);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, '残った箇所.json'), 'utf8')).map((x) => x.rest), [[6]]);
  plan([edit(1), edit(2)]);
  r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes('残る箇所'), r.stdout);
});

test('related_rules で同じ番号を 2 回持つ skip も、選んだ指摘の直さない番号と同じとみなす', () => {
  const d = make();
  const p = JSON.parse(fs.readFileSync(path.join(d, '直しの案.json'), 'utf8'));
  p.skip = [4, 4]; p.skip_rows.push({ ...p.skip_rows[0], viewpoint: 'Colors-02: 枠の色は colors.border とする' });
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify(p));
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
});

test('status と reason が選択肢の外、edits のファイルがない、change が空は 1', () => {
  const d = make();
  const p = JSON.parse(fs.readFileSync(path.join(d, '直しの案.json'), 'utf8'));
  p.files[0].status = '書いた'; p.files[0].edits = path.join(d, 'none.json'); p.files[0].fixes[0].change = '';
  p.unresolved[0].reason = 'わからない';
  fs.writeFileSync(path.join(d, '直しの案.json'), JSON.stringify(p));
  const r = run(d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^files\[0\]\.status: /m);
  assert.match(r.stderr, /^files\[0\]\.edits: 直しの組の json .+ がない/m);
  assert.match(r.stderr, /^files\[0\]\.fixes\[0\]\.change: /m);
  assert.match(r.stderr, /^unresolved\[0\]\.reason: /m);
  twoLines(r);
});

test('選んだ指摘の直す番号が抜けたか 2 回あるか、ほかの番号があるときは 1', () => {
  const r = run(make(null, { fix: [1, 3, 12, 5], skip: [{ number: 4, reason: '' }], plans: {} }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^番号 5: 選んだ指摘の直す番号が、files の fixes と unresolved に 0 回ある/m);
  const r2 = run(make(null, { fix: [1], skip: [{ number: 4, reason: '' }], plans: {} }));
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /^番号 3: 選んだ指摘の直す番号にない番号/m);
});

test('skip と no_recommended が選んだ指摘と違うか、直さない番号の行がないときは 1', () => {
  const r = run(make(null, { fix: [1, 3, 12], skip: [{ number: 4, reason: '' }, { number: 7, reason: '' }], plans: {}, no_recommended: [3] }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^skip: /m);
  assert.match(r.stderr, /^no_recommended: /m);
  assert.match(r.stderr, /^skip_rows: 直さない番号 7 の行がない/m);
});

test('欄が配列でないときは 1', () => {
  const r = run(make({ folder: '/a', project: '/b', files: {}, unresolved: [], skip: [], no_recommended: [], skip_rows: null }, { fix: [], skip: [], plans: {} }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^files: 欄「files」が配列でない/m);
  assert.match(r.stderr, /^skip_rows: 欄「skip_rows」が配列でない/m);
});

test('JSON として読めない直しの案と、引数の誤りは 2', () => {
  const r = run(make('{'));
  assert.equal(r.status, 2);
  twoLines(r);
  const r2 = run();
  assert.equal(r2.status, 2);
  twoLines(r2);
});
