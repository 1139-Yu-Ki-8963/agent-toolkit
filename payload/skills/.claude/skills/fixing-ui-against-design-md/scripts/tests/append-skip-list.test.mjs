#!/usr/bin/env node
// 目的: append-skip-list.mjs が、直しの案の skip_rows の件を、指摘の一覧の指紋(そのまま写す)と場所と引用と決めた日つきで、直さないと決めた箇所の一覧に追加し(前の件を残し、指紋と規則が同じ件は追加しない。場所の決まらない指摘は「場所の決まらない記録」に置く)、書く前に共通の確かめ(形、番号が一覧と DESIGN.md にあること、引用が画面のファイルのその行にあること)に外れた追加を 1 で止め、追加する件が 0 件のときは書かず、呼び出しの誤りは 2 で、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の append-skip-list.mjs と、sarif-fixture.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { toSarif, makeProject, legacyItem, fileQuote } = require('./sarif-fixture.js');
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'append-skip-list.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'append-skip-list-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 例(my-app): 指摘 4(src/a.css の 6 行目)、5(3 行目)、7(2 行目から 3 行目の複数行の引用)、8(ファイルの決まらない画面の指摘)、9(推し量ったファイルで行が決まらない画面の指摘)を持つ一覧
const items = () => [
  legacyItem(4, '直す', { rule_id: 'Accessibility-03', line: 6, quote: 'outline: none;', fix_before: 'outline: none;' }),
  legacyItem(5, '直す'),
  legacyItem(7, '直す', { line: 2, line_end: 3, quote: 'display: block;\n  color: red;', fix_before: 'display: block;' }),
  legacyItem(8, '直す', { rule_id: 'Components-02', file: '', line: 0, quote: '', fix_before: '', url: 'http://localhost:3000/', width: [375], photo_area: 'カードの右下のボタン', file_guessed: true }),
  legacyItem(9, '直す', { line: 0, url: 'http://localhost:3000/', width: [375], file_guessed: true }),
];
const make = (rows, existing, mutate) => {
  const d = fs.mkdtempSync(path.join(tmp, 'case-'));
  const project = makeProject(d);
  const folder = path.join(d, 'results');
  fs.mkdirSync(folder);
  const sarif = toSarif(items(), { project });
  if (mutate) mutate(sarif);
  fs.writeFileSync(path.join(folder, '指摘の一覧.json'), JSON.stringify(sarif));
  const work = path.join(d, 'work');
  fs.mkdirSync(work);
  fs.writeFileSync(path.join(work, '直しの案.json'), JSON.stringify({ folder, project, files: [], unresolved: [], skip: [...new Set(rows.map((r) => r.number))], no_recommended: [], skip_rows: rows }));
  const list = path.join(project, 'ui-check-results', '直さないと決めた箇所の一覧.json');
  if (existing !== undefined) { fs.mkdirSync(path.dirname(list)); fs.writeFileSync(list, typeof existing === 'string' ? existing : JSON.stringify(existing)); }
  return { work, list, project, sarif };
};
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const row = (number, rule = 'Accessibility-03') => ({ number, rule, reason: '独自の表示を持つため' });
const read = (c) => JSON.parse(fs.readFileSync(c.list, 'utf8'));
const today = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

test('一覧がないときは、新しく作り、場所の決まる件を「記録」に、指紋は指摘の一覧の指紋をそのまま写し、決めた日を今日にする', { skip: AJV_SKIP }, () => {
  const c = make([row(4), row(5, 'Colors-01')]);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `書いた: ${c.list}`);
  const fp = (n) => c.sarif.runs[0].results.find((x) => x.properties.number === n).partialFingerprints['fileQuote/v1'];
  assert.deepEqual(read(c), {
    記録: [
      { 指摘の番号: 4, 引用: 'outline: none;', 規則: 'Accessibility-03', 理由: '独自の表示を持つため', 指紋: fp(4), 決めた日: today(), ファイル: 'src/a.css', 行: 6 },
      { 指摘の番号: 5, 引用: 'color: red;', 規則: 'Colors-01', 理由: '独自の表示を持つため', 指紋: fp(5), 決めた日: today(), ファイル: 'src/a.css', 行: 3 },
    ],
    場所の決まらない記録: [],
  });
  assert.equal(fp(4), fileQuote('src/a.css', 'outline: none;'));
});

test('ファイルか行が決まらない画面の指摘は、「場所の決まらない記録」に置く(引用は「<URL> の <場所>」か、ファイルの引用)', { skip: AJV_SKIP }, () => {
  const c = make([row(8, 'Components-02'), row(9, 'Colors-01')]);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  const l = read(c);
  assert.deepEqual(l.記録, []);
  assert.equal(l.場所の決まらない記録.length, 2);
  assert.equal(l.場所の決まらない記録[0].引用, 'http://localhost:3000/ の カードの右下のボタン');
  assert.equal(l.場所の決まらない記録[0].ファイル, undefined);
  assert.equal(l.場所の決まらない記録[1].引用, 'color: red;');
  assert.equal(l.場所の決まらない記録[1].ファイル, 'src/a.css');
  assert.equal(l.場所の決まらない記録[1].行, undefined);
});

