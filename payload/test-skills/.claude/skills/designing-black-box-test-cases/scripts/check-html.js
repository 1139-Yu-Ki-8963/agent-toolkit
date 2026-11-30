#!/usr/bin/env node
// render-html.js が書いた「テスト仕様書.html」を確かめる。
// 1. md と HTML の件数が同じか(工程ごとのテストケース、網羅の行、指摘の件数)
// 2. ページの中のリンク(#...)の先が、すべてあるか
// 3. 幅 375px と 1280px で、どの画面(工程ごとのテスト仕様書と網羅表、テストベースへの指摘)も、
//    ページが画面の幅を超えず、横に動く枠(.scroll など)の外の要素が、枠をはみ出さないか(Playwright で測る)
// 使い方: node check-html.js <出力先のフォルダ> [--screens <画像を書くフォルダ>]
// 終了コード: 0 は問題なし、1 は問題あり(標準出力に 1 行 1 件)、2 は呼び出しの誤り、3 は Playwright がない、4 は HTML を読めないかブラウザで開けない(標準エラーに「失敗:」)。
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const STAGES = ['単体', '結合', '総合'];
const WIDTHS = [375, 1280];
const args = process.argv.slice(2);
if (!(args.length === 1 || (args.length === 3 && args[1] === '--screens'))) {
  process.stderr.write('使い方: node check-html.js <出力先のフォルダ> [--screens <画像を書くフォルダ>]\n');
  process.exit(2);
}
const dir = args[0];
const shots = args[2] || null;
const htmlPath = path.join(dir, 'テスト仕様書.html');
function fail(msg) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(4); }
let html;
try { html = fs.readFileSync(htmlPath, 'utf8'); } catch (e) { fail(htmlPath + ' を読めない(' + e.code + ')'); }
const problems = [];

// ---------- 1. md と HTML の件数 ----------
const pick = id => { const m = html.match(new RegExp('<script id="' + id + '" type="application/json">([\\s\\S]*?)</script>')); if (!m) fail(htmlPath + ' に ' + id + ' の欄がない'); return JSON.parse(m[1]); };
const summary = pick('summary');
const store = pick('data');
const best = {};
for (const n of fs.readdirSync(dir)) {
  const m = n.match(/^テストケース-(単体|結合|総合)(?:-(\d+))?\.md$/);
  if (m && (!best[m[1]] || (m[2] ? +m[2] : 1) > best[m[1]].no)) best[m[1]] = { no: m[2] ? +m[2] : 1, file: n };
}
const tableRows = (lines, from) => { let i = from; while (i < lines.length && !(/^\|/.test(lines[i]) && /^\|\s*-/.test(lines[i + 1] || ''))) i++; let n = 0; i += 2; while (i < lines.length && /^\|/.test(lines[i])) { n++; i++; } return n; };
for (const st of STAGES) {
  const want = best[st], got = summary.stages[st];
  if (!want && !got) continue;
  if (!want) { problems.push('件数: HTML は ' + st + ' を持つが、フォルダに ' + st + ' の md がない'); continue; }
  if (!got) { problems.push('件数: フォルダに ' + want.file + ' があるが、HTML は ' + st + ' を持たない'); continue; }
  if (got.file !== want.file) problems.push('件数: ' + st + ' の HTML は ' + got.file + ' から作られ、最新の ' + want.file + ' でない');
  const lines = fs.readFileSync(path.join(dir, want.file), 'utf8').split(/\r?\n/);
  const cases = tableRows(lines, 0);
  const covAt = lines.findIndex(l => l.trim() === '## 網羅');
  const cov = covAt < 0 ? 0 : tableRows(lines, covAt);
  if (cases !== got.cases) problems.push('件数: ' + st + ' のテストケースは md ' + cases + ' 件、HTML ' + got.cases + ' 件');
  if (cov !== got.coverage) problems.push('件数: ' + st + ' の網羅の行は md ' + cov + ' 件、HTML ' + got.coverage + ' 件');
  const cards = (html.match(new RegExp('<article id="' + st + '-tc-[^"]+"', 'g')) || []).length;
  if (cards !== got.cases) problems.push('件数: ' + st + ' のテストケースのカードが ' + cards + ' 枚で、' + got.cases + ' 件でない');
}
const rowsOfFindings = (html.match(/<tr id="指摘-\d+">/g) || []).length;
if (rowsOfFindings !== store.findings.length) problems.push('件数: 指摘の表の行が ' + rowsOfFindings + ' 行で、データの ' + store.findings.length + ' 件でない');
const order = (html.match(/<tr id="指摘-(\d+)">/g) || []).map(x => +x.match(/\d+/)[0]);
if (order.some((n, i) => i > 0 && n < order[i - 1])) problems.push('並び: 指摘の表が、番号の順に並んでいない');

