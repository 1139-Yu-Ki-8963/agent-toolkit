#!/usr/bin/env node
// 目的: render-html.js が書いたテスト仕様書の、サイドバーの頭の見出し 3 行と、「今回の状態」の範囲の枠と、「テストケース」の範囲の帯と、サイドバーの「テスト実施」と「テスト設計」の切り替え(出す項目、開くページ、# 付きのリンクで開いたときの選び方)を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 見本のテストケースの JSON(スキルの samples/ か、このフォルダの 見本の JSON/)、../render-html.js、../shared/まとめ.sql/テストケース.sql、./visual-check.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので、ブラウザで開く確かめだけを飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-scope.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright-core の置き場、PLAYWRIGHT_BROWSERS_PATH にブラウザの置き場を入れる)
// このファイルは、designing-black-box-test-cases と automating-e2e-test-execution の scripts/tests に、同じ字で置く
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
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-scope-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright-core の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const dir = [path.join(skill, 'samples'), path.join(here, '見本の JSON')].find((d) => fs.existsSync(d) && fs.readdirSync(d).some((n) => n.endsWith('.json')));
const base = fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => { try { return JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (e) { return null; } })
  .find((d) => d && validate(d).length === 0 && d.テストケース.some((c) => c.結果.実施した環境));
const S = base.工程;
const clone = (o) => JSON.parse(JSON.stringify(o));
const RANGE = '受注一覧画面の検索条件の入力チェックと、並び替えを、1 つの画面の中で確かめる。';
function docWith(bases, env) {
  const d = clone(base);
  d.テストベース = bases;
  d.確かめる範囲 = RANGE;
  d.テスト環境 = env;
  assert.deepEqual(validate(d), []);
  return d;
}
let n = 0;
function render(doc) {
  const j = path.join(tmp, 'in' + ++n + '.json'), h = path.join(tmp, 'out' + n + '.html');
  fs.writeFileSync(j, JSON.stringify(fresh(doc)));
  const r = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(here, '..', 'shared/テスト仕様書/画面.json'), j, h], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { html: fs.readFileSync(h, 'utf8'), url: pathToFileURL(h).href };
}
// 比べる字だけにするため、タグを空白にして、続く空白を 1 つにする
const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const head = (html) => ({
  // サイドバーの頭の 1 行目の見出しを取り出す
  title: text((html.match(/<div class="stitle">([\s\S]*?)<\/div>/) || [])[1] || ''),
  // サイドバーの頭の 2 行目の名前を取り出す
  name: text((html.match(/<div class="sname"[^>]*>([\s\S]*?)<\/div>/) || [])[1] || ''),
  // サイドバーの頭の 3 行目を取り出す
  sub: text((html.match(/<div class="ssub">([\s\S]*?)<\/div>/) || [])[1] || ''),
});
// id で指した view の節を、次の節か main の終わりまで取り出す
const view = (html, id) => (html.match(new RegExp('<section class="view" id="' + id + '"[^>]*>[\\s\\S]*?(?=<section class="view"|</main>)')) || [''])[0];
// サイドバーの項目の行き先と、切り替えの区分と、hidden の有無を取り出す
const items = (html) => [...(html.match(/<nav class="side"[\s\S]*?<\/nav>/) || [''])[0].matchAll(/<a class="item[^"]*" href="[^"]*" data-v="([^"]*)"[^>]*?data-mode="([^"]*)"([^>]*)>/g)].map((m) => ({ v: m[1], mode: m[2], hidden: /\bhidden\b/.test(m[3]) }));

test('結果入りの見本が、ある', () => { assert.ok(base); });

test('サイドバーの頭の見出しは、テストベースが 1 本のときはファイル名(フォルダと拡張子なし)、3 本のときは「ほか 2 本」で出る', () => {
  const one = head(render(docWith(['docs/a/受注一覧画面.md'], '')).html);
  assert.deepEqual(one, { title: 'テスト仕様書', name: '受注一覧画面', sub: S });
  const three = head(render(docWith(['docs/a/受注一覧画面.md', 'docs/b/受注登録画面.md', 'docs/受注詳細画面.md'], '')).html);
  assert.deepEqual(three, { title: 'テスト仕様書', name: '受注一覧画面 ほか 2 本', sub: S });
});

