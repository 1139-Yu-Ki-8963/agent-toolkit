#!/usr/bin/env node
// 目的: render-scenarios-html.js が書いたシナリオの HTML が、元のシナリオの JSON と件数と並びで合い、リンクの先があり、1 行を押すと流れが開き、単体・結合・総合の切り替えを持たず、幅 375px と 1280px で横にはみ出さないかを確かめる。
// 引数: <シナリオの JSON のパス> <HTML のパス> [--screens <画像を書くフォルダ>]
// 読むもの: 引数の JSON と HTML
// 書くもの: --screens を指定したときの画面の画像
// 終了コード: 0 は問題なし。1 は問題あり(標準出力に 1 行 1 件、標準エラーに「理由:」と「ユーザーが次にすること:」の 2 行)。2 は呼び出しの誤り。3 は Playwright がない。4 は JSON か HTML を読めないか、形が違う、または画像を書けない。5 はブラウザを起動できない
//
// 確かめること
// 1. HTML に埋めたデータが JSON と同じか。サイドバーの項目の件数と、各画面の表の行の数が、JSON の節と同じか
// 2. シナリオの一覧の行の数と、段の数の列が、JSON と同じか。流れの行の段の数が、JSON の流れの数と同じか。一覧の列が ID、名前、種類、担い手、段の数、仮の番号か
// 2b. 各シナリオの行が、自分の業務(とドメイン)の塊の中にあるか。業務を選ぶとその業務の行だけが見え、ドメインを選ぶと業務の選択がそのドメインの業務だけになるか
// 3. ページ内のリンク(#...)の先があるか
// 4. 1 行を押すと、その下に流れが開き、もう一度押すと閉じるか
// 5. サイドバーと本文に、単体・結合・総合の切り替えがないか
// 6. 見える文にバッククォートの字がないか
// 7. 幅 375px と 1280px で、サイドバーの項目ごとの画面が横にはみ出さず、高さが 20,000px を超えないか
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { validate } = require('../check-scenarios-json.js');

