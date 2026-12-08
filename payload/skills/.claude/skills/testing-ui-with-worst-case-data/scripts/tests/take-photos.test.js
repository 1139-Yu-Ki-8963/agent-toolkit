#!/usr/bin/env node
// take-photos.js のテスト。切り出しと全体の範囲の決め方、赤い枠の色と太さと 3 か所までの数、はみ出しを隠す外側の要素の箱で枠を止めること、測った条件の画面の幅のまま撮ること、まとめの 1 組と直すところごとの 1 組だけを撮ることと、引数の誤りを確かめる。
// 使い方: node take-photos.test.js [<ツールのフォルダ>](終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const P = require('../take-photos.js');
const M = require('../measure-breaks.js');

const SCRIPT = path.join(__dirname, '..', 'take-photos.js');
const TOOLS = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '.tools'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'take-photos-test-'));
let failed = 0;
async function t(name, fn) { try { await fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const pngWidth = f => fs.readFileSync(f).readUInt32BE(16);

(async () => {
  try {
    await t('切り出しは、赤い枠のまわりに 80px を足し、幅 360px と高さ 200px より小さくせず、全体は高さ 2400px までにする', () => {
      const r = P.regions({ rects: [{ x: 300, y: 3000, w: 20, h: 10 }], width: 800, height: 5000 });
      assert.deepStrictEqual(r.crop, { x: 130, y: 2905, width: 360, height: 200 });
      assert.deepStrictEqual(r.full, { x: 0, y: 1805, width: 800, height: 2400 });
      assert.deepStrictEqual(P.regions({ rects: [], width: 320, height: 300 }).crop, { x: 0, y: 0, width: 320, height: 300 });
    });
    await t('赤い枠が画面の右の外にあるときは、切り出しと全体を、画面の幅のまま、ページの幅の中で枠のある所に置き、枠が画面の中から始まるときは横にずらさない', () => {
      const r = P.regions({ rects: [{ x: 714, y: 100, w: 49, h: 20 }], width: 320, pageWidth: 965, height: 500 });
      assert.deepStrictEqual(r.crop, { x: 579, y: 10, width: 320, height: 200 });
      assert.deepStrictEqual(r.full, { x: 579, y: 0, width: 320, height: 500 });
      assert.deepStrictEqual(P.regions({ rects: [{ x: 104, y: 100, w: 600, h: 20 }], width: 320, pageWidth: 965, height: 500 }).full.x, 0);
    });
    await t('引数の数の誤りは、終了コード 2 と「使い方:」で止まる', () => { const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^使い方:/); });
    if (!M.hasTool(TOOLS, 'chromium')) { process.stdout.write('不合格: 実際の Chromium での確かめ(' + TOOLS + ' に playwright と chromium がない)\n'); failed++; process.exitCode = 1; return; }
    const { chromium } = require(path.join(TOOLS, 'node_modules', 'playwright'));
    const browser = await chromium.launch();
    try {
      await t('ふだんのデータの写真は、同じ場所に何も写らないときだけ、同じ種類の要素の場所を切り出す', async () => {
        const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
        await page.setContent('<body style="margin:0"><p style="margin:0;height:20px">あ</p><div style="height:400px"></div><p style="margin:0">い</p></body>');
        assert.strictEqual(await page.evaluate(P.filled, { x: 0, y: 0, width: 100, height: 20 }), true);
        assert.strictEqual(await page.evaluate(P.filled, { x: 0, y: 100, width: 100, height: 100 }), false);
        await page.close();
      });
    await t('枠を求める引数は値なしの項目を持たず、切り出しの道具は、画素の倍率に合わせて全体の写真から切り出す', async () => {
      const args = [];
      await P.photosWith({ outDir: tmp }, { fixes: [] }, async (cond, state, fn) => fn({ evaluate: async (f, o) => { args.push(o); return { rects: [], width: 100, height: 100 }; }, screenshot: async () => {} }));
      assert.ok(args.length === 2 && args.every(a => !('scope' in a)));
      const page = await browser.newPage({ viewport: { width: 100, height: 100 }, deviceScaleFactor: 2 });
      await page.setContent('<body style="margin:0"><div style="position:absolute;left:20px;top:30px;width:10px;height:10px;background:#000"></div></body>');
      const src = path.join(tmp, 'full2x.png'); await page.screenshot({ path: src }); await page.close();
      const C = await P.cropper(TOOLS);
      try { const dst = path.join(tmp, 'crop.png'); await C.crop(src, dst, { x: 20, y: 30, width: 10, height: 10 }, 2); assert.deepStrictEqual([pngWidth(dst), fs.readFileSync(dst).readUInt32BE(20)], [20, 20]); } finally { await C.close(); }
    });
    await t('幅のない要素には幅を持ついちばん近い外側の要素に、高さのない要素にはその位置に高さ 40px の赤い枠を付け、ページの幅を返す', async () => {
        const page = await browser.newPage({ viewport: { width: 320, height: 300 } });
        await page.setContent('<body style="margin:0"><table style="border-collapse:collapse"><thead><tr><th>見出し</th></tr></thead><tbody></tbody></table><div id="e"><span></span></div><div style="width:900px;height:10px"></div></body>');
        const f = await page.evaluate(P.frames, { locs: [[0, 1], [1, 0]], draw: true });
        const box = s => page.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: Math.max(r.height, 40) }; }, s);
        assert.deepStrictEqual([f.rects, f.width, f.pageWidth], [[await box('tbody'), await box('#e')], 320, 900]);
        await page.close();
      });
    await t('赤い枠は、3 か所までにする', async () => {
        const page = await browser.newPage();
        await page.setContent('<body><p>a</p><p>b</p><p>c</p><p>d</p></body>');
        const f = await page.evaluate(P.frames, { locs: [[0], [1], [2], [3]], draw: true });
        assert.strictEqual(f.rects.length, 3); assert.strictEqual(await page.$$eval('[data-worst-case-frame]', d => d.length), 3);
        await page.close();
      });
    await t('赤い枠は、#D92D20 の 3px の線で、渡した要素ごとに重ね、はみ出しを隠す外側の要素の箱の中で止める', async () => {
        const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
        await page.setContent('<body style="margin:0"><div style="width:100px;overflow:hidden"><p style="width:300px;margin:0;height:20px">あ</p></div><p style="margin:0">い</p></body>');
        const f = await page.evaluate(P.frames, { locs: [[0, 0], [1]], draw: true });
        assert.deepStrictEqual(f.rects.map(r => [r.x, r.w]), [[0, 100], [0, 400]]);
        const st = await page.$$eval('[data-worst-case-frame]', ds => ds.map(d => [getComputedStyle(d).borderTopWidth, getComputedStyle(d).borderTopColor]));
        assert.deepStrictEqual(st, [['3px', 'rgb(217, 45, 32)'], ['3px', 'rgb(217, 45, 32)']]);
        await page.close();
      });
    } finally { await browser.close(); }

    const site = path.join(tmp, 'site');
    fs.mkdirSync(site);
    fs.writeFileSync(path.join(site, 'p.html'), '<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="l" style="width:400px"></div><script>const s=new URLSearchParams(location.search).get("data");document.getElementById("l").innerHTML=s==="worst"?"<p>とてもながいながいながいなまえ</p>":"<p>なまえ</p>"</script>');
    fs.writeFileSync(path.join(tmp, 'values.json'), '{}');
    const conf = { tools: TOOLS, outDir: tmp, values: path.join(tmp, 'values.json'), root: site, page: 'p.html', actualWidth: 800, maxWidth: 1280, height: 600 };
    fs.writeFileSync(path.join(tmp, 'm.json'), JSON.stringify(conf));
    const fix = (no, condition, frames, sampleFrames) => ({ no, photo: { condition, state: 'worst', frames, sampleFrames } });
    fs.writeFileSync(path.join(tmp, 'draft.json'), JSON.stringify({ fixes: [fix(1, 'narrow', [[0, 0]], []), fix(2, 'normal', [[0, 0], [0], [0, 0], [0]], [[0, 0]])] }));
    const r = spawnSync(process.execPath, [SCRIPT, 'm.json'], { cwd: tmp, encoding: 'utf8' });
    await t('まとめの 1 組と、直すところごとに、ふだんのデータと点検用のデータの切り出しと全体を撮り、photos.json に書く', () => {
      assert.strictEqual(r.status, 0, r.stderr);
      assert.match(r.stdout, /^撮った: 10 枚\(.*photos\.json\)\n$/);
      const p = JSON.parse(fs.readFileSync(path.join(tmp, 'photos.json'), 'utf8'));
      assert.deepStrictEqual(Object.keys(p.overview), ['sample', 'worst']);
      assert.deepStrictEqual(Object.keys(p.fixes), ['1', '2']);
      for (const no of ['1', '2']) for (const side of ['sample', 'worst']) for (const k of ['full', 'crop']) assert.ok(fs.statSync(p.fixes[no][side][k]).size > 0);
      assert.strictEqual(fs.readdirSync(path.join(tmp, 'photos')).length, 10);
    });
    await t('ふだんのデータの写真は、点検用のデータで崩れた要素と同じ名前の要素の場所を切り出す', () => {
      const p = JSON.parse(fs.readFileSync(path.join(tmp, 'photos.json'), 'utf8'));
      assert.strictEqual(pngWidth(p.fixes[2].sample.crop), 480);
      assert.ok(fs.statSync(p.fixes[2].sample.crop).size > 0);
    });
    await t('画面の幅は、測った条件のまま変えずに撮る', () => {
      const p = JSON.parse(fs.readFileSync(path.join(tmp, 'photos.json'), 'utf8'));
      assert.strictEqual(pngWidth(p.fixes[1].worst.full), 320);
      assert.strictEqual(pngWidth(p.fixes[2].worst.full), 800);
    });
    await t('photosWith は、渡した条件の写真だけを撮り、--merge は、設定ごとの写真の一覧を photos.json にまとめる', async () => {
      const calls = [];
      const out = await P.photosWith(conf, { fixes: [fix(1, 'narrow', [], []), fix(2, 'zoom', [], [])] }, async (cond, state, fn) => { calls.push(cond); return fn({ evaluate: async () => ({ rects: [], width: 320, height: 300 }), screenshot: async () => {} }); }, ['zoom']);
      assert.deepStrictEqual([Object.keys(out.overview), Object.keys(out.fixes), [...new Set(calls)]], [[], ['2'], ['zoom']]);
      fs.writeFileSync(path.join(tmp, 'photos-web.json'), JSON.stringify({ overview: { sample: 'a', worst: 'b' }, fixes: { 1: { x: 1 } } }));
      fs.writeFileSync(path.join(tmp, 'photos-zoom.json'), JSON.stringify({ overview: {}, fixes: { 2: { x: 2 } } }));
      const r2 = spawnSync(process.execPath, [SCRIPT, '--merge', 'm.json'], { cwd: tmp, encoding: 'utf8' });
      assert.strictEqual(r2.status, 0, r2.stderr);
      assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'photos.json'), 'utf8')), { overview: { sample: 'a', worst: 'b' }, fixes: { 1: { x: 1 }, 2: { x: 2 } } });
    });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  process.exit(failed ? 1 : 0);
})();
