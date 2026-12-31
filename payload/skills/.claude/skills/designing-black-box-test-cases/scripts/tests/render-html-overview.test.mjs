#!/usr/bin/env node
// 目的: テスト仕様書の画面の、表題の名前、概要とテストケースの画面の中身と並び、一覧の列、表の折り返し、資料の title、テストの種類の必須の決まりを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js と ../決まり/仕様書の確かめ.sql と ../仕様書をブラウザで測る.js と ../shared/テストケース.sql と ../決まり/チャットの報告.sql、./scenario-fixtures.js、./種類の見本/、./見本の JSON/テストケース-単体.json、../../../共通/references/テストの種類.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { argv } from './呼び方.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { launch, loadPlaywright } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const 確かめ = createRequire(import.meta.url)('./仕様書の確かめの呼び方.js');
const skill = path.join(here, '..', '..');
const require = createRequire(import.meta.url);
const { scenarioJson, withCases } = require('./scenario-fixtures.js');
const { validate } = require('./テストケースの確かめ.js');
const script = (n) => path.join(skill, 'scripts', n);
const node = (...a) => spawnSync(process.execPath, a, { encoding: 'utf8' });
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-overview-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const clone = (o) => JSON.parse(JSON.stringify(o));
let n = 0;
// JSON と、あればシナリオの JSON を同じフォルダに書き、HTML を作る
function render(J, sc) {
  const dir = path.join(tmp, 'd' + ++n);
  fs.mkdirSync(dir, { recursive: true });
  const json = path.join(dir, 'テストケース-' + J.工程 + '.json');
  fs.writeFileSync(json, JSON.stringify(J));
  if (sc) fs.writeFileSync(path.join(dir, J.シナリオのファイル), JSON.stringify(sc));
  const out = path.join(dir, 'out.html');
  const r = node(script('../../共通/scripts/shared/HTMLを作る.mjs'), script('shared/テスト仕様書/画面.json'), json, out);
  assert.equal(r.status, 0, r.stderr);
  return { html: fs.readFileSync(out, 'utf8'), json, out };
}
const unit = () => JSON.parse(fs.readFileSync(path.join(here, '見本の JSON', 'テストケース-単体.json'), 'utf8'));
const view = (html, id) => (html.match(new RegExp('<section class="view" id="' + id + '"[\\s\\S]*?</section>')) || [''])[0];
const head = (html) => ((html.match(/<table[^>]*data-sec="一覧"[\s\S]*?<\/thead>/) || [''])[0]).replace(/<[^>]+>/g, ',').replace(/,+/g, ',');
const sname = (html) => (html.match(/<div class="sname" title="([^"]*)"/) || [])[1];
const title = (html) => (html.match(/<title>([^<]*)<\/title>/) || [])[1];
// シナリオの業務の名前を、与えた順に割り当てる
function named(names) {
  const sc = scenarioJson('結合');
  sc.シナリオ.forEach((s, i) => { s.業務 = names[i % names.length]; });
  const J = withCases('結合');
  J.テストケース.forEach((c) => { c.業務 = sc.シナリオ.find((s) => s.ID === c.シナリオ).業務; });
  return { J, sc };
}

test('表題、サイドバー、帯、範囲の枠の名前は、業務の名前で、4 つ以上は「ほか」でまとめ、業務がなければテストベースの名前', { skip: AJV_SKIP }, () => {
  const two = named(['受注', '出荷']);
  const a = render(two.J, two.sc).html;
  assert.equal(title(a), '受注・出荷のテスト仕様書(結合)');
  assert.equal(sname(a), '受注・出荷');
  assert.ok(a.includes('<b class="sb-name">受注・出荷</b>') && a.includes('<h2 class="scope-name">受注・出荷</h2>'));
  const five = named(['受注', '出荷', '販売', '在庫', '返品']);
  assert.equal(sname(render(five.J, five.sc).html), '受注 ほか 4 業務');
  const u = unit();
  assert.equal(title(render(u).html), sname(render(u).html) + 'のテスト仕様書(単体)');
});

