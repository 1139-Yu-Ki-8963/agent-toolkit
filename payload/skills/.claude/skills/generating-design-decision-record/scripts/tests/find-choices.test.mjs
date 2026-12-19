#!/usr/bin/env node
// 目的: find-choices.mjs が、選択のファイルの有無、版と確かめの印、強さの語を持つ文と基本の作りの決まり、振り分けを変えた文、--sentences の突き合わせを確かめることと、選ぶ画面の確かめの印の計算が同じ値になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-choices.mjs、build-choices.mjs、choices.mjs、make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { writeFixture, proposedSelection } from '../make-sample.mjs';
import { build } from '../build-choices.mjs';
import { canonical, fnv, sha64 } from '../choices.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'find-choices.mjs');
// 共通の切り替えの JS(assets/skill-output-theme.js)の script。画面の script だけを確かめるときに除く
const THEME_SCRIPT = `<script>${fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'skill-output-theme.js'), 'utf8')}</script>`;
const withoutTheme = (html) => html.replace(THEME_SCRIPT, '');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-choices-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('選択の確かめと、振り分けを変えた文', { skip: AJV_SKIP }, () => {
  const project = writeFixture(path.join(D, 'p'));
  const result = path.join(D, 'result');
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(result);
  fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, '振り分け-1.json'), JSON.stringify({ 文: [{ 番号: 1, text: '必ず使う。', weight: '直す', 案: '規則: Components' }, { 番号: 2, text: '背景です。', weight: '', 案: '決まりでない: 背景・由来' }] }));
  fs.writeFileSync(path.join(tmp, 'rules-1.json'), JSON.stringify({ 規則: [{ 番号: [1] }], 入れなかった決まり: [], 決まりでない: [{ 番号: 2 }] }));
  build(project, tmp, result);
  const save = (sel) => { sel['確かめの印'] = fnv(canonical(sel)); fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(sel)); };
  const approvals = () => JSON.parse(fs.readFileSync(path.join(result, '承認の記録.json'), 'utf8')).承認;
  const back = (r) => {
    assert.ok(r.stderr.includes(`ユーザーが次にすること: ${path.join(result, '決定の選択.html')} で選び直して、もう一度保存する`), r.stderr);
    assert.doesNotMatch(r.stderr, /step\s*\d/);
  };
  const missing = run(result, tmp);
  assert.equal(missing.status, 3);
  back(missing);
  const broken = run(result, path.join(D, 'ない'));
  assert.equal(broken.status, 2);
  assert.doesNotMatch(broken.stderr, /で選び直|step\s*\d/);

  const sel = proposedSelection(tmp);
  // 画面に埋めた関数の文が、同じ印を出す。
  const html = fs.readFileSync(path.join(result, '決定の選択.html'), 'utf8');
  const functions = withoutTheme(html).match(/<script>([\s\S]*?)\nfunction collect/)[1];
  assert.equal(vm.runInNewContext(`${functions}\nfnv(canonical(${JSON.stringify(sel)}))`), sel['確かめの印']);
  assert.equal(sel['版'], sha64(fs.readFileSync(path.join(tmp, '決定の候補.json'))), '版は決定の候補の sha256(64 桁)');

  // 承認は、中身が合った選択を読んだときに、追記だけで残る。
  sel['文']['1:2'] = '保留';
  save(sel);
  let r = run(result, tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout)['変わった文'].map((x) => [x.key, x.from, x.to]), [['1:2', '決まりでない: 背景・由来', '保留']]);
  assert.deepEqual(JSON.parse(r.stdout)['規則の文'], [{ key: '1:1', 置く節: 'Components', 重さ: '直す', text: '必ず使う。', 決まりの対象: '', 例文: '実行者が書く' }]);
  assert.equal(approvals().length, 1);
  assert.deepEqual(Object.keys(approvals()[0]), ['一覧', '一覧の版', '承認した日', '選択の確かめの印']);
  assert.equal(approvals()[0].一覧の版, sel['版']);
  assert.equal(run(result, tmp).status, 0);
  assert.equal(approvals().length, 1, '同じ版と印の承認は、重ねて追記しない');
  const differ = run(result, tmp, '--sentences');
  assert.equal(differ.status, 1);
  back(differ);
  assert.match(differ.stderr, /直す所: 文「背景です。」/);
  fs.writeFileSync(path.join(tmp, 'rules-1.json'), JSON.stringify({ 規則: [{ 番号: [1] }], 入れなかった決まり: [{ 番号: [2] }], 決まりでない: [] }));
  assert.equal(run(result, tmp, '--sentences').status, 0);

  // 選択が保存し直されると、前の承認は残したまま、新しい承認を追記する。承認のない選択は、--sentences で止まる。
  const first = approvals()[0];
  sel['文']['1:2'] = '入れなかった決まり: 画面のファイルでも画面でも合否が 1 つに決まらない';
  save(sel);
  const unapproved = run(result, tmp, '--sentences');
  assert.equal(unapproved.status, 1);
  assert.match(unapproved.stderr, /承認の記録に、今の決定の選択.*の承認がない/);
  assert.equal(run(result, tmp).status, 0);
  assert.equal(approvals().length, 2);
  assert.deepEqual(approvals()[0], first);
  assert.notEqual(approvals()[1].選択の確かめの印, first.選択の確かめの印);
  assert.equal(run(result, tmp, '--sentences').status, 0);

  // 形、版、印、つながりの外れ
  const bad = (edit, pattern, label) => { const x = JSON.parse(JSON.stringify(sel)); edit(x); fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(x)); const e = run(result, tmp); assert.equal(e.status, 1, label); assert.match(e.stderr, pattern, label); back(e); };
  bad((x) => { x['値'] = {}; }, /\/値: 値の型が array でない/, '値が配列でない');
  bad((x) => { delete x['文']; }, /\/文: 必須の欄がない/, '文がない');
  bad((x) => { x['部品'][0]['区分'] = '大事'; }, /\/部品\/0\/区分/, '区分が選択肢にない');
  bad((x) => { x['余り'] = 1; }, /\/余り: 形にない欄がある/, '書いていない欄');
  bad((x) => { x['確かめの印'] = '00000000'; }, /確かめの印/, '印が違う');
  bad((x) => { x['版'] = 'f'.repeat(64); x['確かめの印'] = fnv(canonical(x)); }, /版\(決定の候補の sha256\)か確かめの印が、今の決定の候補と合わない/, '版が今の決定の候補と違う');
  bad((x) => { x['値'][0]['値の内容の番号'] = 'v-ffffffffffffffff'; x['確かめの印'] = fnv(canonical(x)); }, /\/値\/0\/値の内容の番号: 値 v-ffffffffffffffff が 画面の見た目の現状調査結果\.json のどの分類の値にもない/, '値の内容の番号が画面の見た目の現状調査結果にない');
  bad((x) => { x['部品'][0]['部品の内容の番号'] = 'p-ffffffffffffffff'; x['確かめの印'] = fnv(canonical(x)); }, /\/部品\/0\/部品の内容の番号: 値 p-ffffffffffffffff が .*にない/, '部品の内容の番号が画面の見た目の現状調査結果にない');
  bad((x) => { x['部品'][0]['まとまりの内容の番号'] = 'g-ffffffffffffffff'; x['確かめの印'] = fnv(canonical(x)); }, /\/部品\/0\/まとまりの内容の番号: 値 g-ffffffffffffffff が .*にない/, 'まとまりの内容の番号が画面の見た目の現状調査結果にない');

  save(sel);
  sel['文']['1:1'] = '決まりでない: 例';
  save(sel);
  const strong = run(result, tmp);
  assert.match(strong.stderr, /強さの語/);
  back(strong);
  assert.match(strong.stderr, /直す所: 文「必ず使う。」/);
  sel['文']['1:1'] = '規則: Components';
  sel['部品'].find((e) => e['区分'] === '基本')['区分'] = '変種';
  save(sel);
  assert.match(run(result, tmp).stderr, /基本の作りがない/);
});
