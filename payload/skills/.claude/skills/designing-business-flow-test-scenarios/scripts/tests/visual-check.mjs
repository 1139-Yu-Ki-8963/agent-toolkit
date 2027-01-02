#!/usr/bin/env node
// 目的: skill が出す HTML を、ブラウザで開き、幅 1280px と 375px で、共通の見た目の決まりを守っているかを確かめる。
// 引数: <HTML のパス>...(1 つ以上)。--json を付けると、結果を JSON で出す
// 読むもの: 引数の HTML
// 書くもの: なし
// 終了コード: 0 は違反なし。1 は違反あり(標準出力に、HTML ごとに 1 行 1 件)。2 は引数の誤り。3 は Playwright がない。5 はブラウザを起動できない
// 確かめること:
//   1. 本文の見出しと文の要素が、どれも白い枠(背景が --so-surface で、枠の線を持つ要素)の中にある
//   2. 白い枠の中に、線付きの枠(4 辺に線を持つ、行の中に並ばない要素)が入っていない。data-so-keep を持つ要素の中と、その要素自身は除く
//   3. 状態の札(.pill .so-tag .badge .kind .hk)の文字と地のコントラスト比が 4.5 以上
//   4. 見える文に、「-」だけの値、見出しにつながった「-」、ファイルの場所の形の字がない(「詳しい記録」の折りたたみの中と、<pre> の中を除く)
//   5. 幅 375px で、横にはみ出す要素がない(overflow-x が auto か scroll の箱の中を除く)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { 直接か } from '../../../共通/scripts/shared/動作を選ぶ.mjs';

export const WIDTHS = [1280, 375];
export const SCHEMES = ['light', 'dark'];

