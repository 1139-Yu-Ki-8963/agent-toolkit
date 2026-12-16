#!/usr/bin/env node
// 目的: collect-inventory.mjs が、架空のプロジェクトから、決まった欄の 画面の見た目の現状調査結果.json を書くことと、画面のファイルがないときに止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の collect-inventory.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect } from '../collect-inventory.mjs';
import { writeFixture, writeMechanismFixture } from '../make-sample.mjs';
import { buildHtml } from '../build-report.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const inv = collect(writeFixture(path.join(tmp, 'p')), '2026-01-15T09:00');

test('値は、書き方と回数と出現を持つ', () => {
  const c = inv.値.色.find((e) => e.値 === '#222222');
  assert.equal(c.回数, 2);
  assert.deepEqual(c.出現.map((o) => `${o.ファイル}:${o.行}`), ['app/css/main.css:6', 'src/order.html:10']);
  assert.ok(!inv.値.色.some((e) => e.値 === '#123456' || e.値 === '#000000'));
  assert.equal(inv.値.余白.find((e) => e.値 === '8px').回数, 4);
});

test('部品はタグとクラスの組で数え、引用は開きタグを持つ', () => {
  const p = inv.部品.find((x) => x.タグ === 'button' && x.クラス.join() === 'btn');
  assert.equal(p.回数, 2);
  assert.match(p.出現[0].引用, /^<button className="btn"/);
  assert.equal(inv.部品のまとまり.find((g) => g.タグ === 'button').回数, 3);
});

test('クラスを組み立てるだけの要素は、部品にせず、保留にする', () => {
  const d = writeFixture(path.join(tmp, 'modules'));
  fs.writeFileSync(path.join(d, 'src/Mod.jsx'), 'export const M = () => <button className={styles.btn}>x</button>;\n');
  const r = collect(d, '2026-01-15T09:00');
  assert.ok(!r.部品.some((x) => x.タグ === 'button' && x.クラス.length === 0));
  assert.ok(r.保留.some((h) => h.何が === 'className={styles.btn}'));
});

test('クラスの定義の有無と、保留を出す', () => {
  assert.equal(inv.クラス['ext-only'].定義がある, false);
  assert.equal(inv.クラス.btn.定義がある, true);
  assert.deepEqual(inv.外部.定義のないクラス, ['ext-only']);
  const kinds = new Set(inv.保留.map((h) => h.種類));
  for (const k of ['定義がリポジトリにないクラス', '組み立てるクラス', 'JS の中の値', '中を読んでいない外の読み込み']) assert.ok(kinds.has(k), k);
});

test('読み込みは、リポジトリの中の先の有無を持ち、DESIGN.md は sha256 の一覧に入らない', () => {
  assert.equal(inv.外部.読み込み.find((l) => l.先 === '/css/main.css?v=1').リポジトリの中, true);
  assert.equal(inv.外部.読み込み.find((l) => l.先 === 'https://cdn.example.com/ext.css').リポジトリの中, false);
  assert.ok(!inv.調べた範囲.ファイル.some((f) => f.パス === 'DESIGN.md'));
  assert.ok(inv.調べた範囲.ファイル.every((f) => /^[0-9a-f]{64}$/.test(f.sha256)));
});

// 画面のファイル 1 本だけのプロジェクトを集める。
const only = (name, file, text) => {
  const d = path.join(tmp, name);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, file), text);
  return collect(d, '2026-01-15T09:00');
};

test('まとまりは答えが「はい」の組でつなぎ、「決まらない」の組は保留にする', () => {
  const r = only('groups', 'a.html', `<th class="cell">a</th><th class="cell head">b</th>
<div class="box row wide">c</div><div class="box row tall">d</div>
<span class="note">e</span><span class="mark">f</span>
`);
  const names = (g) => g.変種.map((id) => r.部品.find((p) => p.id === id)).map((p) => [p.タグ, ...p.クラス].join('.')).sort().join(' ');
  assert.deepEqual(r.部品のまとまり.map(names), ['th.cell th.cell.head', 'div.box.row.wide', 'div.box.row.tall', 'span.note', 'span.mark']);
  assert.deepEqual(r.部品のまとまり.map((g) => g.id), ['G001', 'G002', 'G003', 'G004', 'G005']);
  const undecided = r.組.filter((p) => p.答え === '決まらない');
  const held = r.保留.filter((h) => h.種類 === '同じ部品かが決まらない組');
  assert.equal(undecided.length, 1);
  assert.equal(held.length, undecided.length);
  assert.equal(held[0].何が, 'div.box.row.wide と div.box.row.tall');
  assert.equal(held[0].行, 2);
  assert.ok(buildHtml(r).includes('同じ部品かが決まらない組'));
});

test('px、em、rem のほかの単位を持つ長さの値は、保留にし、値の一覧にも残す', () => {
  const r = only('units', 'a.css', `.a { font-size: 11pt; }
.b { margin: 20mm; }
.c { padding: 0; }
.d { margin: 1.5em; }
.e { box-shadow: 0 1px 3px hsl(0 0% 0% / 50%); }
.f { padding: 20mm; }
`);
  const held = r.保留.filter((h) => h.種類 === '形にない単位の値');
  assert.deepEqual(held.map((h) => [h.何が, h.回数, h.行]).sort(), [['11pt', 1, 1], ['20mm', 2, 2]]);
  assert.ok(r.値.余白.some((e) => e.値 === '20mm'));
  assert.ok(r.値.文字の大きさ.some((e) => e.値 === '11pt'));
});

