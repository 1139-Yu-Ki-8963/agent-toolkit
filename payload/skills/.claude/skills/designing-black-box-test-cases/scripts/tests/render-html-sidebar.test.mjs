#!/usr/bin/env node
// 目的: render-html.js が書いたテスト仕様書の、サイドバー(頭の名前、まとまりの見出し、件数、選んだ項目とマウスを乗せた項目、子の項目、記録と読み方)と、モーダルの証跡の同じ名前のリンクと、実施前の行の「–」を確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 見本のテストケースの JSON(このフォルダの 見本の JSON/)、../render-html.js、../check-test-cases-json.js、./visual-check.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので、ブラウザで開く確かめだけを飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-sidebar.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright-core の置き場、PLAYWRIGHT_BROWSERS_PATH にブラウザの置き場を入れる)
// 値の例は、すべて架空
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { launch, loadPlaywright, auditFile } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const { validate: validateRules, assignIdentities } = createRequire(import.meta.url)('../check-test-cases-json.js');
// 見本を書き換えた JSON でも、識別の食い違いでなく、書き換えた中身だけを見るため、識別を作り直してから確かめる
const fresh = (o) => { const c = JSON.parse(JSON.stringify(o)); if (Array.isArray(c['テストケース'])) { const ids = assignIdentities(c['テストケース'], 'テストケース'); c['テストケース'].forEach((t, i) => { t['識別'] = ids[i]; }); } return c; };
const validate = (o) => { const c = JSON.parse(JSON.stringify(o)); if (Array.isArray(c['テストケース'])) { const ids = assignIdentities(c['テストケース'], 'テストケース'); c['テストケース'].forEach((t, i) => { t['識別'] = ids[i]; }); } return validateRules(c); };
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-sidebar-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright-core の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const samples = fs.readdirSync(path.join(skill, 'scripts', 'tests', '見本の JSON')).filter((n) => n.endsWith('.json')).map((n) => path.join(skill, 'scripts', 'tests', '見本の JSON', n))
  .map((p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } }).filter((d) => d && validate(d).length === 0);
