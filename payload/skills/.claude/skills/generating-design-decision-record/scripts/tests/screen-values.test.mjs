#!/usr/bin/env node
// 目的: 画面の見た目の現状調査結果が画面の測定を持つ(補った版)とき、値の候補に画面で測った値と出どころを出し、使われ方の場所の数に画面で測った要素を入れ、部品の使いみちごとの「画面に出た見た目」を選べ(初めの選択は回数がいちばん多い見た目、使わないも選べる)、決定の記録に見た目と対応する規則を書くことと、補った版でない結果は今までのとおり動くこと(後方互換)を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の screen-values.mjs、choices.mjs、build-choices.mjs、write-decisions.mjs、decision-record.mjs、決まり/まとめ.sql/check-decision-record.sql、make-sample.mjs、../共通/assets/skill-output-theme.js(build-choices.mjs 経由)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { writeFixture, readRuleDocuments, composeRules, proposedSelection, valueNumber } from '../make-sample.mjs';
import { appendApproval } from '../approval-record.mjs';
import { build } from '../build-choices.mjs';
import { buildCandidates, canonical, fnv, selectionProblems, sha64 } from '../choices.mjs';
import { recordProblems } from '../decision-record.mjs';
import { parseRecord } from './記録を読み直す.mjs';
import { rankValuesWithScreen, sourcesOf, valuesWithScreen } from '../screen-values.mjs';
import { rankValues, USAGES } from '../../../共通/scripts/usage-table.mjs';
import { write } from '../write-decisions.mjs';
import { shapeLines } from '../read-decisions.mjs';
import { expandInventory } from '../../../共通/scripts/inventory-file.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// 共通の切り替えの JS(../共通/assets/skill-output-theme.js)の script。画面の script だけを確かめるときに除く
const THEME_SCRIPT = `<script>${fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '共通', 'assets', 'skill-output-theme.js'), 'utf8')}</script>`;
// 共通の、文のコピーの振る舞い。画面の script とは別の script に入る
const COPY_SCRIPT = `<script>${fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '共通', 'assets', 'ui', 'copy.js'), 'utf8')}</script>`;
const withoutTheme = (html) => html.replace(THEME_SCRIPT, '').replace(COPY_SCRIPT, '');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'screen-looks-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const usage = (token) => USAGES().find((u) => u['トークンの名前'] === token);
const inventoryOf = (project) => expandInventory(JSON.parse(fs.readFileSync(path.join(project, 'design-inventory-results', '2026-01-10-0900', '画面の見た目の現状調査結果.json'), 'utf8')));
const choice = (c, key) => c.values.find((v) => v.key === key);

test('使われ方の場所の数に、画面で測った要素の数が入り、出どころの文字が候補の横に出る', () => {
  const inventory = inventoryOf(writeFixture(path.join(D, 'a'), { measured: true }));
  const error = rankValuesWithScreen(inventory, usage('colors.error'));
  assert.deepEqual([error[0].x.value, error[0].hits, error[0].fileHits, error[0].screenHits], ['#cc0000', 3, 0, 3], '外の css で決まる値は、画面で測った要素の数だけが場所の数になる');
  assert.deepEqual(sourcesOf(error[0].x), ['画面で測った(外の css)']);
  const primary = rankValuesWithScreen(inventory, usage('colors.primary'));
  assert.equal(primary[0].x.value, '#1A5FB4');
  assert.equal(primary[0].hits, primary[0].fileHits + 12);
  assert.deepEqual(sourcesOf(primary[0].x), ['案件の css', '画面で測った(案件の css)'], 'ファイルでも画面でも見つかった値は、出どころを両方持つ');
  const c = buildCandidates({ inventory, recordText: null });
  assert.equal(choice(c, 'colors.error').recommended, valueNumber('色', '#cc0000'), '画面で測った要素を入れた場所の数が 2 か所以上なので、推奨が付く');
  assert.deepEqual(choice(c, 'colors.error').candidates[0].sources, ['画面で測った(外の css)']);
  assert.deepEqual(choice(c, 'colors.primary').candidates[0].sources, ['案件の css', '画面で測った(案件の css)']);
  assert.deepEqual(valuesWithScreen(inventory, '色').filter((x) => x.measured.length > 0).map((x) => x.value).sort(), ['#1A5FB4', '#cc0000']);
});

