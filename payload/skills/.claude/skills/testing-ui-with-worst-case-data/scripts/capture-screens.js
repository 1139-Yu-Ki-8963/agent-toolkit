#!/usr/bin/env node
// 撮影の設定の JSON 1 本から、6 つの設定ごとの見本と最悪と、実際の幅での 0 件、1 件、1,000 件、止まる値の画面写真を撮り、撮った画面写真の一覧を shots.json に書く。
// 使い方: node capture-screens.js <撮影の設定の JSON の文字列か、そのファイルのパス> か、node capture-screens.js --check <ツールのフォルダ> <playwright か chromium>
// 終了コード: 0 は正常(標準出力に「撮った:」で始まる 1 行。--check ではツールがある)、1 は --check でツールがないか版が違う、2 は呼び出しの誤り(引数の数の誤りと、JSON を読めないか形が違うか、ブラウザを起動できないか、ページを開けないか、画面写真を書けないこと。標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');

const VERSION = '1.65.1';
const STATES = [['見本', 'sample'], ['最悪', 'worst'], ['0 件', 'empty'], ['1 件', 'one'], ['1,000 件', 'many'], ['止まる値', 'stop']];
const MIME = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2' };
const HIDE = '[data-worst-case-switch]{display:none!important}';
const MAX_HEIGHT = 2400;
const USAGE = '使い方: node capture-screens.js <撮影の設定の JSON の文字列か、そのファイルのパス> か、node capture-screens.js --check <ツールのフォルダ> <playwright か chromium>\n';

const str = v => typeof v === 'string' && v.trim() !== '';
const width = (v, min) => Number.isInteger(v) && v >= min;
function need(ok, msg) { if (!ok) throw new Error(msg); }

function check(c) {
  need(c && str(c.tools) && str(c.outDir), 'tools と outDir のどれかがない');
  need(str(c.url) !== str(c.page), 'url と page のどちらか 1 つだけを持たない');
  need(!str(c.page) || str(c.root), 'page を持つのに root がない');
  need(width(c.actualWidth, 320) && width(c.maxWidth, 320) && width(c.height, 200), 'actualWidth、maxWidth か height が整数でないか小さすぎる');
  need(typeof c.stop === 'boolean', 'stop が true か false でない');
}

function plan(c) {
  const w = c.actualWidth, h = c.height;
  const settings = [
    ['実際の幅', { viewport: { width: w, height: h } }, ''],
    ['320px', { viewport: { width: 320, height: h } }, ''],
    ['最大の幅', { viewport: { width: c.maxWidth, height: h } }, ''],
    ['拡大 200%(ブラウザ)', { viewport: { width: Math.round(w / 2), height: Math.round(h / 2) }, deviceScaleFactor: 2 }, ''],
    ['拡大 200%(ルートの文字)', { viewport: { width: w, height: h } }, 'html{font-size:200%!important}'],
    ['ダークモード', { viewport: { width: w, height: h }, colorScheme: 'dark' }, ''],
  ];
  const shots = [];
  for (const [condition, options, css] of settings) {
    const states = condition === '実際の幅' ? STATES.filter(([, v]) => v !== 'stop' || c.stop) : STATES.slice(0, 2);
    for (const [state, value] of states) shots.push({ condition, state, value, options: Object.assign({ colorScheme: 'light' }, options), css });
  }
  return shots;
}

function pageUrl(base, value) {
  const u = new URL(base);
  u.searchParams.set('data', value);
  return u.href;
}

function serve(root) {
  const top = fs.realpathSync(root);
  return new Promise((ok, ng) => {
    const server = http.createServer((req, res) => {
      let file;
      try { file = path.join(top, decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)); } catch (e) { res.writeHead(400); res.end(); return; }
      if (file !== top && !file.startsWith(top + path.sep)) { res.writeHead(403); res.end(); return; }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      fs.readFile(file, (err, body) => {
        if (err) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
        res.end(body);
      });
    });
    server.on('error', ng);
    server.listen(0, '127.0.0.1', () => ok(server));
  });
}

async function capture(c, chromium) {
  let server = null, browser = null;
  try {
    let base = c.url;
    if (!str(base)) {
      server = await serve(c.root);
      base = 'http://127.0.0.1:' + server.address().port + '/' + c.page.split('/').map(encodeURIComponent).join('/');
    }
    browser = await chromium.launch({ headless: true });
    const shots = [];
    for (const s of plan(c)) {
      const context = await browser.newContext(s.options);
      try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(String(e.message).split('\n')[0]));
        const url = pageUrl(base, s.value);
        const res = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
        need(!res || res.ok(), url + ' を開けない(HTTP ' + (res && res.status()) + ')');
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        await page.addStyleTag({ content: HIDE + s.css });
        await page.waitForTimeout(200);
        const seen = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight, text: document.body ? document.body.innerText.trim().length : 0 }));
        const file = path.join(c.outDir, s.condition + '-' + s.state + '.png');
        await page.screenshot({ path: file, fullPage: true, clip: { x: 0, y: 0, width: Math.max(s.options.viewport.width, seen.width), height: Math.max(1, Math.min(seen.height, MAX_HEIGHT)) } });
        shots.push({ condition: s.condition, state: s.state, file: file.split(path.sep).join('/'), errors, textLength: seen.text });
      } finally { await context.close(); }
    }
    return shots;
  } finally {
    if (browser) await browser.close();
    if (server) await new Promise(r => server.close(r));
  }
}

async function hasTool(tools, name) {
  const dir = path.join(tools, 'node_modules', name === 'playwright' ? 'playwright' : '@playwright/browser-chromium');
  try {
    if (JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version !== VERSION) return false;
    if (name === 'playwright') return fs.existsSync(path.join(dir, 'cli.js'));
    return fs.existsSync(path.join(dir, 'install.js')) && fs.existsSync(require(path.join(tools, 'node_modules', 'playwright')).chromium.executablePath());
  } catch (e) { return false; }
}

async function main(argv) {
  if (argv[0] === '--check') {
    if (argv.length !== 3 || !['playwright', 'chromium'].includes(argv[2])) { process.stderr.write(USAGE); return 2; }
    return (await hasTool(argv[1], argv[2])) ? 0 : 1;
  }
  if (argv.length !== 1) { process.stderr.write(USAGE); return 2; }
  try {
    const c = JSON.parse(argv[0].trim().startsWith('{') ? argv[0] : fs.readFileSync(argv[0], 'utf8'));
    check(c);
    fs.writeFileSync(path.join(c.outDir, 'capture.json'), JSON.stringify(c, null, 2) + '\n');
    const shots = await capture(c, require(path.join(c.tools, 'node_modules', 'playwright')).chromium);
    const list = path.join(c.outDir, 'shots.json');
    fs.writeFileSync(list, JSON.stringify(shots, null, 2) + '\n');
    process.stdout.write('撮った: ' + shots.length + ' 枚(' + list.split(path.sep).join('/') + ')\n');
    return 0;
  } catch (e) { process.stderr.write('失敗: ' + String(e.message).split('\n')[0] + '\n'); return 2; }
}

if (require.main === module) main(process.argv.slice(2)).then(code => process.exit(code));
module.exports = { check, plan, pageUrl, serve };
