#!/usr/bin/env node
// 目的: check-page.mjs が、作った HTML を全項目で合格にし、欠けと外れを不合格にし、ブラウザがないときは合格にしないかを確かめる
// 引数: なし
// 読むもの: ../check-page.mjs、playwright の Chromium(起動できないときは、ブラウザを使うテストを飛ばす)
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
import { makeKit, run, runByLink } from './kit.mjs';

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
  assert.deepEqual(failed(html.replace(/<section class="chapter" id="c2-[\s\S]*?<\/main>/, '</main>')), ['2 つのページのどちらにも章がある']);
  assert.deepEqual(failed(html.replace('data-copy="prompt-0"', '')), ['プロンプトのコピーのボタン']);
  assert.ok(failed(html.replace(/target="_blank"/, '')).includes('見本と補足資料のリンクの先'));
  assert.ok(failed(html.replace('</main>', '<a href="./ない.md">x</a></main>')).includes('見本と補足資料のリンクの先'));
  assert.ok(failed(html.replace('</main>', '<img src="x.png"></main>')).includes('外のファイルと通信を使わない'));
  assert.ok(failed(html.replace('</main>', `<p>${['', 'Users', 'x'].join('/')}</p></main>`)).includes('PC のパスがない'));
});

test('合格の条件 1: 幅 375px と 1280px を含めて、すべて合格する', { skip: browserSkip }, () => {
  const r = run('check-page.mjs', [htmlPath, kit.dir]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.stdout.trim().split('\n').filter((l) => l.endsWith(': 合格')).length, 7, r.stdout);
});

test('横にはみ出す HTML は不合格にする', { skip: browserSkip }, () => {
  const wide = path.join(kit.tmp, 'wide.html');
  // 横にはみ出す要素を本文の終わりに足し、幅の確かめが不合格になる HTML を作る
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
      document.querySelector('input[value="総合"]').click();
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

test('空の値があるプロンプトは、コピーせずに入れる値の名前を出し、頼み方と工程の値はコピーできる', { skip: browserSkip }, async () => {
  const browser = await openBrowser(findBrowser());
  try {
    const loaded = browser.waitFor('Page.loadEventFired');
    await browser.send('Page.navigate', { url: pathToFileURL(htmlPath).href });
    await loaded;
    const result = await browser.evaluate(`(async () => {
      let copied = null;
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { copied = t; } } });
      const put = (value) => { const f = document.querySelector('[data-field="アプリのリポジトリのパス"]'); f.value = value; f.dispatchEvent(new Event('input')); };
      const button = document.querySelector('[data-copy="prompt-1"]');
      const status = () => button.parentElement.querySelector('.copy-status').textContent;
      const click = async (b) => { b.click(); await new Promise((r) => setTimeout(r, 100)); return { status: status(), copied }; };
      const shown = document.getElementById('prompt-1').textContent;
      const empty = await click(button);
      put('  ');
      const blank = await click(button);
      put('sample-app');
      const cleared = status();
      const done = await click(button);
      const ask = await click(document.querySelector('[data-copy^="ask-"]'));
      return { shown, empty, blank, cleared, done, ask: ask.copied, shownPage: document.getElementById('page-1').hidden };
    })()`);
    // 置き換わらない差し込みが残ると、貼った先で動かないので、始まりの記号を探す
    assert.doesNotMatch(result.shown, /\{\{/);
    assert.match(result.shown, /返品の結合テスト/);
    assert.deepEqual(result.empty, { status: '「アプリのリポジトリのパス」を入れてから、コピーしてください', copied: null });
    assert.deepEqual(result.blank, { status: '「アプリのリポジトリのパス」を入れてから、コピーしてください', copied: null });
    assert.equal(result.cleared, '');
    assert.equal(result.done.status, 'コピーしました');
    assert.match(result.done.copied, /sample-app に E2E テスト/);
    // 画面の文だけが置き換わり、コピーした文に差し込みが残る誤りを見つける
    assert.doesNotMatch(result.done.copied, /\{\{/);
    assert.equal(result.ask, '出力/返品/テストケース-結合.json の仮の値を確定して。');
  } finally {
    await browser.close();
  }
});

test('メニューのボタンで、ページが切り替わる', { skip: browserSkip }, async () => {
  const browser = await openBrowser(findBrowser());
  try {
    const loaded = browser.waitFor('Page.loadEventFired');
    await browser.send('Page.navigate', { url: pathToFileURL(htmlPath).href });
    await loaded;
    const result = await browser.evaluate(`(async () => {
      const shown = () => [...document.querySelectorAll('.page')].filter((p) => !p.hidden).map((p) => p.id + ':' + document.querySelector('.page-link[aria-current]').hash);
      const first = shown();
      document.querySelectorAll('.page-link')[1].click();
      await new Promise((r) => setTimeout(r, 100));
      return [first, shown()];
    })()`);
    assert.deepEqual(result, [['page-1:#page-1'], ['page-2:#page-2']]);
  } finally {
    await browser.close();
  }
});

test('ブラウザがないときは、合格にせず、次にすることを出す', { skip: AJV_SKIP }, () => {
  const r = run('check-page.mjs', [htmlPath, kit.dir], { PLAYWRIGHT_BROWSERS_PATH: path.join(kit.tmp, 'ない') });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /確かめられなかった: playwright の Chromium がない/);
  // 入れるコマンドの文が変わっても合うように、間の文を問わず、行の頭と終わりで見る
  assert.match(r.stderr, /^ユーザーが次にすること: SKILL\.md .*Chromium を入れてから、もう一度頼む。$/m);
});

test('ブラウザを起動できないときは 5、--user を付けると 1、ほかの不合格もあると 1', { skip: AJV_SKIP }, () => {
  const broken = path.join(kit.tmp, 'pw', 'chromium_headless_shell-1', 'x', 'chrome-headless-shell');
  fs.mkdirSync(path.dirname(broken), { recursive: true });
  fs.writeFileSync(broken, '#!/usr/bin/env node\nprocess.exit(1);\n', { mode: 0o755 });
  const env = { PLAYWRIGHT_BROWSERS_PATH: path.join(kit.tmp, 'pw') };
  const r = run('check-page.mjs', [htmlPath, kit.dir], env);
  assert.equal(r.status, 5, r.stdout + r.stderr);
  // 2 つの幅の行を、幅の数字によらず数える
  assert.equal(r.stdout.match(/^- 幅 \d+px で横にはみ出さない: 確かめられなかった: ブラウザを起動できない/gm).length, 2);
  // 理由の次の行に、--user を付ける案内があることまで見る
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .*--user/m);
  const byUser = run('check-page.mjs', [htmlPath, kit.dir, '--user'], env);
  assert.equal(byUser.status, 1);
  // ユーザーは最後の行を読んで答えるので、出力の終わりにあることを見る
  assert.match(byUser.stdout, /結果: 2 件の不合格がある\n$/);
  // --user を付けた後は、同じコマンドの案内でなく、入れ直す案内に変わることを、行の終わりまで見る
  assert.match(byUser.stderr, /^ユーザーが次にすること: .*Chromium を入れ直してから、もう一度頼む。$/m);
  const bad = path.join(kit.tmp, 'bad.html');
  // 横にはみ出さず、読み込めない画像だけを足して、幅のほかの確かめが不合格になる HTML を作る
  fs.writeFileSync(bad, html.replace('</main>', '<img src="x.png"></main>'));
  const mixed = run('check-page.mjs', [bad, kit.dir], env);
  assert.equal(mixed.status, 1);
  // 中止すると確かめる HTML が消えるので、同じコマンドの実行でなく、作り直したあとに幅を確かめ直すことを出す
  assert.match(mixed.stderr, /^ユーザーが次にすること: 不合格の項目が指す値を.*もう一度頼む。幅は、そのときに確かめ直す。$/m);
});

test('起動したあとにブラウザが終わったときは 1 で、消える HTML へのコマンドを案内しない', { skip: AJV_SKIP }, () => {
  const dying = path.join(kit.tmp, 'pw2', 'chromium_headless_shell-1', 'x', 'chrome-headless-shell');
  fs.mkdirSync(path.dirname(dying), { recursive: true });
  // 起動の 3 つの命令には応え、幅を変える命令で終わる偽のブラウザ。命令と返事は \0 で区切る
  fs.writeFileSync(dying, `#!/usr/bin/env node
const fs = require('node:fs');
let rest = '';
fs.createReadStream(null, { fd: 3, encoding: 'utf8' }).on('data', (chunk) => {
  const parts = (rest + chunk).split('\\0');
  rest = parts.pop();
  for (const part of parts) {
    const { id, method } = JSON.parse(part);
    if (method.startsWith('Emulation.')) process.exit(1);
    fs.writeSync(4, JSON.stringify({ id, result: { targetId: 't', sessionId: 's' } }) + '\\0');
  }
});
`, { mode: 0o755 });
  const r = run('check-page.mjs', [htmlPath, kit.dir], { PLAYWRIGHT_BROWSERS_PATH: path.join(kit.tmp, 'pw2') });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  // 起動の失敗と見分けられる理由が出る
  assert.match(r.stdout, /確かめられなかった: ブラウザが終わった/);
  // 案内の間の文が変わっても合うように、行の頭と終わりで見る
  assert.match(r.stderr, /^ユーザーが次にすること: ブラウザが動かない理由を確かめ、.*もう一度頼む。$/m);
  assert.doesNotMatch(r.stderr, /--user/);
});

test('--user を付けると、最後に全体の結果の行を出す', { skip: browserSkip }, () => {
  const r = run('check-page.mjs', [htmlPath, kit.dir, '--user']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // ユーザーは最後の行を読んで答えるので、出力の終わりにあることを見る
  assert.match(r.stdout, /結果: すべて合格\n$/);
});

test('明るい表示と暗い表示を、ボタンで切り替えられる', { skip: browserSkip }, async () => {
  const browser = await openBrowser(findBrowser());
  try {
    const loaded = browser.waitFor('Page.loadEventFired');
    await browser.send('Page.navigate', { url: pathToFileURL(htmlPath).href });
    await loaded;
    const [before, after] = await browser.evaluate(`(() => {
      const color = () => getComputedStyle(document.querySelector('main')).backgroundColor;
      const first = color();
      document.querySelector('.so-theme-toggle').click();
      return [first, color()];
    })()`);
    assert.notEqual(before, after);
  } finally {
    await browser.close();
  }
});

test('引数が足りないときは 2', () => {
  assert.equal(run('check-page.mjs', []).status, 2);
});

test('リンクを通して実行しても、引数を確かめる', () => {
  const r = runByLink('check-page.mjs', []);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  // 前に別の文が出ても見つかるように、行の頭で探す
  assert.match(r.stderr, /^理由: /m);
});

test('リンクの先のパスの形が壊れているときは、ないとせず、読めないと出す', { skip: AJV_SKIP }, () => {
  // 最後の % の後ろが 1 桁で、URL の文字に戻せないリンクを入れる
  const broken = html.replace('</main>', '<a href="./%E0%A4%A" target="_blank" rel="noopener">x</a></main>');
  const { 問題 } = staticChecks(broken, kit.dir).find((r) => r.項目 === '見本と補足資料のリンクの先');
  assert.ok(問題.length === 1 && 問題[0].includes('先を読めない'), 問題.join(' / '));
});

test("' を持つ名前、.. で始まる名前、home/ で始まる名前の見本へのリンクは合格", { skip: AJV_SKIP }, () => {
  for (const rel of ["見本/it's.html", '..x/a.html', 'home/a.html', 'tmp/a.html']) {
    fs.mkdirSync(path.join(kit.dir, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(kit.dir, rel), 'x');
    const out = path.join(kit.tmp, 'name.html');
    const r = run('render-page.mjs', [kit.config((c) => { c.見本.項目.push({ ...c.見本.項目[0], パス: rel }); }), kit.dir, out]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(failed(fs.readFileSync(out, 'utf8')), [], rel);
    // 載っていないファイルを残すと、後のテストの設定の確かめが外れるので消す
    fs.rmSync(path.join(kit.dir, rel));
    for (const top of ['..x', 'home', 'tmp']) fs.rmSync(path.join(kit.dir, top), { recursive: true, force: true });
  }
});

test('@import と url( は、本文にあれば合格、CSS にあれば不合格', { skip: AJV_SKIP }, () => {
  assert.deepEqual(failed(html.replace('</main>', '<p>@import と url(https://example.com/a.css) を使わない</p></main>')), []);
  for (const css of ['<style>@import "a.css";</style>', '<style>p{background:url(//example.com/a.png)}</style>', '<p style="background:url(https://example.com/a.png)">x</p>']) {
    assert.deepEqual(failed(html.replace('</main>', `${css}</main>`)), ['外のファイルと通信を使わない'], css);
  }
});

test('切れ目のない長い値を持つ設定でも、横にはみ出さない', { skip: browserSkip }, () => {
  const long = 'a'.repeat(200);
  const out = path.join(kit.tmp, 'long.html');
  const config = kit.config((c) => {
    c.一式の説明 += long;
    c.プロジェクトの名前 += long;
    c.渡すもの.章の題 += long;
    c.渡すもの.項目.forEach((s) => { s.区分 += long; s.名前 += long; s.説明 += long; s.置く場所 = long; if (s.印) s.印.文 += long; s.頼み方?.forEach((a) => { a.名前 = long; }); });
    c.見本.列 = c.見本.列.map((column) => column + long);
    c.見本.項目.forEach((s) => { s.列 += long; if (s.組) s.組 += long; if (s.印) s.印 += long; });
    c.見本.組の名前 = long;
    c.使い始め方.手順.forEach((step) => { step.題 += long; step.フォルダの図?.forEach((t) => { t.名前 += long; t.説明 += long; }); });
    c.注意事項.forEach((n) => { n.章の題 += long; });
    c.使い始め方.手順.forEach((step) => step.フォルダの図?.forEach((t) => t.行.forEach((r) => { if (r.印) r.印.文 += long; })));
    c.入力する値.forEach((v) => { if (v.選べる値) v.選べる値[0] += long; });
  });
  const made = run('render-page.mjs', [config, kit.dir, out]);
  assert.equal(made.status, 0, made.stderr);
  const r = run('check-page.mjs', [out, kit.dir]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