test('補った版でない結果は、今までのとおり: 場所の数は rankValues と同じ、候補は出どころと画面に出た見た目を持たない', () => {
  const project = writeFixture(path.join(D, 'b'));
  const inventory = inventoryOf(project);
  for (const u of USAGES()) assert.deepEqual(rankValuesWithScreen(inventory, u).map((r) => [r.x.value, r.hits]), rankValues(inventory, u).map((r) => [r.x.value, r.hits]), u['トークンの名前']);
  const c = buildCandidates({ inventory, recordText: null });
  assert.equal(c.looks, undefined);
  assert.ok(c.values.every((v) => v.candidates.every((x) => x.sources === undefined)));
  assert.equal(choice(c, 'colors.error').recommended, null);
});

test('画面に出た見た目の初めの選択は回数がいちばん多い見た目で、選びの確かめは使いみちごとに 1 件を求め、使わないを選べる', () => {
  const inventory = inventoryOf(writeFixture(path.join(D, 'c'), { measured: true }));
  const c = buildCandidates({ inventory, recordText: null });
  assert.deepEqual(c.looks.map((l) => [l.use, l.std, l.options.map((o) => o.count)]), [['ボタン', 'button', [12, 3]], ['画面の題名', 'h1', [2]]]);
  assert.equal(c.looks[0].initial, c.looks[0].options[0].id);
  assert.match(c.looks[0].initial, /^m-[0-9a-f]{16}$/);
  const base = { 値: [], 部品: [], 文: {}, 食い違い: {} };
  const some = (looks) => selectionProblems(c, { ...base, 画面に出た見た目: looks });
  assert.deepEqual(some(c.looks.map((l) => ({ 使いみち: l.use, 見た目の番号: l.initial }))).filter((p) => /画面に出た見た目/.test(p)), []);
  assert.deepEqual(some(c.looks.map((l) => ({ 使いみち: l.use, 見た目の番号: null }))).filter((p) => /画面に出た見た目/.test(p)), [], '使わないは null で選べる');
  assert.match(some([]).join('\n'), /画面に出た見た目 ボタン の選びが、0 件ある/);
  assert.match(some([{ 使いみち: 'ボタン', 見た目の番号: 'm-0123456789abcdef' }, { 使いみち: '画面の題名', 見た目の番号: null }]).join('\n'), /画面に出た見た目 ボタン の選び m-0123456789abcdef が、見た目の番号の候補にない/);
  assert.match(some([{ 使いみち: '入力欄', 見た目の番号: null }, ...c.looks.map((l) => ({ 使いみち: l.use, 見た目の番号: l.initial }))]).join('\n'), /画面に出た見た目 入力欄 が、候補にない使いみち/);
});

// 決める流れを、補った版の画面の見た目の現状調査結果で、最後まで流す。
function setup(name) {
  const project = writeFixture(path.join(D, name, 'project'), { measured: true });
  fs.mkdirSync(path.join(project, 'docs'), { recursive: true });
  for (const f of ['button', 'color']) fs.copyFileSync(path.join(here, 'sample', `${f}.md`), path.join(project, 'docs', `${f}.md`));
  const result = path.join(D, name, 'result');
  const tmp = path.join(D, name, 'tmp');
  fs.mkdirSync(result, { recursive: true });
  fs.mkdirSync(tmp, { recursive: true });
  assert.equal(readRuleDocuments(project, tmp), null);
  build(project, tmp, result);
  const save = (edit) => {
    const sel = proposedSelection(tmp);
    edit(sel);
    sel['確かめの印'] = fnv(canonical(sel));
    fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(sel, null, 2));
    appendApproval(result, sha64(fs.readFileSync(path.join(tmp, '決定の候補.json'))), sel['確かめの印'], '2026-01-01');
    assert.equal(composeRules(tmp, result), null);
    return sel;
  };
  return { project, result, tmp, save, file: path.join(project, 'DESIGN.mdの決定の記録.json') };
}

