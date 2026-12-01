#!/usr/bin/env node
// render-html.js が書いた経験ベースの HTML(md と同じ名前の .html)を確かめる。
// 1. md と HTML の件数が同じか(テストケース、網羅の行、カードの枚数)
// 2. ページの中のリンク(#...)の先が、すべてあるか
// 1 と 2 に問題があれば、Playwright を読まずに終了コード 1 で終える。
// 3. 幅 375px と 1280px で、テスト仕様書と網羅表の画面が、画面の幅を超えず、横に動く枠の外の要素が枠をはみ出さないか(Playwright で測る)
//    Playwright は、ツールのフォルダの node_modules/playwright から読み、そこになければ、グローバル(npm root -g)の playwright から読む。
// 使い方: node check-html.js <テストケースの md のパス> <ツールのフォルダ>
// 終了コード: 0 は問題なし、1 は問題あり(標準出力に 1 行 1 件)、2 は呼び出しの誤り、3 は Playwright がツールのフォルダにもグローバルにもない、4 は md か HTML を読めないかブラウザで開けない(標準エラーに「失敗:」)。
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const WIDTHS = [375, 1280];
const args = process.argv.slice(2);
if (args.length !== 2 || !/\.md$/.test(args[0])) { process.stderr.write('使い方: node check-html.js <テストケースの md のパス> <ツールのフォルダ>\n'); process.exit(2); }
const [mdPath, toolDir] = args;
const htmlPath = mdPath.replace(/\.md$/, '.html');
function fail(msg) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(4); }
let html, lines;
try { html = fs.readFileSync(htmlPath, 'utf8'); } catch (e) { fail(htmlPath + ' を読めない(' + e.code + ')'); }
try { lines = fs.readFileSync(mdPath, 'utf8').split(/\r?\n/); } catch (e) { fail(mdPath + ' を読めない(' + e.code + ')'); }
const problems = [];

// ---------- 1. md と HTML の件数 ----------
const sm = html.match(/<script id="summary" type="application\/json">([\s\S]*?)<\/script>/);
if (!sm) fail(htmlPath + ' に summary の欄がない(render-html.js で書いた HTML でない)');
const summary = JSON.parse(sm[1]);
const tableRows = from => { let i = from; while (i < lines.length && !(/^\|/.test(lines[i]) && /^\|\s*-/.test(lines[i + 1] || ''))) i++; let n = 0; for (i += 2; i < lines.length && /^\|/.test(lines[i]); i++) n++; return n; };
const cases = tableRows(0);
const covAt = lines.findIndex(l => l.trim() === '## 網羅');
const cov = covAt < 0 ? 0 : tableRows(covAt);
if (summary.file !== path.basename(mdPath)) problems.push('件数: HTML は ' + summary.file + ' から作られ、' + path.basename(mdPath) + ' から作られていない');
if (cases !== summary.cases) problems.push('件数: テストケースは md ' + cases + ' 件、HTML ' + summary.cases + ' 件');
if (cov !== summary.coverage) problems.push('件数: 網羅の行は md ' + cov + ' 件、HTML ' + summary.coverage + ' 件');
const cards = (html.match(new RegExp('<article id="' + summary.stage + '-tc-[^"]+"', 'g')) || []).length;
if (cards !== summary.cases) problems.push('件数: テストケースのカードが ' + cards + ' 枚で、' + summary.cases + ' 件でない');

// ---------- 2. リンクの先 ----------
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
const views = new Set(['spec-' + summary.stage, 'coverage-' + summary.stage]);
for (const m of html.matchAll(/href="#([^"]*)"/g)) if (m[1] && !views.has(m[1]) && !ids.has(m[1])) problems.push('リンク: #' + m[1] + ' の先がない');
if (problems.length) { problems.forEach(p => process.stdout.write(p + '\n')); process.exit(1); }

// ---------- 3. 画面の幅 ----------
function loadPlaywright() {
  const local = path.resolve(toolDir, 'node_modules', 'playwright');
  try { return { pw: require(local), dir: local }; } catch (e) { /* 次を試す */ }
  try { const g = path.join(execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), 'playwright'); return { pw: require(g), dir: g }; } catch (e) { return null; }
}
const loaded = loadPlaywright();
if (!loaded) { process.stderr.write('失敗: Playwright が ' + toolDir + ' にも、グローバル(npm root -g)にもない(スキルをもう一度頼み、step 1-4 で、ツールのフォルダに playwright を入れる)\n'); process.exit(3); }
const pw = loaded.pw;
(async () => {
  const browser = await pw.chromium.launch();
  for (const w of WIDTHS) {
    const page = await browser.newPage({ viewport: { width: w, height: 900 } });
    await page.goto('file://' + path.resolve(htmlPath));
    for (const t of [...views]) {
      await page.evaluate(h => { location.hash = h; document.getElementById('bases').open = true; }, t);
      await page.waitForTimeout(50);
      const r = await page.evaluate(() => {
        const bad = [];
        // 横に動く枠は、overflow が auto か scroll の要素だけとする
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
    }
    await page.close();
  }
  await browser.close();
  if (problems.length) { problems.forEach(p => process.stdout.write(p + '\n')); process.exit(1); }
  process.stdout.write('問題なし: ' + htmlPath + '(テストケース ' + summary.cases + ' 件、網羅 ' + summary.coverage + ' 行、幅 ' + WIDTHS.join('px と ') + 'px)\n');
})().catch(e => fail('ブラウザで開けない(' + String(e.message).split('\n')[0] + ')。node "' + path.join(loaded.dir, 'cli.js') + '" install chromium を実行してから、もう一度頼む'));