// 結果入りの見本(合格の行、不合格の行、保留の行、実行前の行を持つ)を元にする
const base = samples.find((d) => d.テストケース.some((c) => c.結果.結果 === '合格') && d.テストケース.some((c) => c.結果.結果 === '実行前'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const LONG_ASK = 'システム管理部の運用担当者と受注一覧画面の設計を担当した外部の会社の窓口';
function render(doc) {
  assert.deepEqual(validate(doc), []);
  const id = fs.readdirSync(tmp).length;
  const j = path.join(tmp, 'in' + id + '.json'), h = path.join(tmp, 'out' + id + '.html');
  fs.writeFileSync(j, JSON.stringify(fresh(doc)));
  const r = spawnSync(process.execPath, [path.join(here, '..', 'render-html.js'), j, h], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { html: fs.readFileSync(h, 'utf8'), url: pathToFileURL(h).href, file: h };
}
// 長い名前のテストベースと、長い名前の確かめる相手を持つ見本
function longDoc(baseName) {
  const d = clone(base);
  d.テストベース = ['docs/' + baseName + '.md'];
  d.節.テストベースへの指摘.forEach((x, i) => { x.確かめる相手 = i === 0 ? LONG_ASK : 'システム管理部の運用担当者'; });
  return d;
}
const LONG_UNDERSCORE = '受注一覧画面の入力チェック_'.repeat(5) + 'end'; // 「_」のある 60 字ほどの名前
const LONG_PLAIN = '受注一覧画面の入力チェックと並び替えの確かめ'.repeat(3); // 「_」のない 60 字ほどの名前
const side = (html) => (html.match(/<nav class="side"[\s\S]*?<\/nav>/) || [''])[0];

test('結果入りの見本が、ある', () => { assert.ok(base); });

test('サイドバーの頭の名前は、全文を title に持つ(切ったときも、マウスを乗せると全文が出る)', () => {
  for (const name of [LONG_UNDERSCORE, LONG_PLAIN]) {
    const m = side(render(longDoc(name)).html).match(/<div class="sname" title="([^"]*)">/);
    assert.ok(m, 'title がある');
    assert.equal(m[1], name);
  }
});

test('サイドバーの項目の右の件数は、数字だけで、単位の字がない', () => {
  const html = render(base).html;
  const cnts = [...side(html).matchAll(/<span class="cnt[^"]*">([^<]*)<\/span>/g)].map((m) => m[1]);
  assert.ok(cnts.length >= 6, '件数を持つ項目がある');
  assert.deepEqual(cnts.filter((c) => !/^\d+$/.test(c)), []);
});

test('「この工程の指摘」の件数は、1 件以上のとき赤(.cnt.warn)で、ほかの項目は赤にしない', () => {
  const warn = (html) => [...side(html).matchAll(/<a class="item[^"]*"[^>]*data-v="([^"]*)"[^>]*><span>[^<]*<\/span><span class="cnt( warn)?">/g)].filter((m) => m[2]).map((m) => m[1]);
  assert.deepEqual(warn(render(base).html), ['findings-' + base.工程]);
});

test('まとまりの見出しは、「テスト設計」の中だけに置き、「テスト仕様書」の見出しは「テストケースの補足」で、「テスト実施」の中には見出しがない', () => {
  const html = side(render(base).html);
  const grps = [...html.matchAll(/<div class="grp"([^>]*)>([^<]*)<\/div>/g)].map((m) => ({ text: m[2], mode: (m[1].match(/data-mode="([^"]*)"/) || [])[1] }));
  assert.deepEqual(grps.map((g) => g.text), ['テストケースの補足', '網羅表', 'テストベースへの指摘']);
  assert.deepEqual(grps.filter((g) => g.mode !== 'design'), [], 'どの見出しも、テスト設計の項目として出す');
  const items = (k) => [...html.matchAll(/<a class="item[^"]*" href="[^"]*" data-v="([^"]*)" data-n="[^"]*" data-mode="([^"]*)"/g)].filter((m) => m[1] === k).map((m) => m[2]);
  assert.deepEqual([items('tmp'), items('gaps'), items('cases'), items('out')], [['design'], ['design'], ['run'], ['run']], '「テストケースの補足」の中は、仮に決めた点と足りない箇所');
});

test('記録と読み方は、サイドバーの一番下の 1 つの塊(.sfoot)に、この順で入る', () => {
  const html = side(render(base).html);
  const m = html.match(/<div class="sfoot">([\s\S]*?)<\/div><\/div><\/nav>/);
  assert.ok(m, '.sfoot が、サイドバーの終わりにある');
  assert.deepEqual([...m[1].matchAll(/data-v="([^"]*)"/g)].map((x) => x[1]), ['record', 'guide']);
});

test('子の項目(確かめる相手ごとの項目)は、sub2 の項目で、親の「この工程の指摘」の後ろに続く', () => {
  const html = side(render(longDoc('受注一覧画面')).html);
  const order = [...html.matchAll(/<a class="item([^"]*)" href="[^"]*" data-v="([^"]*)"/g)].map((m) => m[2] + (/sub2/.test(m[1]) ? '*' : ''));
  const at = order.findIndex((v) => v.startsWith('findings-'));
  assert.equal(order[at + 1].startsWith('who-') && order[at + 1].endsWith('*'), true);
  assert.equal(order[at + 2].startsWith('who-') && order[at + 2].endsWith('*'), true);
});

test('同じ名前の証跡が 2 つあるテストケースは、2 つのリンクの見える字が違い、名前が重ならないテストケースは、名前だけ', () => {
  const d = clone(base);
  const c = d.テストケース.find((x) => x.結果.結果 === '合格');
  c.結果.証跡 = [{ 名前: '判定の根拠のファイル', パス: 'evidence/a/judge-1.json' }, { 名前: '判定の根拠のファイル', パス: 'evidence/a/judge-2.json' }, { 名前: '入力後の画面', パス: 'evidence/a/after.png' }];
  const html = render(d).html;
  const t = html.match(new RegExp('<template id="[^"]*' + c.ID.toLowerCase() + '"[\\s\\S]*?</template>'))[0];
  const links = [...t.matchAll(/<li><a href="\.\.\/evidence\/[^"]*">([\s\S]*?)<\/a><\/li>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  assert.deepEqual(links, ['判定の根拠のファイル(judge-1.json)', '判定の根拠のファイル(judge-2.json)', '入力後の画面']);
  assert.ok(/<span class="evfile">\(judge-1\.json\)<\/span>/.test(t), 'ファイル名は、小さい字の要素に入る');
  assert.ok(!/class="evfile"/.test(render(base).html), '名前が重ならない見本には、ファイル名を添えない');
});

test('実施前の行のモーダルは、実施日、実施者、ブラウザの値の欄に「–」の要素(.dash)を持ち、値のある行は持たない', () => {
  const html = render(base).html;
  const tpl = (id) => html.match(new RegExp('<template id="[^"]*' + id.toLowerCase() + '"[\\s\\S]*?</template>'))[0];
  const none = base.テストケース.find((c) => c.結果.結果 === '実行前').ID, done = base.テストケース.find((c) => c.結果.結果 === '合格').ID;
  const cell = (t, k) => (t.match(new RegExp('<dd class="' + k + '">([\\s\\S]*?)</dd>')) || [])[1];
  for (const k of ['m-date', 'm-who', 'm-env']) {
    assert.equal(cell(tpl(none), k), '<span class="dash"></span>', k + ': 実行前の行');
    assert.ok(!/dash/.test(cell(tpl(done), k)), k + ': 結果の入った行');
  }
  assert.ok(html.includes(".dash::after{content:'–'"), '「–」は CSS で出す(文の中に「-」だけの値を置かない)');
  const listRow = html.match(/<tr class="tc-row"[^>]*data-kind="実行前"[\s\S]*?<\/tr>/)[0];
  assert.ok(/<td class="nw c-date"><\/td><td class="nw c-tester"><\/td>/.test(listRow), '一覧の表の実施日と実施者の欄は、空のまま');
});

// ブラウザの中で動く関数。要素の字を、折り返した行ごとに分けて返す
function linesOf(el) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange(), lines = [];
  let prev = null, cur = '';
  for (let t = w.nextNode(); t; t = w.nextNode()) {
    for (let i = 0; i < t.length; i++) {
      range.setStart(t, i); range.setEnd(t, i + 1);
      const rs = range.getClientRects();
      if (!rs.length) { cur += t.data[i]; continue; }
      const top = Math.round(rs[0].top);
      if (prev !== null && Math.abs(top - prev) > 4) { lines.push(cur); cur = ''; }
      cur += t.data[i]; prev = top;
    }
  }
  lines.push(cur);
  return lines.map((l) => l.trim()).filter(Boolean);
}

test('幅 1280px: 長い名前(「_」のある 60 字ほどと、「_」のない 60 字ほど)でも、サイドバーの頭の名前は 2 行を超えない', { skip }, async () => {
  for (const name of [LONG_UNDERSCORE, LONG_PLAIN]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      await page.goto(render(longDoc(name)).url);
      const r = await page.evaluate(() => {
        const el = document.querySelector('.side:not([hidden]) .sname'), cs = getComputedStyle(el);
        return { height: el.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), lh: parseFloat(cs.lineHeight), size: parseFloat(cs.fontSize), title: el.title, scrollOver: el.scrollHeight > el.clientHeight + 1 };
      });
      assert.ok(r.height <= r.lh * 2 + 1, name.slice(0, 8) + ': 高さ ' + r.height + 'px は、2 行(' + r.lh * 2 + 'px)以内');
      assert.equal(r.size, 16, '字は、共通の css の変数 --so-text-h3 の 16px');
      assert.equal(r.title, name);
      assert.ok(r.scrollOver, '2 行に入らない分は、切れている');
    } finally { await page.close(); }
  }
});

test('幅 1280px: サイドバーのどの項目の名前も、テスト実施とテスト設計のどちらでも、1 字だけが次の行に折り返さない(最後の行が 2 字以上)', { skip }, async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    await page.goto(render(longDoc('受注一覧画面')).url);
    for (const mode of ['run', 'design']) {
      await page.click('.side:not([hidden]) .mw[data-m="' + mode + '"]');
      await page.addScriptTag({ content: 'window.__linesOf = ' + linesOf.toString() + ';' });
      const r = await page.evaluate(() => {
        return [...document.querySelectorAll('.side:not([hidden]) .item > span:first-child')].filter((e) => e.getClientRects().length).map((e) => ({ text: e.textContent, lines: window.__linesOf(e) }));
      });
      assert.ok(r.length >= (mode === 'run' ? 4 : 8), mode + ': 項目が出ている(' + r.length + ' 個)');
      assert.deepEqual(r.filter((x) => x.lines.length > 1 && x.lines[x.lines.length - 1].length < 2).map((x) => x.lines), [], mode + ': 最後の行が 1 字の項目');
      if (mode === 'design') assert.ok(r.some((x) => x.text === LONG_ASK && x.lines.length > 1), '長い確かめる相手の項目は、折り返して出ている');
    }
  } finally { await page.close(); }
});

test('幅 1280px: 選んだ項目は、濃い青の字、太字、左の幅 3px の線、薄い青の地で、aria-current="page" を持つ。マウスを乗せた項目は、薄い灰色の地だけで、字と線は変わらない', { skip }, async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    await page.goto(render(base).url + '#cases-' + base.工程);
    const style = (sel) => page.evaluate((s) => { const e = document.querySelector(s), c = getComputedStyle(e); return { cur: e.getAttribute('aria-current'), color: c.color, weight: c.fontWeight, line: c.borderLeftColor, lineW: c.borderLeftWidth, bg: c.backgroundColor }; }, sel);
    const on = '.side:not([hidden]) .item[data-v="cases"]', other = '.side:not([hidden]) .item[data-v="out"]', third = '.side:not([hidden]) .item[data-v="state"]';
    const marked = await page.evaluate(() => [...document.querySelectorAll('[aria-current]')].filter((e) => e.closest('.side:not([hidden])')).map((e) => e.dataset.v + ':' + e.getAttribute('aria-current')));
    assert.deepEqual(marked, ['cases:page'], 'aria-current が付くのは、選んだ項目だけ');
    const rest = await style(other), onStyle = await style(on);
    await page.hover(third);
    const hovered = await style(third);
    assert.equal(onStyle.cur, 'page');
    assert.equal(rest.cur, null);
    assert.equal(onStyle.lineW, '3px');
    assert.ok(Number(onStyle.weight) >= 700 && Number(rest.weight) < 700, '選んだ項目だけが太字');
    assert.notEqual(onStyle.line, rest.line, '選んだ項目だけが、左の線を色で持つ');
    assert.notEqual(onStyle.line, hovered.line, '左の線が、マウスを乗せた項目と違う');
    assert.notEqual(onStyle.color, rest.color, '選んだ項目だけが、濃い青の字');
    assert.equal(hovered.color, rest.color, 'マウスを乗せても字の色は変わらない');
    assert.equal(hovered.weight, rest.weight, 'マウスを乗せても太さは変わらない');
    assert.equal(hovered.line, rest.line, 'マウスを乗せても左の線は変わらない');
    assert.notEqual(hovered.bg, rest.bg, 'マウスを乗せた項目は、地が変わる');
    assert.notEqual(hovered.bg, onStyle.bg, 'マウスを乗せた項目の地は、選んだ項目の薄い青の地と違う');
    // 別の項目を選ぶと、aria-current が移る
    await page.click(other);
    await page.waitForFunction(() => document.querySelector('.side:not([hidden]) [aria-current]')?.dataset.v === 'out');
    const after = await page.evaluate(() => [...document.querySelectorAll('[aria-current]')].filter((e) => e.closest('.side:not([hidden])')).map((e) => e.dataset.v));
    assert.deepEqual(after, ['out']);
  } finally { await page.close(); }
});

