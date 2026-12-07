#!/usr/bin/env node
// capture-screens.js のテスト。撮影の設定の形の確かめ(ファイルのパスと JSON の文字列の両方)、撮る条件と状態の組、URL の data の付け方、その場で配るサーバー、--check と引数の数の誤りと形が違う JSON での失敗を確かめ、ツールのフォルダがあるときは、実際のブラウザで切り替えを隠した画面写真を撮れることを確かめる。
// 使い方: node capture-screens.test.js [<ツールのフォルダ>](終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { check, plan, pageUrl, serve } = require('../capture-screens.js');

const SCRIPT = path.join(__dirname, '..', 'capture-screens.js');
const TOOLS = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '.tools'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'capture-screens-test-'));
let failed = 0;
async function t(name, fn) {
  try { await fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); }
}
const run = args => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: tmp, encoding: 'utf8' });
const config = o => Object.assign({ tools: TOOLS, outDir: tmp, page: '見本/一覧.html', root: tmp, actualWidth: 800, maxWidth: 1280, height: 600, stop: false }, o);
const get = (port, p) => new Promise((ok, ng) => http.get({ host: '127.0.0.1', port, path: p }, res => { let b = ''; res.on('data', d => { b += d; }); res.on('end', () => ok({ status: res.statusCode, type: res.headers['content-type'], body: b })); }).on('error', ng));

fs.mkdirSync(path.join(tmp, '見本'));
fs.mkdirSync(path.join(tmp, 'data'));
fs.writeFileSync(path.join(tmp, 'data', 'items.json'), '[{"name":"小笠原　左近衛門之丞"},{"name":"乙"}]');
fs.writeFileSync(path.join(tmp, '見本', '一覧.html'), '<!doctype html><meta charset="utf-8"><ul id="list"></ul><div data-worst-case-switch>見本 最悪</div><script>fetch("/data/items.json").then(r=>r.json()).then(a=>{const n=new URLSearchParams(location.search).get("data")==="empty"?[]:a;document.getElementById("list").innerHTML=n.map(x=>"<li>"+x.name+"</li>").join("")})</script>');

