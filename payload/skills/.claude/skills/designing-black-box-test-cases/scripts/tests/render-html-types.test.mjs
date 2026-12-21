#!/usr/bin/env node
// 目的: render-html.js が、欄 テストの種類 と 実施方法 を持つ結合と総合の JSON から、帯の工程の色と観点の 1 行と「元にしたシナリオ」の字、欄「テストの種類」のカード、種類の件数付きの切り替えと列「種類」、今回の状態の種類ごとの表、モーダルの行を書き、欄のない古い JSON と単体の JSON には書かないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、種類の見本/(テストケースの JSON とシナリオの JSON、結合と総合)、受注の見本/テストケース-結合.json(古い形)、見本の JSON/テストケース-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const render = path.join(here, '..', 'render-html.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-types-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const make = (json, name) => { const out = path.join(tmp, name + '.html'); const r = spawnSync(process.execPath, [render, json, out, '--yes'], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return fs.readFileSync(out, 'utf8'); };
const typed = (s) => path.join(here, '種類の見本', `テストケース-${s}.json`);
const bandOf = (html) => html.match(/<div class="sec so-card scopebar"[\s\S]*?<\/div>/)[0];
const head = (html) => (html.match(/<table class="mx tcl[^"]*"[\s\S]*?<\/thead>/) || [''])[0].replace(/<[^>]+>/g, ',').replace(/,+/g, ',');
const pressed = (html) => (html.match(/<button type="button" class="tbtn"[^>]*>[^<]*<\/button>/g) || []).map((b) => b.replace(/<[^>]+>/g, ''));

test('結合: 帯と、欄「テストの種類」の 3 枚のカードと、件数付きの切り替えと、列「種類」「実施方法」と、種類ごとの表と、モーダルの行を書く', { skip: AJV_SKIP }, () => {
  const html = make(typed('結合'), 'join');
  const band = bandOf(html);
  assert.ok(band.includes('data-stg="join"') && band.includes('結合テスト</span>') && band.includes('元にしたシナリオ: シナリオ-結合.json(シナリオ 5 件)'));
  assert.ok(band.includes('このテストで見ること:</b> 機能と機能のあいだで、データが正しく渡るか(画面、WF、DB、外部 I/F)'));
  assert.ok(!/<a[ >]/.test(band), '帯はリンクを持たない');
  assert.equal((html.match(/<button type="button" class="tcard"/g) || []).length, 3);
  assert.ok(html.includes('画面・バックエンド・DB の連携。API の要求と応答、DB の更新結果、エラー処理を、正常系と異常系で'));
  assert.deepEqual(pressed(html), ['すべて 12', 'インターフェース 5', '画面の業務の流れ 5', 'バッチ・外部 I/F 2']);
  assert.equal(head(html), ',ID,種類,業務,シナリオ,確かめること,実施方法,結果,実施日,実施者,');
  assert.ok(html.includes('自動(E2E)') && html.includes('手動(スタブ)'));
  const t = html.match(/<table[^>]*data-sec="種類ごとの件数"[\s\S]*?<\/table>/)[0];
  assert.ok(t.includes('<tr><td>インターフェーステスト</td><td class="num">5</td><td class="num">3</td><td class="num">1</td><td class="num">0</td><td class="num">1</td></tr>'));
  assert.ok(html.indexOf('種類ごとの件数') < html.indexOf('業務ごとの件数と結果'), '種類の表は、業務ごとの表の上にある');
  assert.ok(html.includes('<th>テストの種類</th><td>インターフェーステスト</td>') && html.includes('<th>実施方法</th><td>自動(E2E)</td>'));
});

test('総合: 4 枚のカードと、列「条件の組み合わせ」「確かめる業務の結果」を書き、業務の連なりのシナリオに「(前のシナリオ: <ID>)」を添え、列「実施方法」は書かない', { skip: AJV_SKIP }, () => {
  const html = make(typed('総合'), 'all');
  assert.ok(bandOf(html).includes('data-stg="all"'));
  assert.equal((html.match(/<button type="button" class="tcard"/g) || []).length, 4);
  assert.deepEqual(pressed(html), ['すべて 12', '業務シナリオ 4', '業務の連なり 3', '状態の移り変わり 3', '操作をしてよい人 2']);
  assert.equal(head(html), ',ID,種類,業務,シナリオ,条件の組み合わせ,確かめる業務の結果,結果,実施日,実施者,');
  assert.ok(html.includes('(前のシナリオ: SC-001)'));
  // 列「確かめる業務の結果」は、シナリオの JSON の業務の結果を出す。カードの文に、計画書の名前を入れない
  assert.ok(html.includes('<td class="ck">出荷され、当月の請求に載る</td>'));
  assert.ok(html.includes('4 つのテストの種類ごとに、件数と進み具合を出す。押すと、その種類だけに絞る。') && !html.match(/<div class="sec so-card tcards-sec"[\s\S]*?<\/button><\/div><\/div>/)[0].includes('テスト計画書'));
});

test('総合: シナリオの JSON が同じフォルダにないときは、列の名前を「確かめること」にして、テストケースの確かめることを出し、列「条件の組み合わせ」を書かない', { skip: AJV_SKIP }, () => {
  const dir = path.join(tmp, 'no-scn'); fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(typed('総合'), path.join(dir, 'テストケース-総合.json'));
  const html = make(path.join(dir, 'テストケース-総合.json'), 'no-scn');
  assert.equal(head(html), ',ID,種類,業務,シナリオ,確かめること,結果,実施日,実施者,');
  assert.ok(html.includes('受注登録の画面で登録すると、受注登録 API に受注の内容が渡り、受注が作られる'));
  assert.ok(!html.includes('出荷され、当月の請求に載る</td>'));
});

test('欄のない古い結合の JSON と単体の JSON: カード、切り替え、種類の列と表を書かず、今の列で書く', { skip: AJV_SKIP }, () => {
  const old = make(path.join(here, '受注の見本', 'テストケース-結合.json'), 'old');
  const plain = make(path.join(here, '見本の JSON', 'テストケース-単体.json'), 'plain');
  for (const html of [old, plain]) for (const bad of ['class="tcard"', 'class="tbtn"', 'tcards', '種類ごとの件数', '<th>種類</th>', '<th>実施方法</th>']) assert.ok(!html.includes(bad), bad);
  assert.equal(head(old), ',ID,業務,シナリオ,確かめること,結果,実施日,実施者,');
  assert.ok(bandOf(old).includes('data-stg="join"'), '結合の帯は、色と観点の 1 行を持つ');
  assert.ok(!bandOf(plain).includes('data-stg') && !bandOf(plain).includes('このテストで見ること'), '単体の帯は、今のまま');
});
