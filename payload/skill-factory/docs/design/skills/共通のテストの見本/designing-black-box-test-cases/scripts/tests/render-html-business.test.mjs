#!/usr/bin/env node
// 目的: render-html.js が、業務を持つテストケースの JSON(結合と総合)に、業務ごとの塊と、業務とシナリオの 2 段の絞り込み(結果のボタンと組み合わせて効く)と、今回の状態の業務ごとの件数と結果の内訳の表を書き、単体の JSON には書かないことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、./scenario-fixtures.js、./visual-check.mjs、見本の JSON/テストケース-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-business.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright の置き場を入れる)
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { launch, loadPlaywright } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const require = createRequire(import.meta.url);
const { scenarioJson, withCases } = require('./scenario-fixtures.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-business-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const render = (name, J) => {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  const j = path.join(dir, `テストケース-${J.工程}.json`);
  fs.writeFileSync(j, JSON.stringify(J));
  if (J.シナリオのファイル) fs.writeFileSync(path.join(dir, J.シナリオのファイル), JSON.stringify(scenarioJson(J.工程)));
  const out = path.join(dir, `テスト仕様書-${J.工程}.html`);
  const r = spawnSync(process.execPath, [path.join(skill, 'scripts', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(skill, 'scripts', 'shared/テスト仕様書/画面.json'), j, out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { html: fs.readFileSync(out, 'utf8'), out };
};

test('結合: 業務の選択に「<業務>(<件数>)」があり、一覧は業務ごとの塊で並び、塊の頭に業務の名前と件数がある', { skip }, async () => {
  const { out } = render('cascade-head', withCases('結合'));
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(pathToFileURL(out).href + '#cases-結合');
  assert.deepEqual(await page.evaluate(() => [...document.querySelector('.biz-select').options].map((o) => o.textContent)), ['すべて', '受注(8)', '出荷(4)']);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.biz-head')].map((h) => h.textContent.replace(/\s+/g, ' ').trim())), ['受注 8 件', '出荷 4 件']);
  await page.close();
});

test('結合: 業務を選ぶと、シナリオの選択がその業務のシナリオだけになり、行が業務で絞られ、結果のボタンと重なり、塊の頭の件数が追う', { skip }, async () => {
  const J = withCases('結合');
  J.テストケース[0].結果 = { 結果: '合格', 実際の結果: ['期待どおりに動いた'], 判定: '一致', 実施日: '2026-01-15', 実施者: 'テストを行う人', 実施した環境: '検証の環境', 証跡: [], 保留の理由: '', 修正の提案: [] };
  const { out } = render('cascade', J);
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(pathToFileURL(out).href + '#cases-結合');
  const shown = () => page.evaluate(() => [...document.querySelectorAll('.tc-row')].filter((r) => !r.hidden).length);
  const scOpts = () => page.evaluate(() => [...document.querySelector('.sc-select').options].map((o) => o.value));
  const groups = () => page.evaluate(() => [...document.querySelectorAll('.biz-group')].map((g) => [g.dataset.biz, g.hidden, g.querySelector('.biz-n').textContent]));
  assert.deepEqual(await groups(), [['受注', false, '8'], ['出荷', false, '4']]);
  await page.selectOption('.biz-select', '出荷');
  assert.deepEqual(await scOpts(), ['', 'SC-002']);
  assert.equal(await shown(), 4);
  assert.deepEqual(await groups(), [['受注', true, '0'], ['出荷', false, '4']]);
  await page.click('.filters .fbtn[data-f="合格"]');
  assert.equal(await shown(), 0);
  await page.click('.filters .fbtn[data-f="実行前"]');
  assert.equal(await shown(), 4);
  await page.selectOption('.sc-select', 'SC-002');
  await page.selectOption('.biz-select', '受注');
  assert.equal(await page.inputValue('.sc-select'), '', '業務を変えると、その業務にないシナリオの選択は「すべて」に戻る');
  assert.deepEqual(await scOpts(), ['', 'SC-001', 'SC-003', 'SC-004', 'SC-005']);
  assert.equal(await shown(), 7, '実行前のボタンを押したままなので、合格の 1 件は出ない');
  await page.selectOption('.sc-select', 'SC-004');
  assert.equal(await shown(), 2);
  await page.selectOption('.biz-select', '');
  await page.selectOption('.sc-select', '');
  await page.click('.filters .fbtn[data-f="すべて"]');
  assert.equal(await shown(), 12);
  assert.deepEqual(await scOpts(), ['', 'SC-001', 'SC-002', 'SC-003', 'SC-004', 'SC-005']);
  await page.close();
});

test('結合: モーダルの前へと次へは、業務ごとの塊の表示の順に進む', { skip }, async () => {
  const { out } = render('modal-order', withCases('結合'));
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(pathToFileURL(out).href + '#cases-結合');
  const order = await page.evaluate(() => [...document.querySelectorAll('.tc-row')].map((r) => r.querySelector('a').textContent));
  assert.deepEqual(order, ['TC-001', 'TC-002', 'TC-007', 'TC-008', 'TC-009', 'TC-010', 'TC-011', 'TC-012', 'TC-003', 'TC-004', 'TC-005', 'TC-006']);
  await page.goto(pathToFileURL(out).href + '#結合-tc-012');
  await page.waitForSelector('dialog[open]');
  await page.click('#mnext');
  assert.equal(await page.textContent('.m-id'), 'TC-003');
  await page.close();
});

test('結合: 今回の状態に、業務ごとの件数と結果の内訳(合格、不合格、保留、実行前)の表がある。単体の HTML にはない', () => {
  const { html } = render('state-table', withCases('結合'));
  const t = (html.match(/<table[^>]*data-sec="業務ごとの件数"[\s\S]*?<\/table>/) || [''])[0];
  assert.equal(t.replace(/<[^>]+>/g, ',').replace(/,+/g, ',').replace(/^,|,$/g, ''), '業務,テストケース,合格,不合格,保留,実行前,受注,8,0,0,0,8,出荷,4,0,0,0,4,合計,12,0,0,0,12');
  const plain = JSON.parse(fs.readFileSync(path.join(skill, 'scripts', 'tests', '見本の JSON', 'テストケース-単体.json'), 'utf8'));
  const { html: h2 } = render('state-plain', plain);
  for (const bad of ['業務ごとの件数', 'biz-group', 'biz-select', 'c-biz']) assert.ok(!h2.includes(bad), '単体の HTML に「' + bad + '」がある');
});
