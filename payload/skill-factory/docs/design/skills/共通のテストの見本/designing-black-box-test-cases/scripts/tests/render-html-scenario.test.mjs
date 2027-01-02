#!/usr/bin/env node
// 目的: render-html.js が、トップの欄 シナリオのファイル を持つ JSON(結合と総合)にだけ、一覧の列「シナリオ」と、シナリオで絞り込む選択と、上の帯の「テストベース: <シナリオのファイル>(シナリオ <件数> 件)」と、シナリオの HTML を開くリンクを書くことと、シナリオのページを書かないことと、単体の JSON の HTML にこれらを書かないことと、どの HTML にも単体・結合・総合の切り替えがないことと、幅 1280px と 375px の確かめ(仕様書の確かめ)と見た目の確かめを通ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、../決まり/まとめ.sql/仕様書の確かめ.sql、../仕様書をブラウザで測る.js、./scenario-fixtures.js、./visual-check.mjs、見本の JSON/*.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-scenario.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright の置き場を入れる)
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { auditFile, launch, loadPlaywright } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const 確かめ = createRequire(import.meta.url)('./仕様書の確かめの呼び方.js');
const skill = path.join(here, '..', '..');
const require = createRequire(import.meta.url);
const { scenarioJson, withCases } = require('./scenario-fixtures.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-scenario-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

// 1 つの工程の JSON を、シナリオの JSON(withScenario が真のとき)と同じフォルダに書き、HTML を作る
const render = (name, J, withScenario = true) => {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  const j = path.join(dir, `テストケース-${J.工程}.json`);
  fs.writeFileSync(j, JSON.stringify(J));
  if (withScenario && J.シナリオのファイル) fs.writeFileSync(path.join(dir, J.シナリオのファイル), JSON.stringify(scenarioJson(J.工程)));
  const out = path.join(dir, `テスト仕様書-${J.工程}.html`);
  const r = spawnSync(process.execPath, [path.join(skill, 'scripts', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(skill, 'scripts', 'shared/テスト仕様書/画面.json'), j, out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { html: fs.readFileSync(out, 'utf8'), json: j, out };
};
const noSwitch = (html) => assert.ok(!/class="sw[ "]|data-s="/.test(html), '単体・結合・総合の切り替えが、HTML に残っている');
const listHead = (html) => ((html.match(/<table[^>]*data-sec="一覧"[\s\S]*?<\/thead>/) || [''])[0]).replace(/<[^>]+>/g, ',').replace(/,+/g, ',');
const options = (html) => [...((html.match(/<select class="scn-select sc-select"[\s\S]*?<\/select>/) || [''])[0]).matchAll(/<option value="([^"]*)"(?: data-biz="[^"]*")?>([^<]*)<\/option>/g)].map((m) => [m[1], m[2]]);
const bizOptions = (html) => [...((html.match(/<select class="scn-select biz-select"[\s\S]*?<\/select>/) || [''])[0]).matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g)].map((m) => [m[1], m[2]]);

for (const stage of ['結合', '総合']) {
  test(`${stage}: シナリオのページとサイドバーの項目「シナリオ」を書かず、一覧に列「シナリオ」と絞り込みの選択を書き、上の帯にテストベースの文とシナリオの HTML を開くリンクを書く`, () => {
    const J = withCases(stage);
    const { html } = render('with-' + stage, J);
    for (const bad of ['id="scn-', 'data-v="scn"', 'details.scn', 'scnflow', '"scenarios"', 'scn|']) assert.ok(!html.includes(bad), '「' + bad + '」がある');
    noSwitch(html);
    assert.equal(listHead(html), stage === '総合' ? ',ID,種類,業務,シナリオ,条件の組み合わせ,確かめる業務の結果,結果,' : ',ID,種類,業務,シナリオ,確かめること,結果,');
    assert.deepEqual(bizOptions(html), [['', 'すべて'], ...(stage === '総合' ? [['受注', '受注(4)'], ['出荷', '出荷(1)']] : [['受注', '受注(8)'], ['出荷', '出荷(4)']])]);
    assert.equal((html.match(/<tbody class="biz-group"/g) || []).length, 2);
    assert.equal((html.match(/<tr class="tc-row"/g) || []).length, stage === '総合' ? 5 : 12);
    assert.equal((html.match(/<td class="nw c-scn mono">SC-00\d<\/td>/g) || []).length, stage === '総合' ? 5 : 12);
    assert.deepEqual(options(html).map((o) => o[1]), ['すべて'].concat(scenarioJson(stage).シナリオ.map((s) => s.ID + ' ' + s.名前)));
    assert.equal(options(html)[0][0], '');
    const band = (html.match(/<div class="sec so-card scopebar"[\s\S]*?<\/div>/) || [''])[0];
    assert.ok(band.includes('元にしたシナリオ: シナリオ-' + stage + '.json(シナリオ 5 件)'), band);
    assert.ok(!/<a[ >]/.test(band), '帯は、ほかのファイルへのリンクを持たない: ' + band);
    assert.ok(band.includes('このテストで見ること:'), band);
    const summary = JSON.parse(html.match(/<script id="summary"[^>]*>([\s\S]*?)<\/script>/)[1]);
    assert.equal(summary.total, stage === '総合' ? 5 : 12);
    assert.equal('scenarios' in summary, false);
  });
}

test('シナリオの JSON が同じフォルダにないときは、選択の項目が ID だけで、件数は、テストケースが持つシナリオの数になる', () => {
  const { html } = render('no-scn-file', withCases('結合'), false);
  assert.deepEqual(options(html).map((o) => o[1]), ['すべて', 'SC-001', 'SC-002', 'SC-003', 'SC-004', 'SC-005']);
  assert.ok(html.includes('元にしたシナリオ: シナリオ-結合.json(シナリオ 5 件)'));
});

test('シナリオのファイルを持たない JSON(単体の見本)の HTML は、列「シナリオ」、選択、帯のテストベースの文、シナリオの HTML のリンク、SC- の字を持たず、切り替えもない', () => {
  const samples = fs.readdirSync(path.join(skill, 'scripts', 'tests', '見本の JSON')).filter((n) => /^テストケース-.*単体.*\.json$/.test(n));
  assert.ok(samples.length >= 1);
  for (const n of samples) {
    const { html } = render('plain-' + n.replace(/\.json$/, ''), JSON.parse(fs.readFileSync(path.join(skill, 'scripts', 'tests', '見本の JSON', n), 'utf8')));
    noSwitch(html);
    assert.equal(listHead(html), ',ID,確かめること,結果,');
    for (const bad of ['scn-select', 'scn-pick', 'scn-link', 'シナリオの HTML を開く', '元にしたシナリオ: ', 'c-scn', 'SC-0']) assert.ok(!html.includes(bad), n + ' の HTML に「' + bad + '」がある');
  }
});

for (const [stage, label] of [['結合', '結合のシナリオを元にしたテストケース'], ['総合', '総合のシナリオを元にしたテストケース']]) {
  test(`${label}の JSON: 仕様書の確かめ が、幅 1280px と 375px で問題 0 件(シナリオの選択が行を絞ることを含む)`, { skip }, () => {
    const { json, out } = render('chk-' + stage, withCases(stage));
    const r = spawnSync(process.execPath, 確かめ(json, out), { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /問題なし/);
  });
  test(`${label}の JSON から書いた HTML は、幅 1280px と 375px、明るい表示と暗い表示で、共通の見た目の決まりの違反が 0 件`, { skip }, async () => {
    const { out } = render('vis-' + stage, withCases(stage));
    const v = await auditFile(pw, browser, out);
    assert.deepEqual(v.map((x) => x.width + 'px ' + x.scheme + ' ' + x.check + ' ' + x.where + ' ' + x.text), []);
  });
}

test('結合: シナリオの選択で SC-003 を選ぶと、SC-003 のテストケースだけが出て、結果のボタンと重なり、「すべて」に戻すと全件が出る', { skip }, async () => {
  const J = withCases('結合');
  J.テストケース[0].結果 = { 結果: '合格', 実際の結果: ['期待どおりに動いた'], 判定: '一致', 実施日: '2026-01-15', 実施者: 'テストを行う人', 実施した環境: '検証の環境', 証跡: [], 保留の理由: '', 修正の提案: [] };
  const { out } = render('pick', J);
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(pathToFileURL(out).href + '#cases-結合');
  const shown = () => page.evaluate(() => [...document.querySelectorAll('.tc-row')].filter((r) => !r.hidden).map((r) => r.querySelector('.c-scn').textContent));
  await page.selectOption('.sc-select', 'SC-003');
  assert.deepEqual(await shown(), ['SC-003', 'SC-003', 'SC-003']);
  assert.equal(await page.textContent('.shown'), '3');
  await page.click('.filters .fbtn[data-f="実行前"]');
  assert.equal((await shown()).length, 3);
  await page.click('.filters .fbtn[data-f="合格"]');
  assert.equal((await shown()).length, 0);
  assert.equal(await page.evaluate(() => document.querySelector('.none-row').hidden), false);
  await page.click('.filters .fbtn[data-f="すべて"]');
  await page.selectOption('.sc-select', '');
  assert.equal((await shown()).length, 12);
  await page.close();
});
