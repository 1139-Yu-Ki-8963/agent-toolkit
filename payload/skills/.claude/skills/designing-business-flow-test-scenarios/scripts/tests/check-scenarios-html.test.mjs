#!/usr/bin/env node
// 目的: render-scenarios-html.js が、シナリオの JSON の見本(結合と総合)から書いた HTML を、ブラウザで、幅 1280px と 375px、明るい表示と暗い表示で開き、共通の見た目の決まり(白い枠、枠を重ねない、札のコントラスト比、「-」とファイルの場所を出さない、375px の横はみ出し)の違反が 0 件であること、check-scenarios-html.js が、1 行を押すと流れが開くこと、単体・結合・総合の切り替えがないこと、横はみ出しがないことを確かめて通すこと、壊した HTML を外れにすることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../render-scenarios-html.js、./check-scenarios-html.js、./visual-check.mjs、受注の見本/シナリオ-結合.json、受注の見本/シナリオ-総合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/check-scenarios-html.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright-core の置き場、PLAYWRIGHT_BROWSERS_PATH にブラウザの置き場を入れる)
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { auditFile, launch, loadPlaywright } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-scenarios-html-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright-core の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

// 「販売と在庫」は、2 つのドメインに 4 つの業務を持つ結合の見本。ほかは受注だけの見本(ドメインなし)
const sample = (stage) => (stage === '販売と在庫' ? path.join(here, '販売と在庫の見本', 'シナリオ-結合.json') : path.join(here, '受注の見本', `シナリオ-${stage}.json`));
const make = (stage, name = stage) => {
  const out = path.join(tmp, `${name}.html`);
  const r = spawnSync(process.execPath, [path.join(skill, 'scripts', '../../共通/scripts/shared', 'HTMLを作る.mjs'), path.join(skill, 'assets', 'シナリオの画面.json'), sample(stage), out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return out;
};
const check = (stage, html) => spawnSync(process.execPath, [path.join(skill, 'scripts', 'tests', 'check-scenarios-html.js'), sample(stage), html], { encoding: 'utf8', env: process.env });

for (const stage of ['結合', '総合', '販売と在庫']) {
  test(`${stage}: 書いた HTML は、幅 1280px と 375px、明るい表示と暗い表示で、共通の見た目の決まりの違反が 0 件`, { skip }, async () => {
    const v = await auditFile(pw, browser, make(stage));
    assert.deepEqual(v.map((x) => x.width + 'px ' + x.scheme + ' ' + x.check + ' ' + x.where + ' ' + x.text), []);
  });

  test(`${stage}: check-scenarios-html.js が、1 行を押すと流れが開くこと、切り替えがないこと、幅 375px と 1280px で横にはみ出さないことを確かめて、終了コード 0 を返す`, { skip }, () => {
    const r = check(stage, make(stage, `${stage}-check`));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(r.stdout.startsWith('問題なし:'));
  });
}

test('check-scenarios-html.js は、単体・結合・総合の切り替えがある HTML、シナリオの行が足りない HTML、JSON と違うデータの HTML を、終了コード 1 にする', { skip }, () => {
  const html = fs.readFileSync(make('結合', 'base'), 'utf8');
  const bad = (name, text) => { const f = path.join(tmp, name + '.html'); fs.writeFileSync(f, text); return check('結合', f); };
  let r = bad('switch', html.replace('<div class="ssub">', '<div class="swrow"><a class="sw" data-s="単体" href="#scn">単体</a></div><div class="ssub">'));
  assert.equal(r.status, 1); assert.ok(r.stdout.includes('切り替え'), r.stdout);
  // 一覧の行と流れの行を 1 組だけ消して、件数の違いを見つけるかを見る
  r = bad('rows', html.replace(/<tr class="scn-row"[\s\S]*?<\/tr>\s*<tr class="scn-flow"[\s\S]*?<\/tr>/, ''));
  assert.equal(r.status, 1); assert.ok(r.stdout.includes('件数'), r.stdout);
  r = bad('data', html.replace('"確かめる範囲":"', '"確かめる範囲":"違う'));
  assert.equal(r.status, 1); assert.ok(r.stdout.includes('データ'), r.stdout);
  r = bad('link', html.replace('</main>', '<a href="#ない先">x</a></main>'));
  assert.equal(r.status, 1); assert.ok(r.stdout.includes('リンク'), r.stdout);
});

test('check-scenarios-html.js は、業務の絞り込みが効かない HTML と、行が別の業務の塊にある HTML を、終了コード 1 にする', { skip }, () => {
  const base = fs.readFileSync(make('販売と在庫', 'filt'), 'utf8');
  const nofilt = path.join(tmp, 'nofilt.html');
  fs.writeFileSync(nofilt, base.replace("document.addEventListener('change',", "document.addEventListener('changeX',"));
  let r = check('販売と在庫', nofilt);
  assert.equal(r.status, 1); assert.ok(r.stdout.includes('絞り込み'), r.stdout);
  const moved = path.join(tmp, 'moved.html');
  // 業務の見出しの 1 つだけを書き換えて、ほかの箇所を変えずに外れを作る
  fs.writeFileSync(moved, base.replace(/(<details class="grp bgrp" open data-dom="d0" data-biz="d0b0">[\s\S]*?<\/details>)/, (m) => m.replace('<summary><b>受注</b>', '<summary><b>返品</b>')));
  r = check('販売と在庫', moved);
  assert.equal(r.status, 1); assert.ok(r.stdout.includes('塊'), r.stdout);
});

test('check-scenarios-html.js は、行を押しても流れが開かない HTML を、終了コード 1 にする', { skip }, () => {
  const html = fs.readFileSync(make('結合', 'noclick'), 'utf8');
  const broken = [
    ["if(r&&!e.target.closest('a,button'))SO.disclosure.toggle(r.querySelector('.scn-open'));", '', 'の行を押しても、流れが開かない'],
    ["if (el && !(e.target.closest('a') && el !== e.target.closest('a'))) toggle(el);", '', 'Enter を押しても、流れが開かない'],
    ["r.querySelector('.scn-open').getAttribute('aria-expanded')!=='true'", "r.getAttribute('aria-expanded')!=='true'", 'aria-expanded と食い違う'],
  ];
  broken.forEach(([from, to, expected], i) => {
    assert.ok(html.includes(from), from);
    const f = path.join(tmp, 'noclick-bad' + i + '.html');
    fs.writeFileSync(f, html.replace(from, to));
    const r = check('結合', f);
    assert.equal(r.status, 1, r.stdout);
    assert.ok(r.stdout.includes(expected), r.stdout);
  });
});

test('check-scenarios-html.js は、引数の誤りで終了コード 2、読めない JSON で終了コード 4 を返す(ブラウザは使わない)', () => {
  const script = path.join(skill, 'scripts', 'tests', 'check-scenarios-html.js');
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, 'ない.json'), path.join(tmp, 'ない.html')], { encoding: 'utf8' }).status, 4);
});
