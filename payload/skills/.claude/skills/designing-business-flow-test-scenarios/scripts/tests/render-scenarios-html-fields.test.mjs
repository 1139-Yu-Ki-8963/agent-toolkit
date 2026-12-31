#!/usr/bin/env node
// 目的: render-scenarios-html.js が、新しい任意の欄(区分、シナリオ文、受け渡すデータ、前と次のシナリオ、出典の区分、条件、業務の結果、覆うもの、覆うべきもの)を持つ JSON から、帯の工程の色と観点の 1 行、結合の区分の切り替えと一覧と詳細、総合の「業務の結果と、結果を左右する条件」の欄と業務の連なりを書き、欄のない古い JSON では、それらを書かず同じ形の一覧にすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../render-scenarios-html.js、新しい欄の見本/シナリオ-結合.json、新しい欄の見本/シナリオ-総合.json、受注の見本/シナリオ-結合.json(古い形)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const render = path.join(here, '..', '../../共通/scripts/shared', 'HTMLを作る.mjs');
const def = path.join(here, '..', '..', 'assets', 'シナリオの画面.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-scn-fields-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const make = (json, name) => { const out = path.join(tmp, name + '.html'); const r = spawnSync(process.execPath, [render, def, json, out], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return fs.readFileSync(out, 'utf8'); };
const newJson = (s) => path.join(here, '新しい欄の見本', `シナリオ-${s}.json`);
// 帯と表は改行を含むので、次の閉じタグまでを、改行を含めて最短で取る。タグは列の区切りに置き換える
const bandOf = (html) => html.match(/<div class="sec so-card scopebar"[\s\S]*?<\/div>/)[0];
const head = (html) => (html.match(/<table class="mx scn2[^"]*">[\s\S]*?<\/thead>/) || [''])[0].replace(/<[^>]+>/g, ',').replace(/,+/g, ',');

test('結合(新しい欄あり): 帯は濃い青の線と印と観点の 1 行を持ち、リンクを持たない', { skip: AJV_SKIP }, () => {
  const html = make(newJson('結合'), 'join');
  const band = bandOf(html);
  assert.ok(band.includes('data-stg="join"') && band.includes('<span class="pill stg-pill">結合のシナリオ</span>'));
  assert.ok(band.includes('このシナリオで見ること:</b> 機能と機能のあいだで、データが正しく渡るか(画面、WF、DB、外部 I/F)'));
  assert.ok(!/<a[ >]/.test(band), '帯はリンクを持たない');
});

test('結合(新しい欄あり): 区分のカードを出さず、区分の件数付きの切り替えだけを持ち、一覧と開いた詳細が決めた並びになる', { skip: AJV_SKIP }, () => {
  const html = make(newJson('結合'), 'join');
  assert.ok(!html.includes('class="kcard"') && !html.includes('data-scope="kubun"') && !html.includes('class="chips"'));
  for (const s of ['すべて 5', '内部結合 4', '外部結合 1']) assert.ok(html.includes('>' + s + '</button>'), s);
  assert.equal(head(html), ',ID,シナリオ文,区分,出典,');
  assert.ok(html.includes('class="srcpill sp-dd">詳細設計</span>'));
  // 最初の流れの行だけを、改行を含めて最短で取り、次の行を混ぜない
  const detail = html.match(/<tr class="scn-flow"[\s\S]*?<\/tr>/)[0];
  assert.deepEqual([...detail.matchAll(/<dt>([^<]*)<\/dt>/g)].map((m) => m[1]), ['始点', '終点', '受け渡すデータ', '受け渡し後の期待結果']);
  assert.ok(!detail.includes('scn-sentence'), '詳細にシナリオ文を出さない');
  assert.ok(detail.indexOf('受け渡し後の期待結果') < detail.indexOf('class="steps2"'));
  assert.ok(html.includes('<span class="gcount">内部結合 4・外部結合 1</span>'), '業務の塊の頭に、区分ごとの件数がある');
});

test('総合(新しい欄あり): 帯は濃い緑、一覧は 4 列、詳細は誰が・どんな状態で・確かめる業務の結果と条件の印、条件の欄は一覧の後ろ', { skip: AJV_SKIP }, () => {
  const html = make(newJson('総合'), 'all');
  assert.ok(bandOf(html).includes('data-stg="all"') && bandOf(html).includes('このシナリオで見ること:</b> 業務の結果が、要件どおりになるか(請求、返金、状態、相手に届くもの)'));
  assert.ok(html.includes('受注の業務の結果と、結果を左右する条件') && html.includes('条件の組み合わせ 1 つが、シナリオ 1 件'));
  // 条件の表だけを、改行を含めて最短で取り、ほかの表を混ぜない
  const cond = html.match(/<table class="mx cond">[\s\S]*?<\/table>/)[0];
  assert.ok(cond.includes('<b>差戻し</b>') && cond.includes('<b>判断前</b>') && cond.includes('<b>承認待ち</b>'));
  assert.ok(!cond.includes('<b>承認</b>') && !cond.includes('<b>取り消さない</b>'), '多数の値は太字にしない');
  assert.ok(cond.includes('<th class="res">業務の結果</th>') && cond.includes('<td class="res">') && /<th class="ctr wrapok">/.test(cond));
  assert.ok(html.includes('.mx.cond .res{min-width:18em;text-align:left}'));
  assert.equal(head(html), ',ID,シナリオ文,出典,前後に連結するシナリオ,');
  assert.ok(html.includes('<td class="chaincol">') && html.includes('.mx td.chaincol{min-width:9em}') && html.includes('.mx.scn2 td.chaincol{width:5.5em;min-width:5.5em;white-space:normal;overflow-wrap:anywhere}'));
  assert.ok(html.includes('前: <a class="mono" href="#sc-001">SC-001</a>') && html.includes('次: <a class="mono" href="#sc-005">SC-005</a>'));
  // 最初の流れの行だけを、改行を含めて最短で取り、次の行を混ぜない
  const detail = html.match(/<tr class="scn-flow"[\s\S]*?<\/tr>/)[0];
  assert.deepEqual([...detail.matchAll(/<dt>([^<]*)<\/dt>/g)].map((m) => m[1]), ['誰が', 'どんな状態で', '確かめる業務の結果']);
  assert.ok(detail.indexOf('class="fc-head"') < detail.indexOf('<dt>誰が') && detail.indexOf('結果を左右する条件') < detail.indexOf('class="steps2"'));
  assert.ok(/<span class="rchip">[^<]+: [^<]+<\/span>/.test(detail));
  assert.ok(html.indexOf('class="scn-row"') < html.indexOf('data-scope="cond"'), '条件の欄は、一覧の後ろ');
  assert.ok(html.includes('class="chain"'));
});

test('欄のない古い JSON: 区分の切り替え、条件の欄、連なりを書かず、一覧は ID とシナリオ文(名前)の列だけで、帯の色と観点の 1 行は書く', { skip: AJV_SKIP }, () => {
  const json = path.join(here, '古い形の見本', 'シナリオ-結合.json');
  const html = make(json, 'old');
  for (const bad of ['class="kcard"', 'class="kpills"', 'class="sec so-card cond-card"', 'class="chain"', 'どこから → どこへ', '渡った先で確かめる', '<th>仮</th>', '<th>段の数</th>']) assert.ok(!html.includes(bad), bad);
  assert.equal(head(html), ',ID,シナリオ文,');
  for (const sc of JSON.parse(fs.readFileSync(json, 'utf8'))['シナリオ']) assert.ok(html.includes('<td class="nw mono">' + sc['ID'] + '</td><td>'), sc['ID']);
  assert.ok(bandOf(html).includes('data-stg="join"'));
});

test('欄のない古い JSON: 検査(決まり/シナリオの確かめ.sql)は、工程ごとの欄が無いことを外れにし、画面の描画は開く', { skip: AJV_SKIP }, () => {
  const old = path.join(here, '古い形の見本', 'シナリオ-結合.json');
  const r = spawnSync(process.execPath, createRequire(import.meta.url)('./シナリオの確かめ.js').command(old), { encoding: 'utf8' });
  assert.equal(r.status, 1);
  for (const k of ['シナリオ文', '区分', '受け渡すデータ']) assert.ok(r.stderr.includes(k), k + ' が外れの行にない');
  assert.ok(make(old, 'old2').includes('<table class="mx scn2 scn-join">'));
});
