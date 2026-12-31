#!/usr/bin/env node
// 目的: check-scenarios-html.js が流す人向けの言葉を決まった文の所だけで探すことと、記録の画面の業務の資料の一覧がファイル名だけであることと、幅 375px の総合の一覧の「シナリオ文」の列がつぶれた HTML を外れにすることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 受注の見本/シナリオ-総合.json、../render-scenarios-html.js、./check-scenarios-html.js、./visual-check.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので、ブラウザで開く確かめだけを飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/reader-words-and-list.test.mjs
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { launch, loadPlaywright } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'reader-words-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright-core の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const base = JSON.parse(fs.readFileSync(path.join(here, '受注の見本', 'シナリオ-総合.json'), 'utf8'));
function render(name, edit) {
  const d = JSON.parse(JSON.stringify(base));
  edit(d);
  const j = path.join(tmp, name + '.json'), h = path.join(tmp, name + '.html');
  fs.writeFileSync(j, JSON.stringify(d));
  const r = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared', 'HTMLを作る.mjs'), path.join(here, '..', '..', 'assets', 'シナリオの画面.json'), j, h], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { j, h, html: fs.readFileSync(h, 'utf8') };
}
const check = (j, h) => spawnSync(process.execPath, [path.join(here, 'check-scenarios-html.js'), j, h], { encoding: 'utf8', env: process.env });

test('資料と JSON から来る文の「回目」は外れにせず、概要の画面に足した「1 回目」は外れにする', { skip }, () => {
  const { j, h, html } = render('words', (d) => { d.シナリオ[0].シナリオ文 = '第 1 回目のみ受付の注文を出荷まで進める'; });
  let r = check(j, h);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // 画面の説明の文の先頭にだけ、使わない語を足して、見つけるかを見る
  const added = html.replace(/(<section class="view" id="state"[\s\S]*?<p class="lead">)/, '$11 回目');
  assert.notEqual(added, html);
  fs.writeFileSync(h, added);
  r = check(j, h);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.ok(r.stdout.includes('回目'), r.stdout);
});

test('記録の画面の見える文は、業務の資料のフォルダを出さず、ファイル名を出す', { skip: AJV_SKIP }, () => {
  const { html } = render('record', (d) => { d.業務の資料.push('/work/甲/流れ/受注.md'); });
  // 使う人が読む文だけを調べるため、記録の画面を取り出し、タグを除く
  const text = html.match(/<section class="view" id="record"[\s\S]*?<\/section>/)[0].replace(/<[^>]+>/g, ' ');
  assert.ok(!text.includes('/work/'), text);
  assert.ok(text.includes('受注.md'), text);
});

test('幅 375px の総合の一覧で、「シナリオ文」の列が表の幅の半分より狭い HTML は外れにする', { skip }, () => {
  const { j, h, html } = render('narrow', () => {});
  fs.writeFileSync(h, html.replace('</style>', '.mx.scn2 th.chaincol,.mx.scn2 td.chaincol{width:70%!important;min-width:14em!important}</style>'));
  const r = check(j, h);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.ok(r.stdout.includes('列の幅'), r.stdout);
});
