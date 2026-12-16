#!/usr/bin/env node
// 目的: build-html.mjs が、架空のプロジェクトから、外を読まない 1 ファイルの HTML を作り、url() が消え、テンプレートのタグが「(文言)」になり、画面専用の作りにも見本があり、外の css だけのクラスの部品が保留になり、2 つの規則がそれぞれ部品に結び付くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-html.mjs と make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'dsh-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, ...a) => spawnSync(process.execPath, [path.join(HERE, '..', name), ...a], { encoding: 'utf8' });
let n = 0;
const fixture = () => writeFixture(path.join(tmp, 'p' + (++n)));
// 架空のプロジェクトで HTML を作り、HTML の文と、プロジェクトのフォルダを返す。
const build = (p = fixture()) => {
  const out = path.join(p, 'design-system-results', 'x');
  fs.mkdirSync(out, { recursive: true });
  const r = run('build-html.mjs', p, out, '2026-01-15 09:00');
  return { p, out, r, html: r.status === 0 ? fs.readFileSync(path.join(out, 'デザインシステム.html'), 'utf8') : '' };
};
const srcdocs = (html) => [...html.matchAll(/srcdoc="([^"]*)"/g)].map((m) => m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'));

test('正しく作れ、標準出力に見本の数と保留の数と消した数を出す', () => {
  const { r, html } = build();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim()), { HTML: JSON.parse(r.stdout.trim()).HTML, 見本の数: 3, 保留の数: 1, 消した数: 1 });
  assert.match(html, /sample-shop/);
  assert.match(html, /1A5FB4/);
  assert.ok(html.includes('あいうえお アイウエオ 漢字 ABC abc 0123'));
  assert.match(html, /色の比 \d+\.\d{2}:1/);
});

