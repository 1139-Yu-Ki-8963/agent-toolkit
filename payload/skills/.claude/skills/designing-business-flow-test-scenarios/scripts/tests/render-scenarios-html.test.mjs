#!/usr/bin/env node
// 目的: render-scenarios-html.js が、シナリオの JSON(結合と総合の見本)から、シナリオの ID と名前と流れの段と網羅の × の行と仮に決めた点と指摘を持つ HTML を書き、単体・結合・総合の切り替えを持たず、同じ入力から同じ中身を書き、外れた JSON と引数の誤りで何も書かないことを、ブラウザなしで確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../render-scenarios-html.js、受注の見本/シナリオ-結合.json、受注の見本/シナリオ-総合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const render = path.join(skill, 'scripts', 'render-scenarios-html.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-scenarios-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const sample = (stage) => path.join(here, '受注の見本', `シナリオ-${stage}.json`);
const run = (...args) => spawnSync(process.execPath, [render, ...args], { encoding: 'utf8' });
const strip = (s) => s.replace(/&amp;/g, '&');

for (const stage of ['結合', '総合']) {
  const json = JSON.parse(fs.readFileSync(sample(stage), 'utf8'));
  const out = path.join(tmp, `${stage}.html`);
  const r = run(sample(stage), out);
  const html = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';

  test(`${stage}: HTML を書く(終了コード 0)`, () => { assert.equal(r.status, 0, r.stderr); assert.ok(html.startsWith('<!doctype html>')); });

  test(`${stage}: シナリオの ID と名前と流れの段と出典と、網羅の × の行と、仮に決めた点と、指摘が、HTML にある`, () => {
    for (const sc of json['シナリオ']) {
      assert.ok(html.includes(sc['ID']), `${sc['ID']} がない`);
      assert.ok(strip(html).includes(sc['名前']), `${sc['名前']} がない`);
      for (const step of sc['流れ']) assert.ok(strip(html).includes(step['名前']), `流れの段 ${step['名前']} がない`);
      for (const o of sc['出典']) assert.ok(html.includes(`${path.basename(o['ファイル'])} ${o['行の範囲']} 行`), `出典 ${o['ファイル']} がない`);
    }
    assert.ok(html.includes('出荷指示メールが届かなかったとき'), '網羅の × の行がない');
    for (const row of json['節']['仮に決めた点']) assert.ok(html.includes(`仮-${row['番号']}`), `仮-${row['番号']} がない`);
    for (const f of json['節']['業務の資料への指摘']) assert.ok(html.includes(`id="指摘-${f['番号']}"`), `指摘-${f['番号']} がない`);
  });

  test(`${stage}: サイドバーの頭は、小さい字「シナリオ」、名前、工程の印と回の印で、項目は 今回の状態、シナリオ、網羅の表 と まとまり「シナリオの補足」と 記録、読み方`, () => {
    const side = html.match(/<nav class="side"[\s\S]*?<\/nav>/)[0];
    assert.ok(side.includes('<div class="stitle">シナリオ</div>'));
    assert.ok(side.includes(`<div class="ssub"><span class="spill">${stage}</span><span class="spill">1 回目</span></div>`));
    const items = [...side.matchAll(/<a class="item[^"]*" href="#(\w+)"[^>]*><span>([^<]*)<\/span>(?:<span class="cnt[^"]*">(\d+)<\/span>)?/g)].map((m) => `${m[2]}:${m[3] ?? ''}`);
    assert.deepEqual(items, ['今回の状態:', `シナリオ:${json['シナリオ'].length}`, `網羅の表:${json['節']['網羅'].length}`, `仮に決めた点:${json['節']['仮に決めた点'].length}`, `足りない箇所:${json['節']['足りない箇所'].length}`, `業務の資料への指摘:${json['節']['業務の資料への指摘'].length}`, `読んだ範囲:${json['節']['読んだ範囲']['ファイル'].length}`, '記録:', '読み方:']);
    assert.ok(side.indexOf('<div class="grp">シナリオの補足</div>') > side.indexOf('網羅の表'));
    assert.ok(side.indexOf('<div class="sfoot">') > side.indexOf('読んだ範囲'));
  });

  test(`${stage}: 上の帯は、名前、「${stage}のシナリオ」の印、業務の資料のファイル名、次に作るテストケースの HTML の名前を持つ`, () => {
    const band = html.match(/<div class="sec so-card scopebar"[\s\S]*?<\/div>/)[0];
    assert.ok(band.includes(`${stage}のシナリオ`));
    for (const f of json['業務の資料']) assert.ok(band.includes(path.basename(f)));
    assert.ok(band.includes(`テスト仕様書-${stage}.html`));
  });

  test(`${stage}: 単体・結合・総合の切り替えがない`, () => {
    assert.ok(!/class="swrow|class="sw[ "]|data-s="/.test(html));
    const side = html.match(/<nav class="side"[\s\S]*?<\/nav>/)[0].replace(/<[^>]+>/g, ' ');
    const others = ['単体', '結合', '総合'].filter((w) => w !== stage);
    for (const w of others) assert.ok(!side.includes(w), `サイドバーに ${w} がある`);
  });

  test(`${stage}: シナリオの一覧の見出しは ID、名前、種類、担い手、段、仮。1 行ごとに、閉じた流れの行がある`, () => {
    const head = html.match(/<table class="mx scn">[\s\S]*?<\/thead>/)[0].replace(/<[^>]+>/g, ',').replace(/,+/g, ',');
    assert.equal(head, ',ID,名前,種類,担い手,段,仮,');
    assert.equal((html.match(/<tr class="scn-row"[^>]*aria-expanded="false"/g) || []).length, json['シナリオ'].length);
    assert.equal((html.match(/<tr class="scn-flow"[^>]* hidden>/g) || []).length, json['シナリオ'].length);
  });

  test(`${stage}: 同じ入力から、同じ中身を書く`, () => {
    const again = path.join(tmp, `${stage}-2.html`);
    assert.equal(run(sample(stage), again).status, 0);
    assert.ok(fs.readFileSync(again).equals(fs.readFileSync(out)));
  });
}

test('旧い形の JSON(テストケースの JSON)は、HTML を書かず、終了コード 1 と理由を出す', () => {
  const o = JSON.parse(fs.readFileSync(sample('結合'), 'utf8'));
  o['テストケース'] = [];
  o['テストベース'] = ['a.md'];
  const bad = path.join(tmp, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify(o));
  const out = path.join(tmp, 'bad.html');
  const r = run(bad, out);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('理由: ') && r.stderr.includes('ユーザーが次にすること: '));
  assert.ok(!fs.existsSync(out));
});
test('読めない JSON は終了コード 1、引数の誤りは終了コード 2', () => {
  assert.equal(run(path.join(tmp, 'ない.json'), path.join(tmp, 'x.html')).status, 1);
  assert.equal(run('x').status, 2);
  assert.equal(run().status, 2);
});
