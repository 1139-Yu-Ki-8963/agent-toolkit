#!/usr/bin/env node
// 目的: take-photos.js のテスト。切り出しと全体の範囲の決め方、赤い枠の色と太さと 3 か所までの数、はみ出しを隠す外側の要素の箱で枠を止めること、測った条件の画面の幅のまま撮ること、まとめの 1 組と直すところごとの 1 組だけを撮ることと、引数の誤りを確かめ、API の道(storageState で開き、?data= を付けず、行を状態の行に替えて撮ること)を、tests/api-sample の見本の画面で確かめる。
// 引数: [<ツールのフォルダ>](node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node take-photos.test.js [<ツールのフォルダ>](終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const P = require('../take-photos.js');
const M = require('../measure-breaks.js');

const SCRIPT = path.join(__dirname, '..', 'take-photos.js');
// playwright と Chromium の置き場を、呼び出す側が変えられるようにするため。
const TOOLS = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '.tools'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'take-photos-test-'));
let failed = 0;
async function t(name, fn) { try { await fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
// 写真の幅を、画像を扱うパッケージなしで確かめるため(PNG の 16 バイト目に幅がある)。
const pngWidth = f => fs.readFileSync(f).readUInt32BE(16);

(async () => {
  try {
    await t('切り出しは、赤い枠のまわりに 80px を追加し、幅 360px と高さ 200px より小さくせず、全体は高さ 2400px までにする', () => {
      // 下限で広げる場面と、高さの上限で止める場面を作るため。
      const r = P.regions({ rects: [{ x: 300, y: 3000, w: 20, h: 10 }], width: 800, height: 5000 });
      // 幅と高さの下限で広げた範囲が正しいことを確かめるため。
      assert.deepStrictEqual(r.crop, { x: 130, y: 2905, width: 360, height: 200 });
      // 枠を真ん中に置いた、高さ 2400px の範囲であることを確かめるため。
      assert.deepStrictEqual(r.full, { x: 0, y: 1805, width: 800, height: 2400 });
      // ページが 600px より低いときに、ページの高さで止まることを確かめるため。
      assert.deepStrictEqual(P.regions({ rects: [], width: 320, height: 300 }).crop, { x: 0, y: 0, width: 320, height: 300 });
    });
    await t('赤い枠が画面の右の外にあるときは、切り出しと全体を、画面の幅のまま、ページの幅の中で枠のある所に置き、枠が画面の中から始まるときは横にずらさない', () => {
      // 狭い画面で右の外にある列を囲む場面を作るため。
      const r = P.regions({ rects: [{ x: 714, y: 100, w: 49, h: 20 }], width: 320, pageWidth: 965, height: 500 });
      // 画面の外の枠も、切り出しに入るため。
      assert.deepStrictEqual(r.crop, { x: 579, y: 10, width: 320, height: 200 });
      // 全体の写真も枠を含むため。
      assert.deepStrictEqual(r.full, { x: 579, y: 0, width: 320, height: 500 });
      // 画面の中から始まる枠の写真を、横にずらさないため。
      assert.deepStrictEqual(P.regions({ rects: [{ x: 104, y: 100, w: 600, h: 20 }], width: 320, pageWidth: 965, height: 500 }).full.x, 0);
    });
    // 呼び出しの誤りを、終了コード 2 と、行の頭の「使い方:」で伝えることを確かめるため。
    await t('引数の数の誤りは、終了コード 2 と「使い方:」で止まる', () => { const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^使い方:/); });
    // 中止の表示に写す 2 行を、行の頭の「理由: 」と「ユーザーが次にすること: 」で出すことを確かめるため。
    await t('測る設定の JSON を読めないときは、終了コード 2 と、標準エラーの「理由:」「ユーザーが次にすること:」の 2 行で止まる', () => { const r = spawnSync(process.execPath, [SCRIPT, path.join(os.tmpdir(), 'ない-take-photos-' + process.pid + '.json')], { encoding: 'utf8' }); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^理由: 画面写真を撮れない\(.*\)。\nユーザーが次にすること: 開発サーバーの URL を添えたときは/); });
    if (!M.hasTool(TOOLS, 'chromium')) { process.stdout.write('不合格: 実際の Chromium での確かめ(' + TOOLS + ' に playwright と chromium がない)\n'); failed++; process.exitCode = 1; return; }
    const { chromium } = require(path.join(TOOLS, 'node_modules', 'playwright'));
    const browser = await chromium.launch();
    try {
      await t('ふだんのデータの写真は、同じ場所に何も写らないときだけ、同じ種類の要素の場所を切り出す', async () => {
        // 決まった幅で範囲を確かめるため。
        const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
        await page.setContent('<body style="margin:0"><p style="margin:0;height:20px">あ</p><div style="height:400px"></div><p style="margin:0">い</p></body>');
        // 何かが写る範囲を見分けることを確かめるため。
        assert.strictEqual(await page.evaluate(P.filled, { x: 0, y: 0, width: 100, height: 20 }), true);
        // 何も写らない範囲を見分けることを確かめるため。
        assert.strictEqual(await page.evaluate(P.filled, { x: 0, y: 100, width: 100, height: 100 }), false);
        await page.close();
      });
    await t('枠を求める引数は値なしの項目を持たず、切り出しの関数は、画素の倍率に合わせて全体の写真から切り出す', async () => {
      const args = [];
      // ブラウザを使わずに、枠を求める引数を取るため。
      await P.photosWith({ outDir: tmp }, { fixes: [] }, async (cond, state, fn) => fn({ evaluate: async (f, o) => { if (f !== P.frames) return; args.push(o); return { rects: [], width: 100, height: 100 }; }, screenshot: async () => Buffer.from('x') }));
      assert.ok(args.length === 2 && args.every(a => !('scope' in a)));
      // 高い画素の倍率の写真を作るため。
      const page = await browser.newPage({ viewport: { width: 100, height: 100 }, deviceScaleFactor: 2 });
      await page.setContent('<body style="margin:0"><div style="position:absolute;left:20px;top:30px;width:10px;height:10px;background:#000"></div></body>');
      const src = path.join(tmp, 'full2x.png'); await page.screenshot({ path: src }); await page.close();
      const C = await P.cropper(TOOLS);
      // CSS の px の範囲を画素の倍率に合わせて切り出すことを確かめるため。
      try { const dst = path.join(tmp, 'crop.png'); await C.crop(src, dst, { x: 20, y: 30, width: 10, height: 10 }, 2); assert.deepStrictEqual([pngWidth(dst), fs.readFileSync(dst).readUInt32BE(20)], [20, 20]); } finally { await C.close(); }
    });
    await t('幅のない要素には幅を持ついちばん近い外側の要素に、高さのない要素にはその位置に高さ 40px の赤い枠を付け、ページの幅を返す', async () => {
        // 狭い画面で、ページの幅が画面より広い場面を作るため。
        const page = await browser.newPage({ viewport: { width: 320, height: 300 } });
        await page.setContent('<body style="margin:0"><table style="border-collapse:collapse"><thead><tr><th>見出し</th></tr></thead><tbody></tbody></table><div id="e"><span></span></div><div style="width:900px;height:10px"></div></body>');
        const f = await page.evaluate(P.frames, { locs: [[0, 1], [1, 0]], draw: true });
        // 高さのない要素の枠を 40px にする決まりに合わせて、期待する枠の箱にするため。
        const box = s => page.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: Math.max(r.height, 40) }; }, s);
        assert.deepStrictEqual([f.rects, f.width, f.pageWidth], [[await box('tbody'), await box('#e')], 320, 900]);
        await page.close();
      });
    await t('赤い枠は、高さのある要素では要素の箱の高さのままにし、下の行まで広げない', async () => {
        // 高さ 18px の要素の下に次の行がある場面を、決まった画面の大きさで作るため。
        const page = await browser.newPage({ viewport: { width: 320, height: 300 } });
        await page.setContent('<body style="margin:0"><p id="a" style="margin:0;height:18px;overflow:hidden">あ</p><p style="margin:0">い</p></body>');
        const f = await page.evaluate(P.frames, { locs: [[0]], draw: true });
        assert.deepStrictEqual([f.rects[0].y, f.rects[0].h], [0, 18]);
        await page.close();
      });
    await t('赤い枠は、3 か所までにする', async () => {
        const page = await browser.newPage();
        await page.setContent('<body><p>a</p><p>b</p><p>c</p><p>d</p></body>');
        // 3 か所を超える場所を渡すため。
        const f = await page.evaluate(P.frames, { locs: [[0], [1], [2], [3]], draw: true });
        assert.strictEqual(f.rects.length, 3); assert.strictEqual(await page.evaluate(() => document.querySelectorAll('[data-worst-case-frame]').length), 3);
        await page.close();
      });
    await t('赤い枠は、#D92D20 の 3px の線で、渡した要素ごとに重ね、はみ出しを隠す外側の要素の箱の中で止める', async () => {
        // 決まった幅で枠の位置を確かめるため。
        const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
        await page.setContent('<body style="margin:0"><div style="width:100px;overflow:hidden"><p style="width:300px;margin:0;height:20px">あ</p></div><p style="margin:0">い</p></body>');
        const f = await page.evaluate(P.frames, { locs: [[0, 0], [1]], draw: true });
        // 1 つ目の枠が隠す親の幅 100px で止まり、2 つ目の枠がページの幅に広がることを確かめるため。
        assert.deepStrictEqual(f.rects.map(r => [r.x, r.w]), [[0, 100], [0, 400]]);
        const st = await page.evaluate(() => [...document.querySelectorAll('[data-worst-case-frame]')].map(d => [getComputedStyle(d).borderTopWidth, getComputedStyle(d).borderTopColor]));
        assert.deepStrictEqual(st, [['3px', 'rgb(217, 45, 32)'], ['3px', 'rgb(217, 45, 32)']]);
        await page.close();
      });
    } finally { await browser.close(); }

    const site = path.join(tmp, 'site');
    fs.mkdirSync(site);
    fs.writeFileSync(path.join(site, 'p.html'), '<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="l" style="width:400px"></div><script>const s=new URLSearchParams(location.search).get("data");document.getElementById("l").innerHTML=s==="worst"?"<p>とてもながいながいながいなまえ</p>":"<p>なまえ</p>"</script>');
    fs.writeFileSync(path.join(tmp, 'values.json'), '{}');
    // スクリプトに渡す設定を、一時のフォルダの中で完結させるため。
    const conf = { tools: TOOLS, outDir: tmp, values: path.join(tmp, 'values.json'), root: site, page: 'p.html', actualWidth: 800, maxWidth: 1280, height: 600 };
    fs.writeFileSync(path.join(tmp, 'm.json'), JSON.stringify(conf));
    const fix = (no, condition, frames, sampleFrames) => ({ no, photo: { condition, state: 'worst', frames, sampleFrames } });
    // 条件ごとの画面の幅と、枠の場所が多い場面と、ふだんのデータの場所で撮る場面を試すため。
    fs.writeFileSync(path.join(tmp, 'draft.json'), JSON.stringify({ fixes: [fix(1, 'narrow', [[0, 0]], []), fix(2, 'normal', [[0, 0], [0], [0, 0], [0]], [[0, 0]])] }));
    const r = spawnSync(process.execPath, [SCRIPT, 'm.json'], { cwd: tmp, encoding: 'utf8' });
    await t('まとめの 1 組と、直すところごとに、ふだんのデータと点検用のデータの切り出しと全体を撮り、photos.json に書く', () => {
      assert.strictEqual(r.status, 0, r.stderr);
      // まとめの 2 枚と、2 件の直すところの 4 枚ずつの数と、一覧の場所を出すことを確かめるため。
      assert.match(r.stdout, /^撮った: 10 枚\(.*photos\.json\)\n$/);
      const p = JSON.parse(fs.readFileSync(path.join(tmp, 'photos.json'), 'utf8'));
      assert.deepStrictEqual(Object.keys(p.overview), ['sample', 'worst']);
      assert.deepStrictEqual(Object.keys(p.fixes), ['1', '2']);
      // 描いた枠の数が写真の一覧に残ることを見るため。
      assert.deepStrictEqual([p.fixes[1].frames, p.fixes[2].frames], [1, 3]);
      for (const no of ['1', '2']) for (const side of ['sample', 'worst']) for (const k of ['full', 'crop']) assert.ok(fs.statSync(p.fixes[no][side][k]).size > 0);
      assert.strictEqual(fs.readdirSync(path.join(tmp, 'photos')).length, 10);
    });
    await t('ふだんのデータの写真は、点検用のデータで崩れた要素と同じ名前の要素の場所を切り出す', () => {
      const p = JSON.parse(fs.readFileSync(path.join(tmp, 'photos.json'), 'utf8'));
      // ふだんのデータの要素の位置から決めた範囲で撮ったことを確かめるため。
      assert.strictEqual(pngWidth(p.fixes[2].sample.crop), 480);
      assert.ok(fs.statSync(p.fixes[2].sample.crop).size > 0);
    });
    await t('画面の幅は、測った条件のまま変えずに撮る', () => {
      const p = JSON.parse(fs.readFileSync(path.join(tmp, 'photos.json'), 'utf8'));
      assert.strictEqual(pngWidth(p.fixes[1].worst.full), 320);
      // ふだんの幅の条件で、設定の実際の幅のまま撮ることを確かめるため。
      assert.strictEqual(pngWidth(p.fixes[2].worst.full), 800);
    });
    await t('photosWith は、描いた赤い枠の数を fixes.<番号>.frames に書き、枠を求めない直すところは 0 を書く', async () => {
      const seen = [];
      // ブラウザなしで、frames の値を調べるため。
      const out = await P.photosWith({ outDir: tmp }, { fixes: [fix(1, 'normal', [], []), fix(2, 'normal', [[0], [1]], [])] }, async (cond, state, fn) => fn({ evaluate: async (f, o) => { if (f === P.frames) { seen.push(o && o.locs.length); return { rects: (o.locs || []).slice(0, 3).map((l, i) => ({ x: i * 10, y: 0, w: 5, h: 5 })), width: 320, height: 300 }; } return true; }, screenshot: async () => Buffer.from('x') }));
      // 場所のない直すところは枠 0、場所が 2 つの直すところは枠 2 と数えることを確かめるため。
      assert.deepStrictEqual([out.fixes[1].frames, out.fixes[2].frames], [0, 2]);
      assert.deepStrictEqual(Object.keys(out.fixes[1]), ['sample', 'worst', 'frames']);
    });
    await t('赤い枠の根は、draft.json の scope とし、測る設定に scope がなくても(DB の雛形の呼び方でも)、範囲の中の要素を囲む', async () => {
      fs.writeFileSync(path.join(site, 's.html'), '<!doctype html><meta charset="utf-8"><body style="margin:0"><header style="height:50px"><h1>見出し</h1></header><main id="m" style="margin-top:30px"><ul style="margin:0;padding:0"><li style="height:20px">あ</li><li style="height:40px">い</li></ul></main></body>');
      // DB の雛形が photosWith を呼ぶ形と同じにするため。
      const sconf = { tools: TOOLS, outDir: tmp, values: path.join(tmp, 'values.json'), root: site, page: 's.html', actualWidth: 800, maxWidth: 1280, height: 600 };
      assert.ok(!('scope' in sconf));
      let got;
      // 範囲 #m の中の 2 つ目の項目を指し、赤い枠の根が draft.json の scope になることを確かめるため。
      const out = await M.withPages(sconf, visit => P.photosWith(sconf, { scope: '#m', fixes: [{ no: 7, photo: { condition: 'normal', state: 'worst', frames: [[0, 1]], sampleFrames: [] } }] }, (cond, state, fn) => visit(cond, state, async page => { const r = await fn(page); if (state === 'worst' && cond === 'normal') got = await page.evaluate(() => ({ frame: [...document.querySelectorAll('[data-worst-case-frame]')].map(d => [Math.round(parseFloat(d.style.top)), Math.round(parseFloat(d.style.height))]), li: (r => [Math.round(r.top + scrollY), Math.round(r.height)])(document.querySelectorAll('li')[1].getBoundingClientRect()) })); return r; })));
      // 範囲の中の要素を 1 つだけ囲んだことを確かめるため。
      assert.strictEqual(out.fixes[7].frames, 1);
      assert.deepStrictEqual(got.frame, [got.li]);
    });
    await t('photosWith は、すべての直すところの条件の写真を撮り、条件の絞り込みと --merge をなくし、--merge は終了コード 2 の「使い方:」にする', async () => {
      const calls = [];
      // ブラウザを使わずに、渡した条件だけを撮るかを試すため。
      const out = await P.photosWith(conf, { fixes: [fix(1, 'narrow', [], []), fix(2, 'text', [], [])] }, async (cond, state, fn) => { calls.push(cond); return fn({ evaluate: async () => ({ rects: [], width: 320, height: 300 }), screenshot: async () => Buffer.from('x') }); });
      assert.deepStrictEqual([Object.keys(out.overview), Object.keys(out.fixes), [...new Set(calls)]], [['sample', 'worst'], ['1', '2'], ['normal', 'narrow', 'text']]);
      assert.strictEqual(typeof P.mergePhotos, 'undefined');
      const r2 = spawnSync(process.execPath, [SCRIPT, '--merge', 'm.json'], { cwd: tmp, encoding: 'utf8' });
      // --merge を受け付けず、使い方の 1 行だけを出して止めることを確かめるため。
      assert.strictEqual(r2.status, 2); assert.match(r2.stderr, /^使い方: node take-photos\.js <測る設定の JSON のパス>\n$/);
    });
    await t('同じ見本を、8 つの take-photos.js で同時に撮っても、すべての写真のバイト列が同じになる(丸い角の縁と書体を持つ見本)', async () => {
      // 同時に動かす数を、描画の負荷で写真が揺れる数にするため。
      const N = 8;
      const dirs = [];
      const runs = [];
      for (let i = 0; i < N; i++) {
        const d = fs.mkdtempSync(path.join(tmp, 'same-'));
        dirs.push(d);
        fs.writeFileSync(path.join(d, 'values.json'), '{}');
        fs.writeFileSync(path.join(d, 'm.json'), JSON.stringify({ tools: TOOLS, outDir: d, values: path.join(d, 'values.json'), root: path.join(__dirname, '.fixtures', 'photos-sample'), page: 'list.html', actualWidth: 1280, maxWidth: 1920, height: 900 }));
        // 3 つの条件を 4 回ずつ撮り、撮る枚数を多くして写真の揺れが出やすい場面を作るため。
        fs.writeFileSync(path.join(d, 'draft.json'), JSON.stringify({ fixes: Array.from({ length: 12 }, (_, k) => fix(k + 1, ['normal', 'narrow', 'wide'][k % 3], [[0, k % 3]], [[0, k % 3]])) }));
        runs.push(new Promise(done => { const p = require('child_process').spawn(process.execPath, [SCRIPT, path.join(d, 'm.json')], { cwd: d }); let err = ''; p.stderr.on('data', x => { err += x; }); p.on('close', code => done({ code, err })); }));
      }
      const res = await Promise.all(runs);
      assert.deepStrictEqual(res.map(r => r.code), new Array(N).fill(0), res.map(r => r.err).join(''));
      // 読み出す順によらず、2 つのフォルダの写真を同じ名前どうしで比べるため。
      const names = fs.readdirSync(path.join(dirs[0], 'photos')).sort();
      assert.strictEqual(names.length, 50);
      for (const n of names) {
        const base = fs.readFileSync(path.join(dirs[0], 'photos', n));
        dirs.forEach((d, i) => assert.ok(base.equals(fs.readFileSync(path.join(d, 'photos', n))), n + ' が 1 回目と ' + (i + 1) + ' 回目で違う'));
      }
    });
    await t('shoot は、同じ写真が 3 回そろうまで撮り直し、そろった写真を書き、そろわないときは、いちばん多く出た写真を書く', async () => {
      const seq = ['a', 'b', 'a', 'a'];
      let i = 0;
      const page = { evaluate: async () => {}, screenshot: async () => Buffer.from(seq[i++]) };
      const f1 = path.join(tmp, 'shoot1.png');
      await P.shoot(page, f1, { x: 0, y: 0, width: 1, height: 1 });
      assert.deepStrictEqual([fs.readFileSync(f1, 'utf8'), i], ['a', 4]);
      let j = 0;
      const f2 = path.join(tmp, 'shoot2.png');
      await P.shoot({ evaluate: async () => {}, screenshot: async () => Buffer.from('ppqqrrssttuu'[j++]) }, f2, {});
      assert.strictEqual(fs.readFileSync(f2, 'utf8'), 'p');
      assert.strictEqual(j, 12);
    });
    const http = require('http');
    const { spawn } = require('child_process');
    const SAMPLE = path.join(__dirname, '.fixtures', 'api-sample');
    const seen = [];
    const app = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1'); seen.push(req.url);
      const file = { '/': 'index.html', '/login': 'login.html', '/api/members': 'members.json' }[u.pathname];
      if (!file) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': file.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8' });
      res.end(fs.readFileSync(path.join(SAMPLE, file)));
    });
    await new Promise(r => app.listen(0, '127.0.0.1', r));
    try {
      const base = 'http://127.0.0.1:' + app.address().port;
      const login = path.join(tmp, 'login-state.json');
      fs.writeFileSync(login, JSON.stringify({ cookies: [], origins: [{ origin: base, localStorage: [{ name: 'login', value: '1' }] }] }));
      const dir = fs.mkdtempSync(path.join(tmp, 'api-'));
      const sets = { sample: [{ name: '架空 太郎', note: '見本' }], worst: [{ name: '小笠原　左近衛門之丞', note: '長い' }, { name: '乙', note: '短い' }], empty: [], one: [{ name: 'あ', note: 'い' }], many: [], stop: [] };
      fs.writeFileSync(path.join(dir, 'values.json'), JSON.stringify({ sets }));
      const apiConf = { tools: TOOLS, outDir: dir, values: path.join(dir, 'values.json'), url: base + '/', name: '架空の会員の一覧', api: { path: '/api/members', rows: 'items' }, storageState: login, actualWidth: 800, maxWidth: 1280, height: 600 };
      fs.writeFileSync(path.join(dir, 'm.json'), JSON.stringify(apiConf));
      fs.writeFileSync(path.join(dir, 'draft.json'), JSON.stringify({ fixes: [fix(1, 'narrow', [[1, 0]], [[1, 0]])] }));
      const r = await new Promise(done => { const p = spawn(process.execPath, [SCRIPT, path.join(dir, 'm.json')], { cwd: dir }); let out = '', err = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; }); p.on('close', code => done({ status: code, stdout: out, stderr: err })); });
      await t('API の道では、storageState で開き、?data= を付けず、api.rows の行を状態の行に替えて、まとめの 1 組と直すところの写真を撮る', () => {
        assert.strictEqual(r.status, 0, r.stderr);
        // API の道でも、撮った枚数と一覧の場所の 1 行だけを出すことを確かめるため。
        assert.match(r.stdout, /^撮った: 6 枚\(.*photos\.json\)\n$/);
        const p = JSON.parse(fs.readFileSync(path.join(dir, 'photos.json'), 'utf8'));
        assert.deepStrictEqual([Object.keys(p.fixes), p.fixes[1].frames], [['1'], 1]);
        for (const f of [p.overview.sample, p.overview.worst, p.fixes[1].sample.crop, p.fixes[1].worst.crop]) assert.ok(fs.statSync(f).size > 0);
        assert.notDeepStrictEqual(fs.readFileSync(p.overview.sample), fs.readFileSync(p.overview.worst));
        assert.ok(seen.some(u => u.startsWith('/api/members')) && seen.every(u => u !== '/login' && !u.includes('data=')));
        assert.strictEqual(pngWidth(p.fixes[1].worst.full), 320);
      });
    } finally { await new Promise(r => app.close(r)); }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  process.exit(failed ? 1 : 0);
})();
