#!/usr/bin/env node
// 目的: 仕様書の確かめ が流す人向けの語を決まった文の中だけで探すことと、render-html.js の記録の画面のテストベースの一覧がファイル名だけであることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 見本の JSON/テストケース-結果-単体.json、../render-html.js、../決まり/まとめ.sql/仕様書の確かめ.sql、../仕様書をブラウザで測る.js、../shared/まとめ.sql/テストケース.sql、./visual-check.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので、ブラウザで開く確かめだけを飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-words.test.mjs
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { launch, loadPlaywright } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const 確かめ = createRequire(import.meta.url)('./仕様書の確かめの呼び方.js');
const { assignIdentities } = createRequire(import.meta.url)('./テストケースの確かめ.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-words-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright-core の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const base = JSON.parse(fs.readFileSync(path.join(here, '見本の JSON', 'テストケース-結果-単体.json'), 'utf8'));
function render(name, edit) {
  const d = JSON.parse(JSON.stringify(base));
  edit(d);
  const ids = assignIdentities(d.テストケース, 'テストケース');
  d.テストケース.forEach((t, i) => { t.識別 = ids[i]; });
  const j = path.join(tmp, name + '.json'), h = path.join(tmp, name + '.html');
  fs.writeFileSync(j, JSON.stringify(d));
  const r = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(here, '..', 'shared/テスト仕様書/画面.json'), j, h], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { j, h, html: fs.readFileSync(h, 'utf8') };
}
const check = (j, h) => spawnSync(process.execPath, 確かめ(j, h), { encoding: 'utf8', env: process.env });
const WORD = '第 1 回目のみ受付';

test('資料と JSON から来る文の「回目」は外れにせず、概要の画面に足した「1 回目」は外れにする', { skip }, () => {
  const { j, h, html } = render('words', (d) => {
    const c = d.テストケース[0];
    c.確かめること += '(' + WORD + ')';
    c.手順[0].手順 += WORD + '。';
    c.手順[1].期待結果 += WORD + '。';
  });
  let r = check(j, h);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const added = html.replace(/(<section class="view" id="state-単体"[\s\S]*?<p class="lead">)/, '$11 回目');
  assert.notEqual(added, html);
  fs.writeFileSync(h, added);
  r = check(j, h);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.ok(r.stdout.includes('回目'), r.stdout);
});

test('記録の画面の見える文は、テストベースのフォルダを出さず、ファイル名を出す', () => {
  const { html } = render('record', (d) => { d.テストベース = ['/work/甲/流れ/受注.md']; });
  const text = html.match(/<section class="view" id="record-単体"[\s\S]*?<\/section>/)[0].replace(/<[^>]+>/g, ' ');
  assert.ok(!text.includes('/work/'), text);
  assert.ok(text.includes('受注.md'), text);
});
