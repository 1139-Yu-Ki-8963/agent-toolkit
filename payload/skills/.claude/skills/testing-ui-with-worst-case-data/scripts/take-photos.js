#!/usr/bin/env node
// 赤い枠の根は、draft.json の scope(measure-breaks.js が決めた点検する範囲。photo.frames の添字は、この根から子の番号でたどる)とする。
// 測る設定の JSON 1 本と、レポートの下書き draft.json から、まとめの 1 組と、直すところごとに崩れた要素へ赤い枠を重ねた 1 組の画面写真を、測った条件の画面の幅のまま撮り、写真の一覧を photos.json に書く。写真の一覧の fixes.<番号> は、sample、worst と、描いた赤い枠の数 frames(下書きの photo.frames が空のときは枠を描かず 0)を持つ。
// 使い方: node take-photos.js <測る設定の JSON のパス> か、node take-photos.js --merge <測る設定の JSON のパス>
// 測る設定に api があるとき(API の道)は、ページを開く所(measure-breaks.js の withPages)が、storageState で開き、api.path に当たる要求の応答の行を、条件の状態の行に替える。
// 終了コード: 0 は正常(標準出力に「撮った:」か「まとめた:」で始まる 1 行)、2 は呼び出しの誤り(引数の数の誤りと、JSON を読めないか形が違うか、ブラウザを起動できないか、ページを開けないか、画面写真を書けないこと。標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');
const path = require('path');
const { check, withPages, clean } = require('./measure-breaks.js');

const MAX_HEIGHT = 2400;
const PAD = 80;
const MIN_WIDTH = 360;
const USAGE = '使い方: node take-photos.js <測る設定の JSON のパス> か、node take-photos.js --merge <測る設定の JSON のパス>\n';

// ブラウザの中で動く。点検する範囲の根から子の番号でたどった要素に、赤い枠を重ねる。はみ出しを隠す外側の要素の箱で枠を止める。
function frames(o) {
  const root = o.scope ? document.querySelector(o.scope) : document.body;
  const rects = [];
  if (!root) return { rects, width: document.documentElement.clientWidth, pageWidth: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight };
  for (const l of o.locs.slice(0, 3)) {
    let e = l.reduce((x, i) => x && x.children[i], root);
    while (e && e.parentElement && e.getBoundingClientRect().width < 2) e = e.parentElement;
    if (!e) continue;
    const r = e.getBoundingClientRect();
    let L = r.left, T = r.top, R = r.right, B = r.height < 2 ? r.top + 40 : r.bottom;
    for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p), q = p.getBoundingClientRect();
      if (s.overflowX !== 'visible') { L = Math.max(L, q.left); R = Math.min(R, q.right); }
      if (s.overflowY !== 'visible') { T = Math.max(T, q.top); B = Math.min(B, q.bottom); }
    }
    if (R - L < 2 || B - T < 2) continue;
    const box = { x: L + scrollX, y: T + scrollY, w: R - L, h: B - T };
    if (o.draw) {
      const d = document.createElement('div');
      d.setAttribute('data-worst-case-frame', '');
      Object.assign(d.style, { position: 'absolute', left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px', border: '3px solid #D92D20', boxSizing: 'border-box', zIndex: '2147483647', pointerEvents: 'none' });
      document.documentElement.appendChild(d);
    }
    rects.push(box);
  }
  return { rects, width: document.documentElement.clientWidth, pageWidth: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight };
}

// ブラウザの中で動く。渡した範囲に、文字か、画像か、地の色を持つ要素が見えるかを返す。
function filled(r) {
  const hit = e => { const b = e.getBoundingClientRect(), x = b.left + scrollX, y = b.top + scrollY; return b.width > 0 && b.height > 0 && x < r.x + r.width && x + b.width > r.x && y < r.y + r.height && y + b.height > r.y; };
  return [...document.body.querySelectorAll('*')].some(e => { const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || e.closest('[data-worst-case-switch]')) return false; const own = [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim() !== ''); return (own || ['IMG', 'svg', 'CANVAS', 'VIDEO', 'INPUT', 'BUTTON'].includes(e.tagName) || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor)) && hit(e); });
}

