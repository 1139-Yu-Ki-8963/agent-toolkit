#!/usr/bin/env node
// 目的: 測る設定の JSON 1 本と、レポートの下書き draft.json から、まとめの 1 組と、直すところごとに崩れた要素へ赤い枠を重ねた 1 組の画面写真を、測った条件の画面の幅のまま撮り、写真の一覧を photos.json に書く。写真の一覧の fixes.<番号> は、sample、worst と、描いた赤い枠の数 frames(下書きの photo.frames が空のときは枠を描かず 0)を持つ。
// 引数: <測る設定の JSON のパス>
// 読むもの: measure.json、draft.json、values.json と、測る画面
// 書くもの: 一時フォルダの photos/ と photos.json
// 終了コード: 0 は正常、127 は playwright か Chromium の本体がない(本文の step 1-2 が、入れてよいかを 1 回だけ聞く)、2 は中止(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)か呼び出しの誤り(標準エラーに「使い方:」)
// 赤い枠の根は、draft.json の scope(measure-breaks.js が決めた点検する範囲。photo.frames の添字は、この根から子の番号でたどる)とする。
// 使い方: node take-photos.js <測る設定の JSON のパス>
// 測る設定に api があるとき(API の道)は、ページを開く所(measure-breaks.js の withPages)が、storageState で開き、api.path に当たる要求の応答の行を、条件の状態の行に替える。
// 終了コード: 0 は正常(標準出力に「撮った:」で始まる 1 行)、2 は呼び出しの誤り(引数の数の誤りと、JSON を読めないか形が違うか、ブラウザを起動できないか、ページを開けないか、画面写真を書けないこと。標準エラーに「理由:」「ユーザーが次にすること:」の 2 行か「使い方:」)。
'use strict';
const fs = require('fs');
const path = require('path');
const { check, withPages, clean } = require('./measure-breaks.js');
const { launchChromium, NEXT_TOOL } = require('./tool.js');
const { 止まる文 } = require('../../共通/scripts/shared/止まる文.mjs');
const { judgeSync } = require('../../共通/scripts/shared/確かめる.mjs');

// 長いページでも、写真のファイルを大きくしすぎないため。
const MAX_HEIGHT = 2400;
// 崩れた要素のまわりの様子も写すため。
const PAD = 80;
// 小さな要素でも、まわりと見比べられる幅で写すため。
const MIN_WIDTH = 360;
const USAGE = '使い方: node take-photos.js <測る設定の JSON のパス>\n';

// ブラウザの中で動く。点検する範囲の根から子の番号でたどった要素に、赤い枠を重ねる。はみ出しを隠す外側の要素の箱で枠を止める。
function frames(o) {
  const root = o.scope ? document.querySelector(o.scope) : document.body;
  const rects = [];
  if (!root) return { rects, width: document.documentElement.clientWidth, pageWidth: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight };
  for (const l of o.locs.slice(0, 3)) {
    let e = l.reduce((x, i) => x && x.children[i], root);
    // 幅のない要素にも、見える赤い枠を付けるため。
    while (e && e.parentElement && e.getBoundingClientRect().width < 2) e = e.parentElement;
    if (!e) continue;
    const r = e.getBoundingClientRect();
    // 高さのない要素(0 件の状態の空の一覧)にも見える赤い枠を付け、高さのある要素は箱の高さのまま囲むため。
    let L = r.left, T = r.top, R = r.right, B = r.height < 2 ? r.top + 40 : r.bottom;
    for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p), q = p.getBoundingClientRect();
      if (s.overflowX !== 'visible') { L = Math.max(L, q.left); R = Math.min(R, q.right); }
      if (s.overflowY !== 'visible') { T = Math.max(T, q.top); B = Math.min(B, q.bottom); }
    }
    // 見えない要素に枠を描かないため。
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
  // 背景の色が透明でない要素だけを、何かが写る要素として数えるため(文字を持つ要素と画像や入力の要素は、背景によらず数える)。
  return [...document.body.querySelectorAll('*')].some(e => { const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || e.closest('[data-worst-case-switch]')) return false; const own = [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim() !== ''); return (own || ['IMG', 'svg', 'CANVAS', 'VIDEO', 'INPUT', 'BUTTON'].includes(e.tagName) || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor)) && hit(e); });
}

