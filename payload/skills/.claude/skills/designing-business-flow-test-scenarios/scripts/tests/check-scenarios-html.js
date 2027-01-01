#!/usr/bin/env node
// 目的: render-scenarios-html.js が書いたシナリオの HTML が、元のシナリオの JSON と件数と並びで合い、リンクの先があり、1 行を押すと流れが開き、単体・結合・総合の切り替えを持たず、幅 375px と 1280px で横にはみ出さないかを確かめる。
// 引数: <シナリオの JSON のパス> <HTML のパス> [--screens <画像を書くフォルダ>]
// 読むもの: 引数の JSON と HTML
// 書くもの: --screens を指定したときの画面の画像
// 終了コード: 0 は問題なし。1 は問題あり(標準出力に 1 行 1 件、標準エラーに「理由:」と「ユーザーが次にすること:」の 2 行)。2 は呼び出しの誤り。3 は Playwright がない。4 は JSON か HTML を読めないか、形が違う、または画像を書けない。5 はブラウザを起動できない
//
// 確かめること
// 1. HTML に埋めたデータが JSON と同じか。サイドバーの項目の件数と、各画面の表の行の数が、JSON の節と同じか
// 2. シナリオの一覧の行の数と、流れの行の段の数が、JSON の流れの数と同じか。一覧の列が、工程の決まった列か
// 2b. 各シナリオの行が、自分の業務(とドメイン)の塊の中にあるか。業務を選ぶとその業務の行だけが見え、ドメインを選ぶと業務の選択がそのドメインの業務だけになるか
// 3. ページ内のリンク(#...)の先があるか
// 4. 1 行を押すと、その下に流れが開き、もう一度押すと閉じるか
// 5. サイドバーと本文に、単体・結合・総合の切り替えがないか
// 6. 見える文にバッククォートの字がないか
// 7. 幅 375px と 1280px で、サイドバーの項目ごとの画面が横にはみ出さず、高さが 20,000px を超えないか
// 8. <title> とサイドバーの名前が、業務の名前(なければ業務の資料の名前)か
// 9. 読み込んだときに 1 行目が閉じているか。選べる値が 1 つ以下の絞り込みがないか。区分のカードがないか。総合の条件の欄が一覧より後ろにあるか
// 10. 幅 1280px で、見えている表の見出しのセルが 1 行か(class が wrapok の列を除く)
// 11. 描くスクリプトが決まった文を書く所(サイドバーの頭、上の帯、範囲の枠、概要、記録、読み方の画面)の見える文に、流す人向けの言葉(もう一度流す、回目、前の回、スキルを流し直す、チャットで伝える)がないか
// 12. 幅 375px で、総合の一覧の「シナリオ文」の列の幅が、表の幅の半分以上か
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { validate } = require('./シナリオの確かめ.js');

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
if (bad.length) fail(jsonPath + ' が、シナリオの JSON の形から外れている(' + bad[0] + ')', '決まり/まとめ.sql/シナリオの確かめ.sql を流して外れた箇所を確かめて直してから、もう一度実行する');