// ---------- 2. リンクの先 ----------
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
const views = new Set(['spec', 'coverage', 'findings', ...Object.keys(summary.stages).flatMap(s => ['spec-' + s, 'coverage-' + s, 'findings-' + s])]);
for (const m of html.matchAll(/href="#([^"]*)"/g)) {
  const t = m[1];
  if (!t || views.has(t) || ids.has(t)) continue;
  problems.push('リンク: #' + t + ' の先がない');
}

// ---------- 3. 画面の幅 ----------
function loadPlaywright() {
  try { return require('playwright'); } catch (e) { /* 次を試す */ }
  try { return require(path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright')); } catch (e) { return null; }
}
const pw = loadPlaywright();
if (!pw) {
  process.stderr.write('失敗: Playwright がない(npm install -g playwright と npx playwright install chromium で入れる)\n');
  process.exit(3);
}
(async () => {
  const browser = await pw.chromium.launch();
  const targets = [...Object.keys(summary.stages).flatMap(s => ['spec-' + s, 'coverage-' + s]), 'findings'];
  if (shots) fs.mkdirSync(shots, { recursive: true });
  for (const w of WIDTHS) {
    const page = await browser.newPage({ viewport: { width: w, height: 900 } });
    await page.goto('file://' + path.resolve(htmlPath));
    for (const t of targets) {
      await page.evaluate(h => { location.hash = h; document.getElementById('bases').open = true; }, t);
      await page.waitForTimeout(50);
      const r = await page.evaluate(() => {
        const bad = [];
        // 横に動く枠は、overflow が auto か scroll の要素だけとする(hidden は中身を切り取るので、枠に数えずに測る)
        const scrollable = e => { const o = getComputedStyle(e).overflowX; return o === 'auto' || o === 'scroll'; };
        document.querySelectorAll('.view:not([hidden]) *, .topnav *, #bases *').forEach(e => {
          if (!e.getClientRects().length) return;
          for (let p = e.parentElement; p; p = p.parentElement) if (scrollable(p)) return;
          if (scrollable(e)) return;
          if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) bad.push((e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ')[0] : '')) + ' ' + e.scrollWidth + 'px>' + e.clientWidth + 'px');
        });
        return { page: document.documentElement.scrollWidth, view: innerWidth, bad: bad.slice(0, 5), more: Math.max(0, bad.length - 5) };
      });
      if (r.page > r.view) problems.push('幅: ' + w + 'px の ' + t + ' で、ページの幅が ' + r.page + 'px あり、画面の幅 ' + r.view + 'px を超える');
      r.bad.forEach(b => problems.push('幅: ' + w + 'px の ' + t + ' で、' + b + ' がはみ出す'));
      if (r.more) problems.push('幅: ' + w + 'px の ' + t + ' で、ほかに ' + r.more + ' 個がはみ出す');
      if (shots) await page.screenshot({ path: path.join(shots, t + '-' + w + '.png'), fullPage: true });
    }
    await page.close();
  }
  await browser.close();
  if (problems.length) { problems.forEach(p => process.stdout.write(p + '\n')); process.exit(1); }
  process.stdout.write('問題なし: ' + htmlPath + '(工程 ' + (Object.keys(summary.stages).join('、') || 'なし') + '、指摘 ' + store.findings.length + ' 件、幅 ' + WIDTHS.join('px と ') + 'px)\n');
})().catch(e => fail('ブラウザで開けない(' + e.message.split('\n')[0] + ')'));