function regions(f) {
  const H = Math.min(f.height, MAX_HEIGHT);
  // 枠のない場面でも撮る範囲を決められるようにするため。
  if (!f.rects.length) return { full: { x: 0, y: 0, width: f.width, height: H }, crop: { x: 0, y: 0, width: f.width, height: Math.min(f.height, 600) } };
  const L = Math.min(...f.rects.map(r => r.x)), T = Math.min(...f.rects.map(r => r.y)), R = Math.max(...f.rects.map(r => r.x + r.w)), B = Math.max(...f.rects.map(r => r.y + r.h));
  // 赤い枠を全体の写真から外さないため。
  const y0 = Math.max(0, Math.min(f.height - H, Math.round((T + B) / 2 - H / 2)));
  const MW = Math.min(MIN_WIDTH, f.width), CAP = L < f.width ? f.width : Math.max(f.width, f.pageWidth || f.width);
  let x0 = Math.max(0, Math.floor(L - PAD)), x1 = Math.min(CAP, Math.ceil(R + PAD), x0 + f.width);
  // 小さい要素の写真でも、まわりの様子が分かるようにするため。
  if (x1 - x0 < MW) { x0 = Math.max(0, Math.round((x0 + x1) / 2 - MW / 2)); x1 = Math.min(CAP, x0 + MW); x0 = Math.max(0, x1 - MW); }
  let c0 = Math.max(0, Math.floor(T - PAD)), c1 = Math.min(f.height, Math.ceil(B + PAD));
  // 低い要素でも、まわりが分かる高さにするため。
  if (c1 - c0 < 200) { c0 = Math.max(0, c0 - (200 - (c1 - c0)) / 2); c1 = Math.min(f.height, c0 + 200); }
  return { full: { x: Math.max(0, x1 - f.width), y: y0, width: f.width, height: H }, crop: { x: x0, y: Math.round(c0), width: Math.max(1, x1 - x0), height: Math.max(1, Math.round(c1 - c0)) } };
}

// 描画が落ち着く前の写真を残さないため、同じ写真が SAME 回そろうまで撮り直し、そろった写真を書く(TRIES 回で足りないときは、いちばん多く出た写真を書く)。
const SAME = 3;
// 同じ写真が SAME 回そろわないときも、撮り直しを決まった回数で終えるため。
const TRIES = 12;
async function shoot(page, file, clip) {
  await page.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
  const seen = [];
  let best = null;
  for (let i = 0; i < TRIES && !(best && best.n >= SAME); i++) {
    const buf = await page.screenshot({ fullPage: true, clip, animations: 'disabled', caret: 'hide' });
    let hit = seen.find(s => s.buf.equals(buf));
    if (!hit) { hit = { buf, n: 0 }; seen.push(hit); }
    hit.n++;
    if (!best || hit.n > best.n) best = hit;
  }
  fs.writeFileSync(file, best.buf);
  return file.split(path.sep).join('/');
}

// まとめの 1 組と、直すところごとの 1 組を撮る。visit は、条件と状態のページを開き、渡した関数を呼ぶ。
async function photosWith(c, draft, visit) {
  const dir = path.join(c.outDir, 'photos');
  fs.mkdirSync(dir, { recursive: true });
  const out = { overview: {}, fixes: {} };
  const look = (cond, state, locs, draw, fn) => visit(cond, state, async page => fn(page, await page.evaluate(frames, clean({ scope: draft.scope || c.scope, locs, draw }))));
  for (const state of ['sample', 'worst']) {
    // レポートのまとめの画面に貼れる大きさにするため。
    out.overview[state] = await look('normal', state, [], false, (page, f) => shoot(page, path.join(dir, 'まとめ-' + state + '.png'), { x: 0, y: 0, width: f.width, height: Math.min(f.height, 1600) }));
  }
  for (const fix of draft.fixes) {
    const p = fix.photo;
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

// 撮った画面の全体の写真から、CSS の px の範囲を切り出す関数を、スキルのツールのフォルダのブラウザで作る。scale は、写真の画素と CSS の px の比。
async function cropper(tools) {
  const browser = await launchChromium(tools, { headless: true });
  return {
    async crop(src, dst, clip, scale) {
      // 写真と同じ大きさのページを開くため(PNG の 16 バイト目と 20 バイト目に幅と高さがある)。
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

async function main(argv) {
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
  } catch (e) {
    if (e.終了 === 127) { process.stderr.write(`${止まる文(e.message, NEXT_TOOL)}\n`); return 127; }
    // 中止の表示の理由とユーザーが次にすることを、実行者が標準エラーから写せるように出す。
    // 理由の前後の文と終了コードは、決まり/まとめ.sql/止まりの文.sql が決める。
    const w = judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/止まりの文.sql'), inputs: { 段: { 値: '写真を撮れない' }, 事実: { 中身: {} } } }).出す物.答え;
    process.stderr.write(w.前 + String(e.message).split('\n')[0] + w.後);
    return w.終了;
  }
}

if (require.main === module) main(process.argv.slice(2)).then(code => process.exit(code));
module.exports = { frames, filled, cropper, regions, shoot, photosWith, MAX_HEIGHT };
