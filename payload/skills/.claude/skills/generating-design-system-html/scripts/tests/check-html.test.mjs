#!/usr/bin/env node
// 目的: check-html.mjs が、作った HTML を 5 つの点で確かめて終了コード 0 になり、外を読む要素、足りないトークン、見本のない作り、重なった規則、構文の誤りの script で終了コード 1 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-html.mjs と build-html.mjs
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

const check = (p, html) => { const f = path.join(p, 'x.html'); fs.writeFileSync(f, html); return run('check-html.mjs', f, p); };

test('作った HTML は 5 つの点に合格する', () => {
  const { p, html } = build();
  const r = check(p, html);
  assert.equal(r.status, 0, r.stderr);
});

test('srcdoc の中の外を読む要素も見つける', () => {
  const { p, html } = build();
  const bad = html.replace('background-image:none', 'background-image:url(http://example.com/a.png)');
  const r = check(p, bad);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /外を読む要素と属性が \d+ 件ある/);
  assert.equal(check(p, html.replace('</main>', '<link rel="stylesheet" href="a.css"></main>')).status, 1);
});

test('a の作りの見本と、data: の url() と src は、外を読むものに数えない', () => {
  const { p, html } = build();
  const ok = html.replace('background-image:none', 'background-image:url(&#39;x&#39;)').replace('url(&#39;x&#39;)', "url('data:image/png;base64,AA')")
    .replace('</main>', '<a href="#">a</a><a href=\'#x\'>b</a><a href=#y>c</a><img src="data:image/png;base64,AA"><img src=data:,x><p>href=&quot;/x&quot; url(x.png)</p></main>');
  const r = check(p, ok);
  assert.equal(r.status, 0, r.stderr);
});

test('外の URL は、引用符の有無を問わず中止する', () => {
  const { p, html } = build();
  for (const bad of ['<a href="https://example.com/">a</a>', "<a href='https://example.com/'>a</a>", '<a href=https://example.com/>a</a>', '<img src=a.png>', '<p style="background:url(a.png)">a</p>']) {
    assert.equal(check(p, html.replace('</main>', `${bad}</main>`)).status, 1, bad);
  }
});

test('motion のトークンが章にないときは中止する', () => {
  const { p, html } = build();
  assert.match(check(p, html.replace('data-token="motion.fast"', 'data-x="a"')).stderr, /トークン motion\.fast が章 ch-spacing にない/);
});

test('トークンが章にないときと、作りの見本がないときと、規則が重なるときは中止する', () => {
  const { p, html } = build();
  const t = check(p, html.replace('data-token="colors.primary"', 'data-x="a"'));
  assert.match(t.stderr, /トークン colors\.primary が章 ch-colors にない/);
  const b = check(p, html.replace(/<figure data-build-id="D1\|button\.btn\.order-only"/, '<figure data-x="1"'));
  assert.match(b.stderr, /作り button\.btn\.order-only\(D1、画面専用\)が見本か保留か使わないの印で 0 回ある/);
  const d = check(p, html.replace('<li data-rule-id="Components-03">', '<li data-rule-id="Components-02"><li data-rule-id="Components-03">'));
  assert.match(d.stderr, /規則 Components-02 .+ 2 回ある/);
});

test('構文の誤りの script は中止する', () => {
  const { p, html } = build();
  const r = check(p, html.replace('show(\'ch-overview\');', 'show(\'ch-overview\''));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /script 1 が node --check に通らない/);
});

test('引数が足りないときは、終了コード 2', () => {
  assert.equal(run('check-html.mjs').status, 2);
});