const problems = [];
const S = doc.節, scs = doc.シナリオ;
// 埋め込んだ JSON は改行を含むので、次の閉じタグまでを、改行を含めて最短で取る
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
// 画面と表は改行を含むので、次の閉じタグまでを、改行を含めて最短で取る。隣の画面まで取らないため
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
// 一覧の行と、その下の流れの行は別の部品なので、class の名前で分けて数える
const scRowsAll = scnView.match(/<tr class="scn-row"[\s\S]*?<\/tr>/g) || [];
const flowRowsAll = scnView.match(/<tr class="scn-flow"[\s\S]*?<\/tr>/g) || [];
// 一覧は業務(とドメイン)の塊の順に並ぶので、JSON の順でなく、ID で行を引く
const scRows = scs.map((sc) => scRowsAll.find((r) => r.includes('data-sc="' + sc.ID + '"')) || '');
const flowRows = scs.map((sc) => flowRowsAll.find((r) => r.includes('id="flow-' + sc.ID + '"')) || '');
if (scRowsAll.length !== scs.length) problems.push('件数: シナリオの一覧の行が ' + scRowsAll.length + ' 行で、JSON の ' + scs.length + ' 件でない');
if (flowRowsAll.length !== scs.length) problems.push('件数: 流れの行が ' + flowRowsAll.length + ' 行で、JSON の ' + scs.length + ' 件でない');
// 列の名前だけを比べるため、タグを区切りの記号 1 つに置き換える
const head = ((scnView.match(/<table class="mx scn[^"]*">[\s\S]*?<\/thead>/) || [''])[0]).replace(/<[^>]+>/g, ',').replace(/,+/g, ',');
// 一覧の列は、工程で決まる。区分、出典、連結の列は、JSON に値があるときだけ(総合の出典と連結は、いつも出す)
const any = (f) => scs.some(f);
const wantCols = doc['工程'] === '総合'
  ? ['ID', any((x) => x['シナリオ文']) ? 'シナリオ文' : '名前', '出典', '前後に連結するシナリオ']
  : ['ID', 'シナリオ文'].concat(any((x) => x['区分']) ? ['区分'] : [], any((x) => x['出典の区分']) ? ['出典'] : [], any((x) => (x['前のシナリオ'] || []).length || (x['次のシナリオ'] || []).length) ? ['前後に連結するシナリオ'] : []);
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
// ページの中のリンクだけを取り、行き先の id があるかを見る
for (const m of html.matchAll(/href="#([^"]*)"/g)) {
  const h = decodeURIComponent(m[1]);
  if (!(views.includes(h) || ids.has(h))) problems.push('リンク: #' + h + ' の先がない');
}

// ---------- 8. 表題 ----------
const unesc = (t) => String(t).replace(/<wbr>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
let names = (doc['業務の指定'] || []).filter(Boolean);
if (!names.length) names = [...new Set(scs.map((x) => x.業務).filter(Boolean))];
// 表題に使う資料の名前は、拡張子を持たない
if (!names.length) { const files = doc['業務の資料'].map((p) => path.basename(p).replace(/\.[^.]+$/, '')); names = [files.length >= 2 ? files[0] + ' ほか ' + (files.length - 1) + ' 本' : files[0]]; }
else names = [names.length >= 4 ? names[0] + ' ほか ' + (names.length - 1) + ' 業務' : names.join('・')];
// 表題は記号を実体参照で持つので、取り出したあとに元の字へ戻して比べる
const title = unesc((html.match(/<title>([^<]*)<\/title>/) || ['', ''])[1]);
if (title !== names[0] + 'のシナリオ(' + doc['工程'] + ')') problems.push('表題: <title> が「' + title + '」で、「' + names[0] + 'のシナリオ(' + doc['工程'] + ')」でない');
// 名前は折り返しのタグを含むので、div の終わりまでを取ってから比べる
const sname = unesc((html.match(/<div class="sname"[^>]*>([\s\S]*?)<\/div>/) || ['', ''])[1]);
if (sname !== names[0]) problems.push('表題: サイドバーの名前が「' + sname + '」で、「' + names[0] + '」でない');

// ---------- 9. 区分のカードと、条件の欄の位置 ----------
if (/data-scope="kubun"|class="kcard"/.test(scnView)) problems.push('区分: シナリオの区分のカードがある');
const condAt = scnView.indexOf('data-scope="cond"');
if (condAt >= 0 && condAt < scnView.indexOf('class="scn-row"')) problems.push('並び: 総合の条件の欄が、シナリオの一覧より前にある');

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
  try { browser = await pw.chromium.launch(); } catch (e) { fail('ブラウザを起動できない(' + String(e.message).split('\n')[0] + ')', 'PLAYWRIGHT_BROWSERS_PATH にブラウザの置き場を入れ、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する', 5); }
  if (shots) { try { fs.mkdirSync(shots, { recursive: true }); } catch (e) { fail(shots + ' を作れない(' + e.code + ')', '画像を書くフォルダを確かめてから、もう一度実行する'); } }
  const url = require('url').pathToFileURL(path.resolve(htmlPath)).href;
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(url);
    const firstOpen = await page.evaluate(() => { const r = document.querySelector('.scn-open'); return !!r && r.getAttribute('aria-expanded') === 'true'; });
    if (firstOpen) problems.push('開閉(' + w + 'px): ページを開いたときに、1 行目が開いている');
    const few = await page.evaluate(() => Array.from(document.querySelectorAll('.fsel')).filter((e) => Array.from(e.options).filter((o) => o.value).length < 2).map((e) => e.getAttribute('aria-label')).concat(Array.from(document.querySelectorAll('.kpills')).filter((e) => e.querySelectorAll('.kbtn:not([data-k=""])').length < 2).map(() => '区分で絞り込む')));
    if (few.length) problems.push('絞り込み(' + w + 'px): 選べる値が 1 つ以下の絞り込みがある(' + [...new Set(few)].join('、') + ')');
    // 4. 1 行を押すと流れが開き、もう一度押すと閉じる(最初に開いた行は、押して閉じてから確かめる)
    const target = scs[scs.length - 1].ID;
    await page.evaluate(() => { document.querySelectorAll('.scn-open').forEach((r) => { if (r.getAttribute('aria-expanded') === 'true') r.click(); }); });
    const state = () => page.evaluate((id) => { const r = document.querySelector('.scn-row[data-sc="' + id + '"] .scn-open'), f = document.getElementById('flow-' + id); return { exp: r.getAttribute('aria-expanded'), hidden: f.hidden, shown: f.getClientRects().length > 0 }; }, target);
    const before = await state();
    if (before.exp !== 'false' || !before.hidden) problems.push('開閉(' + w + 'px): ' + target + ' の流れが、押す前に閉じていない');
    await page.click('.scn-row[data-sc="' + target + '"] td:nth-child(2)');
    const opened = await state();
    if (opened.exp !== 'true' || opened.hidden || !opened.shown) problems.push('開閉(' + w + 'px): ' + target + ' の行を押しても、流れが開かない');
    // 絞り込みを当て直しても、開いた行の流れは開いたまま(ボタンの aria-expanded と、流れの表示がそろう)
    await page.evaluate(() => { const f = document.querySelector('.fsel'), k = document.querySelector('.kbtn[data-k=""]'); if (f) f.dispatchEvent(new Event('change', { bubbles: true })); if (k) k.click(); });
    const kept = await state();
    if (kept.hidden !== (kept.exp !== 'true')) problems.push('開閉(' + w + 'px): 絞り込みを当て直すと、' + target + ' の流れの表示が、ボタンの aria-expanded と食い違う');
    await page.click('.scn-row[data-sc="' + target + '"] td:nth-child(2)');
    const closed = await state();
    if (closed.exp !== 'false' || !closed.hidden) problems.push('開閉(' + w + 'px): ' + target + ' の行をもう一度押しても、流れが閉じない');
    // キーボード: ID のボタンを選んで Enter を押すと開き、もう一度押すと閉じる
    for (const want of ['true', 'false']) {
      await page.press('.scn-row[data-sc="' + target + '"] .scn-open', 'Enter');
      const key = await state();
      if (key.exp !== want || key.hidden !== (want !== 'true')) problems.push('開閉(' + w + 'px): ' + target + ' の ID のボタンで Enter を押しても、流れが' + (want === 'true' ? '開かない' : '閉じない'));
    }
    // 塊と絞り込み: 各シナリオの行が、自分の業務(とドメイン)の塊の中にあり、業務を選ぶとその業務の行だけが見え、ドメインを選ぶと業務の選択が、そのドメインの業務だけになる
    await page.evaluate(() => { location.hash = 'scn'; });
    await page.waitForTimeout(30);
    // 業務の名前が 1 つだけのときと、同じ名前の業務が 2 つ以上のドメインに出るときは、ドメインの段を出さない
    const bizNames = [...new Set(scs.map((x) => x.業務))];
    const flat = bizNames.length === 1 || bizNames.some((b) => new Set(scs.filter((x) => x.業務 === b).map((x) => x.ドメイン)).size > 1);
    const hasDom = !flat && scs.some((sc) => sc.ドメイン !== '');
    const place = await page.evaluate(() => Array.from(document.querySelectorAll('#scn .scn-row')).map((r) => ({ id: r.dataset.sc, biz: (r.closest('details.bgrp').querySelector('summary b') || {}).textContent, dom: r.closest('details.dgrp') ? r.closest('details.dgrp').querySelector('summary b').textContent : null })));
    for (const sc of scs) {
      const q = place.find((x) => x.id === sc.ID);
      if (!q || q.biz !== sc.業務) problems.push('塊(' + w + 'px): ' + sc.ID + ' が、業務「' + sc.業務 + '」の塊の中にない');
      if (hasDom && (!q || q.dom !== (sc.ドメイン || 'ドメインなし'))) problems.push('塊(' + w + 'px): ' + sc.ID + ' が、ドメイン「' + (sc.ドメイン || 'ドメインなし') + '」の塊の中にない');
      if (!hasDom && q && q.dom !== null) problems.push('塊(' + w + 'px): ドメインがないのに、ドメインの塊がある');
    }
    // 並びの違いを外れにせず、出ている行の集まりだけを比べるため、両方を同じ順にする
    const visibleRows = () => page.evaluate(() => Array.from(document.querySelectorAll('#scn .scn-row')).filter((r) => r.getClientRects().length > 0).map((r) => r.dataset.sc).sort());
    if (bizNames.length >= 2) {
      const first = await page.evaluate(() => Array.from(document.querySelectorAll('#scn .f-biz option')).filter((o) => o.value).map((o) => ({ v: o.value, t: o.textContent })));
      // 並びの違いを外れにせず、行の集まりだけを比べる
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
    if (hasDom && new Set(scs.map((x) => x.ドメイン || 'ドメインなし')).size >= 2) {
      const doms = await page.evaluate(() => Array.from(document.querySelectorAll('#scn .f-dom option')).filter((o) => o.value).map((o) => ({ v: o.value, t: o.textContent })));
      const names = [...new Set(scs.map((x) => x.ドメイン || 'ドメインなし'))];
      const opt = doms.find((o) => o.t.startsWith(names[0] + '('));
      if (!opt) problems.push('絞り込み(' + w + 'px): ドメインの選択に「' + names[0] + '(件数)」がない');
      else {
        await page.selectOption('#scn .f-dom', opt.v);
        // 並びの違いを外れにせず、行の集まりだけを比べる
        const want = scs.filter((x) => (x.ドメイン || 'ドメインなし') === names[0]).map((x) => x.ID).sort();
        const got = await visibleRows();
        if (JSON.stringify(got) !== JSON.stringify(want)) problems.push('絞り込み(' + w + 'px): ドメイン「' + names[0] + '」を選ぶと、見える行が ' + got.join('、') + ' で、' + want.join('、') + ' でない');
        // 選択肢の並びの違いを外れにしないため、あとで並べ替えて比べる値だけを取る
        const bizOpts = bizNames.length < 2 ? null : await page.evaluate(() => Array.from(document.querySelectorAll('#scn .f-biz option')).filter((o) => o.value && !o.disabled).map((o) => o.textContent.replace(/\(\d+\)$/, '')));
        // 選択肢の並びの違いを外れにせず、選べる業務の集まりだけを比べる
        const wantBiz = [...new Set(scs.filter((x) => (x.ドメイン || 'ドメインなし') === names[0]).map((x) => x.業務))].sort();
        if (bizOpts && JSON.stringify(bizOpts.slice().sort()) !== JSON.stringify(wantBiz)) problems.push('絞り込み(' + w + 'px): ドメイン「' + names[0] + '」を選んだときの業務の選択が ' + bizOpts.join('、') + ' で、' + wantBiz.join('、') + ' でない');
        await page.selectOption('#scn .f-dom', '');
      }
    }
    // 6. 見える文のバッククォート
    const ticks = await page.evaluate(() => document.body.innerText.includes('`'));
    if (ticks) problems.push('文(' + w + 'px): 見える文にバッククォートの字がある');
    // 12. 幅 375px で、総合の一覧の「シナリオ文」の列が、表の幅の半分以上か
    if (w === 375 && doc['工程'] === '総合') {
      await page.evaluate(() => { location.hash = 'scn'; });
      await page.waitForTimeout(30);
      const thin = await page.evaluate(() => Array.from(document.querySelectorAll('#scn table.scn-all')).filter((t) => t.getClientRects().length > 0).map((t) => ({ col: Math.round(t.querySelectorAll('thead th')[1].getBoundingClientRect().width), all: Math.round(t.getBoundingClientRect().width) })).filter((x) => x.col < x.all / 2));
      for (const x of thin) problems.push('列の幅(' + w + 'px): 総合の一覧の「シナリオ文」の列が ' + x.col + 'px で、表の幅 ' + x.all + 'px の半分より狭い');
    }
    // 7. 項目ごとの画面の横はみ出しと高さ
    for (const v of views) {
      await page.evaluate((h) => { location.hash = h; }, v);
      await page.waitForTimeout(30);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, h: document.documentElement.scrollHeight }));
      if (m.sw > m.iw + 1) problems.push('横はみ出し(' + w + 'px): 画面「' + v + '」の幅が ' + m.sw + 'px で、画面の幅 ' + m.iw + 'px を超える');
      if (m.h > MAX_HEIGHT) problems.push('高さ(' + w + 'px): 画面「' + v + '」の高さが ' + m.h + 'px で、' + MAX_HEIGHT + 'px を超える');
      // 10. 見出しのセルが 1 行か。11. 流す人向けの言葉がないか
      // 流す人向けの言葉は、描くスクリプトが決まった文を書く所だけで探す(資料と JSON から来る文を出す所は探さない)
      const seen = await page.evaluate((wide) => {
        const lines = (el) => { const range = document.createRange(), tops = []; const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n; while ((n = walk.nextNode())) { if (!n.textContent.trim()) continue; range.selectNodeContents(n); for (const r of range.getClientRects()) if (!tops.some((t) => Math.abs(t - r.top) < r.height / 2)) tops.push(r.top); } return tops.length; };
        const wrapped = wide ? Array.from(document.querySelectorAll('.view:not([hidden]) table thead th:not(.wrapok)')).filter((th) => th.getClientRects().length > 0 && lines(th) > 1).map((th) => th.textContent) : [];
        const text = Array.from(document.querySelectorAll('.side .stitle, .side .sname, .side .ssub, .scopebar, .view:not([hidden]) .scope, #state:not([hidden]), #record:not([hidden]), #guide:not([hidden])')).map((e) => e.innerText).join('\n');
        return { wrapped, words: ['もう一度流す', '回目', '前の回', 'スキルを流し直す', 'チャットで伝える'].filter((x) => text.includes(x)) };
      }, w === 1280);
      for (const h of seen.wrapped) problems.push('見出し(' + w + 'px): 画面「' + v + '」の見出しのセル「' + h + '」が、1 行に収まっていない');
      for (const x of seen.words) problems.push('文(' + w + 'px): 画面「' + v + '」の見える文に「' + x + '」がある');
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