test('選んだ見た目が決定の記録に入り、対応する規則を持ち、書いたあとの確かめを通る。使わないを選んだ使いみちは決定にならない', () => {
  const s = setup('flow');
  const sel = s.save((x) => { x['画面に出た見た目'].find((e) => e['使いみち'] === '画面の題名')['見た目の番号'] = null; });
  assert.deepEqual(shapeLines('決定の選択', path.join(s.result, '決定の選択.json')), []);
  const r = write(s.project, s.result, s.tmp, '2026-01-02', { apply: true });
  assert.equal(r.画面に出た見た目の決定, 1);
  const text = fs.readFileSync(s.file, 'utf8');
  assert.deepEqual(shapeLines('DESIGN.mdの決定の記録', s.file), []);
  const rec = parseRecord(text);
  assert.deepEqual(recordProblems(text), []);
  assert.deepEqual(rec.looks.map((d) => [d.use, d.std, d.build, d.look['背景の色'], d.count]), [['ボタン', 'button', 'button.btn', '#1a5fb4', 12]]);
  const rule = rec.rules.find((x) => x.origin === `画面の見た目の決定 ${rec.looks[0].id}`);
  assert.match(rule.text, /^ボタンの部品 `button\.btn` は、画面で測った見た目\(背景の色 `#1a5fb4`、文字の色 `#ffffff`、/);
  assert.equal(rule.quote, `${rec.looks[0].id}: ボタンの画面に出た見た目`);
  assert.equal(Object.keys(JSON.parse(text)).at(-1), '画面に出た部品の見た目');
  const checked = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/check-decision-record.sql', `記録:=${s.file}`, `結果:=${s.result}`, `一時:=${s.tmp}`], { encoding: 'utf8' });
  assert.equal(checked.status, 0, checked.stderr);
  // 次の回(決定の選択の画面を作り直してから選ぶ): 同じ選びなら変更なし、別の見た目を選ぶと決定の番号を保って見た目だけが変わり、使わないにすると決定と規則が消える。
  build(s.project, s.tmp, s.result);
  s.save((x) => { x['画面に出た見た目'].find((e) => e['使いみち'] === '画面の題名')['見た目の番号'] = null; });
  assert.equal(write(s.project, s.result, s.tmp, '2026-02-01').変更なし, true);
  const other = JSON.parse(fs.readFileSync(path.join(s.tmp, '決定の候補.json'), 'utf8')).looks[0].options[1].id;
  s.save((x) => { x['画面に出た見た目'].find((e) => e['使いみち'] === 'ボタン')['見た目の番号'] = other; x['画面に出た見た目'].find((e) => e['使いみち'] === '画面の題名')['見た目の番号'] = null; });
  write(s.project, s.result, s.tmp, '2026-02-02', { apply: true });
  const second = parseRecord(fs.readFileSync(s.file, 'utf8'));
  assert.deepEqual(second.looks.map((d) => [d.id, d.tag, d.look['背景の色'], d.date]), [[rec.looks[0].id, 'x-widget', '#0b6e4f', '2026-02-02']]);
  assert.deepEqual(recordProblems(fs.readFileSync(s.file, 'utf8')), []);
  build(s.project, s.tmp, s.result);
  s.save((x) => { for (const e of x['画面に出た見た目']) e['見た目の番号'] = null; });
  write(s.project, s.result, s.tmp, '2026-02-03', { apply: true });
  const third = fs.readFileSync(s.file, 'utf8');
  assert.equal(Object.keys(JSON.parse(third)).includes('画面に出た部品の見た目'), false, '見た目を 1 件も使わないときは、12 個目の項目を書かない');
  assert.deepEqual(recordProblems(third), []);
  assert.equal(sel['画面に出た見た目'].length, 2);
});

test('画面に出た見た目の選びがない選択(前の選択)は、補った版の候補では選び直しになり、補った版でない結果の記録は 11 個の項目のままである', () => {
  const s = setup('old');
  const sel = proposedSelection(s.tmp);
  delete sel['画面に出た見た目'];
  sel['確かめの印'] = fnv(canonical(sel));
  fs.writeFileSync(path.join(s.result, '決定の選択.json'), JSON.stringify(sel));
  appendApproval(s.result, sha64(fs.readFileSync(path.join(s.tmp, '決定の候補.json'))), sel['確かめの印'], '2026-01-01');
  assert.equal(composeRules(s.tmp, s.result), null);
  assert.throws(() => write(s.project, s.result, s.tmp, '2026-01-02', { apply: true }), (e) => e.code === 1 && /選択の版/.test(e.reason));
  const plain = path.join(D, 'plain');
  const project = writeFixture(path.join(plain, 'project'));
  fs.mkdirSync(path.join(project, 'docs'), { recursive: true });
  for (const f of ['button', 'color']) fs.copyFileSync(path.join(here, 'sample', `${f}.md`), path.join(project, 'docs', `${f}.md`));
  const result = path.join(plain, 'result');
  const tmp = path.join(plain, 'tmp');
  fs.mkdirSync(result, { recursive: true });
  fs.mkdirSync(tmp, { recursive: true });
  readRuleDocuments(project, tmp);
  build(project, tmp, result);
  const old = proposedSelection(tmp);
  assert.equal(old['画面に出た見た目'], undefined);
  old['確かめの印'] = fnv(canonical(old));
  fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(old));
  appendApproval(result, sha64(fs.readFileSync(path.join(tmp, '決定の候補.json'))), old['確かめの印'], '2026-01-01');
  composeRules(tmp, result);
  write(project, result, tmp, '2026-01-02', { apply: true });
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(path.join(project, 'DESIGN.mdの決定の記録.json'), 'utf8'))).length, 11);
});