test('幅 1280px: 子の項目は、親より小さい字で色が薄く、左に細い縦の線(::before)でつながる。記録と読み方は、サイドバーの下に寄り、横に並び、上に区切りの線がある', { skip }, async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    await page.goto(render(longDoc('受注一覧画面')).url);
    await page.click('.side:not([hidden]) .mw[data-m="design"]');
    const r = await page.evaluate(() => {
      const q = (s) => document.querySelector('.side:not([hidden]) ' + s), cs = (e, p) => getComputedStyle(e, p);
      const parent = q('.item[data-v^="findings-"]'), child = q('.item.sub2'), foot = q('.sfoot'), items = [...foot.querySelectorAll('.item')].filter((e) => e.getClientRects().length), side = q('.sidebody');
      const fb = foot.getBoundingClientRect(), sb = side.getBoundingClientRect();
      return {
        pSize: parseFloat(cs(parent).fontSize), cSize: parseFloat(cs(child).fontSize), pColor: cs(parent).color, cColor: cs(child).color,
        pad: child.getBoundingClientRect().left - parent.getBoundingClientRect().left, before: cs(child, '::before').width, beforeBg: cs(child, '::before').backgroundColor,
        tops: items.map((e) => Math.round(e.getBoundingClientRect().top)), n: items.length, footBottom: fb.bottom, sideBottom: sb.bottom, footTop: cs(foot).borderTopWidth,
      };
    });
    assert.ok(r.cSize < r.pSize, '子の字は、親より小さい');
    assert.notEqual(r.cColor, r.pColor, '子の色は、親より薄い');
    assert.ok(r.pad > 0, '子は、親より右に置く');
    assert.equal(r.before, '1px', '子の左に、細い縦の線');
    assert.equal(r.n, 2);
    assert.equal(new Set(r.tops).size, 1, '記録と読み方は、横に並ぶ');
    assert.equal(r.footTop, '1px', '上に区切りの線');
    assert.ok(r.sideBottom - r.footBottom < 40, '一番下に寄る(下の余白 ' + (r.sideBottom - r.footBottom) + 'px)');
  } finally { await page.close(); }
});

