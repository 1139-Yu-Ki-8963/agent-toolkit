#!/usr/bin/env node
// 目的: 今の一覧のページと guide.html と、新しく作ったものを、ブラウザで開いて同じ操作を行い、表示の文字、コンソールのエラー、画像を比べる(l、m)。
// 引数: "<確かめる.mjs の出力のフォルダ>" "<画像を書くフォルダ>"
// 読むもの: 引数のフォルダの「今」「公開」「1 ファイル」。環境変数 SKILL_DATA_CHECK_TOOLS(Playwright がある、スキルごとのツールの置き場)
// 書くもの: 画像を書くフォルダ、標準出力(結果の文)
// 終了コード: 0 は、すべての確かめが期待のとおり。1 は、期待と違う確かめがある。2 は引数の誤りか、ブラウザを起動できない
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [pages, shots] = process.argv.slice(2);
if (!pages || !shots || !fs.existsSync(path.join(pages, '公開'))) { console.error('引数が足りない。node ブラウザで確かめる.mjs "<確かめる.mjs の出力のフォルダ>" "<画像を書くフォルダ>" の形で実行してください。'); process.exit(2); }
let chromium;
try { ({ chromium } = createRequire(import.meta.url)(path.join(process.env.SKILL_DATA_CHECK_TOOLS ?? '', 'node_modules/playwright'))); } catch (e) { console.error(`Playwright を読めない。環境変数 SKILL_DATA_CHECK_TOOLS で、ツールの置き場を渡してください。(${e.message.split('\n')[0]})`); process.exit(2); }
const out = []; let bad = 0; const say = (s = '') => out.push(s);
const expect = (label, ok, detail = '') => { if (!ok) bad++; say(`- ${label}: ${ok ? '期待のとおり' : '期待と違う'}${detail ? `(${detail})` : ''}`); };
fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
const url = (...p) => pathToFileURL(path.join(pages, ...p)).href;
const GOAL = '画面を悪いデータで壊して、崩れを見る';
// 画像を撮る前に、ページの読み込み、書体、絵の読み込みが終わるのを待つ
const settle = async (page) => { await page.waitForLoadState('load'); await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))])); await page.waitForTimeout(400); };

// 一覧のページで、決まった操作を順に行い、操作ごとの表示の文字を返す
async function runList(kind, width, shotName) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errors = []; const requests = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(String(e))); page.on('request', (r) => requests.push(decodeURIComponent(r.url().split('/').slice(-2).join('/'))));
  await page.goto(url(kind, 'スキルと規約の一覧.html')); await page.waitForSelector('#domains *');
  const text = (sel) => page.$eval(sel, (e) => e.innerText.replace(/\s+/g, ' ').trim()); const steps = {};
  if (shotName) await settle(page); if (shotName) await page.screenshot({ path: path.join(shots, `${shotName}-最初.png`) });
  steps['最初の表示(目的から探す)'] = await text('#domains');
  await page.fill('#q', '崩れ'); steps['「崩れ」で絞り込む'] = await text('#domains'); await page.fill('#q', '');
  await page.evaluate((name) => { const all = [...document.querySelectorAll('#domains *')].filter((e) => e.children.length === 0 && e.textContent.trim() === name); all[0].click(); }, GOAL);
  await page.waitForSelector('#ov:not([hidden])', { state: 'attached' }); steps['目的のセットを開く'] = `${await text('#d-name')} ${await text('#d-body')}`;
  steps['開いたセットの、案内へのリンク'] = (await page.$$eval('#d-body a[href$="guide.html"]', (as) => as.map((a) => a.getAttribute('href')))).join(' ');
  if (shotName) await settle(page); if (shotName) await page.screenshot({ path: path.join(shots, `${shotName}-セットを開く.png`) });
  const before = requests.length; await page.click('#d-body button.see'); await page.waitForSelector('#pv', { state: 'attached' }); await page.waitForFunction(() => document.querySelector('#pv') && document.querySelector('#pv').innerText.trim().length > 20);
  steps['見本を開く'] = await text('#pv'); const lazy = requests.slice(before).filter((r) => r.includes('見本.js'));
  if (shotName) await settle(page); if (shotName) await page.screenshot({ path: path.join(shots, `${shotName}-見本を開く.png`) });
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); if (await page.$('#ov:not([hidden])')) await page.click('#close');
  await page.click('#sw-phase'); await page.waitForSelector('#phase-view:not([hidden])', { state: 'attached' }); steps['工程から探す'] = await text('#phase-view');
  if (shotName) await settle(page); if (shotName) await page.screenshot({ path: path.join(shots, `${shotName}-工程から探す.png`) });
  await page.evaluate(() => document.querySelector('button[data-ph="製造"]').click()); steps['工程「製造」を選ぶ'] = await text('#phase-body');
  await page.fill('#q', 'テスト'); steps['工程の物を「テスト」で絞り込む'] = await text('#phase-body'); await page.fill('#q', '');
  await page.evaluate(() => document.querySelector('#phase-body button.rp-i').click()); await page.waitForSelector('#ov:not([hidden])', { state: 'attached' }); steps['工程の物を開く'] = `${await text('#d-name')} ${await text('#d-body')}`;
  await ctx.close(); return { steps, errors, lazy, first: requests.filter((r) => !r.includes('見本.js')).length };
}
// guide.html を開き、表示の文字、見本の表示、明るさの切り替えを見る
async function runGuide(kind, width, shotName) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errors = []; const requests = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(String(e))); page.on('request', (r) => requests.push(r.url()));
  await page.goto(url(kind, '案内/fixing-ui-breakage/guide.html')); await page.waitForLoadState('load'); const steps = {};
  steps['表示の文字'] = await page.$eval('body', (e) => e.innerText.replace(/\s+/g, ' ').trim());
  steps['見出しの数'] = String(await page.$$eval('h1, h2, h3', (h) => h.length)); steps['背景の色'] = await page.evaluate(() => getComputedStyle(document.body).backgroundColor); steps['本文の書体'] = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  if (shotName) await settle(page); if (shotName) await page.screenshot({ path: path.join(shots, `${shotName}.png`) });
  const themeBefore = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const btn = await page.$('button[aria-label*="表示"], button#theme, .theme button, button.theme'); if (btn) { await btn.click(); steps['明るさを切り替えたあとの属性'] = `${themeBefore} → ${await page.evaluate(() => document.documentElement.getAttribute('data-theme'))}`; steps['切り替えたあとの背景の色'] = await page.evaluate(() => getComputedStyle(document.body).backgroundColor); }
  await ctx.close(); return { steps, errors, files: requests.length };
}
const same = (a, b) => Object.keys(a.steps).filter((k) => a.steps[k] !== b.steps[k]);