test('選ぶ画面は、見た目の選びと出どころを出し、画面の入力から画面に出た見た目の選択を集める', () => {
  const s = setup('html');
  const html = fs.readFileSync(path.join(s.result, '決定の選択.html'), 'utf8');
  assert.match(html, /出どころ: 案件の css、画面で測った\(案件の css\)/);
  assert.match(html, /出どころ: 画面で測った\(外の css\)/);
  assert.match(html, /<li class="so-card" data-look="ボタン">/);
  assert.match(html, /初めの選択: 部品の使いみちごとに、回数がいちばん多い見た目/);
  const c = JSON.parse(fs.readFileSync(path.join(s.tmp, '決定の候補.json'), 'utf8'));
  const fake = (attrs, value) => ({ getAttribute: (n) => attrs[n], querySelector: () => ({ value }) });
  const items = { '[data-choice]': [], '[data-part]': [], '[data-sentence]': [], '[data-conflict]': [], '[data-look]': c.looks.map((l, i) => fake({ 'data-look': l.use }, i === 0 ? l.initial : '使わない')) };
  // 画面の script の中身だけを取り出し、画面の外で動かす
  const page = withoutTheme(html).match(/<script>([\s\S]*)<\/script>/)[1];
  const collected = JSON.parse(JSON.stringify(vm.runInNewContext(`${page}\ncollect()`, { document: { querySelectorAll: (q) => items[q], getElementById: () => ({ addEventListener() {} }) }, window: {} })));
  assert.deepEqual(collected['画面に出た見た目'], [{ 使いみち: 'ボタン', 見た目の番号: c.looks[0].initial }, { 使いみち: '画面の題名', 見た目の番号: null }]);
});
