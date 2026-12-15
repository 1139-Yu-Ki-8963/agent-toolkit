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
  for (const d of docs) { assert.ok(!d.includes('bg.png')); assert.ok(d.includes('background-image:none')); assert.ok(d.includes('.btn-small')); }
});

test('テンプレートのタグが「(文言)」になる', () => {
  const docs = srcdocs(build().html).join('\n');
  assert.ok(docs.includes('<button class="btn">(文言)</button>'));
  assert.ok(!docs.includes('<%') && !docs.includes('{{') && !docs.includes('imart'));
});

test('画面専用の作りにも見本があり、外の css だけのクラスの部品は保留になる', () => {
  const { html } = build();
  assert.match(html, /data-build-id="D1\|button\.btn\.order-only" data-kind="画面専用" data-state="見本"/);
  assert.match(html, /data-build-id="D1\|button\.btn\.ext-only" data-kind="変種" data-state="保留"/);
  assert.match(html, /<span class="mark">保留<\/span> 定義がリポジトリにないクラス/);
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
  assert.match(s, /保留<\/span> DESIGN\.md の omitted: motion: 動きの値を決めていない/);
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

test('DESIGN.md がない、棚卸しがない、棚卸しの sha256 が今のファイルと違うときは、終了コード 1 と中止の理由を出し、HTML を書かない', () => {
  const a = fixture(); fs.rmSync(path.join(a, 'DESIGN.md'));
  const b = fixture(); fs.rmSync(path.join(b, 'design-inventory-results'), { recursive: true });
  const c = fixture(); fs.appendFileSync(path.join(c, 'src', 'order.html'), '<p>変えた</p>\n');
  for (const [p, word] of [[a, 'DESIGN.md'], [b, '棚卸し'], [c, 'sha256']]) {
    const x = build(p);
    assert.equal(x.r.status, 1);
    assert.ok(x.r.stderr.split('\n')[0].startsWith('理由: ') && x.r.stderr.includes(word), x.r.stderr);
    assert.ok(!fs.existsSync(path.join(x.out, 'デザインシステム.html')));
  }
});

test('引数が足りないときは、終了コード 2', () => {
  assert.equal(run('build-html.mjs').status, 2);
});