(async () => {
  try {
    await t('形の正しい撮影の設定を受け付ける', () => { check(config()); check(config({ page: undefined, root: undefined, url: 'http://localhost:5173/members' })); });
    await t('url と page の両方か、どちらもないときは、形の誤りとする', () => { assert.throws(() => check(config({ url: 'http://localhost:5173/' })), /どちらか 1 つ/); assert.throws(() => check(config({ page: undefined })), /どちらか 1 つ/); });
    await t('page を持つのに root がないときは、形の誤りとする', () => assert.throws(() => check(config({ root: '' })), /root がない/));
    await t('幅が 320 より小さいときと、stop が真偽でないときは、形の誤りとする', () => { assert.throws(() => check(config({ actualWidth: 200 })), /actualWidth/); assert.throws(() => check(config({ stop: 'no' })), /stop/); });
    await t('6 つの設定ごとの見本と最悪と、実際の幅の 0 件、1 件、1,000 件の 15 組を、この順に撮る', () => {
      const p = plan(config());
      assert.strictEqual(p.length, 15);
      assert.deepStrictEqual([...new Set(p.map(s => s.condition))], ['実際の幅', '320px', '最大の幅', '拡大 200%(ブラウザ)', '拡大 200%(ルートの文字)', 'ダークモード']);
      assert.deepStrictEqual(p.filter(s => s.condition === '実際の幅').map(s => s.state), ['見本', '最悪', '0 件', '1 件', '1,000 件']);
      assert.ok(p.filter(s => s.condition !== '実際の幅').every(s => ['見本', '最悪'].includes(s.state)));
    });
    await t('stop が true のときだけ、実際の幅の止まる値を足して 16 組にする', () => { const p = plan(config({ stop: true })); assert.strictEqual(p.length, 16); assert.ok(p.some(s => s.condition === '実際の幅' && s.state === '止まる値' && s.value === 'stop')); });
    await t('ブラウザの拡大は幅を半分にして画素の比を 2 にし、ルートの文字は 200% にし、ダークモードだけを暗い色にする', () => {
      const p = plan(config());
      const zoom = p.find(s => s.condition === '拡大 200%(ブラウザ)').options;
      assert.deepStrictEqual([zoom.viewport.width, zoom.viewport.height, zoom.deviceScaleFactor], [400, 300, 2]);
      assert.strictEqual(p.find(s => s.condition === '拡大 200%(ルートの文字)').css, 'html{font-size:200%!important}');
      assert.deepStrictEqual([...new Set(p.map(s => s.options.colorScheme + ':' + (s.condition === 'ダークモード')))].sort(), ['dark:true', 'light:false']);
      assert.strictEqual(p.find(s => s.condition === '320px').options.viewport.width, 320);
      assert.strictEqual(p.find(s => s.condition === '最大の幅').options.viewport.width, 1280);
    });
    await t('URL の data を状態の値にし、ほかのパラメータを残す', () => { assert.strictEqual(pageUrl('http://localhost:5173/members?tab=2', 'worst'), 'http://localhost:5173/members?tab=2&data=worst'); assert.strictEqual(pageUrl('http://localhost:5173/?data=sample', 'many'), 'http://localhost:5173/?data=many'); });
    await t('その場のサーバーは、127.0.0.1 の空いたポートで、/ で始まるパスのファイルを配り、ないファイルは 404、外のファイルは配らない', async () => {
      const server = await serve(tmp);
      try {
        const port = server.address().port;
        assert.ok(port > 0);
        const json = await get(port, '/data/items.json');
        assert.deepStrictEqual([json.status, json.type], [200, 'application/json; charset=utf-8']);
        const page = await get(port, '/' + encodeURIComponent('見本') + '/' + encodeURIComponent('一覧.html'));
        assert.ok(page.status === 200 && page.body.includes('data-worst-case-switch'));
        assert.strictEqual((await get(port, '/' + encodeURIComponent('ない.js'))).status, 404);
        assert.notStrictEqual((await get(port, '/../' + encodeURIComponent(path.basename(tmp) + '-外.txt'))).status, 200);
      } finally { await new Promise(r => server.close(r)); }
    });
    await t('--check は、ツールがないフォルダで終了コード 1 を返す', () => { assert.strictEqual(run(['--check', tmp, 'playwright']).status, 1); assert.strictEqual(run(['--check', tmp, 'chromium']).status, 1); });
    await t('引数の数の誤りと、--check の名前の誤りは、終了コード 2 と「使い方:」で止まる', () => { for (const a of [[], ['a.json', 'b.json'], ['--check', tmp, 'firefox']]) { const r = run(a); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^使い方:/); } });
    fs.writeFileSync(path.join(tmp, 'bad.json'), JSON.stringify(config({ stop: undefined })));
    await t('形が違う撮影の設定は、終了コード 2 と「失敗:」で止まり、画面写真を撮らない', () => { const r = run(['bad.json']); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^失敗: stop/); assert.ok(!fs.existsSync(path.join(tmp, 'shots.json'))); });

    if (run(['--check', TOOLS, 'chromium']).status !== 0) {
      process.stdout.write('飛ばした: 実際のブラウザでの撮影(' + TOOLS + ' に playwright と chromium がない)\n');
    } else {
      const out = path.join(tmp, '写真');
      fs.mkdirSync(out);
      const cfg = JSON.stringify(config({ outDir: out, stop: true }));
      const r = run([cfg]);
      await t('実際のブラウザで 16 枚を撮り、撮った画面写真の一覧を shots.json に書く', () => {
        assert.strictEqual(r.status, 0, r.stderr);
        assert.match(r.stdout, /^撮った: 16 枚\(.*shots\.json\)\n$/);
        const shots = JSON.parse(fs.readFileSync(path.join(out, 'shots.json'), 'utf8'));
        assert.strictEqual(shots.length, 16);
        assert.ok(shots.every(s => fs.statSync(s.file).size > 0 && Array.isArray(s.errors)));
        assert.ok(fs.existsSync(path.join(out, '拡大 200%(ブラウザ)-最悪.png')) && JSON.parse(fs.readFileSync(path.join(out, 'capture.json'), 'utf8')).stop === true);
      });
      await t('fetch で / で始まるパスを読む画面も描かれ、切り替えの要素は隠れて文字に数えない', () => {
        const shots = JSON.parse(fs.readFileSync(path.join(out, 'shots.json'), 'utf8'));
        const one = s => shots.find(x => x.condition === '実際の幅' && x.state === s);
        assert.strictEqual(one('見本').textLength, '小笠原　左近衛門之丞\n乙'.length);
        assert.strictEqual(one('0 件').textLength, 0);
        assert.ok(shots.every(s => s.errors.length === 0));
      });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  process.exit(failed ? 1 : 0);
})();