test('外を読む要素がなく、css の url() が消える', () => {
  const { html } = build();
  assert.ok(!/<link\b/.test(html) && !/\bsrc\s*=/.test(html.replace(/srcdoc="[^"]*"/g, '')));
  const docs = srcdocs(html);
  assert.equal(docs.length, 3);
  for (const d of docs) { assert.ok(!d.includes('bg.png')); assert.ok(d.includes('background-image:none')); assert.ok(d.includes('.btn-small')); assert.ok((d.match(/<style>([\s\S]*?)<\/style>/)[1].match(/\{[^{}]*\}/g) ?? []).length >= 1); }
});

test('テンプレートのタグが「(文言)」になる', () => {
  const docs = srcdocs(build().html).join('\n');
  assert.ok(docs.includes('<button class="btn">(文言)</button>'));
  assert.ok(!docs.includes('<%') && !docs.includes('{{') && !docs.includes('imart'));
});

test('画面専用の作りにも見本があり、外の css だけのクラスの部品は保留になる', () => {
  const { html } = build();
  assert.match(html, /data-build-id="D1\|button\.btn\.order-only" data-kind="画面専用" data-state="見本"/);
  assert.match(html, /data-build-id="D1\|button\.ext-only" data-kind="変種" data-state="保留"/);
  assert.match(html, /<span class="mark so-tag">保留<\/span> 外の CSS にしか定義のないクラスだけの作り/);
});

test('2 つの規則が、それぞれ部品に結び付き、結び付かない規則は 1 つだけ残る', () => {
  const { html } = build();
  const part = html.match(/<section id="part-D1"[\s\S]*?<\/section>/)[0];
  const unbound = html.match(/<section id="ch-unbound"[\s\S]*?<\/section>/)[0];
  assert.match(part, /data-rule-id="Components-01"/);
  assert.match(part, /data-rule-id="Components-02"/);
  assert.ok(!part.includes('Components-03"'));
  assert.match(unbound, /data-rule-id="Components-03"/);
  assert.match(part, /当てる DESIGN\.md の規則: Components-01、Components-02<\/figcaption>/);
});

test('値を入れていない項目の章に、omitted と決定の記録にない役割を保留の印で並べる', () => {
  const { html } = build();
  const s = html.match(/<section id="ch-omitted"[\s\S]*?<\/section>/)[0];
  assert.match(s, /保留<\/span> DESIGN\.md の omitted: breakpoints: 画面の幅の値を決めていない/);
  assert.match(s, /決定の記録にない役割: 副の色\(secondary\)/);
  assert.ok(!s.includes('主の色(primary)'));
});

test('決定の記録がないときは、部品の章に「決定の記録がない」とだけ書き、すべての規則を部品に結び付かない規則にする', () => {
  const p = fixture();
  fs.rmSync(path.join(p, 'DESIGN.mdの決定の記録.md'));
  const { r, html } = build(p);
  assert.equal(r.status, 0, r.stderr);
  assert.match(html, /<section id="ch-parts" hidden><h2>部品<\/h2><p>決定の記録がない<\/p>/);
  assert.equal((html.match(/data-rule-id=/g) ?? []).length, 3);
});

test('DESIGN.md がない、画面の見た目の現状調査結果がない、画面の見た目の現状調査結果の sha256 が今のファイルと違うときは、終了コード 1 と中止の理由を出し、HTML を書かない', () => {
  const a = fixture(); fs.rmSync(path.join(a, 'DESIGN.md'));
  const b = fixture(); fs.rmSync(path.join(b, 'design-inventory-results'), { recursive: true });
  const c = fixture(); fs.appendFileSync(path.join(c, 'src', 'order.html'), '<p>変えた</p>\n');
  for (const [p, word] of [[a, 'DESIGN.md'], [b, '現状調査結果'], [c, 'sha256']]) {
    const x = build(p);
    assert.equal(x.r.status, 1);
    assert.ok(x.r.stderr.split('\n')[0].startsWith('理由: ') && x.r.stderr.includes(word), x.r.stderr);
    assert.ok(!fs.existsSync(path.join(x.out, 'デザインシステム.html')));
  }
});

// 決定の記録の部品の行と画面の見た目の現状調査結果の部品とクラスを差し替えて HTML を作る。
const withParts = (builds, comps, classes) => {
  const p = fixture();
  fs.writeFileSync(path.join(p, 'DESIGN.mdの決定の記録.md'), `## 部品\n\n- D1: th の部品 G001は、${builds.map((b) => `\`${b}\`(変種)`).join('、')} のどれかの作りにしなければならない(画面専用: なし)。根拠: src/order.html:1。決めた日: 2026-01-10。\n`);
  const f = path.join(p, 'design-inventory-results', '2026-01-10-0900', '画面の見た目の現状調査結果.json');
  const inv = JSON.parse(fs.readFileSync(f, 'utf8'));
  inv['部品'] = comps.map(([tag, cls, quote], i) => ({ id: `C00${i + 1}`, タグ: tag, クラス: cls, 回数: 1, 出現: [{ ファイル: 'src/order.html', 行: 1, 引用: quote }] }));
  inv['クラス'] = Object.fromEntries(Object.entries(classes).map(([n, d]) => [n, { 回数: 1, ファイルの数: 1, 定義がある: d }]));
  fs.writeFileSync(f, JSON.stringify(inv));
  return build(p);
};
const state = (html, b) => html.split(`data-build-id="D1|${b.replace(/"/g, '&quot;')}" data-kind="変種" data-state="`)[1]?.split('"')[0];

test('クラスのすべてに定義がない作りだけを保留にし、定義のあるクラスを持つ作りとクラスのない作りは見本にする', () => {
  const { r, html } = withParts(['th.cell', 'th.cell.vertical', 'th.cell.order-head', 'th'],
    [['th', ['cell'], '<th class="cell">a</th>'], ['th', ['cell', 'vertical'], '<th class="cell vertical">b</th>'], ['th', ['cell', 'order-head'], '<th class="cell order-head">c</th>'], ['th', [], '<th>d</th>']],
    { cell: false, vertical: false, 'order-head': true });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(['th.cell', 'th.cell.vertical', 'th.cell.order-head', 'th'].map((b) => state(html, b)), ['保留', '保留', '見本', '見本']);
  assert.ok(html.includes('<dt>埋めた CSS</dt><dd>1 本</dd>'));
});

test('属性の条件を持つ作りは、属性の値とクラスが合う要素を見本にし、合う要素がないときは属性を理由にする', () => {
  const quote = '<input type="radio" class="field"><input type="text" class="field">';
  const { r, html } = withParts(['input[type=text].field', 'input[type="date"].field'], [['input', ['field'], quote]], { field: true });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(state(html, 'input[type=text].field'), '見本');
  assert.equal(state(html, 'input[type="date"].field'), '保留');
  assert.ok(html.includes('作りの属性の条件に合う要素が引用にない'));
  assert.ok(srcdocs(html)[0].includes('<input type="text" class="field">'));
});

test('motion のトークンを、名前と値の表にする', () => {
  const s = build().html.match(/<section id="ch-spacing"[\s\S]*?<\/section>/)[0];
  assert.match(s, /<h2>余白、角、影、動き<\/h2>/);
  assert.match(s, /<tr data-token="motion\.fast"><th>fast<\/th><td><code class="so-code">150ms ease-out<\/code>/);
});

test('引数が足りないときは、終了コード 2', () => {
  assert.equal(run('build-html.mjs').status, 2);
});

test('使わない作りは見本を描かず、使わないの印を付けて並べ、最後の確かめも 1 回と数える', () => {
  const p = fixture();
  const rec = path.join(p, 'DESIGN.mdの決定の記録.md');
  fs.writeFileSync(rec, fs.readFileSync(rec, 'utf8').replace('(画面専用: `button.btn.order-only`)', '(画面専用: `button.btn.order-only`、使わない: `button.old`)'));
  const out = path.join(p, 'design-system-results', 'u');
  fs.mkdirSync(out, { recursive: true });
  assert.equal(run('build-html.mjs', p, out, '2026-01-15 09:00').status, 0);
  const html = fs.readFileSync(path.join(out, 'デザインシステム.html'), 'utf8');
  assert.match(html, /data-build-id="D1\|button\.old" data-kind="使わない" data-state="使わない"><div class="hold"><span class="mark so-tag">使わない<\/span>/);
  assert.ok(!html.includes('title="button.old"'));
  const f = path.join(p, 'x.html');
  fs.writeFileSync(f, html);
  assert.equal(run('check-html.mjs', f, p).status, 0);
  fs.writeFileSync(f, html.replace('<figure data-build-id="D1|button.old"', '<figure data-x="1"'));
  assert.match(run('check-html.mjs', f, p).stderr, /作り button\.old\(D1、使わない\)が見本か保留か使わないの印で 0 回ある/);
});