test('複数行の引用の件も追加でき、行の範囲に引用がないと 1 になって書かない', { skip: AJV_SKIP }, () => {
  const c = make([row(7, 'Colors-01')]);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(c).記録[0].引用, 'display: block;\n  color: red;');
  assert.equal(read(c).記録[0].行, 2);
  const bad = make([row(7, 'Colors-01')], undefined, (s) => { s.runs[0].results.find((x) => x.properties.number === 7).locations[0].physicalLocation.region.startLine = 5; });
  const r2 = run(bad.work);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /\/記録\/0\/引用: src\/a\.css の 5 行から 6 行に引用がない/);
  twoLines(r2);
  assert.equal(fs.existsSync(bad.list), false);
});

test('既にある一覧は、前の件を残して、末尾に追加する。前の回の件は、今の一覧にない番号と指紋を持っていてもよい', { skip: AJV_SKIP }, () => {
  const old = { 記録: [{ 指摘の番号: 99, 引用: '.a {', 規則: 'Colors-01', 理由: '旧い理由', 指紋: fileQuote('src/old.css', 'old'), 決めた日: '2026-11-01', ファイル: 'src/old.css', 行: 3 }], 場所の決まらない記録: [] };
  const c = make([row(4)], old);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  const l = read(c);
  assert.deepEqual(l.記録[0], old.記録[0]);
  assert.equal(l.記録.length, 2);
  assert.equal(l.記録[1].指摘の番号, 4);
});

test('指紋と規則が同じ件は追加せず、規則が違う件は追加する', { skip: AJV_SKIP }, () => {
  const fp = fileQuote('src/a.css', 'outline: none;');
  const old = { 記録: [{ 指摘の番号: 1, 引用: 'outline: none;', 規則: 'Accessibility-03', 理由: '旧い理由', 指紋: fp, 決めた日: '2026-11-01', ファイル: 'src/a.css', 行: 6 }], 場所の決まらない記録: [] };
  const c = make([row(4), row(4, 'Layout-30')], old);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  const l = read(c);
  assert.equal(l.記録.length, 2);
  assert.equal(l.記録[1].規則, 'Layout-30');
  assert.equal(l.記録[1].指紋, fp, '規則が違う件も、同じ指紋を写す');
});

test('追加する件が 0 件のときは書かない', { skip: AJV_SKIP }, () => {
  const fp = fileQuote('src/a.css', 'outline: none;');
  const old = { 記録: [{ 指摘の番号: 1, 引用: 'outline: none;', 規則: 'Accessibility-03', 理由: '旧い理由', 指紋: fp, 決めた日: '2026-11-01', ファイル: 'src/a.css', 行: 6 }], 場所の決まらない記録: [] };
  const c = make([row(4)], old);
  const before = fs.readFileSync(c.list, 'utf8');
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '書かなかった: 追加する件が 0 件');
  assert.equal(fs.readFileSync(c.list, 'utf8'), before);
  const c2 = make([]);
  assert.equal(run(c2.work).stdout.trim(), '書かなかった: 追加する件が 0 件');
  assert.equal(fs.existsSync(c2.list), false);
});

test('規則の番号が DESIGN.md にないか、引用が画面のファイルのその行にない追加は、つながりの確かめに外れて 1 になり、書かない', { skip: AJV_SKIP }, () => {
  const c = make([row(4, 'Layout-99')]);
  const r = run(c.work);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /\/記録\/0\/規則: 値 Layout-99 が DESIGN\.md に語としてない/);
  twoLines(r);
  assert.equal(fs.existsSync(c.list), false);
  const c2 = make([row(5, 'Colors-01')], undefined, (s) => { s.runs[0].results.find((x) => x.properties.number === 5).locations[0].physicalLocation.region.snippet.text = 'color: blue;'; });
  const r2 = run(c2.work);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /\/記録\/0\/引用: src\/a\.css の 3 行に引用がない/);
  assert.equal(fs.existsSync(c2.list), false);
});

test('形に合わない既にある一覧(旧い配列の形、欄の抜け、JSON として読めない)は 1 で、一覧を書き換えない', () => {
  for (const bad of [[{ 指摘の番号: 1, ファイル: 'a.css', 行: 3, 引用: 'x', 規則: 'Colors-01', 理由: '旧い' }], { a: 1 }, '| 引用 | 規則の観点 | 理由 |\n', { 記録: [{ 指摘の番号: 1 }], 場所の決まらない記録: [] }]) {
    const c = make([row(4)], bad);
    const before = fs.readFileSync(c.list, 'utf8');
    const r = run(c.work);
    assert.equal(r.status, 1, JSON.stringify(bad));
    twoLines(r);
    assert.equal(fs.readFileSync(c.list, 'utf8'), before);
  }
});

test('引数の誤りと、読めない直しの案と、一覧にない番号は 2', () => {
  const r = run();
  assert.equal(r.status, 2);
  twoLines(r);
  const r2 = run(path.join(tmp, 'none'));
  assert.equal(r2.status, 2);
  twoLines(r2);
  const c = make([row(77, 'Colors-01')]);
  const r3 = run(c.work);
  assert.equal(r3.status, 2);
  twoLines(r3);
});
