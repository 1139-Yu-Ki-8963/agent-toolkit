#!/usr/bin/env node
// 目的: render-scenarios-html.js が、シナリオの JSON(結合と総合の見本)から、シナリオの ID と名前と流れの段と網羅の × の行と仮に決めた点と指摘を持つ HTML を書き、単体・結合・総合の切り替えを持たず、同じ入力から同じ中身を書き、外れた JSON と引数の誤りで何も書かないことを、ブラウザなしで確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../render-scenarios-html.js、受注の見本/シナリオ-結合.json、受注の見本/シナリオ-総合.json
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
const skill = path.join(here, '..', '..');
const render = path.join(skill, 'scripts', '../../共通/scripts/shared', 'HTMLを作る.mjs');
const def = path.join(skill, 'assets', 'シナリオの画面.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-scenarios-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const sample = (stage) => (stage === '販売と在庫' ? path.join(here, '販売と在庫の見本', 'シナリオ-結合.json') : path.join(here, '受注の見本', `シナリオ-${stage}.json`));
const run = (...args) => spawnSync(process.execPath, [render, def, ...args], { encoding: 'utf8' });
const strip = (s) => s.replace(/&amp;/g, '&');

for (const stage of ['結合', '総合', '販売と在庫']) {
  const shown = stage === '販売と在庫' ? '結合' : stage; // 工程の印に出す語
  const json = JSON.parse(fs.readFileSync(sample(stage), 'utf8'));
  const out = path.join(tmp, `${stage}.html`);
  const r = run(sample(stage), out);
  const html = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';

  test(`${stage}: HTML を書く(終了コード 0)`, { skip: AJV_SKIP }, () => { assert.equal(r.status, 0, r.stderr); assert.ok(html.startsWith('<!doctype html>')); });

  test(`${stage}: 明るい表示と暗い表示の切り替えの JS(../共通/assets/skill-output-theme.js)が、</style> のあとの head の中に入る`, { skip: AJV_SKIP }, () => {
    const js = fs.readFileSync(path.join(skill, 'assets', 'skill-output-theme.js'), 'utf8');
    assert.ok(html.includes('</style>\n<script>\n' + js + '\n</script></head>'));
  });

  test(`${stage}: シナリオの ID と名前と流れの段と出典と、網羅の × の行と、仮に決めた点と、指摘が、HTML にある`, { skip: AJV_SKIP }, () => {
    for (const sc of json['シナリオ']) {
      assert.ok(html.includes(sc['ID']), `${sc['ID']} がない`);
      assert.ok(strip(html).includes(sc['名前']), `${sc['名前']} がない`);
      for (const step of sc['流れ']) assert.ok(strip(html).includes(step['名前']), `流れの段 ${step['名前']} がない`);
      for (const step of sc['流れ']) {
        assert.ok(html.includes(`${path.basename(step['出典']['ファイル'])} ${step['出典']['行の範囲']} 行`), `段の出典 ${step['出典']['ファイル']} がない`);
        if (!step['名前'].includes('仮-')) assert.ok(strip(html).includes(`${step['名前']}<span class="who">(${step['担い手']})</span>`), `段 ${step['名前']} に担い手の括弧がない`);
      }
    }
    if (stage !== '販売と在庫') assert.ok(html.includes('出荷指示メールが届かなかったとき'), '網羅の × の行がない');
    for (const row of json['節']['仮に決めた点']) assert.ok(html.includes(`仮-${row['番号']}`), `仮-${row['番号']} がない`);
    for (const f of json['節']['業務の資料への指摘']) assert.ok(html.includes(`id="指摘-${f['番号']}"`), `指摘-${f['番号']} がない`);
  });

  test(`${stage}: サイドバーの頭は、小さい字「シナリオ」、名前、工程の印で、項目は 概要、シナリオ、網羅の表 と まとまり「シナリオの補足」と 記録、読み方`, { skip: AJV_SKIP }, () => {
    // サイドバーは改行を含むので、閉じタグまでを最短で取り、本文を混ぜない
    const side = html.match(/<nav class="side"[\s\S]*?<\/nav>/)[0];
    assert.ok(side.includes('<div class="stitle">シナリオ</div>'));
    assert.ok(side.includes(`<div class="ssub"><span class="spill">${shown}</span></div>`));
    // サイドバーの項目の名前と件数を、件数の無い項目も落とさずに 1 回で取る
    const items = [...side.matchAll(/<a class="item[^"]*" href="#(\w+)"[^>]*><span>([^<]*)<\/span>(?:<span class="cnt[^"]*">(\d+)<\/span>)?/g)].map((m) => `${m[2]}:${m[3] ?? ''}`);
    assert.deepEqual(items, ['概要:', `シナリオ:${json['シナリオ'].length}`, `網羅の表:${json['節']['網羅'].length}`, `仮に決めた点:${json['節']['仮に決めた点'].length}`, `足りない箇所:${json['節']['足りない箇所'].length}`, `業務の資料への指摘:${json['節']['業務の資料への指摘'].length}`, `読んだ範囲:${json['節']['読んだ範囲']['ファイル'].length}`, `数えた流れと決めごと:${json['数えた流れ'].filter((f) => !f['数える']).length}`, '記録:', '読み方:']);
    assert.ok(side.indexOf('<div class="grp">シナリオの補足</div>') > side.indexOf('網羅の表'));
    assert.ok(side.indexOf('<div class="sfoot">') > side.indexOf('読んだ範囲'));
  });

  test(`${stage}: 上の帯は、名前、「${stage}のシナリオ」の印、業務の資料のファイル名、次に作るテストケースの HTML の名前を持つ`, { skip: AJV_SKIP }, () => {
    // 帯は改行を含むので、閉じタグまでを最短で取り、次の部品を混ぜない
    const band = html.match(/<div class="sec so-card scopebar"[\s\S]*?<\/div>/)[0];
    assert.ok(band.includes(`${shown}のシナリオ`));
    for (const f of json['業務の資料']) assert.ok(band.includes(path.basename(f)));
    assert.ok(band.includes(`次に作るテストケースの HTML: テスト仕様書-${shown}.html`));
  });

  test(`${stage}: 単体・結合・総合の切り替えがない`, { skip: AJV_SKIP }, () => {
    assert.ok(!/class="swrow|class="sw[ "]|data-s="/.test(html));
    // サイドバーは改行を含むので、閉じタグまでを最短で取り、本文を混ぜない
    const side = html.match(/<nav class="side"[\s\S]*?<\/nav>/)[0].replace(/<[^>]+>/g, ' ');
    const others = ['単体', '結合', '総合'].filter((w) => w !== shown);
    for (const w of others) assert.ok(!side.includes(w), `サイドバーに ${w} がある`);
  });

  test(`${stage}: シナリオの一覧の見出しは、JSON の新しい欄の列。1 行ごとに、閉じた流れの行がある`, { skip: AJV_SKIP }, () => {
    // 列の名前だけを比べるため、タグを区切りの記号 1 つに置き換える
    const head = html.match(/<table class="mx scn[^"]*">[\s\S]*?<\/thead>/)[0].replace(/<[^>]+>/g, ',').replace(/,+/g, ',');
    // 見本の JSON は、工程ごとの新しい欄を持つので、一覧は新しい列(結合は シナリオ文 から 出典 まで、総合は シナリオ文、出典、前後に連結するシナリオ)
    const want = shown === '結合' ? ',ID,シナリオ文,区分,出典,' : ',ID,シナリオ文,出典,前後に連結するシナリオ,';
    assert.equal(head, want);
    assert.equal((html.match(/<tr class="scn-row"[^>]*aria-expanded="false"/g) || []).length, json['シナリオ'].length);
    assert.equal((html.match(/<tr class="scn-flow"[^>]* hidden>/g) || []).length, json['シナリオ'].length);
  });

  test(`${stage}: 同じ入力から、同じ中身を書く`, { skip: AJV_SKIP }, () => {
    const again = path.join(tmp, `${stage}-2.html`);
    assert.equal(run(sample(stage), again).status, 0);
    assert.ok(fs.readFileSync(again).equals(fs.readFileSync(out)));
  });
}

test('業務の絞り込みの選択は「すべて」と「<業務>(<件数>)」で、ドメインがあるときだけドメインの選択を前に置き、塊の頭に業務の名前と主要と例外の内訳を出す', { skip: AJV_SKIP }, () => {
  const json = JSON.parse(fs.readFileSync(sample('販売と在庫'), 'utf8'));
  const html = fs.readFileSync(path.join(tmp, '販売と在庫.html'), 'utf8');
  // 絞り込みの欄は改行を含むので、閉じタグまでを最短で取り、次の部品を混ぜない
  const bar = html.match(/<div class="filters"[\s\S]*?<\/div>/)[0];
  assert.ok(bar.indexOf('f-dom') > 0 && bar.indexOf('f-dom') < bar.indexOf('f-biz'));
  const count = (key, val) => json['シナリオ'].filter((x) => x[key] === val).length;
  for (const b of ['受注', '返品', '出荷', '棚卸']) assert.ok(bar.includes(`${b}(${count('業務', b)})`), `${b} の選択がない`);
  for (const d of ['販売', '在庫']) assert.ok(bar.includes(`${d}(${count('ドメイン', d)})`), `${d} の選択がない`);
  assert.ok(bar.includes('<option value="">すべて</option>'));
  // 見本の JSON は区分を持つので、塊の頭は、区分ごとの件数
  assert.ok(html.includes('<summary><b>受注</b><span class="gcount">内部結合 4</span></summary>'));
  assert.ok(html.includes('<summary><b>出荷</b><span class="gcount">外部結合 1</span></summary>'));
  assert.equal((html.match(/<details class="grp dgrp"/g) || []).length, 4); // シナリオの表と網羅の表に、ドメインの塊が 2 つずつ
  const single = fs.readFileSync(path.join(tmp, '結合.html'), 'utf8');
  assert.ok(!single.includes('f-dom') || !/<select class="fsel f-dom"/.test(single), 'ドメインがないのに、ドメインの選択がある');
  assert.ok(!single.includes('class="grp dgrp"'), 'ドメインがないのに、ドメインの塊がある');
});

test('旧い形の JSON(テストケースの JSON)は、HTML を書かず、終了コード 1 と理由を出す', { skip: AJV_SKIP }, () => {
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
test('読めない JSON は終了コード 1、引数の誤りは終了コード 2', { skip: AJV_SKIP }, () => {
  assert.equal(run(path.join(tmp, 'ない.json'), path.join(tmp, 'x.html')).status, 1);
  assert.equal(run('x').status, 2);
  assert.equal(run().status, 2);
});
