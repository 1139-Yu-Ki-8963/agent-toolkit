#!/usr/bin/env node
// 目的: render-html.js が書いたテスト仕様書の、サイドバーの頭の名前が長いときに、ファイル名の「_」と「-」の後ろで折り返し、日本語の語の途中で折り返さないことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 見本のテストケースの JSON(このフォルダの 見本の JSON/)、../render-html.js、../shared/まとめ.sql/テストケース.sql、./visual-check.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので、ブラウザで開く確かめだけを飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-wrap.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright-core の置き場、PLAYWRIGHT_BROWSERS_PATH にブラウザの置き場を入れる)
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { launch, loadPlaywright } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const { validate: validateRules, assignIdentities } = createRequire(import.meta.url)('./テストケースの確かめ.js');
// 見本を書き換えた JSON でも、識別の食い違いでなく、書き換えた中身だけを見るため、識別を作り直してから確かめる
const fresh = (o) => { const c = JSON.parse(JSON.stringify(o)); if (Array.isArray(c['テストケース'])) { const ids = assignIdentities(c['テストケース'], 'テストケース'); c['テストケース'].forEach((t, i) => { t['識別'] = ids[i]; }); } return c; };
const validate = (o) => { const c = JSON.parse(JSON.stringify(o)); if (Array.isArray(c['テストケース'])) { const ids = assignIdentities(c['テストケース'], 'テストケース'); c['テストケース'].forEach((t, i) => { t['識別'] = ids[i]; }); } return validateRules(c); };
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-wrap-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright-core の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const dir = [path.join(here, '見本の JSON')].find((d) => fs.existsSync(d));
const base = fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => { try { return JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (e) { return null; } })
  .find((d) => d && validate(d).length === 0);
let n = 0;
function render(bases) {
  const d = JSON.parse(JSON.stringify(base));
  d.テストベース = bases;
  assert.deepEqual(validate(d), []);
  const j = path.join(tmp, 'in' + ++n + '.json'), h = path.join(tmp, 'out' + n + '.html');
  fs.writeFileSync(j, JSON.stringify(fresh(d)));
  const r = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(here, '..', 'shared/テスト仕様書/画面.json'), j, h], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { html: fs.readFileSync(h, 'utf8'), url: pathToFileURL(h).href };
}
const sname = (html) => (html.match(/<div class="sname"[^>]*>([\s\S]*?)<\/div>/) || [])[1] || '';

test('サイドバーの頭の名前は、「_」と「-」の直後に折り返しの位置(<wbr>)を持ち、見える文字を変えない', () => {
  const s = sname(render(['docs/ABC_D_001_受注一覧画面.md']).html);
  assert.equal(s, 'ABC_<wbr>D_<wbr>001_<wbr>受注一覧画面');
  assert.equal(s.replace(/<wbr>/g, ''), 'ABC_D_001_受注一覧画面');
  assert.equal(sname(render(['docs/order-list-screen.md']).html), 'order-<wbr>list-<wbr>screen');
  assert.equal(sname(render(['docs/受注一覧画面.md']).html), '受注一覧画面', '「_」と「-」がない名前は、そのまま');
});

test('幅 264px のサイドバーで、「ABC_D_001_受注一覧画面」は「ABC_D_001_」と「受注一覧画面」の間で折り返す', { skip }, async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    const { url, html } = render(['docs/ABC_D_001_受注一覧画面.md']);
    assert.ok(html.includes('.sname{font-size:var(--so-text-h3);'), '文字の大きさは、共通の css の変数 --so-text-h3');
    await page.goto(url);
    const r = await page.evaluate(() => {
      const el = document.querySelector('.side:not([hidden]) .sname') || document.querySelector('.sname');
      const narrow = el.cloneNode(true);
      const box = document.createElement('div');
      box.style.cssText = 'position:absolute;visibility:hidden;width:' + 150 + 'px';
      narrow.style.width = '150px';
      document.body.appendChild(box).appendChild(narrow);
      const lines = [];
      const w = document.createTreeWalker(narrow, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let prevTop = null, cur = '';
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        for (let i = 0; i < t.length; i++) {
          range.setStart(t, i); range.setEnd(t, i + 1);
          const top = Math.round(range.getBoundingClientRect().top);
          if (prevTop !== null && top !== prevTop) { lines.push(cur); cur = ''; }
          cur += t.data[i]; prevTop = top;
        }
      }
      lines.push(cur);
      return { lines };
    });
    assert.deepEqual(r.lines, ['ABC_D_001_', '受注一覧画面'], '折り返した行: ' + JSON.stringify(r.lines));
  } finally { await page.close(); }
});
