#!/usr/bin/env node
// 目的: render-html.js が、欄 テストの種類 と 実施方法 を持つ結合と総合の JSON から、帯の工程の色と観点の 1 行と「元にしたシナリオ」の字、種類の件数付きの切り替えと列「種類」、概要の種類ごとの表、モーダルの行を書き、単体の JSON には書かず、欄のない結合の JSON は書かないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、種類の見本/(テストケースの JSON とシナリオの JSON、結合と総合)、受注の見本/テストケース-結合.json(欄を除いて使う)、見本の JSON/テストケース-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const render = [path.join(here, '..', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(here, '..', 'shared/テスト仕様書/画面.json')];
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-types-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const make = (json, name) => { const out = path.join(tmp, name + '.html'); const r = spawnSync(process.execPath, [...render, json, out, '--yes'], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return fs.readFileSync(out, 'utf8'); };
const typed = (s) => path.join(here, '種類の見本', `テストケース-${s}.json`);
const bandOf = (html) => html.match(/<div class="sec so-card scopebar"[\s\S]*?<\/div>/)[0];
const head = (html) => (html.match(/<table class="mx tcl[^"]*"[\s\S]*?<\/thead>/) || [''])[0].replace(/<[^>]+>/g, ',').replace(/,+/g, ',');
const pressed = (html) => (html.match(/<button type="button" class="tbtn"[^>]*>[^<]*<\/button>/g) || []).map((b) => b.replace(/<[^>]+>/g, ''));

test('結合: 帯と、件数付きの切り替えと、列「種類」と、種類ごとの表と、モーダルの行を書く', { skip: AJV_SKIP }, () => {
  const html = make(typed('結合'), 'join');
  const band = bandOf(html);
  assert.ok(band.includes('data-stg="join"') && band.includes('結合テスト</span>') && band.includes('元にしたシナリオ: シナリオ-結合.json(シナリオ 5 件)'));
  assert.ok(band.includes('このテストで見ること:</b> 機能と機能のあいだで、データが正しく渡るか(画面、WF、DB、外部 I/F)'));
  assert.ok(!/<a[ >]/.test(band), '帯はリンクを持たない');
  assert.ok(!html.includes('class="tcard"'), '種類のカードは出さない');
  assert.deepEqual(pressed(html), ['すべて 9', 'インターフェース 4', '画面の業務の流れ 4', 'バッチ・外部 I/F 1']);
  assert.equal(head(html), ',ID,種類,シナリオ,確かめること,結果,');
  assert.ok(html.includes('自動(E2E)') && html.includes('手動(スタブ)'));
  const t = html.match(/<table[^>]*data-sec="種類ごとの件数"[\s\S]*?<\/table>/)[0];
  assert.ok(t.includes('<tr><td>インターフェーステスト</td><td class="num">4</td><td class="num">0</td><td class="num">1</td><td class="num">0</td><td class="num">3</td></tr>'));
  assert.ok(html.indexOf('種類ごとの件数') < html.indexOf('業務ごとの件数と結果'), '種類の表は、業務ごとの表の上にある');
  assert.ok(html.includes('<th>テストの種類</th><td>インターフェーステスト</td>') && html.includes('<th>実施方法</th><td>自動(E2E)</td>'));
});

test('総合: 列「条件の組み合わせ」「確かめる業務の結果」を書き、業務の連なりのシナリオに「(前のシナリオ: <ID>)」を添え、列「実施方法」は書かない', { skip: AJV_SKIP }, () => {
  const html = make(typed('総合'), 'all');
  assert.ok(bandOf(html).includes('data-stg="all"'));
  assert.deepEqual(pressed(html), ['すべて 5', '業務シナリオ 2', '業務の連なり 1', '状態の移り変わり 1', '操作をしてよい人 1']);
  assert.equal(head(html), ',ID,種類,シナリオ,条件の組み合わせ,確かめる業務の結果,結果,');
  assert.ok(html.includes('(前のシナリオ: SC-001)'));
  // 列「確かめる業務の結果」は、シナリオの JSON の業務の結果を出す
  assert.ok(html.includes('<td class="ck">出荷され、当月の請求に載る</td>'));
});

test('総合: シナリオの JSON が同じフォルダにないときは、列の名前を「確かめること」にして、テストケースの確かめることを出し、列「条件の組み合わせ」を書かない', { skip: AJV_SKIP }, () => {
  const dir = path.join(tmp, 'no-scn'); fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(typed('総合'), path.join(dir, 'テストケース-総合.json'));
  const html = make(path.join(dir, 'テストケース-総合.json'), 'no-scn');
  assert.equal(head(html), ',ID,種類,シナリオ,確かめること,結果,');
  assert.ok(html.includes('受注の登録から出荷までの業務の結果が要件どおりになる'));
  assert.ok(!html.includes('出荷され、当月の請求に載る</td>'));
});

test('単体の JSON: カード、切り替え、種類の列と表を書かず、今の列で書く。欄 テストの種類 のない結合の JSON は、書かない', { skip: AJV_SKIP }, () => {
  const plain = make(path.join(here, '見本の JSON', 'テストケース-単体.json'), 'plain');
  for (const bad of ['class="tcard"', 'class="tbtn"', 'tcards', '種類ごとの件数', '<th>種類</th>', '<th>実施方法</th>']) assert.ok(!plain.includes(bad), bad);
  assert.ok(!bandOf(plain).includes('data-stg') && !bandOf(plain).includes('このテストで見ること'), '単体の帯は、今のまま');
  const old = JSON.parse(fs.readFileSync(path.join(here, '受注の見本', 'テストケース-結合.json'), 'utf8'));
  for (const c of old.テストケース) delete c.テストの種類;
  const file = path.join(tmp, 'テストケース-結合.json');
  fs.writeFileSync(file, JSON.stringify(old));
  const r = spawnSync(process.execPath, [...render, file, path.join(tmp, 'old.html')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /テストの種類: 結合のテストケースは、この欄が必須/);
});