test('色の関数の中の % は長さにせず、そのほかの長さの単位と font の省略形は保留にする', () => {
  const r = only('units2', 'a.css', `.a { box-shadow: 0 0 0 3px color-mix(in srgb, #000 20%, transparent); }
.b { box-shadow: 0 0 4px color(srgb 0 0 0 / 50%); }
.c { font: bold 3vmin serif; }
.d { margin: 10dvmax; }
`);
  assert.deepEqual(r.保留.filter((h) => h.種類 === '形にない単位の値').map((h) => h.何が).sort(), ['10dvmax', '3vmin']);
});

test('画面のファイルがないときは、終了コード 1 と標準エラーの 2 行', () => {
  const d = path.join(tmp, 'empty');
  fs.mkdirSync(d);
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'collect-inventory.mjs'), d, d, '2026-01-15T09:00'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});

// 部品の仕組みのタグを持つ架空のプロジェクト。
const mechanismProject = (name) => {
  const d = writeFixture(path.join(tmp, name));
  writeMechanismFixture(d);
  return d;
};
const names = (r) => r.部品.map((p) => `${p.タグ}${p.種類の属性 ? `[${Object.entries(p.種類の属性).map(([k, v]) => `${k}=${v}`).join(',')}]` : ''}.${p.クラス.join('.')}`);

test('教えた部品の仕組みのタグは、タグと種類の属性とクラスを持つ部品として拾う', () => {
  const r = collect(mechanismProject('mech1'), '2026-01-15T09:00', { タグ: ['ui_button', 'ui_input'], 文書: '' });
  const got = names(r);
  for (const want of ['ui_button[type=primary].btn-main', 'ui_button[type=secondary].', 'ui_input[type=text].']) assert.ok(got.includes(want), want);
  assert.deepEqual(r.部品の仕組みのタグ, { 教えられたタグ: ['ui_button', 'ui_input'], 文書: null, 拾うタグ: ['ui_button', 'ui_input'] });
  assert.equal(r.部品.find((p) => p.タグ === 'ui_input').仕組みのタグ, true);
  assert.deepEqual(r.部品のまとまり.filter((g) => g.タグ === 'ui_button').map((g) => g.変種.length), [2], '種類の属性だけが違う ui_button は、1 つのまとまりにする');
});

test('教えないときは、部品の仕組みのタグを拾わない', () => {
  const r = collect(mechanismProject('mech2'), '2026-01-15T09:00');
  assert.ok(!names(r).some((n) => n.startsWith('ui_')));
  assert.deepEqual(r.部品の仕組みのタグ, { 教えられたタグ: [], 文書: null, 拾うタグ: [] });
});

test('開始タグの中にテンプレートのタグを持つ要素と、そのクラスを拾う', () => {
  const r = collect(mechanismProject('mech3'), '2026-01-15T09:00');
  const th = r.部品.find((p) => p.タグ === 'th' && p.クラス.join() === 'cell');
  assert.ok(th);
  assert.match(th.出現[0].引用, /^<th class="cell" <%= attr\("id", 'h1'\) %>>/);
});

test('開発標準の文書から読み取ったタグを拾い、文書の読み取れない理由は保留と JSON の欄に出す', () => {
  const d = mechanismProject('mech4');
  const ok = collect(d, '2026-01-15T09:00', { タグ: [], 文書: 'docs/development-standard.md' });
  assert.deepEqual(ok.部品の仕組みのタグ.拾うタグ, ['ui_button', 'ui_input']);
  assert.equal(ok.部品の仕組みのタグ.文書.読み取れない理由, null);
  assert.ok(names(ok).includes('ui_input[type=text].'));
  fs.writeFileSync(path.join(d, 'docs', 'plain.md'), '# 開発標準\n\nボタンは青にする。\n');
  for (const [doc, why] of [['docs/plain.md', /名前が書かれていない/], ['docs/ない.md', /文書がない/]]) {
    const r = collect(d, '2026-01-15T09:00', { タグ: [], 文書: doc });
    assert.deepEqual(r.部品の仕組みのタグ.拾うタグ, []);
    assert.match(r.部品の仕組みのタグ.文書.読み取れない理由, why);
    assert.ok(r.保留.some((h) => h.種類 === '部品の仕組みのタグを読み取れない文書' && h.何が.endsWith(doc)));
    assert.ok(!names(r).some((n) => n.startsWith('ui_')));
    assert.ok(buildHtml(r).includes('部品の仕組みのタグを読み取れませんでした'));
  }
});

test('コマンドは、4 つ目の引数のタグの配列と、5 つ目の引数の文書を読み、読み取れない理由を標準出力に出す', () => {
  const d = mechanismProject('mech5');
  const out = path.join(tmp, 'mech5-out');
  fs.mkdirSync(out);
  const run = (...a) => spawnSync(process.execPath, [path.join(HERE, '..', 'collect-inventory.mjs'), d, out, '2026-01-15T09:00', ...a], { encoding: 'utf8' });
  const a = run('["ui_button"]', '');
  assert.equal(a.status, 0);
  assert.deepEqual(JSON.parse(a.stdout).拾うタグ, ['ui_button']);
  assert.equal(JSON.parse(a.stdout).部品の仕組みのタグを読み取れない理由, null);
  const b = run('[]', 'docs/ない.md');
  assert.match(JSON.parse(b.stdout).部品の仕組みのタグを読み取れない理由, /文書がない/);
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'collect-inventory.mjs'), d, out], { encoding: 'utf8' }).status, 2);
  assert.equal(run('["壊れた').status, 2);
});
