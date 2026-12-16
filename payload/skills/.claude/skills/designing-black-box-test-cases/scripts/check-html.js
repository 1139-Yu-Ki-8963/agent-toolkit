#!/usr/bin/env node
// 目的: render-html.js が書いた「テスト仕様書.html」の件数、リンク、画面の高さと幅を確かめる。
// 引数: <出力先のフォルダ> [--screens <画像を書くフォルダ>]
// 読むもの: 出力先のフォルダの「テスト仕様書.html」と、工程ごとのテストケースの md
// 書くもの: --screens を指定したときの画面の画像
// 終了コード: 0 は問題なし。1 は問題あり。2 は呼び出しの誤り。3 は Playwright がない。4 は読み書きの失敗。5 はブラウザを起動できない。6 は時間切れかブラウザの停止
//
// 確かめること
// 1. md と HTML の件数が同じか(工程ごとのテストケース、網羅の行、移るところ、見出しの分け方の範囲と参照、指摘の件数、サイドバーの件数)
// 2. ページの中のリンク(#...)の先が、すべてあるか
// 3. 幅 375px と 1280px で、どの画面も、開いたときのままの高さが 20,000px を超えないか
// 4. 幅 375px と 1280px で、どの画面(サイドバーの工程ごとの項目、工程ごとと全工程の指摘、読み方、テストケースのモーダル)も、
//    ページが画面の幅を超えず、横に動く枠(.scroll など)の外の要素が、枠をはみ出さないか(Playwright で測る)
// 使い方: node check-html.js <出力先のフォルダ> [--screens <画像を書くフォルダ>]
//   --screens では、高さが 20,000px 以下の画面はページ全体を、超える画面は先頭の 1 画面(幅 × 900px)だけを撮る。
// 終了コード: 0 は問題なし、1 は問題あり(標準出力に 1 行 1 件)、2 は呼び出しの誤り、3 は Playwright がない、
//   4 は HTML か md を読めないか形が違う、または画像を書けない、5 はブラウザを起動できない、
//   6 は起動、開く、切り替える、測る、撮るのどれかが時間切れか、ブラウザが途中で落ちた(4〜6 は標準エラーに「失敗:」)。
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const STAGES = ['単体', '結合', '総合'];
const WIDTHS = [375, 1280];
const MAX_HEIGHT = 20000; // 開いたときのままの画面の高さの上限(1 画面 900px の約 22 枚分)
const STEP_MS = +process.env.CHECK_HTML_STEP_MS || 60000; // 開く、切り替える、測る、撮るの 1 回ごとの時間の上限(テストでは環境変数で小さくする)
const PW_MS = STEP_MS + 5000; // Playwright の上限は、within より後に切れるようにする(止まった画面と幅を、within の文で返すため)
const args = process.argv.slice(2);
if (!(args.length === 1 || (args.length === 3 && args[1] === '--screens'))) {
  process.stderr.write('使い方: node check-html.js <出力先のフォルダ> [--screens <画像を書くフォルダ>]\n');
  process.exit(2);
}
const dir = args[0];
const shots = args[2] || null;
const htmlPath = path.join(dir, 'テスト仕様書.html');
function fail(msg, code) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(code || 4); }
class Timeout extends Error {}
// 1 回の処理に上限を付ける(page.evaluate には Playwright の時間の上限がかからないため)
const within = (what, pr) => { let t; return Promise.race([pr, new Promise((_, rej) => { t = setTimeout(() => rej(new Timeout(what)), STEP_MS); })]).finally(() => clearTimeout(t)); };
let html;
try { html = fs.readFileSync(htmlPath, 'utf8'); } catch (e) { fail(htmlPath + ' を読めない(' + e.code + ')'); }
const problems = [];

