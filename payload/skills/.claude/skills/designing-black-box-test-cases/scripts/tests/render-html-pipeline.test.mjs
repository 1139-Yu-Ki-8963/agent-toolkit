#!/usr/bin/env node
// 目的: 販売と在庫の 2 ドメイン、受注、出荷、返品、棚卸の 4 業務を持つ架空のシナリオの JSON を入力にして、take-scenario-parts.js、write-test-cases-json.js、check-scenario-links.js、render-html.js、仕様書の確かめ を順に流し、テストケースの JSON にシナリオの配列が無いこと、すべてのテストケースがシナリオの ID と業務を持つこと、HTML の業務とシナリオの 2 段の絞り込みが結果の絞り込みと組み合わせて効くこと、幅 1280px と 375px の確かめが通ること、どの HTML にも単体・結合・総合の切り替えが無いことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../take-scenario-parts.js、../write-test-cases-json.js、../check-scenario-links.js、../render-html.js、../決まり/まとめ.sql/仕様書の確かめ.sql、../仕様書をブラウザで測る.js、./scenario-fixtures.js、./pipeline-helpers.js、./visual-check.mjs、../../samples/*.html、../../guide.html
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-pipeline.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright の置き場を入れる)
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
const { casesPart } = require('./pipeline-helpers.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-pipeline-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const node = (s, ...a) => spawnSync(process.execPath, argv(path.join(skill, 'scripts'), path.relative(path.join(skill, 'scripts'), s), a), { encoding: 'utf8' });
import { argv } from './呼び方.mjs';
const script = (n) => path.join(skill, 'scripts', n);
// シナリオ 5 件を、受注(販売)、出荷(販売)、返品(販売)、棚卸(在庫)の 4 業務に分ける
const BIZ = { 'SC-001': ['受注', '販売'], 'SC-002': ['出荷', '販売'], 'SC-003': ['返品', '販売'], 'SC-004': ['棚卸', '在庫'], 'SC-005': ['棚卸', '在庫'] };
const SC = scenarioJson('結合');
SC.シナリオ.forEach((s) => { [s.業務, s.ドメイン] = BIZ[s.ID]; });
require('./enrich-fixtures.js').refreshScenarioIdentities(SC);
const run = (() => {
  const dir = path.join(tmp, 'out');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'シナリオ-結合.json'), JSON.stringify(SC));
  // 指摘が指すテストベースのファイルを、引用の行に引用の文を置いて作る(スクリプトが、ファイルの行から引用を作るため)
  for (const r of SC.節.業務の資料への指摘) {
    const f = path.join(dir, r.ファイル);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const l = Array.from({ length: 60 }, (_, i) => 'テストベースの ' + (i + 1) + ' 行目の文');
    l[r.行 - 1] = r.引用;
    fs.writeFileSync(f, l.join('\n') + '\n');
  }
  const part1 = path.join(dir, 'part1.json');
  assert.equal(node(script('take-scenario-parts.js'), path.join(dir, 'シナリオ-結合.json'), part1, '--chosen', 'すべての候補').status, 0);
  const full = withCases('結合');
  for (const c of full.テストケース) delete c.業務;
  full.テストケース[0].結果 = { 結果: '合格', 実際の結果: ['期待どおりに動いた'], 判定: '一致', 実施日: '2026-01-15', 実施者: 'テストを行う人', 実施した環境: '検証の環境', 証跡: [], 保留の理由: '', 修正の提案: [] };
  const cases = path.join(dir, 'cases.json');
  fs.writeFileSync(cases, JSON.stringify(casesPart(full)));
  const out = path.join(dir, 'テストケース-結合.json');
  const w = node(script('write-test-cases-json.js'), out, part1, cases);
  assert.equal(w.status, 0, w.stderr);
  return { dir, out, html: path.join(dir, 'テスト仕様書-結合.html') };
})();