test('集計の箱と式の注は概要に移り、テストケースの画面の頭は 1 行で、種類のカードと「表示 n 件」の行はない', { skip: AJV_SKIP }, () => {
  const html = render(withCases('結合'), scenarioJson('結合')).html;
  const state = view(html, 'state-結合'), cases = view(html, 'cases-結合');
  assert.ok(state.includes('data-stat="消化率"') && state.includes('消化率は'));
  assert.ok(!cases.includes('data-stat=') && !cases.includes('消化率は') && !html.includes('class="tcard"') && !/表示 <b/.test(cases));
  assert.ok(cases.includes('12 件のうち <span class="shown">12</span> 件を表示 ・ 実行済み 0 件(消化率 0%)'));
  assert.ok(cases.indexOf('class="tpills"') < cases.indexOf('class="toolrow"') && cases.indexOf('class="toolrow"') < cases.indexOf('data-sec="一覧"'));
});

test('結果が 1 種類なら結果のボタンを隠し、業務が 1 つなら業務の選択と塊の頭の行と列「業務」を出さない。結合は 0 件の種類も出す', { skip: AJV_SKIP }, () => {
  const one = named(['受注']);
  const html = render(one.J, one.sc).html;
  assert.match(html, /<div class="filters" role="group" aria-label="結果で絞り込む" hidden>/);
  assert.match(html, /<label class="scn-pick" hidden>業務 /);
  assert.match(html, /<tr class="biz-head" hidden>/);
  assert.equal(head(html), ',ID,種類,シナリオ,確かめること,結果,');
  assert.match(html, /<th class="nw c-type">種類<\/th><th class="nw c-scn">シナリオ<\/th>/);
  const pills = [...html.matchAll(/<button type="button" class="tbtn"[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  assert.deepEqual(pills, ['すべて 12', 'インターフェース 12', '画面の業務の流れ 0', 'バッチ・外部 I/F 0']);
});

test('画面の名前は「概要」で、次にすること、前の回、回、まだ流していない、の字を持たない', { skip: AJV_SKIP }, () => {
  const html = render(withCases('結合'), scenarioJson('結合')).html;
  assert.ok(html.includes('<span>概要</span>') && html.includes('テストケースの件数と結果、確認が要る点の件数。'));
  assert.ok(html.includes('の JSON の、確かめる範囲。</p>') && html.includes('「概要」で、テストケースの件数と、確認が要る点の件数を見る。'));
  const seen = html.replace(/<script[\s\S]*?<\/script>/g, '');
  for (const bad of ['今回の状態', 'もう一度流す', '回目', '前の回', 'スキルを流し直す', 'チャットで伝える', 'まだ流していない', '次の回に']) assert.ok(!seen.includes(bad), bad);
});

test('資料の場所の title は、フォルダを除いたファイルの名前だけ', { skip: AJV_SKIP }, () => {
  const u = unit();
  const html = render(u).html;
  const titles = [...html.matchAll(/<span class="path" title="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(titles.length > 0);
  assert.deepEqual(titles.filter((t) => t.includes('/')), []);
});

test('概要は、範囲の枠、見出し「結果」の集計の箱と注、見出し「確認が要る点」の 2 つの箱、種類ごとの表、業務ごとの表の順に並ぶ', { skip: AJV_SKIP }, () => {
  const state = view(render(withCases('結合'), scenarioJson('結合')).html, 'state-結合');
  const at = ['data-scope="card"', '>結果</h2>', 'class="kpis sum"', '消化率は', '>確認が要る点</h2>', 'class="kpis two"', 'data-sec="種類ごとの件数"', 'data-sec="業務ごとの件数"'].map((k) => state.indexOf(k));
  assert.ok(at.every((x) => x >= 0), at.join());
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test('幅 761px 以上は表の見出しと種類の印が 1 行で、760px 以下は列「種類」「シナリオ」を出さず、概要の表は枠からはみ出さない', { skip: skip || AJV_SKIP }, async () => {
  const two = named(['受注', '出荷']);
  const { out } = render(two.J, two.sc);
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(pathToFileURL(out).href + '#cases-結合');
  const style = () => page.evaluate(() => ({ th: getComputedStyle(document.querySelector('.tcl thead th')).whiteSpace, pill: getComputedStyle(document.querySelector('.tcl .tpill')).whiteSpace, type: getComputedStyle(document.querySelector('.tcl td.c-type')).display, scn: getComputedStyle(document.querySelector('.tcl th.c-scn')).display }));
  assert.deepEqual(await style(), { th: 'nowrap', pill: 'nowrap', type: 'table-cell', scn: 'table-cell' });
  await page.setViewportSize({ width: 375, height: 900 });
  assert.deepEqual(await page.evaluate(() => [getComputedStyle(document.querySelector('.tcl td.c-type')).display, getComputedStyle(document.querySelector('.tcl th.c-scn')).display]), ['none', 'none']);
  await page.evaluate(() => { location.hash = 'state-結合'; });
  await page.waitForTimeout(50);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#state-結合 .mx.sumt')].map((t) => [t.scrollWidth <= t.parentElement.clientWidth, getComputedStyle(t.querySelector('tbody td')).whiteSpace])), [[true, 'nowrap'], [true, 'nowrap']]);
  await page.close();
});

test('仕様書の確かめ は、2 行になった表の見出しと、流す人向けの語を外れにする', { skip: skip || AJV_SKIP }, () => {
  const two = named(['受注', '出荷']);
  const { json, out, html } = render(two.J, two.sc);
  const ok = node(...確かめ(json, out));
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const bad = out.replace(/\.html$/, '-bad.html');
  const two_lines = html.replace('<th class="ck">確かめること</th>', '<th class="ck">確かめること<br>(補足)</th>');
  fs.writeFileSync(bad, two_lines.replace(/(<section class="view" id="state-結合"[\s\S]*?<p class="lead">)/, '$1前の回'));
  const r = node(...確かめ(json, bad));
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /折り返し: /);
  assert.match(r.stdout, /「前の回」がある/);
});

test('結合と総合のテストケースは、テストの種類.md の表の名前を持たないと外れ。単体は欄がなくても通る', () => {
  for (const stage of ['結合', '総合']) {
    const ok = withCases(stage);
    assert.deepEqual(validate(ok), []);
    for (const value of [undefined, '表にない種類', stage === '結合' ? '業務シナリオ' : 'インターフェーステスト']) {
      const J = clone(ok);
      J.テストケース[0].テストの種類 = value;
      if (value === undefined) delete J.テストケース[0].テストの種類;
      assert.ok(validate(J).some((m) => JSON.stringify(m).includes('テストの種類')), stage + ' ' + value);
    }
  }
  assert.deepEqual(validate(unit()), []);
});

test('結合のチャットの報告は、テストケースが 0 件の種類の名前を出し、単体は出さない', () => {
  const dir = path.join(tmp, 'report'); fs.mkdirSync(dir, { recursive: true });
  const S = scenarioJson('結合');
  fs.writeFileSync(path.join(dir, 'シナリオ-結合.json'), JSON.stringify(S));
  for (const p of S.確定した置き場) { fs.mkdirSync(path.dirname(path.join(dir, p.ファイル)), { recursive: true }); fs.writeFileSync(path.join(dir, p.ファイル), '行\n'.repeat(20)); }
  const run = (J) => { const f = path.join(dir, 'テストケース-' + J.工程 + '.json'); fs.writeFileSync(f, JSON.stringify(J)); const r = node(...argv(path.dirname(script('render-html.js')), 'show-report.mjs', [f, path.join(dir, 'a.html'), '問題なし', '--root', dir])); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  assert.match(run(withCases('結合')), /- テストケースが 0 件のテストの種類: .*シナリオテスト\(画面の業務の流れ\).*シナリオテスト\(バッチ・外部 I\/F\)/);
  assert.ok(!run(unit()).includes('0 件のテストの種類'));
});