// ---------- 1. md と HTML の件数 ----------
const pick = id => { const m = html.match(new RegExp('<script id="' + id + '" type="application/json">([\\s\\S]*?)</script>')); if (!m) fail(htmlPath + ' に ' + id + ' の欄がない'); try { return JSON.parse(m[1]); } catch (e) { fail(htmlPath + ' の ' + id + ' の欄を JSON として読めない'); } };
const summary = pick('summary');
const store = pick('data');
if (!summary || typeof summary.stages !== 'object' || !store || !Array.isArray(store.findings)) fail(htmlPath + ' の summary か data の欄の形が違う');
const best = {};
for (const n of fs.readdirSync(dir)) {
  const m = n.match(/^テストケース-(単体|結合|総合)(?:-(\d+))?\.md$/);
  if (m && (!best[m[1]] || (m[2] ? +m[2] : 1) > best[m[1]].no)) best[m[1]] = { no: m[2] ? +m[2] : 1, file: n };
}
if (!Object.keys(best).length) fail(dir + ' に、名前が テストケース-<工程>.md の形の md が 1 つもない');
// 表の 1 行を列に分ける。セルの中の「\\|」は列の区切りに数えない(md の雛形は、セルの中の「|」を「\\|」と書く)
const cols = l => l.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map(c => c.trim());
const tableRows = (lines, from) => { let i = from; while (i < lines.length && !(/^\|/.test(lines[i]) && /^\|\s*-/.test(lines[i + 1] || ''))) i++; let n = 0; i += 2; while (i < lines.length && /^\|/.test(lines[i])) { n++; i++; } return n; };
for (const st of STAGES) {
  const want = best[st], got = summary.stages[st];
  if (!want && !got) continue;
  if (!want) { problems.push('件数: HTML は ' + st + ' を持つが、フォルダに ' + st + ' の md がない'); continue; }
  if (!got) { problems.push('件数: フォルダに ' + want.file + ' があるが、HTML は ' + st + ' を持たない'); continue; }
  if (got.file !== want.file) problems.push('件数: ' + st + ' の HTML は ' + got.file + ' から作られ、最新の ' + want.file + ' でない');
  let lines;
  try { lines = fs.readFileSync(path.join(dir, want.file), 'utf8').split(/\r?\n/); } catch (e) { fail(path.join(dir, want.file) + ' を読めない(' + e.code + ')'); }
  const cases = tableRows(lines, 0);
  const covAt = lines.findIndex(l => l.trim() === '## 網羅');
  const cov = covAt < 0 ? 0 : tableRows(lines, covAt);
  if (cases !== got.cases) problems.push('件数: ' + st + ' のテストケースは md ' + cases + ' 件、HTML ' + got.cases + ' 件');
  if (cov !== got.coverage) problems.push('件数: ' + st + ' の網羅の行は md ' + cov + ' 件、HTML ' + got.coverage + ' 件');
  const covEnd = covAt < 0 ? -1 : lines.findIndex((l, k) => k > covAt && /^## /.test(l));
  const covLines = covAt < 0 ? [] : lines.slice(covAt, covEnd < 0 ? lines.length : covEnd);
  const moves = covLines.filter(l => /^\|/.test(l) && (cols(l)[1] || '') === '移るところ').length;
  const movesHtml = (html.match(new RegExp('<section class="view" id="moves-' + st + '"[\\s\\S]*?(?=<section class="view"|<script id="summary")')) || [''])[0].split('<tr class="move">').length - 1;
  // サイドバーの件数が、md の行の数と同じか
  const side = (html.match(new RegExp('<nav class="side" data-side="' + st + '"[\\s\\S]*?</nav>')) || [''])[0];
  const sideN = v => { const m = side.match(new RegExp('data-v="' + v + '" data-n="(\\d+)"')); return m ? +m[1] : null; };
  const secRows = name => { const at = lines.findIndex(l => l.trim() === '## ' + name); if (at < 0) return 0; const end = lines.findIndex((l, k) => k > at && /^## /.test(l)); return tableRows(lines.slice(0, end < 0 ? lines.length : end), at); };
  const traceAt = lines.findIndex(l => l.trim() === '## 仕様のトレーサビリティ');
  const traceEnd = traceAt < 0 ? -1 : lines.findIndex((l, k) => k > traceAt && /^## /.test(l));
  const rules = traceAt < 0 ? 0 : lines.slice(traceAt, traceEnd < 0 ? lines.length : traceEnd).filter(l => /^\|/.test(l) && (cols(l)[2] || '') === '決まりを挙げた').length;
  const stageFindings = store.findings.filter(x => x.impacts && x.impacts[st]).length;
  // 節「見出しの分け方」は、前の形の md にはない。ないときは、サイドバーの項目もないことを確かめる
  const headsAt = lines.findIndex(l => l.trim() === '## 見出しの分け方');
  for (const [v, label, want] of [['cases', 'テストケース', cases], ['tmp', '仮に決めた点', secRows('仮に決めた点')], ['gaps', '足りない箇所', secRows('足りない箇所')], ['trace', '決まり', rules], ['findings-' + st, 'この工程の指摘', stageFindings]].concat(moves ? [['moves', '移るところ', moves]] : [], headsAt >= 0 ? [['heads', '見出しの分け方', secRows('見出しの分け方')]] : [])) {
    if (sideN(v) !== want) problems.push('件数: ' + st + ' のサイドバーの' + label + 'は ' + sideN(v) + ' 件で、md の ' + want + ' 件でない');
  }
  if (headsAt < 0 && sideN('heads') !== null) problems.push('件数: ' + st + ' の md は節「見出しの分け方」を持たないが、サイドバーは見出しの分け方の項目を持つ');
  if (headsAt >= 0) {
    // 分け方の列(3 列目)の範囲と参照の行の数が、md と画面で同じか
    const end = lines.findIndex((l, k) => k > headsAt && /^## /.test(l));
    const sec = lines.slice(headsAt, end < 0 ? lines.length : end);
    const t = sec.findIndex((l, k) => /^\|/.test(l) && /^\|\s*-/.test(sec[k + 1] || ''));
    const rows = [];
    for (let k = t < 0 ? sec.length : t + 2; k < sec.length && /^\|/.test(sec[k]); k++) rows.push(cols(sec[k]));
    const page = (html.match(new RegExp('<section class="view" id="heads-' + st + '"[\\s\\S]*?(?=<section class="view"|<script id="summary")')) || [''])[0];
    for (const [k, cls] of [['範囲', 'range'], ['参照', 'ref']]) {
      const mdN = rows.filter(r => r[2] === k).length, htmlN = page.split('<span class="hk hk-' + cls + '">').length - 1;
      if (mdN !== htmlN) problems.push('件数: ' + st + ' の見出しの分け方の' + k + 'は md ' + mdN + ' 行、画面 ' + htmlN + ' 行');
    }
  }
  if (moves !== movesHtml) problems.push('件数: ' + st + ' の移るところは md ' + moves + ' 行、網羅表の画面 ' + movesHtml + ' 行');
  const rowN = (html.match(new RegExp('<tr class="tc-row" data-kind="[^"]*" data-case="' + st + '-tc-', 'g')) || []).length;
  if (rowN !== got.cases) problems.push('件数: ' + st + ' のテストケースの一覧の行が ' + rowN + ' 行で、' + got.cases + ' 件でない');
  const details = (html.match(new RegExp('<template id="' + st + '-tc-[^"]+" class="tc"', 'g')) || []).length;
  if (details !== got.cases) problems.push('件数: ' + st + ' のテストケースの詳しい中身が ' + details + ' 個で、' + got.cases + ' 件でない');
}
const rowsOfFindings = (html.match(/<details class="frow" id="指摘-\d+"[ >]/g) || []).length;
if (rowsOfFindings !== store.findings.length) problems.push('件数: 指摘の表の行が ' + rowsOfFindings + ' 行で、データの ' + store.findings.length + ' 件でない');
const order = (html.match(/<details class="frow" id="指摘-(\d+)"[ >]/g) || []).map(x => +x.match(/\d+/)[0]);
if (order.some((n, i) => i > 0 && n < order[i - 1])) problems.push('並び: 指摘の表が、番号の順に並んでいない');

// ---------- 2. リンクの先 ----------
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
const views = new Set(['spec', 'coverage', 'findings', 'flist', 'bases', 'guide', ...Object.keys(summary.stages).flatMap(s => ['spec-' + s, 'coverage-' + s, 'findings-' + s, 'fs-' + s])]);
for (const m of html.matchAll(/href="#([^"]*)"/g)) {
  const t = m[1];
  if (!t || views.has(t) || ids.has(t)) continue;
  const w = t.match(/^who-(.+)-(\d+)$/);
  if (w && summary.stages[w[1]] && [...html.matchAll(new RegExp('<details class="frow" id="指摘-\\d+" data-st="([^"]*)" data-ask="' + w[2] + '"', 'g'))].some(m => m[1].split(' ').includes(w[1]))) continue;
  problems.push('リンク: #' + t + ' の先がない');
}

// ---------- 3. 画面の幅 ----------
function loadPlaywright() {
  try { return require('playwright'); } catch (e) { /* 次を試す */ }
  try { return require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')); } catch (e) { try { return require(path.join(process.env.APPDATA || '', 'npm', 'node_modules', 'playwright')); } catch (e2) { return null; } }
}
const pw = loadPlaywright();
if (!pw) {
  process.stderr.write('失敗: Playwright がない(npm install -g playwright と npx playwright install chromium で入れる)\n');
  process.exit(3);
}
(async () => {
  let browser;
  try { browser = await within('ブラウザの起動', pw.chromium.launch({ timeout: PW_MS })); } catch (e) {
    if (e instanceof Timeout || e.name === 'TimeoutError') fail('ブラウザの起動が時間切れ(1 回の上限は ' + STEP_MS / 1000 + ' 秒)', 6);
    fail('ブラウザを起動できない(' + String(e.message).split('\n')[0] + ')。npx playwright install chromium で入れる', 5);
  }
  const targets = [...Object.entries(summary.stages).flatMap(([s, x]) => (x.pages || []).concat('findings-' + s)), 'findings', 'guide'];
  // 工程ごとに、先頭のテストケースと最初の保留のテストケースのモーダルも測る
  const modals = Object.values(summary.stages).flatMap(x => x.open || []);
  targets.push(...modals);
  if (shots) fs.mkdirSync(shots, { recursive: true });
  for (const w of WIDTHS) {
    const page = await within(w + 'px の画面を作る', browser.newPage({ viewport: { width: w, height: 900 } }));
    page.setDefaultTimeout(PW_MS);
    await within(w + 'px で開く', page.goto('file://' + path.resolve(htmlPath)));
    for (const t0 of targets.flatMap(x => w <= 760 && !modals.includes(x) ? [x, x + '(目次を開いた形)'] : [x])) {
      const t = t0;
      const toc = t0.endsWith('(目次を開いた形)');
      await within(w + 'px で ' + t + ' に切り替える', page.evaluate(([h, open]) => { if (location.hash.slice(1) !== h) location.hash = h; document.querySelectorAll('.side:not([hidden])').forEach(n => n.classList.toggle('open', open)); }, [t0.replace('(目次を開いた形)', ''), toc]));
      await page.waitForTimeout(50);
      const r = await within(w + 'px の ' + t + ' を測る', page.evaluate(() => {
        const bad = [];
        // 横に動く枠は、overflow が auto か scroll の要素だけとする(hidden は中身を切り取るので、枠に数えずに測る)
        const scrollable = e => { const o = getComputedStyle(e).overflowX; return (o === 'auto' || o === 'scroll') && !e.classList.contains('mbody'); }; // モーダルの本体は、横に動かさないので枠に数えない
        document.querySelectorAll('.view:not([hidden]) *, .side:not([hidden]) *, dialog[open] *').forEach(e => {
          if (!e.getClientRects().length) return;
          for (let p = e.parentElement; p; p = p.parentElement) if (scrollable(p)) return;
          if (scrollable(e)) return;
          if (getComputedStyle(e).textOverflow === 'ellipsis' && !e.closest('.side')) return; // 末尾を「…」で切る作りは、開くと全文が出るので、はみ出しに数えない。目次は開く手段がないので数える
          if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) bad.push((e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ')[0] : '')) + ' ' + e.scrollWidth + 'px>' + e.clientWidth + 'px');
        });
        return { page: document.documentElement.scrollWidth, view: innerWidth, height: document.documentElement.scrollHeight, bad: bad.slice(0, 5), more: Math.max(0, bad.length - 5), modal: !!document.querySelector('dialog[open]') };
      }));
      if (modals.includes(t0) && !r.modal) problems.push('モーダル: ' + w + 'px で ' + t + ' のモーダルが開かない');
      if (r.height > MAX_HEIGHT) problems.push('高さ: ' + w + 'px の ' + t + ' で、画面の高さが ' + r.height + 'px あり、' + MAX_HEIGHT + 'px を超える');
      if (r.page > r.view) problems.push('幅: ' + w + 'px の ' + t + ' で、ページの幅が ' + r.page + 'px あり、画面の幅 ' + r.view + 'px を超える');
      r.bad.forEach(b => problems.push('幅: ' + w + 'px の ' + t + ' で、' + b + ' がはみ出す'));
      if (r.more) problems.push('幅: ' + w + 'px の ' + t + ' で、ほかに ' + r.more + ' 個がはみ出す');
      // 高さが上限を超える画面は、ページ全体を撮らずに、先頭の 1 画面だけを撮る(撮る時間が長くなりすぎないように)
      if (shots) await within(w + 'px の ' + t + ' を撮る', page.screenshot({ path: path.join(shots, t.replace('(目次を開いた形)', '-目次') + '-' + w + '.png'), fullPage: r.height <= MAX_HEIGHT, timeout: PW_MS }));
    }
    await page.close();
  }
  await browser.close();
  if (problems.length) { problems.forEach(p => process.stdout.write(p + '\n')); process.exit(1); }
  process.stdout.write('問題なし: ' + htmlPath + '(工程 ' + (Object.keys(summary.stages).join('、') || 'なし') + '、指摘 ' + store.findings.length + ' 件、幅 ' + WIDTHS.join('px と ') + 'px)\n');
})().catch(e => {
  const msg = String(e.message).split('\n')[0];
  if (e instanceof Timeout || e.name === 'TimeoutError') fail('時間切れ(' + msg + '。1 回の上限は ' + STEP_MS / 1000 + ' 秒)', 6);
  if (/Target (crashed|closed)|Page crashed/.test(msg)) fail('ブラウザが途中で落ちた(' + msg + '。画面が重すぎるときに起こる)', 6);
  if (e.code) fail('画像のフォルダか画像のファイルを書けない(' + e.code + ')', 4);
  fail('ブラウザで開けない(' + msg + ')', 4);
});