function regions(f) {
  const H = Math.min(f.height, MAX_HEIGHT);
  if (!f.rects.length) return { full: { x: 0, y: 0, width: f.width, height: H }, crop: { x: 0, y: 0, width: f.width, height: Math.min(f.height, 600) } };
  const L = Math.min(...f.rects.map(r => r.x)), T = Math.min(...f.rects.map(r => r.y)), R = Math.max(...f.rects.map(r => r.x + r.w)), B = Math.max(...f.rects.map(r => r.y + r.h));
  const y0 = Math.max(0, Math.min(f.height - H, Math.round((T + B) / 2 - H / 2)));
  const MW = Math.min(MIN_WIDTH, f.width), CAP = L < f.width ? f.width : Math.max(f.width, f.pageWidth || f.width);
  let x0 = Math.max(0, Math.floor(L - PAD)), x1 = Math.min(CAP, Math.ceil(R + PAD), x0 + f.width);
  if (x1 - x0 < MW) { x0 = Math.max(0, Math.round((x0 + x1) / 2 - MW / 2)); x1 = Math.min(CAP, x0 + MW); x0 = Math.max(0, x1 - MW); }
  let c0 = Math.max(0, Math.floor(T - PAD)), c1 = Math.min(f.height, Math.ceil(B + PAD));
  if (c1 - c0 < 200) { c0 = Math.max(0, c0 - (200 - (c1 - c0)) / 2); c1 = Math.min(f.height, c0 + 200); }
  return { full: { x: Math.max(0, x1 - f.width), y: y0, width: f.width, height: H }, crop: { x: x0, y: Math.round(c0), width: Math.max(1, x1 - x0), height: Math.max(1, Math.round(c1 - c0)) } };
}

async function shoot(page, file, clip) {
  await page.screenshot({ path: file, fullPage: true, clip, animations: 'disabled', caret: 'hide' });
  return file.split(path.sep).join('/');
}

// まとめの 1 組と、直すところごとの 1 組を撮る。visit は、条件と状態のページを開き、渡した関数を呼ぶ。
async function photosWith(c, draft, visit, only) {
  const dir = path.join(c.outDir, 'photos');
  fs.mkdirSync(dir, { recursive: true });
  const out = { overview: {}, fixes: {} };
  const look = (cond, state, locs, draw, fn) => visit(cond, state, async page => fn(page, await page.evaluate(frames, clean({ scope: draft.scope || c.scope, locs, draw }))));
  for (const state of only && !only.includes('normal') ? [] : ['sample', 'worst']) {
    out.overview[state] = await look('normal', state, [], false, (page, f) => shoot(page, path.join(dir, 'まとめ-' + state + '.png'), { x: 0, y: 0, width: f.width, height: Math.min(f.height, 1600) }));
  }
  for (const fix of draft.fixes) {
    const p = fix.photo;
    if (only && !only.includes(p.condition)) continue;
    let area, drawn = 0;
    const worst = await look(p.condition, p.state, p.frames, true, async (page, f) => {
      area = regions(f);
      drawn = f.rects.length;
      return { full: await shoot(page, path.join(dir, fix.no + '-点検用-全体.png'), area.full), crop: await shoot(page, path.join(dir, fix.no + '-点検用.png'), area.crop) };
    });
    const sample = await look(p.condition, 'sample', p.sampleFrames || [], false, async (page, f) => {
      const fit = r => { const y = Math.max(0, Math.min(r.y, f.height - 1)); return { x: r.x, y, width: Math.max(1, Math.min(r.width, Math.max(f.width, f.pageWidth || f.width) - r.x)), height: Math.max(1, Math.min(r.height, f.height - y)) }; };
      if (f.rects.length && !(await page.evaluate(filled, fit(area.crop)))) { const own = regions(f); return { full: await shoot(page, path.join(dir, fix.no + '-ふだん-全体.png'), own.full), crop: await shoot(page, path.join(dir, fix.no + '-ふだん.png'), own.crop) }; }
      return { full: await shoot(page, path.join(dir, fix.no + '-ふだん-全体.png'), fit(area.full)), crop: await shoot(page, path.join(dir, fix.no + '-ふだん.png'), fit(area.crop)) };
    });
    out.fixes[fix.no] = { sample, worst, frames: drawn };
  }
  return out;
}