const WIDTHS = [375, 1280];
const MAX_HEIGHT = 20000;
const args = process.argv.slice(2);
if (!(args.length === 2 || (args.length === 4 && args[2] === '--screens'))) {
  process.stderr.write('理由: 引数が、node check-scenarios-html.js <シナリオの JSON のパス> <HTML のパス> [--screens <画像を書くフォルダ>] の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
  process.exit(2);
}
const [jsonPath, htmlPath] = args;
const shots = args[3] || null;
const fail = (msg, next, code) => { process.stderr.write('理由: ' + msg + '\nユーザーが次にすること: ' + next + '\n'); process.exit(code || 4); };
let doc, html;
try { doc = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { fail(jsonPath + ' を読めない(' + (e.code || e.message) + ')', 'シナリオの JSON のパスと読む権限を確かめてから、もう一度実行する'); }
try { html = fs.readFileSync(htmlPath, 'utf8'); } catch (e) { fail(htmlPath + ' を読めない(' + e.code + ')', 'HTML のパスと読む権限を確かめてから、もう一度実行する'); }
const bad = validate(doc);
if (bad.length) fail(jsonPath + ' が、シナリオの JSON の形から外れている(' + bad[0] + ')', 'node check-scenarios-json.js で外れた箇所を確かめて直してから、もう一度実行する');

const problems = [];
const S = doc.節, scs = doc.シナリオ;
const pick = (id) => { const m = html.match(new RegExp('<script[^>]*id="' + id + '"[^>]*>([\\s\\S]*?)</script>')); if (!m) fail(htmlPath + ' に ' + id + ' の欄がない', 'node render-scenarios-html.js で HTML を作り直してから、もう一度実行する'); try { return JSON.parse(m[1]); } catch (e) { return fail(htmlPath + ' の ' + id + ' の欄を JSON として読めない', 'node render-scenarios-html.js で HTML を作り直してから、もう一度実行する'); } };
const summary = pick('summary');
const data = pick('data');
if (JSON.stringify(data) !== JSON.stringify(doc)) problems.push('データ: HTML に埋めたデータが、JSON と違う');

// ---------- 1. サイドバーの件数と表の行の数 ----------
const sideCount = (v) => { const m = html.match(new RegExp('<a class="item[^"]*" href="#' + v + '" data-v="' + v + '"><span>[^<]*</span><span class="cnt[^"]*">(\\d+)</span>')); return m ? Number(m[1]) : null; };
const want = { scn: scs.length, cover: S.網羅.length, tmp: S.仮に決めた点.length, gaps: S.足りない箇所.length, findings: S.業務の資料への指摘.length, read: S.読んだ範囲.ファイル.length };
for (const [v, n] of Object.entries(want)) {
  const got = sideCount(v);
  if (got !== n) problems.push('件数: サイドバーの「' + v + '」が ' + got + ' で、JSON の ' + n + ' でない');
}
const view = (id) => (html.match(new RegExp('<section class="view" id="' + id + '"[\\s\\S]*?</section>')) || [''])[0];
const bodyRows = (part) => ((part.match(/<tbody>[\s\S]*?<\/tbody>/) || [''])[0].match(/<tr[ >]/g) || []).length;
const coverRows = new Set((view('cover').match(/<tr data-r="\d+"/g) || [])).size;
if (coverRows !== S.網羅.length) problems.push('件数: 網羅の表の行が ' + coverRows + ' 行で、JSON の ' + S.網羅.length + ' 件でない');
const tmpRows = bodyRows(view('tmp'));
if (tmpRows !== S.仮に決めた点.length) problems.push('件数: 仮に決めた点の表の行が ' + tmpRows + ' 行で、JSON の ' + S.仮に決めた点.length + ' 件でない');
const gapRows = bodyRows(view('gaps'));
if (gapRows !== S.足りない箇所.length) problems.push('件数: 足りない箇所の表の行が ' + gapRows + ' 行で、JSON の ' + S.足りない箇所.length + ' 件でない');
const frows = (view('findings').match(/<details class="frow"/g) || []).length;
if (frows !== S.業務の資料への指摘.length) problems.push('件数: 業務の資料への指摘の行が ' + frows + ' 行で、JSON の ' + S.業務の資料への指摘.length + ' 件でない');

// ---------- 2. シナリオの一覧と流れ ----------
const scnView = view('scn');
const scRowsAll = scnView.match(/<tr class="scn-row"[\s\S]*?<\/tr>/g) || [];
const flowRowsAll = scnView.match(/<tr class="scn-flow"[\s\S]*?<\/tr>/g) || [];
// 一覧は業務(とドメイン)の塊の順に並ぶので、JSON の順でなく、ID で行を引く
const scRows = scs.map((sc) => scRowsAll.find((r) => r.includes('data-sc="' + sc.ID + '"')) || '');
const flowRows = scs.map((sc) => flowRowsAll.find((r) => r.includes('id="flow-' + sc.ID + '"')) || '');
if (scRowsAll.length !== scs.length) problems.push('件数: シナリオの一覧の行が ' + scRowsAll.length + ' 行で、JSON の ' + scs.length + ' 件でない');
if (flowRowsAll.length !== scs.length) problems.push('件数: 流れの行が ' + flowRowsAll.length + ' 行で、JSON の ' + scs.length + ' 件でない');
const head = ((scnView.match(/<table class="mx scn[^"]*">[\s\S]*?<\/thead>/) || [''])[0]).replace(/<[^>]+>/g, ',').replace(/,+/g, ',');
// 一覧の列は、JSON の欄で決まる。結合で 区分 か シナリオ文 か 受け渡すデータ を持つ JSON と、総合で条件、シナリオ文、業務の結果、前後のシナリオのどれかを持つ JSON は、新しい列。ほかは、今の列
const any = (f) => scs.some(f);
const newJoin = doc['工程'] === '結合' && any((x) => x['区分'] || x['シナリオ文'] || x['受け渡すデータ']);
const newAll = doc['工程'] === '総合' && any((x) => x['条件'] || x['条件の文'] || x['シナリオ文'] || x['業務の結果'] || (x['前のシナリオ'] || []).length || (x['次のシナリオ'] || []).length);
let wantCols = ['ID', '名前', '種類', '担い手', '段の数', '仮の番号'];
if (newJoin) wantCols = ['ID'].concat(any((x) => x['区分']) ? ['区分'] : [], ['どこから → どこへ'], any((x) => x['受け渡すデータ']) ? ['受け渡すデータ'] : [], ['渡った先で確かめる登録・表示'], any((x) => x['出典の区分']) ? ['出典'] : [], ['仮']);
if (newAll) wantCols = ['ID', '誰が'].concat(any((x) => x['条件の文'] || x['条件']) ? ['どんな状態で(条件)'] : [], [any((x) => x['シナリオ文']) ? '何をして' : '名前', '確かめる業務の結果'], any((x) => (x['前のシナリオ'] || []).length || (x['次のシナリオ'] || []).length) ? ['業務の連なり'] : [], any((x) => x['出典の区分']) ? ['出典'] : []);
if (head !== ',' + wantCols.join(',') + ',') problems.push('列: シナリオの一覧の見出しが「' + head + '」で、' + wantCols.join('、') + ' でない');
scs.forEach((sc, i) => {
  const r = scRows[i] || '', f = flowRows[i] || '';
  if (!r) problems.push('並び: 一覧に ' + sc.ID + ' の行がない');
  const cells = r.match(/<td/g) || [];
  if (cells.length !== wantCols.length) problems.push('列: 一覧の ' + (i + 1) + ' 行目が ' + cells.length + ' 列で、' + wantCols.length + ' 列でない');
  const steps = (f.match(/<li><span class="stn">/g) || []).length;
  if (steps !== sc.流れ.length) problems.push('件数: ' + sc.ID + ' の流れの段が ' + steps + ' 段で、JSON の ' + sc.流れ.length + ' 段でない');
  if (summary.steps && summary.steps[i] !== sc.流れ.length) problems.push('件数: summary の ' + sc.ID + ' の段が ' + summary.steps[i] + ' で、JSON の ' + sc.流れ.length + ' でない');
});

// ---------- 3. リンクの先 ----------
const ids = new Set((html.match(/\sid="([^"]+)"/g) || []).map((x) => x.slice(5, -1)));
const views = ['state', 'scn', 'cover', 'tmp', 'gaps', 'findings', 'read', 'record', 'guide'];
for (const m of html.matchAll(/href="#([^"]*)"/g)) {
  const h = decodeURIComponent(m[1]);
  if (!(views.includes(h) || ids.has(h))) problems.push('リンク: #' + h + ' の先がない');
}

// ---------- 5. 単体・結合・総合の切り替えがない ----------
const sideHtml = (html.match(/<nav class="side"[\s\S]*?<\/nav>/) || [''])[0];
if (/class="swrow|class="sw[ "]|data-s="(単体|結合|総合)"/.test(html)) problems.push('切り替え: 単体・結合・総合の切り替えの部品がある');
const stageLinks = ['単体', '結合', '総合'].filter((w) => new RegExp('<a [^>]*>[^<]*<span>' + w + '</span>|<a [^>]*>' + w + '</a>').test(sideHtml));
if (stageLinks.length) problems.push('切り替え: サイドバーに ' + stageLinks.join('、') + ' の項目がある');

// ---------- ブラウザでの確かめ ----------
function loadPlaywright() {
  const roots = [path.join(__dirname, '..', '..', '.tools', 'node_modules'), process.cwd(), ...String(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)];
  try { roots.push(execFileSync('npm', ['root', '-g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch (e) { /* npm がないときは次へ */ }
  const { createRequire } = require('module');
  for (const name of ['playwright', 'playwright-core']) {
    for (const r of roots) {
      try { return createRequire(path.join(r, 'x.js'))(name); } catch (e) { /* 次を試す */ }
      try { return createRequire(path.join(r, 'x.js'))(path.join(r, name)); } catch (e) { /* 次を試す */ }
    }
  }
  return null;
}

(async () => {
  const pw = loadPlaywright();
  if (!pw) fail('Playwright がない', 'NODE_PATH に playwright-core の置き場を入れてから、もう一度実行する', 3);
  let browser;
  try { browser = await pw.chromium.launch(); } catch (e) { fail('ブラウザを起動できない(' + String(e.message).split('\n')[0] + ')', 'PLAYWRIGHT_BROWSERS_PATH にブラウザの置き場を入れ、サンドボックスの外で、もう一度実行する', 5); }
  if (shots) { try { fs.mkdirSync(shots, { recursive: true }); } catch (e) { fail(shots + ' を作れない(' + e.code + ')', '画像を書くフォルダを確かめてから、もう一度実行する'); } }
  const url = 'file://' + path.resolve(htmlPath);
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(url);
    // 4. 1 行を押すと流れが開き、もう一度押すと閉じる(最初に開いた行は、押して閉じてから確かめる)
    const target = scs[scs.length - 1].ID;
    await page.evaluate(() => { document.querySelectorAll('.scn-row').forEach((r) => { if (r.getAttribute('aria-expanded') === 'true') r.click(); }); });
    const state = () => page.evaluate((id) => { const r = document.querySelector('.scn-row[data-sc="' + id + '"]'), f = document.getElementById('flow-' + id); return { exp: r.getAttribute('aria-expanded'), hidden: f.hidden, shown: f.getClientRects().length > 0 }; }, target);
    const before = await state();
    if (before.exp !== 'false' || !before.hidden) problems.push('開閉(' + w + 'px): ' + target + ' の流れが、押す前に閉じていない');
    await page.click('.scn-row[data-sc="' + target + '"] td:nth-child(2)');
    const opened = await state();
    if (opened.exp !== 'true' || opened.hidden || !opened.shown) problems.push('開閉(' + w + 'px): ' + target + ' の行を押しても、流れが開かない');
    await page.click('.scn-row[data-sc="' + target + '"] td:nth-child(2)');
    const closed = await state();
    if (closed.exp !== 'false' || !closed.hidden) problems.push('開閉(' + w + 'px): ' + target + ' の行をもう一度押しても、流れが閉じない');
    // 塊と絞り込み: 各シナリオの行が、自分の業務(とドメイン)の塊の中にあり、業務を選ぶとその業務の行だけが見え、ドメインを選ぶと業務の選択が、そのドメインの業務だけになる
    await page.evaluate(() => { location.hash = 'scn'; });
    await page.waitForTimeout(30);
    const hasDom = scs.some((sc) => sc.ドメイン !== '');
    const place = await page.evaluate(() => Array.from(document.querySelectorAll('#scn .scn-row')).map((r) => ({ id: r.dataset.sc, biz: (r.closest('details.bgrp').querySelector('summary b') || {}).textContent, dom: r.closest('details.dgrp') ? r.closest('details.dgrp').querySelector('summary b').textContent : null })));
    for (const sc of scs) {
      const q = place.find((x) => x.id === sc.ID);
      if (!q || q.biz !== sc.業務) problems.push('塊(' + w + 'px): ' + sc.ID + ' が、業務「' + sc.業務 + '」の塊の中にない');
      if (hasDom && (!q || q.dom !== (sc.ドメイン || 'ドメインなし'))) problems.push('塊(' + w + 'px): ' + sc.ID + ' が、ドメイン「' + (sc.ドメイン || 'ドメインなし') + '」の塊の中にない');
      if (!hasDom && q && q.dom !== null) problems.push('塊(' + w + 'px): ドメインがないのに、ドメインの塊がある');
    }
    const visibleRows = () => page.evaluate(() => Array.from(document.querySelectorAll('#scn .scn-row')).filter((r) => r.getClientRects().length > 0).map((r) => r.dataset.sc).sort());
    const bizNames = [...new Set(scs.map((x) => x.業務))];
    if (bizNames.length >= 2) {
      const first = await page.evaluate(() => Array.from(document.querySelectorAll('#scn .f-biz option')).filter((o) => o.value).map((o) => ({ v: o.value, t: o.textContent })));
      const want = scs.filter((x) => x.業務 === bizNames[0]).map((x) => x.ID).sort();
      const opt = first.find((o) => o.t.startsWith(bizNames[0] + '('));
      if (!opt) problems.push('絞り込み(' + w + 'px): 業務の選択に「' + bizNames[0] + '(件数)」がない');
      else {
        await page.selectOption('#scn .f-biz', opt.v);
        const got = await visibleRows();
        if (JSON.stringify(got) !== JSON.stringify(want)) problems.push('絞り込み(' + w + 'px): 業務「' + bizNames[0] + '」を選ぶと、見える行が ' + got.join('、') + ' で、' + want.join('、') + ' でない');
        await page.selectOption('#scn .f-biz', '');
        const all = await visibleRows();
        if (all.length !== scs.length) problems.push('絞り込み(' + w + 'px): 「すべて」に戻しても、見える行が ' + all.length + ' 行で、' + scs.length + ' 件でない');
      }
    }
    if (hasDom) {
      const doms = await page.evaluate(() => Array.from(document.querySelectorAll('#scn .f-dom option')).filter((o) => o.value).map((o) => ({ v: o.value, t: o.textContent })));
      const names = [...new Set(scs.map((x) => x.ドメイン || 'ドメインなし'))];
      const opt = doms.find((o) => o.t.startsWith(names[0] + '('));
      if (!opt) problems.push('絞り込み(' + w + 'px): ドメインの選択に「' + names[0] + '(件数)」がない');
      else {
        await page.selectOption('#scn .f-dom', opt.v);
        const want = scs.filter((x) => (x.ドメイン || 'ドメインなし') === names[0]).map((x) => x.ID).sort();
        const got = await visibleRows();
        if (JSON.stringify(got) !== JSON.stringify(want)) problems.push('絞り込み(' + w + 'px): ドメイン「' + names[0] + '」を選ぶと、見える行が ' + got.join('、') + ' で、' + want.join('、') + ' でない');
        const bizOpts = await page.evaluate(() => Array.from(document.querySelectorAll('#scn .f-biz option')).filter((o) => o.value && !o.disabled).map((o) => o.textContent.replace(/\(\d+\)$/, '')));
        const wantBiz = [...new Set(scs.filter((x) => (x.ドメイン || 'ドメインなし') === names[0]).map((x) => x.業務))].sort();
        if (JSON.stringify(bizOpts.slice().sort()) !== JSON.stringify(wantBiz)) problems.push('絞り込み(' + w + 'px): ドメイン「' + names[0] + '」を選んだときの業務の選択が ' + bizOpts.join('、') + ' で、' + wantBiz.join('、') + ' でない');
        await page.selectOption('#scn .f-dom', '');
      }
    }
    // 6. 見える文のバッククォート
    const ticks = await page.evaluate(() => document.body.innerText.includes('`'));
    if (ticks) problems.push('文(' + w + 'px): 見える文にバッククォートの字がある');
    // 7. 項目ごとの画面の横はみ出しと高さ
    for (const v of views) {
      await page.evaluate((h) => { location.hash = h; }, v);
      await page.waitForTimeout(30);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, h: document.documentElement.scrollHeight }));
      if (m.sw > m.iw + 1) problems.push('横はみ出し(' + w + 'px): 画面「' + v + '」の幅が ' + m.sw + 'px で、画面の幅 ' + m.iw + 'px を超える');
      if (m.h > MAX_HEIGHT) problems.push('高さ(' + w + 'px): 画面「' + v + '」の高さが ' + m.h + 'px で、' + MAX_HEIGHT + 'px を超える');
      if (shots) await page.screenshot({ path: path.join(shots, v + '-' + w + '.png'), fullPage: true });
    }
    await ctx.close();
  }
  await browser.close();
  if (problems.length) {
    for (const p of problems) process.stdout.write(p + '\n');
    process.stderr.write('理由: シナリオの HTML に ' + problems.length + ' 件の外れがある\nユーザーが次にすること: 上の行の箇所を確かめて、node render-scenarios-html.js で HTML を作り直してから、もう一度実行する\n');
    process.exit(1);
  }
  process.stdout.write('問題なし: ' + htmlPath + '\n');
})();