export function loadPlaywright() {
  const roots = [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.tools', 'node_modules'), process.cwd(), ...String(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)];
  try { roots.push(execFileSync('npm', ['root', '-g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch (e) { /* npm がないときは次へ */ }
  for (const name of ['playwright', 'playwright-core']) {
    for (const r of roots) {
      try { return createRequire(path.join(r, 'x.js'))(name); } catch (e) { /* 次を試す */ }
      try { return createRequire(path.join(r, 'x.js'))(path.join(r, name)); } catch (e) { /* 次を試す */ }
    }
  }
  return null;
}

// ブラウザの中で動く関数。違反を { check, text } の配列で返す(文字列の URL に依存しない)
function audit(opts) {
  const out = [];
  const add = (check, el, extra) => { out.push({ check, where: describe(el), text: extra || '' }); };
  // 外れの場所を短く示すため、class の 1 つ目だけを名前に使う
  const describe = (e) => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(/\s+/)[0] : ''));
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;background:var(--so-surface,#fff)';
  document.body.appendChild(probe);
  const surface = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const parse = (c) => {
    // ブラウザは色を rgb と color(srgb) の 2 通りで返すので、両方を同じ数値に直す
    const m = String(c).match(/rgba?\(([^)]+)\)/);
    if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
    const s = String(c).match(/color\(srgb ([^)]+)\)/);
    if (s) { const p = s[1].split(/[ /]+/).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 }; }
    return { r: 0, g: 0, b: 0, a: 0 };
  };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const visible = (e) => { const r = e.getClientRects(); if (!r.length) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none'; };
  const hasLine = (s, side) => parseFloat(s['border' + side + 'Width']) > 0 && s['border' + side + 'Style'] !== 'none' && parse(s['border' + side + 'Color']).a > 0;
  const fourSides = (s) => ['Top', 'Right', 'Bottom', 'Left'].every((x) => hasLine(s, x));
  const sameColor = (a, b) => { const p = parse(a), q = parse(b); return Math.abs(p.r - q.r) < 1 && Math.abs(p.g - q.g) < 1 && Math.abs(p.b - q.b) < 1 && p.a > 0.99; };
  const isFrame = (e) => { const s = getComputedStyle(e); return sameColor(s.backgroundColor, surface) && (fourSides(s) || e.tagName === 'DIALOG'); };
  const inChrome = (e) => !!e.closest('nav, [data-so-chrome], script, style, template');
  const inRecord = (e) => { for (let p = e; p; p = p.parentElement) { if (p.tagName === 'PRE') return true; if (p.tagName === 'DETAILS') { const sm = p.querySelector(':scope > summary'); if (sm && sm.textContent.trim() === '詳しい記録') return true; } } return false; };

  // 1. 本文の見出しと文の要素は、白い枠の中にある
  document.querySelectorAll('h1,h2,h3,h4,p,li,dt,dd').forEach((e) => {
    if (!visible(e) || inChrome(e) || !e.textContent.trim()) return;
    if (e.closest('[data-so-chrome]')) return;
    let framed = false;
    for (let p = e; p && p !== document.documentElement; p = p.parentElement) {
      if (p === document.body) break;
      if (isFrame(p)) { framed = true; break; }
    }
    if (!framed) add('白い枠の外', e, e.textContent.trim().slice(0, 30));
  });

  // 2. 白い枠の中に、線付きの枠が入っていない
  document.querySelectorAll('body *').forEach((e) => {
    if (!visible(e) || e.closest('[data-so-keep], template, script, style')) return;
    const tag = e.tagName;
    if (['TD', 'TH', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY', 'DIALOG', 'IMG', 'SVG', 'A'].includes(tag)) return;
    const s = getComputedStyle(e);
    // 行の中の部品と、箱を持たない部品は、余白を測る対象にならない
    if (/^inline/.test(s.display) || s.display === 'contents') return;
    if (!fourSides(s)) return;
    // 状態の札、小さな記号、押すボタンは、枠ではなく部品とする
    if (e.matches('.pill,.kind,.hk,.chip,.dchip,.stg,.off,.tmp,.so-tag,.so-btn,.so-btn-primary,.fbtn,.sw,.badge,.tag') || parseFloat(s.borderTopLeftRadius) >= 100) return;
    let inside = false;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (isFrame(p)) { inside = true; break; }
    if (inside) add('枠の中の枠', e, (e.textContent || '').trim().slice(0, 30));
  });
  // 表の 4 辺のセルの線は、枠の中では区切りの線だけにする
  document.querySelectorAll('td,th').forEach((e) => {
    if (!visible(e) || e.closest('[data-so-keep], template')) return;
    const s = getComputedStyle(e);
    if (!(hasLine(s, 'Left') && hasLine(s, 'Right'))) return;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (isFrame(p)) { add('枠の中の枠(表のセルの縦の線)', e, e.textContent.trim().slice(0, 30)); return; }
  });

  // 3. 状態の札のコントラスト比
  document.querySelectorAll('.pill,.so-tag,.badge,.kind,.hk,.chip,.dchip').forEach((e) => {
    if (!visible(e) || inChrome(e) && !e.closest('nav')) return;
    const fg = parse(getComputedStyle(e).color);
    let bg = { r: 255, g: 255, b: 255, a: 0 };
    for (let p = e; p; p = p.parentElement) { const c = parse(getComputedStyle(p).backgroundColor); if (c.a > 0.99) { bg = c; break; } }
    if (bg.a === 0) bg = parse(getComputedStyle(document.body).backgroundColor);
    const r = ratio(fg, bg);
    if (r < 4.5) add('札のコントラスト', e, e.textContent.trim() + ' ' + r.toFixed(2));
  });

  // 4. 見える文の「-」とファイルの場所
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  // 使う人に見せない、フォルダの場所が画面に出ていないかを、拡張子を手がかりに見つける
  const PATH = /(?:[^\s/:()「」、。]+\/)+[^\s/:()「」、。]*\.(?:md|json|js|mjs|cjs|html|css|txt|csv|png|jpg|log|ya?ml|tsx?|sql|sh)\b/;
  const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const e = n.parentElement;
    if (!e || !visible(e) || e.closest('script,style,template,noscript') || inRecord(e)) continue;
    const t = n.textContent.trim();
    if (!t) continue;
    // 横線は、字の種類が違っても同じに見えるので、4 種類とも見る
    if (/^[-−–—]$/.test(t)) add('「-」だけの値', e, t);
    else if (PATH.test(t) && !/:\/\//.test(t)) add('ファイルの場所', e, t.slice(0, 50));
  }
  document.querySelectorAll('h1,h2,h3,h4,p,dt,dd,td,th,li,div,span,small,b').forEach((e) => {
    if (!visible(e) || e.closest('script,style,template') || inRecord(e) || seen.has(e)) return;
    if (e.children.length > 3) return;
    // HTML の中の改行と字下げは画面に出ないので、見える文と同じ形にして調べる
    const t = e.textContent.replace(/\s+/g, ' ').trim();
    // 見出しの後ろに空の値の横線が続いた形を見つける。開閉の記号の + が付く見出しは除く
    if (t.length > 1 && /\s[-−–—]$/.test(t) && !/[+＋]/.test(t.slice(-4))) add('見出しにつながった「-」', e, t.slice(-30));
  });

  // 5. 幅 375px の横はみ出し
  if (opts.narrow) {
    const scrollable = (e) => { const o = getComputedStyle(e).overflowX; return o === 'auto' || o === 'scroll'; };
    if (document.documentElement.scrollWidth > innerWidth + 1) add('横はみ出し(ページ)', document.documentElement, document.documentElement.scrollWidth + 'px>' + innerWidth + 'px');
    document.querySelectorAll('body *').forEach((e) => {
      if (!visible(e) || e.closest('template,script,style,dialog:not([open])')) return;
      for (let p = e.parentElement; p; p = p.parentElement) if (scrollable(p) && p !== document.body && p !== document.documentElement) return;
      if (scrollable(e) && e !== document.body) return;
      const r = e.getBoundingClientRect();
      if (r.width > 0 && r.right > innerWidth + 1) add('横はみ出し', e, Math.round(r.right) + 'px>' + innerWidth + 'px');
    });
  }
  return out;
}

export async function auditFile(pw, browser, htmlPath) {
  const results = [];
  const url = pathToFileURL(path.resolve(htmlPath)).href;
  for (const scheme of SCHEMES) {
    for (const w of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: scheme });
      const page = await ctx.newPage();
      await page.goto(url);
      // 切り替えで隠れている画面(.view[hidden])をすべて出し、「詳しい記録」以外の折りたたみを開いて、見える状態で確かめる
      await page.evaluate(() => {
        document.querySelectorAll('.view[hidden]').forEach((v) => { v.hidden = false; });
        document.querySelectorAll('details:not([open])').forEach((d) => { const sm = d.querySelector(':scope > summary'); if (!sm || sm.textContent.trim() !== '詳しい記録') d.open = true; });
      });
      const rows = new Map();
      const collect = (v) => { for (const x of v) rows.set(x.check + '|' + x.where + '|' + x.text, x); };
      collect(await page.evaluate(audit, { narrow: w === 375 }));
      // 詳細を開くダイアログがあるときは、template の中身を 1 件ずつ入れて開き、確かめる
      const n = await page.evaluate(() => (document.querySelector('dialog') ? document.querySelectorAll('template[id]').length : 0));
      for (let i = 0; i < Math.min(n, 8); i++) {
        const ok = await page.evaluate((i) => {
          const t = document.querySelectorAll('template[id]')[i], d = document.querySelector('dialog'), body = d && (d.querySelector('#mbody') || d.querySelector('.mbody'));
          if (!t || !body) return false;
          body.textContent = '';
          body.appendChild(t.content.cloneNode(true));
          if (!d.open) d.showModal();
          return true;
        }, i);
        if (!ok) break;
        collect(await page.evaluate(audit, { narrow: w === 375 }));
      }
      await page.evaluate(() => { const d = document.querySelector('dialog'); if (d && d.open) d.close(); });
      for (const x of rows.values()) results.push({ file: htmlPath, width: w, scheme, ...x });
      await ctx.close();
    }
  }
  return results;
}

export async function launch(pw) {
  try { return await pw.chromium.launch(); } catch (e) { const err = new Error(String(e.message).split('\n')[0]); err.code = 'LAUNCH'; throw err; }
}

if (直接か(import.meta.url)) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const files = args.filter((a) => a !== '--json');
  if (!files.length) { process.stderr.write('理由: 引数に HTML のパスがない\nユーザーが次にすること: node visual-check.mjs <HTML のパス>... [--json] の形で渡して、もう一度実行する\n'); process.exit(2); }
  const pw = loadPlaywright();
  if (!pw) { process.stderr.write('失敗: Playwright がない(NODE_PATH に playwright-core の置き場を入れる)\n'); process.exit(3); }
  let browser;
  try { browser = await launch(pw); } catch (e) { process.stderr.write('失敗: ブラウザを起動できない(' + e.message + ')\n理由: ブラウザを起動できない\nユーザーが次にすること: NODE_PATH に playwright-core の置き場を入れるか、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する\n'); process.exit(5); }
  const all = [];
  for (const f of files) { try { all.push(...await auditFile(pw, browser, f)); } catch (e) { all.push({ file: f, width: 0, scheme: '-', check: '開けない', where: '', text: String(e.message).split('\n')[0] }); } }
  await browser.close();
  if (asJson) process.stdout.write(JSON.stringify(all, null, 1) + '\n');
  else {
    const by = new Map();
    for (const r of all) { const k = r.file + '\t' + r.check; by.set(k, (by.get(k) || 0) + 1); }
    for (const r of all) process.stdout.write(r.file + ' [' + r.width + 'px ' + r.scheme + '] ' + r.check + ' ' + r.where + ' ' + r.text + '\n');
  }
  if (all.length) process.stderr.write('理由: 見た目の違反が ' + all.length + ' 件ある\nユーザーが次にすること: 標準出力の行の箇所を直して、もう一度実行する\n');
  process.exitCode = all.length ? 1 : 0;
}