// 撮った画面の全体の写真から、CSS の px の範囲を切り出す道具を、スキルのツールのフォルダのブラウザで作る。scale は、写真の画素と CSS の px の比。
async function cropper(tools) {
  const browser = await require(path.join(tools, 'node_modules', 'playwright')).chromium.launch({ headless: true });
  return {
    async crop(src, dst, clip, scale) {
      const png = fs.readFileSync(src), w = png.readUInt32BE(16), h = png.readUInt32BE(20);
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      try {
        await page.setContent('<body style="margin:0"><img style="display:block" src="data:image/png;base64,' + png.toString('base64') + '"></body>');
        const r = { x: Math.round(clip.x * scale), y: Math.round(clip.y * scale), width: Math.round(clip.width * scale), height: Math.round(clip.height * scale) };
        r.width = Math.max(1, Math.min(r.width, w - r.x)); r.height = Math.max(1, Math.min(r.height, h - r.y));
        await page.screenshot({ path: dst, clip: r });
      } finally { await page.close(); }
      return dst.split(path.sep).join('/');
    },
    close: () => browser.close(),
  };
}

// 一時フォルダの、画面を開く設定ごとの photos-<設定の名前>.json を、photos.json にまとめる。
function mergePhotos(dir) {
  const files = fs.readdirSync(dir).filter(n => /^photos-[\w.-]+\.json$/.test(n)).sort();
  if (!files.length) throw new Error(dir + ' に photos-<設定の名前>.json がない');
  const out = { overview: {}, fixes: {} };
  for (const n of files) { const p = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); Object.assign(out.overview, p.overview); Object.assign(out.fixes, p.fixes); }
  fs.writeFileSync(path.join(dir, 'photos.json'), JSON.stringify(out, null, 2) + '\n');
  return out;
}

async function main(argv) {
  if (argv[0] === '--merge') {
    if (argv.length !== 2) { process.stderr.write(USAGE); return 2; }
    try { const c = JSON.parse(fs.readFileSync(argv[1], 'utf8')); const out = mergePhotos(c.outDir); process.stdout.write('まとめた: 直すところ ' + Object.keys(out.fixes).length + ' 件の写真(' + path.join(c.outDir, 'photos.json').split(path.sep).join('/') + ')\n'); return 0; } catch (e) { process.stderr.write('失敗: ' + String(e.message).split('\n')[0] + '\n'); return 2; }
  }
  if (argv.length !== 1) { process.stderr.write(USAGE); return 2; }
  try {
    const c = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
    check(c, false);
    const draft = JSON.parse(fs.readFileSync(path.join(c.outDir, 'draft.json'), 'utf8'));
    const out = await withPages(c, visit => photosWith(c, draft, visit));
    const list = path.join(c.outDir, 'photos.json');
    fs.writeFileSync(list, JSON.stringify(out, null, 2) + '\n');
    process.stdout.write('撮った: ' + (2 + draft.fixes.length * 4) + ' 枚(' + list.split(path.sep).join('/') + ')\n');
    return 0;
  } catch (e) { process.stderr.write('失敗: ' + String(e.message).split('\n')[0] + '\n'); return 2; }
}

if (require.main === module) main(process.argv.slice(2)).then(code => process.exit(code));
module.exports = { frames, filled, cropper, regions, shoot, photosWith, mergePhotos, MAX_HEIGHT };
