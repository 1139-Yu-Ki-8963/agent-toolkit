#!/usr/bin/env node
// 目的: check-page.mjs が、作った HTML を全項目で合格にし、欠けと外れを不合格にし、ブラウザがないときは合格にしないかを確かめる
// 引数: なし
// 読むもの: ../check-page.mjs、Chromium 系のブラウザ(起動できないときは、ブラウザを使うテストを飛ばす)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test, { after } from 'node:test';
import { findBrowser, openBrowser } from '../cdp.mjs';
import { staticChecks } from '../check-page.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { makeKit, run } from './kit.mjs';

const kit = AJV_SKIP ? null : makeKit();
after(() => kit?.remove());
let htmlPath;
let html;
if (kit) {
  htmlPath = path.join(kit.tmp, 'page.html');
  run('render-page.mjs', [kit.config(), kit.dir, htmlPath]);
  html = fs.readFileSync(htmlPath, 'utf8');
}

let browserSkip = AJV_SKIP;
if (!browserSkip) {
  try {
    const browser = await openBrowser(findBrowser());
    await browser.close();
  } catch {
    browserSkip = 'ブラウザを起動できない';
  }
}
const failed = (text) => staticChecks(text, kit.dir).filter((r) => r.問題.length).map((r) => r.項目);

test('作った HTML は、ブラウザを使わない項目がすべて合格', { skip: AJV_SKIP }, () => {
  assert.deepEqual(failed(html), []);
});

test('欠けと外れは不合格にする', { skip: AJV_SKIP }, () => {
  assert.deepEqual(failed(html.replace('data-chapter', 'x')), ['2 つのページと 7 つの章']);
  assert.deepEqual(failed(html.replace('data-copy="prompt-0"', '')), ['プロンプトのコピーのボタン']);
  assert.ok(failed(html.replace(/target="_blank"/, '')).includes('見本と補足資料のリンクの先'));
  assert.ok(failed(html.replace('</main>', '<a href="./ない.md">x</a></main>')).includes('見本と補足資料のリンクの先'));
  assert.ok(failed(html.replace('</main>', '<img src="x.png"></main>')).includes('外のファイルと通信を使わない'));
  assert.ok(failed(html.replace('</main>', `<p>${['', 'Users', 'x'].join('/')}</p></main>`)).includes('PC のパスがない'));
  assert.equal(failed(html.replace('</main>', '<p>作成中</p></main>')).length, 1);
});

test('合格の条件 1: 幅 375px と 1280px を含めて、すべて合格する', { skip: browserSkip }, () => {
  const r = run('check-page.mjs', [htmlPath, kit.dir]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.stdout.trim().split('\n').filter((l) => l.endsWith(': 合格')).length, 8, r.stdout);
});

test('横にはみ出す HTML は不合格にする', { skip: browserSkip }, () => {
  const wide = path.join(kit.tmp, 'wide.html');
  fs.writeFileSync(wide, html.replace('</main>', '<div style="width:2000px">x</div></main>'));
  const r = run('check-page.mjs', [wide, kit.dir]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /幅 375px で横にはみ出さない: 不合格/);
  assert.match(r.stdout, /幅 1280px で横にはみ出さない: 不合格/);
});

test('合格の条件 6: ほかのファイルなしで開け、見本は新しいタブで開き、入れた値が文に入り、コピーできる', { skip: browserSkip }, async () => {
  const browser = await openBrowser(findBrowser());
  try {
    const loaded = browser.waitFor('Page.loadEventFired');
    await browser.send('Page.navigate', { url: pathToFileURL(htmlPath).href });
    await loaded;
    const result = await browser.evaluate(`(async () => {
      let copied = null;
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { copied = t; } } });
      const put = (name, value) => { const f = document.querySelector('[data-field="' + name + '"]'); f.value = value; f.dispatchEvent(new Event('change')); };
      put('工程', '総合');
      put('アプリのリポジトリのパス', 'sample-app');
      document.querySelector('[data-copy="prompt-1"]').click();
      await new Promise((r) => setTimeout(r, 100));
      return { copied, shown: document.getElementById('prompt-1').textContent, tabs: [...document.querySelectorAll('a[data-sample]')].every((a) => a.target === '_blank' && a.rel.includes('noopener')), chapters: document.querySelectorAll('[data-chapter]').length, loaded: performance.getEntriesByType('resource').length };
    })()`);
    assert.equal(result.copied, result.shown);
    assert.ok(result.copied.includes('総合テスト'));
    assert.equal(result.tabs, true);
    assert.equal(result.chapters, 7);
    assert.equal(result.loaded, 0, '外のファイルを読まない');
  } finally {
    await browser.close();
  }
});