test('サイドバーの頭の 3 行目は、工程の印(枠の付いた小さい印)だけで、単体・結合・総合の切り替えを出さない', () => {
  const { html } = render(docWith(['docs/a/受注一覧画面.md'], ''));
  // サイドバーの nav の範囲だけを取り出す
  const side = (html.match(/<nav class="side"[\s\S]*?<\/nav>/) || [''])[0];
  // サイドバーの頭の 3 行目を取り出す
  const ssub = (side.match(/<div class="ssub">([\s\S]*?)<\/div>/) || [])[1] || '';
  // 3 行目の印が、工程の 1 つだけであることを確かめる
  assert.deepEqual([...ssub.matchAll(/<span class="pill[^"]*">([^<]*)<\/span>/g)].map((m) => m[1]), [S]);
  // 工程の切り替えのリンクの属性が、HTML にないことを確かめる
  assert.ok(!/class="sw[ "]|data-s="/.test(html), '切り替えのリンクが、HTML に残っている');
  for (const other of ['単体', '結合', '総合'].filter((x) => x !== S)) assert.ok(!side.includes('>' + other + '<'), '工程の名前「' + other + '」が、サイドバーに出ている');
});

test('範囲の枠に、すべてのテストベースのファイル名(フォルダなし)と、確かめる範囲の全文が出て、回は出ない。テスト環境が空のときは「未実施」と出る', () => {
  const { html } = render(docWith(['docs/a/受注一覧画面.md', 'docs/b/受注登録画面.md', 'docs/受注詳細画面.md'], ''));
  // 概要の本体の枠の前にある、範囲の枠を取り出す
  const card = (view(html, 'state-' + S).match(/<div class="sec so-card scope"[\s\S]*?(?=<div class="sec so-card">)/) || [''])[0];
  assert.ok(card, '「概要」の本体の枠の前に、範囲の枠がある');
  const t = text(card);
  // 範囲の枠の字が、見出し、ファイル名、工程の順で始まることを確かめる
  assert.match(t, new RegExp('^このテスト仕様書の範囲 受注一覧画面 ほか 2 本 ' + S + 'テスト'));
  for (const f of ['受注一覧画面.md', '受注登録画面.md', '受注詳細画面.md']) assert.ok(t.includes(f), f + ' が出る');
  assert.ok(!t.includes('docs/'), 'フォルダを出さない');
  assert.ok(!t.includes('1 回目'), '回は出ない');
  assert.ok(t.includes('テスト環境 未実施'));
  assert.ok(t.includes('確かめる範囲 ' + RANGE), '確かめる範囲の全文が出る');
  const withEnv = text(view(render(docWith(['docs/a.md'], 'staging(検証用)')).html, 'state-' + S));
  assert.ok(withEnv.includes('テスト環境 staging(検証用)') && !withEnv.includes('テスト環境 未実施'));
  assert.ok(view(html, 'state-' + S).includes('class="kpis sum"'), '件数の箱が、枠の下にある');
});

test('「テストケース」のページの上に、名前、工程、テストベースのファイル名、「確かめる範囲を見る」のリンクを持つ帯が出る', () => {
  const { html } = render(docWith(['docs/a/受注一覧画面.md', 'docs/b/受注登録画面.md'], ''));
  const v = view(html, 'cases-' + S);
  // テストケースのページの上の帯を取り出す
  const band = (v.match(/<div class="sec so-card scopebar"[\s\S]*?<\/div>/) || [''])[0];
  assert.ok(band, '帯がある');
  assert.ok(v.indexOf('scopebar') < v.indexOf('data-sec="一覧"'), '一覧の上にある');
  const VIEW = { 結合: ' このテストで見ること: 機能と機能のあいだで、データが正しく渡るか(画面、WF、DB、外部 I/F)', 総合: ' このテストで見ること: 業務の結果が、要件どおりになるか(請求、返金、状態、相手に届くもの)' }[S] || '';
  assert.equal(text(band), '受注一覧画面 ほか 1 本 ' + S + 'テスト 受注一覧画面.md、受注登録画面.md 確かめる範囲を見る' + VIEW);
  assert.ok(band.includes('<a class="sb-link" href="#state-' + S + '">確かめる範囲を見る</a>'));
});

test('初めは「テスト実施」の項目だけが出て、2 つの切り替えの項目を足すと、今のサイドバーの項目がすべてそろう', () => {
  const { html } = render(docWith(['docs/a.md'], ''));
  const all = items(html);
  // 初めに出る項目の名前を、順番に関係なく比べるために並べる
  const visible = all.filter((x) => !x.hidden).map((x) => x.v).sort();
  assert.deepEqual(visible, ['cases', 'guide', 'out', 'state']);
  // 区分ごとの項目の名前を、順番に関係なく比べるために並べる
  const modes = (m) => all.filter((x) => x.mode === m).map((x) => x.v).sort();
  assert.deepEqual(modes('both'), ['guide', 'state']);
  assert.deepEqual(modes('run'), ['cases', 'out']);
  const design = modes('design');
  for (const v of ['tmp', 'gaps', 'trace', 'heads', 'matrix', 'tech', 'findings-' + S, 'findings', 'record']) assert.ok(design.includes(v), v + ' は、テスト設計の項目');
  assert.equal(all.length, new Set(all.map((x) => x.v)).size, '同じ項目が 2 回出ない');
  assert.ok(all.every((x) => x.hidden === (x.mode === 'design')), '設計の項目だけに hidden が付く');
  // 初めに「テスト実施」の切り替えが押された状態であることを確かめる
  assert.ok(/class="mw on" data-m="run" aria-pressed="true"/.test(html), '初めは「テスト実施」が選ばれている');
});

const LONG = ['docs/受注一覧画面の検索条件と並び替えの仕様書(第 3 版・社外秘).md', 'docs/受注登録画面の入力項目と確認画面の仕様書(第 3 版・社外秘).md', 'docs/受注詳細画面の表示項目と取消の仕様書(第 3 版・社外秘).md'];
// 画面に見えている項目の名前を取り出し、順番に関係なく比べるために並べる
const visibleKeys = (page) => page.evaluate(() => [...document.querySelectorAll('.side:not([hidden]) [data-v]')].filter((a) => !a.hidden && getComputedStyle(a).display !== 'none').map((a) => a.dataset.v).sort());
const open = async (url, hash, w = 1280) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(url + (hash || ''));
  await page.waitForTimeout(30);
  return { ctx, page };
};
const shownView = (page) => page.evaluate(() => (document.querySelector('.view:not([hidden])') || {}).id);

test('切り替えを押すと、選んだ方の項目だけが出る。開いているページが切り替えた先に出ないときは「今回の状態」を開き、出るときはそのまま開く', { skip }, async () => {
  const { url } = render(docWith(['docs/a.md'], ''));
  const { ctx, page } = await open(url, '#cases-' + S);
  assert.equal(await shownView(page), 'cases-' + S);
  assert.deepEqual(await visibleKeys(page), ['cases', 'guide', 'out', 'state']);
  await page.click('.mw[data-m="design"]');
  await page.waitForTimeout(30);
  assert.equal(await shownView(page), 'state-' + S, '「テストケース」は設計に出ないので、「今回の状態」を開く');
  const design = await visibleKeys(page);
  assert.ok(design.includes('tmp') && design.includes('findings') && design.includes('record') && design.includes('state') && design.includes('guide'));
  assert.ok(!design.includes('cases') && !design.includes('out'));
  await page.evaluate(() => { location.hash = 'guide'; });
  await page.waitForTimeout(30);
  await page.click('.mw[data-m="run"]');
  await page.waitForTimeout(30);
  assert.equal(await shownView(page), 'guide', '「読み方」は、どちらにも出るので、そのまま開く');
  assert.deepEqual(await visibleKeys(page), ['cases', 'guide', 'out', 'state']);
  await ctx.close();
});

test('設計のページへの # 付きのリンクで開くと、「テスト設計」が選ばれた状態でそのページが開く。本文の中のリンクを押したときも、リンク先に合わせて切り替わる', { skip }, async () => {
  const { url } = render(docWith(['docs/a.md'], ''));
  for (const [hash, id] of [['#tmp-' + S, 'tmp-' + S], ['#matrix-' + S, 'matrix-' + S], ['#record-' + S, 'record-' + S], ['#指摘-1', 'findings']]) {
    const { ctx, page } = await open(url, hash);
    assert.equal(await shownView(page), id, hash);
    assert.equal(await page.getAttribute('.mw[data-m="design"]', 'aria-pressed'), 'true', hash + ' は、テスト設計を選んだ状態');
    assert.equal(await page.getAttribute('.mw[data-m="run"]', 'aria-pressed'), 'false');
    await ctx.close();
  }
  const { ctx, page } = await open(url, '#state-' + S);
  assert.equal(await page.getAttribute('.mw[data-m="run"]', 'aria-pressed'), 'true', '「今回の状態」では、初めの選び方のまま');
  await page.evaluate((s) => { const a = document.createElement('a'); a.href = '#tmp-' + s; document.getElementById('state-' + s).appendChild(a); a.click(); }, S);
  await page.waitForTimeout(30);
  assert.equal(await shownView(page), 'tmp-' + S);
  assert.equal(await page.getAttribute('.mw[data-m="design"]', 'aria-pressed'), 'true', '本文の中のリンクで、設計に切り替わる');
  assert.ok((await visibleKeys(page)).includes('tmp'));
  await page.evaluate((s) => { const a = document.createElement('a'); a.href = '#cases-' + s; document.getElementById('tmp-' + s).appendChild(a); a.click(); }, S);
  await page.waitForTimeout(30);
  assert.equal(await page.getAttribute('.mw[data-m="run"]', 'aria-pressed'), 'true', '「テストケース」へのリンクで、実施に切り替わる');
  assert.deepEqual(await visibleKeys(page), ['cases', 'guide', 'out', 'state']);
  await ctx.close();
});

for (const w of [1280, 375]) {
  test('幅 ' + w + 'px: 長いテストベースの名前でも、横にはみ出さず、サイドバーの頭と範囲の枠と帯の中で、文字が重ならない', { skip }, async () => {
    const { url } = render(docWith(LONG, 'staging(検証用の環境で、受注一覧画面の確かめだけを流す)'));
    for (const hash of ['#state-' + S, '#cases-' + S]) {
      const { ctx, page } = await open(url, hash, w);
      if (w < 760) await page.click('.side:not([hidden]) .tocbtn');
      const r = await page.evaluate(() => {
        const rect = (e) => e.getBoundingClientRect();
        const groups = [];
        const add = (label, parent) => { if (parent) groups.push({ label, els: [...parent.children].filter((e) => rect(e).width > 0 && getComputedStyle(e).display !== 'none') }); };
        add('サイドバーの頭', document.querySelector('.side:not([hidden]) .sidebody'));
        const v = document.querySelector('.view:not([hidden])');
        add('範囲の枠の見出し', v.querySelector('.scope-head'));
        add('範囲の枠の欄', v.querySelector('.scope-fields'));
        add('範囲の帯', v.querySelector('.scopebar'));
        const overlaps = [];
        for (const g of groups) {
          const els = g.els.slice(0, g.label === 'サイドバーの頭' ? 6 : 99);
          for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
            const a = rect(els[i]), b = rect(els[j]);
            if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push(g.label + ': ' + els[i].className + ' と ' + els[j].className);
          }
        }
        const wide = [...document.querySelectorAll('.view:not([hidden]) *, .side:not([hidden]) *')].filter((e) => { const b = rect(e); return b.width > 0 && b.right > innerWidth + 1 && !e.closest('.scroll'); }).map((e) => e.className || e.tagName);
        return { overlaps, wide, page: document.documentElement.scrollWidth - innerWidth, hasScope: !!(v.querySelector('.scope') || v.querySelector('.scopebar')) };
      });
      assert.ok(r.hasScope, hash + ' に、範囲の枠か帯がある');
      assert.deepEqual(r.overlaps, [], hash + ' で重なる要素がある');
      assert.deepEqual(r.wide, [], hash + ' で、幅 ' + w + 'px の外に出る要素がある');
      assert.ok(r.page <= 1, hash + ' で、ページが横にはみ出す(' + r.page + 'px)');
      await ctx.close();
    }
  });
}
