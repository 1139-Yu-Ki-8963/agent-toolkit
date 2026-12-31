#!/usr/bin/env node
// 目的: 結合と総合のテスト仕様書と、結合と総合のシナリオの HTML を、幅 1400px、1280px、375px でブラウザに開き、結合と総合のテスト仕様書の一覧の表が、幅 1280px 以上で枠より広くならず(横に送らずに全部の列が見える)、右上の明るい表示と暗い表示を切り替えるボタンが、どの枠にも重ならないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、種類の見本/(テストケースの JSON とシナリオの JSON)、../../../designing-business-flow-test-scenarios/scripts/render-scenarios-html.js(同じスキルの置き場にあるときだけ)、./visual-check.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格(Playwright がないときは飛ばす)。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { launch, loadPlaywright } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const render = [path.join(here, '..', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(here, '..', 'shared/テスト仕様書/画面.json')];
const scnTable = path.join(here, '..', '..', '..', 'designing-business-flow-test-scenarios', 'assets', 'シナリオの画面.json');
const scnRender = [render[0], scnTable];
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-fit-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = AJV_SKIP || (browser ? false : '飛ばした: ' + why);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const sample = (n) => path.join(here, '種類の見本', n);
const run = (script, json, out) => { const r = spawnSync(process.execPath, [...script, json, out].concat(script === render ? ['--yes'] : []), { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return out; };

const buttonHits = () => {
  const b = document.querySelector('.so-theme-toggle').getBoundingClientRect();
  window.scrollTo(0, 0);
  const hit = (r) => r.width > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
  return [...document.querySelectorAll('.so-card, .scopebar, .tocbtn, .side, .view > *, .page > *')].filter((e) => e.offsetParent !== null && hit(e.getBoundingClientRect())).map((e) => e.className.toString().slice(0, 30));
};

for (const stage of ['結合', '総合']) {
  test(`${stage}のテスト仕様書: 幅 1400px と 1280px で、一覧の表が枠より広くならず、幅 375px でも、ボタンがどの枠にも重ならない`, { skip }, async () => {
    const html = run(render, sample(`テストケース-${stage}.json`), path.join(tmp, `spec-${stage}.html`));
    for (const w of [1400, 1280, 375]) {
      const page = await browser.newPage({ viewport: { width: w, height: 900 } });
      await page.goto(pathToFileURL(html).href + '#cases-' + stage);
      const m = await page.evaluate(() => { const t = document.querySelector('.tlist'); return { over: t.scrollWidth - t.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
      assert.equal(m.page, 0, `幅 ${w}px でページが横にはみ出す`);
      if (w >= 1280) assert.equal(m.over, 0, `幅 ${w}px で、一覧の表が枠より ${m.over}px 広い`);
      assert.deepEqual(await page.evaluate(buttonHits), [], `幅 ${w}px で、ボタンが枠に重なる`);
      await page.close();
    }
  });
}

for (const stage of ['結合', '総合']) {
  test(`${stage}のシナリオ: 幅 1280px と 375px で、ボタンがどの枠にも重ならない`, { skip: skip || (fs.existsSync(scnTable) ? false : '飛ばした: シナリオのスキルがない') }, async () => {
    const html = run(scnRender, sample(`シナリオ-${stage}.json`), path.join(tmp, `scn-${stage}.html`));
    for (const w of [1280, 375]) {
      const page = await browser.newPage({ viewport: { width: w, height: 900 } });
      await page.goto(pathToFileURL(html).href);
      assert.deepEqual(await page.evaluate(buttonHits), [], `幅 ${w}px で、ボタンが枠に重なる`);
      await page.close();
    }
  });
}