test('幅 1280px: 実施前の行のモーダルは、実施日、実施者、ブラウザの欄に、薄い色の「–」が出て、値のある行には出ない', { skip }, async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    await page.goto(render(base).url);
    const none = base.テストケース.find((c) => c.結果.結果 === '実行前').ID, done = base.テストケース.find((c) => c.結果.結果 === '合格').ID;
    const dashes = async (id) => {
      await page.evaluate((id) => { const t = document.querySelector('template[id$="' + id.toLowerCase() + '"]'), b = document.getElementById('mbody'); b.textContent = ''; b.appendChild(t.content.cloneNode(true)); }, id);
      return page.evaluate(() => ['.m-date', '.m-who', '.m-env'].map((k) => { const d = document.querySelector('#mbody ' + k + ' .dash'); return d ? { content: getComputedStyle(d, '::after').content, color: getComputedStyle(d, '::after').color, fg: getComputedStyle(document.querySelector('#mbody ' + k)).color } : null; }));
    };
    const a = await dashes(none), b = await dashes(done);
    assert.deepEqual(a.map((x) => x && x.content), ['"–"', '"–"', '"–"']);
    assert.ok(a.every((x) => x.color !== x.fg), '「–」は、ふだんの字より薄い色');
    assert.deepEqual(b, [null, null, null]);
  } finally { await page.close(); }
});

for (const name of ['受注一覧画面', LONG_UNDERSCORE, LONG_PLAIN]) {
  test('見た目の確かめ(幅 1280px と 375px、明るい表示と暗い表示): ' + name.slice(0, 12) + ' で、横にはみ出さず、共通の見た目の決まりの違反が 0 件', { skip }, async () => {
    const d = longDoc(name);
    const c = d.テストケース.find((x) => x.結果.結果 === '合格');
    c.結果.証跡 = [{ 名前: '判定の根拠のファイル', パス: 'evidence/a/judge-1.json' }, { 名前: '判定の根拠のファイル', パス: 'evidence/a/judge-2.json' }];
    const v = await auditFile(pw, browser, render(d).file);
    assert.deepEqual(v.map((x) => x.width + 'px ' + x.scheme + ' ' + x.check + ' ' + x.where + ' ' + x.text), []);
  });
}
