#!/usr/bin/env node
// 目的: assets/sample-viewer.js の detect と toHtml が、種類の判定と、種類ごとの HTML の文字列を決まりどおりに返すかを確かめる。
// 引数: なし
// 読むもの: assets/sample-viewer.js、assets/sample-viewer.css
// 書くもの: なし
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(here, '..', '..', 'assets');
const jsText = fs.readFileSync(path.join(assets, 'sample-viewer.js'), 'utf8');
const cssText = fs.readFileSync(path.join(assets, 'sample-viewer.css'), 'utf8');
const ctx = { };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(jsText, ctx);
const SV = ctx.SampleViewer;
let failed = 0;
const test = (name, fn) => {
  try { fn(); console.log(`OK ${name}`); } catch (e) { failed++; console.log(`NG ${name}: ${e.message}`); }
};

const MD = ['---', 'name: demo', 'description: 例', '---', '# 題名', '', '## 章', '', '- 項目 **太字** と `code`', '  - 入れ子', '1. 番号', '', '| 列 A | 列 B |', '|---|---|', '| 1 | [リンク](x.md) |', '', '```', 'コード', '```', '', '---'].join('\n');
const JSON_TEXT = JSON.stringify({ name: 'demo', count: 2, items: [{ id: 'a', v: 1 }, { id: 'b', w: null }], tags: ['x', 'y'], nested: { l2: { l3: { l4: { z: 1 } } } } });
const TREE = ['demo/', '├── SKILL.md', '├── scripts/', '│   └── run.mjs', '└── users.env'].join('\n');

test('detect が JSON、フォルダの木、md、文字の 4 つを見分ける', () => {
  assert.equal(SV.detect('{"a": 1}'), 'json');
  assert.equal(SV.detect(TREE), 'folder');
  assert.equal(SV.detect(MD), 'md');
  assert.equal(SV.detect('| a | b |\n|---|---|\n| 1 | 2 |'), 'md');
  assert.equal(SV.detect('ただの文です\nもう 1 行'), 'text');
  assert.equal(SV.detect('{壊れた'), 'text');
});

test('md の toHtml が表、見出し、設定の表、リスト、コードを持ち、リンクは文だけを出す', () => {
  const h = SV.toHtml({ name: 'a.md', kind: 'md', text: MD, note: 'エディターで読む' });
  for (const s of ['<table>', '<h1>', '<h2>', 'sv-front', '<ul>', '<ol>', '<strong>太字</strong>', '<pre class="sv-code">', '<hr>', 'エディターで読む', 'ファイル md', 'aria-pressed="true"', '整えた表示', '元の文字']) assert.ok(h.includes(s), s);
  assert.ok(!h.split('data-pane="raw"')[0].includes('x.md'), '整えた表示にリンク先を出さない');
  assert.ok(h.includes('リンク'));
});

test('json の toHtml が、キーのカード、件数、表、札、なしの色の記号を持つ', () => {
  const h = SV.toHtml({ name: 'a.json', kind: 'json', text: JSON_TEXT });
  for (const s of ['sv-jcard', 'items', '2 件', '<table>', 'sv-chip', 'class="sv-none">なし', 'ファイル JSON', '<th>id</th>', '<th>w</th>']) assert.ok(h.includes(s), s);
  assert.ok(h.includes('sv-l3'), '3 段目までカードの中のカード');
  assert.ok(h.includes('<pre class="sv-code">'), '4 段目は整えた JSON の文字');
});

test('folder の toHtml が、木の行、字下げ、秘密の値の札、数を持つ', () => {
  const h = SV.toHtml({ name: 'demo', kind: 'folder', text: TREE });
  for (const s of ['sv-tree', 'SKILL.md', 'run.mjs', 'sv-secret">秘密の値', 'padding-left:20px', 'padding-left:0px', 'フォルダ 2、ファイル 3', 'フォルダ']) assert.ok(h.includes(s), s);
  assert.equal((h.match(/秘密の値/g) || []).length, 1);
});