test('書いたテストケースの JSON は、シナリオの配列を持たず、すべてのテストケースがシナリオの JSON の中のシナリオの ID と業務を持ち、書いた直後の確かめを通る', () => {
  const J = JSON.parse(fs.readFileSync(run.out, 'utf8'));
  assert.equal('シナリオ' in J, false);
  assert.equal(J.シナリオのファイル, 'シナリオ-結合.json');
  assert.equal(J.テストケース.length, 12);
  for (const c of J.テストケース) {
    const s = SC.シナリオ.find((x) => x.ID === c.シナリオ);
    assert.ok(s, c.ID + ' のシナリオの ID がシナリオの JSON にない');
    assert.equal(c.業務, s.業務, c.ID);
  }
  assert.deepEqual([...new Set(J.テストケース.map((c) => c.業務))].sort(), ['出荷', '受注', '棚卸', '返品']);
  const r = node(script('check-scenario-links.js'), run.out);
  assert.equal(r.status, 0, r.stderr);
});

test('書いた JSON の業務を書き換えると、check-scenario-links.js が外れにする', () => {
  const J = JSON.parse(fs.readFileSync(run.out, 'utf8'));
  J.テストケース[0].業務 = '棚卸';
  const p = path.join(run.dir, 'bad.json');
  fs.writeFileSync(p, JSON.stringify(J));
  const r = node(script('check-scenario-links.js'), p);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /TC-001\.業務/);
});

test('HTML を書き、仕様書の確かめ が、幅 1280px と 375px で問題 0 件。共通の見た目の決まりの違反が 0 件', { skip }, async () => {
  const r = node(script('../../共通/scripts/shared/HTMLを作る.mjs'), script('shared/テスト仕様書/画面.json'), run.out, run.html);
  assert.equal(r.status, 0, r.stderr);
  const c = node(...確かめ(run.out, run.html));
  assert.equal(c.status, 0, c.stdout + c.stderr);
  assert.match(c.stdout, /問題なし/);
  const v = await auditFile(pw, browser, run.html);
  assert.deepEqual(v.map((x) => x.width + 'px ' + x.scheme + ' ' + x.check + ' ' + x.where + ' ' + x.text), []);
});

for (const width of [1280, 375]) {
  test(`幅 ${width}px: 業務とシナリオの 2 段の絞り込みと、結果の絞り込みが、組み合わせて効く`, { skip }, async () => {
    if (!fs.existsSync(run.html)) assert.equal(node(script('../../共通/scripts/shared/HTMLを作る.mjs'), script('shared/テスト仕様書/画面.json'), run.out, run.html).status, 0);
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(pathToFileURL(run.html).href + '#cases-結合');
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.tc-row')].filter((r) => !r.hidden).length);
    const opts = () => page.evaluate(() => [...document.querySelector('.sc-select').options].map((o) => o.value));
    assert.equal(await shown(), 12);
    await page.selectOption('.biz-select', '棚卸');
    assert.deepEqual(await opts(), ['', 'SC-004', 'SC-005']);
    assert.equal(await shown(), 3);
    await page.selectOption('.sc-select', 'SC-005');
    assert.equal(await shown(), 1);
    await page.click('.filters .fbtn[data-f="合格"]');
    assert.equal(await shown(), 0);
    await page.click('.filters .fbtn[data-f="実行前"]');
    assert.equal(await shown(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, '横にはみ出す');
    await page.close();
  });
}

test('スキルの見本の HTML と guide.html と、ここで書いた HTML のどれにも、単体・結合・総合の切り替えがない', () => {
  const files = fs.readdirSync(path.join(skill, 'samples')).filter((n) => n.endsWith('.html')).map((n) => path.join(skill, 'samples', n)).concat([path.join(skill, 'guide.html')]);
  assert.ok(files.length >= 3);
  const bad = /class="sw[ "]|data-s="/;
  for (const f of files) assert.ok(!bad.test(fs.readFileSync(f, 'utf8')), f + ' に切り替えが残っている');
  node(script('../../共通/scripts/shared/HTMLを作る.mjs'), script('shared/テスト仕様書/画面.json'), run.out, run.html);
  assert.ok(!bad.test(fs.readFileSync(run.html, 'utf8')));
});