test('空の値があるプロンプトは、コピーせずに、入れる値の名前を出す', { skip: browserSkip }, async () => {
  const browser = await openBrowser(findBrowser());
  try {
    const loaded = browser.waitFor('Page.loadEventFired');
    await browser.send('Page.navigate', { url: pathToFileURL(htmlPath).href });
    await loaded;
    const result = await browser.evaluate(`(async () => {
      let copied = null;
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { copied = t; } } });
      const put = (name, value) => { const f = document.querySelector('[data-field="' + name + '"]'); f.value = value; f.dispatchEvent(new Event('change')); };
      const button = document.querySelector('[data-copy="prompt-1"]');
      const status = () => button.parentElement.querySelector('.copy-status').textContent;
      const click = async () => { button.click(); await new Promise((r) => setTimeout(r, 100)); return { status: status(), copied }; };
      const shown = [...document.querySelectorAll('pre')].map((p) => p.textContent).join(' ');
      const empty = await click();
      put('工程', '総合');
      put('アプリのリポジトリのパス', '  ');
      const blank = await click();
      put('アプリのリポジトリのパス', 'sample-app');
      const cleared = status();
      const done = await click();
      return { shown, empty, blank, cleared, done };
    })()`);
    assert.doesNotMatch(result.shown, /\{\{/);
    assert.match(result.shown, /【入れる値: 工程】/);
    assert.deepEqual(result.empty, { status: '「アプリのリポジトリのパス」「工程」を入れてから、コピーしてください', copied: null });
    assert.deepEqual(result.blank, { status: '「アプリのリポジトリのパス」を入れてから、コピーしてください', copied: null });
    assert.equal(result.cleared, '');
    assert.equal(result.done.status, 'コピーしました');
    assert.match(result.done.copied, /^sample-app で、総合テスト/);
    assert.doesNotMatch(result.done.copied, /\{\{|入れる値/);
  } finally {
    await browser.close();
  }
});

test('目次の章の項目は、文字が枠の上下の中央にあり、番号と 1 行目がそろう', { skip: browserSkip }, async () => {
  const browser = await openBrowser(findBrowser());
  try {
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    const loaded = browser.waitFor('Page.loadEventFired');
    await browser.send('Page.navigate', { url: pathToFileURL(htmlPath).href });
    await loaded;
    const items = await browser.evaluate(`[...document.querySelectorAll('.side .sub a')].map((a) => {
      const lines = (el) => { const r = document.createRange(); r.selectNodeContents(el); return [...r.getClientRects()]; };
      const [number, name] = [...a.children].map(lines);
      const all = [...number, ...name];
      const box = a.getBoundingClientRect();
      const above = Math.min(...all.map((r) => r.top)) - box.top;
      const below = box.bottom - Math.max(...all.map((r) => r.bottom));
      return { lines: name.length, off: Math.abs(above - below), first: Math.abs(number[0].top - name[0].top) };
    })`);
    assert.equal(items.length, 7);
    assert.ok(items.some((i) => i.lines === 1) && items.some((i) => i.lines > 1), JSON.stringify(items));
    for (const i of items) assert.ok(i.off <= 2 && i.first <= 2, JSON.stringify(items));
  } finally {
    await browser.close();
  }
});

test('ブラウザがないときは、合格にせず、次にすることを出す', { skip: AJV_SKIP }, () => {
  const r = run('check-page.mjs', [htmlPath, kit.dir], { HANDOVER_BROWSER_PATH: path.join(kit.tmp, 'ない') });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /確かめられなかった: Chromium 系のブラウザがない/);
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});

test('引数が足りないときは 2', () => {
  assert.equal(run('check-page.mjs', []).status, 2);
});