test('chat の toHtml が、吹き出しと md の整えを持つ', () => {
  const h = SV.toHtml({ name: 'x', kind: 'chat', text: '## 見出し\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n**太字**' });
  for (const s of ['sv-bubble', 'sv-ai', '<h2>', '<table>', '<strong>太字</strong>', 'チャット']) assert.ok(h.includes(s), s);
  assert.ok(!h.includes('data-sv="view"'));
});

test('text の toHtml が、行番号と帯の文を持つ', () => {
  const h = SV.toHtml({ name: 'a.txt', text: 'one\ntwo' });
  for (const s of ['sv-ln">1<', 'sv-ln">2<', 'md、JSON、フォルダの木のどれでもないので、文字のまま出します']) assert.ok(h.includes(s), s);
});

test('html の toHtml が、sandbox 付きの iframe の srcdoc に入れる', () => {
  const h = SV.toHtml({ name: 'a.html', kind: 'html', text: '<p class="a">x</p>' });
  assert.ok(h.includes('<iframe'));
  assert.ok(h.includes('sandbox="allow-scripts"'));
  assert.ok(h.includes('srcdoc="&lt;p class=&quot;a&quot;&gt;x&lt;/p&gt;"'));
});

test('見本の文字の <script> を &lt;script&gt; に置き換える', () => {
  for (const kind of ['md', 'json', 'folder', 'chat', 'text']) {
    const text = kind === 'json' ? '{"a":"<script>alert(1)</script>"}' : `# t\n<script>alert(1)</script>\n├── <script>x`;
    const h = SV.toHtml({ name: 'n', kind, text });
    assert.ok(h.includes('&lt;script&gt;'), kind);
    assert.ok(!h.includes('<script>'), kind);
  }
});

test('同じデータから 2 回作った HTML が 1 字も違わない', () => {
  for (const [kind, text] of [['md', MD], ['json', JSON_TEXT], ['folder', TREE], ['chat', MD], ['text', 'a\nb'], ['html', '<b>x</b>']]) {
    const d = { name: 'n', kind, text, note: 'メモ' };
    assert.equal(SV.toHtml(d), SV.toHtml({ ...d }));
  }
});

test('kind がないときは detect で決める', () => {
  assert.ok(SV.toHtml({ name: 'a', text: TREE }).includes('sv-k-folder'));
  assert.ok(SV.toHtml({ name: 'a', text: '{"a":1}' }).includes('sv-k-json'));
});

test('2 つのファイルが </script と </style を持たない', () => {
  for (const t of [jsText, cssText]) {
    assert.ok(!t.includes('</script'));
    assert.ok(!t.includes('</style'));
  }
});

test('css が変数と sv- のクラスを持つ', () => {
  for (const v of ['--sv-bg', '--sv-surface', '--sv-accent', '--sv-chat-bg', '--sv-secret-fg']) assert.ok(cssText.includes(v), v);
  assert.ok(cssText.includes('max-width: 860px'));
  assert.ok(cssText.includes('min-height: 36px'));
});

test('チャットの帯の名前、札、note が、黒い背景に合う明るい文字色を持つ', () => {
  for (const sel of ['.sv-k-chat .sv-fname', '.sv-k-chat .sv-note', '.sv-k-chat .sv-tag']) {
    const m = cssText.match(new RegExp('(^|\\n|, )' + sel.replace(/[.\-]/g, '\\$&') + '[^{]*\\{([^}]*)\\}'));
    assert.ok(m, sel);
    assert.ok(/color:\s*var\(--sv-bubble-fg\)/.test(m[2]), sel);
  }
  assert.ok(/\.sv-k-chat \.sv-tag \{[^}]*background:\s*var\(--sv-bubble-th\)/.test(cssText));
});

process.exit(failed > 0 ? 1 : 0);
