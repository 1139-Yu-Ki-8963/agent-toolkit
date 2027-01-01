#!/usr/bin/env node
// 目的: render-html.js が、テストケース 1,500 件とシナリオ 150 件(30 業務、6 ドメイン)を持つ架空のテストケースの JSON から書いた HTML が、幅 1280px で、開くまでと、業務で絞り込む操作と、モーダルを開く操作が、それぞれ 2 秒以内に終わるかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、../check-scenarios-json.js、../shared/まとめ.sql/テストケース.sql、./scenario-fixtures.js、./visual-check.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-large.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright の置き場を入れる)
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
const { validate: validateScenarios } = require('./呼び方.mjs');
const { refreshIdentities, refreshScenarioIdentities } = require('./enrich-fixtures.js');
const { validate: validateCases } = require('./テストケースの確かめ.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-large-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const LIMIT_MS = 2000;
const clone = (o) => JSON.parse(JSON.stringify(o));
const pad = (n) => String(n).padStart(3, '0');

// シナリオ 150 件(30 業務、6 ドメイン。1 業務が 5 件)と、シナリオごとに 10 件、合計 1,500 件のテストケース
function build() {
  const S = scenarioJson('結合');
  const baseScn = S.シナリオ;
  const scenarios = [];
  for (let i = 1; i <= 150; i++) {
    const s = clone(baseScn[(i - 1) % baseScn.length]);
    const biz = Math.ceil(i / 5);
    s.ID = 'SC-' + pad(i);
    s.名前 = '業務' + pad(biz) + 'のシナリオ ' + i;
    s.業務 = '業務' + pad(biz);
    s.ドメイン = 'ドメイン' + Math.ceil(biz / 5);
    scenarios.push(s);
  }
  S.シナリオ = scenarios;
  S.数えた流れ = scenarios.map((s, i) => ({ ...S.数えた流れ[i % baseScn.length], 番号: i + 1, 流れ: s.名前, シナリオ: s.ID }));
  refreshScenarioIdentities(S);
  const J = withCases('結合');
  const baseCases = J.テストケース;
  const cases = [];
  for (let i = 1; i <= 1500; i++) {
    const c = clone(baseCases[(i - 1) % baseCases.length]);
    const sc = scenarios[Math.floor((i - 1) / 10)];
    c.ID = 'TC-' + pad(i);
    c.シナリオ = sc.ID;
    c.業務 = sc.業務;
    c.確かめること = sc.名前 + ' の ' + c.確かめること;
    c.シナリオの識別 = sc.識別;
    cases.push(c);
  }
  J.テストケース = cases;
  refreshIdentities(J);
  return { S, J };
}

test('大きさの確かめ: 1,500 件と 150 件の架空の JSON が、形の検査を通る', () => {
  const { S, J } = build();
  assert.deepEqual(validateScenarios(S), []);
  assert.deepEqual(validateCases(J), []);
  assert.equal(S.シナリオ.length, 150);
  assert.equal(J.テストケース.length, 1500);
  assert.equal(new Set(J.テストケース.map((c) => c.業務)).size, 30);
});

test('幅 1280px で、開くまでと、業務で絞り込む操作と、モーダルを開く操作が、それぞれ 2 秒以内', { skip }, async () => {
  const { S, J } = build();
  fs.writeFileSync(path.join(tmp, 'シナリオ-結合.json'), JSON.stringify(S));
  const j = path.join(tmp, 'テストケース-結合.json');
  fs.writeFileSync(j, JSON.stringify(J));
  const out = path.join(tmp, 'テスト仕様書-結合.html');
  const r = spawnSync(process.execPath, [path.join(skill, 'scripts', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(skill, 'scripts', 'shared/テスト仕様書/画面.json'), j, out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const t0 = Date.now();
  await page.goto(pathToFileURL(out).href + '#cases-結合');
  await page.waitForSelector('.tc-row');
  const open = Date.now() - t0;
  const t1 = Date.now();
  await page.selectOption('.biz-select', '業務007');
  const n = await page.evaluate(() => [...document.querySelectorAll('.tc-row')].filter((x) => !x.hidden).length);
  const filter = Date.now() - t1;
  assert.equal(n, 50);
  assert.equal(await page.evaluate(() => document.querySelector('.sc-select').options.length), 6);
  const t2 = Date.now();
  await page.click('.tc-row:not([hidden]) td.ck');
  await page.waitForSelector('dialog[open] .m-id');
  const modal = Date.now() - t2;
  console.log(`開くまで ${open}ms、業務で絞り込む ${filter}ms、モーダルを開く ${modal}ms`);
  await page.close();
  assert.ok(open <= LIMIT_MS, `開くまで ${open}ms`);
  assert.ok(filter <= LIMIT_MS, `絞り込み ${filter}ms`);
  assert.ok(modal <= LIMIT_MS, `モーダル ${modal}ms`);
});