say('# ブラウザでの確かめの結果\n');
say('今のページと、新しく作ったページを、同じ大きさの画面で開き、同じ操作を順に行って、操作ごとの表示の文字を比べた。ページは、ファイルを直接開く形(file://)で開いた。\n');
say('## l. 一覧のページ\n');
for (const width of [1280, 375]) {
  const now = await runList('今', width, `一覧-${width}-今`); const pub = await runList('公開', width, `一覧-${width}-公開用`);
  say(`**幅 ${width}**`);
  const d = same(now, pub);
  expect(`公開用のページの、${Object.keys(now.steps).length} 個の操作のあとの表示の文字が、今のページと同じ`, d.length === 0, d.length ? `違う操作: ${d.join('、')}` : Object.keys(now.steps).join('、'));
  expect('コンソールのエラーが、今のページも公開用のページも 0 件', now.errors.length === 0 && pub.errors.length === 0, `今 ${now.errors.length} 件、公開用 ${pub.errors.length} 件${pub.errors.length ? `: ${pub.errors[0].slice(0, 100)}` : ''}`);
  expect('公開用のページは、見本を最初に開いたときに、見本.js を 1 回だけ読む', pub.lazy.length === 1 && now.lazy.length === 0, `最初に読んだファイル: 今 ${now.first} 個、公開用 ${pub.first} 個`);
  for (const n of ['最初', 'セットを開く', '見本を開く', '工程から探す']) { const a = fs.readFileSync(path.join(shots, `一覧-${width}-今-${n}.png`)); const b = fs.readFileSync(path.join(shots, `一覧-${width}-公開用-${n}.png`)); expect(`画像「${n}」が、今のページと公開用のページで 1 バイトも違わない`, a.equals(b), `一覧-${width}-今-${n}.png と 一覧-${width}-公開用-${n}.png`); }
  say('');
}
const one = await runList('1 ファイル', 1280, null); const nowL = await runList('今', 1280, null);
expect('1 ファイル用の一覧のページも、同じ操作で、今のページと同じ表示の文字になる', same(nowL, one).length === 0 && one.errors.length === 0);

say('\n## m. guide.html(fixing-ui-breakage)\n');
for (const width of [1280, 375]) {
  const now = await runGuide('今', width, `案内-${width}-今`); const emb = await runGuide('1 ファイル', width, `案内-${width}-1ファイル用`); const pub = await runGuide('公開', width, `案内-${width}-公開用`);
  say(`**幅 ${width}**`);
  expect('1 ファイル用の guide.html は、ほかのファイルを 1 つも読まずに開く', emb.files === 1, `読んだファイル ${emb.files} 個`);
  expect('1 ファイル用の guide.html の表示の文字、見出しの数、色、書体、明るさの切り替えが、今と同じ', same(now, emb).length === 0, Object.keys(now.steps).join('、'));
  expect('公開用の guide.html(共通の CSS と JS を別のファイルから読む)も、今と同じ', same(now, pub).length === 0, `読んだファイル ${pub.files} 個`);
  expect('コンソールのエラーが、3 つとも 0 件', now.errors.length + emb.errors.length + pub.errors.length === 0, `今 ${now.errors.length}、1 ファイル用 ${emb.errors.length}、公開用 ${pub.errors.length}${pub.errors.length ? `: ${pub.errors[0].slice(0, 100)}` : ''}`);
  const a = fs.readFileSync(path.join(shots, `案内-${width}-今.png`)); expect('画像が、今、1 ファイル用、公開用で 1 バイトも違わない', a.equals(fs.readFileSync(path.join(shots, `案内-${width}-1ファイル用.png`))) && a.equals(fs.readFileSync(path.join(shots, `案内-${width}-公開用.png`))));
  say('');
}
await browser.close();
say(`画像の場所: ${path.basename(shots)}/(今と公開用を、同じ名前の組で残した)`);
console.log(out.join('\n'));
process.exit(bad ? 1 : 0);
