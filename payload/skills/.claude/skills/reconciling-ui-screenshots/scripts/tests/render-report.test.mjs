#!/usr/bin/env node
// 目的: HTMLを作る.mjs と 決まり/render-report.sql が、比べた結果から、画像を埋め込んだ外のファイルを読まない 1 ファイルの HTML(共通の CSS と切り替えのボタンの JS を持つ)を書き、基準の確認の HTML を入力欄なしで書くかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePng, writeJson } from '../見た目の差.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { fullItem, fullPlan, fullResult } from './fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(HERE, '..', '../../共通/scripts/shared', 'HTMLを作る.mjs');
const DEF = { result: ['見た目の差のレポート.json', 'result/結果.json', 'result/見た目の差のレポート.html'], preview: ['基準の確認.json', 'baseline-set.json', 'baseline-preview.html'] };
const render = (tmp, kind) => spawnSync(process.execPath, [script, path.join(HERE, '..', '..', 'assets', DEF[kind][0]), path.join(tmp, DEF[kind][1]), path.join(tmp, DEF[kind][2]), '--yes'], { encoding: 'utf8' });
const ENV = { platform: 'darwin', browserVersion: '150.0.1', devicePixelRatio: 1, locale: 'ja-JP', timezone: 'Asia/Tokyo' };
const item = (n, status, extra = {}) => ({ ...fullItem(n, status, {}), number: `R00${n}`, url: `/p${n}<b>`, width: 1280, scheme: 'dark', note: '備考', ...extra });

// 一時フォルダに、写真 3 枚と、計画と、入力を書いて、HTML を作る
function made(kind, items, set) {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-report-'));
  try {
    const e2e = path.join(tmp, 'e2e');
    fs.mkdirSync(path.join(tmp, 'result'), { recursive: true });
    fs.mkdirSync(e2e, { recursive: true });
    fs.writeFileSync(path.join(e2e, 'b.png'), 'B');
    fs.writeFileSync(path.join(tmp, 'result', 'c.png'), 'C');
    fs.writeFileSync(path.join(tmp, 'result', 'd.png'), 'D');
    writeJson(path.join(tmp, 'plan.json'), fullPlan(e2e));
    const diff = items.filter((i) => i.status === '差あり').length;
    writeJson(path.join(tmp, 'result', '結果.json'), { ...fullResult(items, '比べる'), environment: ENV, summary: { total: items.length, same: items.length - diff, diff, other: 0 } });
    if (set) writeJson(path.join(tmp, 'baseline-set.json'), set);
    const r = render(tmp, kind);
    assert.equal(r.status, 0, r.stderr);
    return fs.readFileSync(path.join(tmp, DEF[kind][2]), 'utf8');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test('結果の HTML は、差のある画面に 3 枚の画像と箱を持たせ、文字を HTML の記号にし、共通の CSS と切り替えの JS を持つ', { skip: AJV_SKIP }, () => {
  const html = made('result', [item(1, '同じ'), item(2, '差あり', { diffPixels: 9, diffRatio: 0.5, box: { x: 1, y: 2, width: 3, height: 4 }, baselineFile: 'b.png', currentFile: 'c.png', diffFile: 'd.png' })]);
  assert.match(html, /<!doctype html>/);
  assert.ok(html.includes('/p1&lt;b&gt;'), 'URL の記号を置き換える');
  for (const x of ['B', 'C', 'D']) assert.ok(html.includes(`data:image/png;base64,${Buffer.from(x).toString('base64')}"`), x);
  assert.match(html, /違う画素を囲む箱: x 1、y 2、幅 3、高さ 4/);
  assert.match(html, /9\(50\.00%\)/);
  assert.match(html, /--so-accent:/);
  assert.match(html, /so-theme-toggle/);
  assert.ok(!/<link |<script src|<img[^>]*src="(?!data:)/.test(html), '外のファイルを読まない');
  assert.match(made('result', [item(1, '同じ')]), /差のある画面はない/);
});

test('基準の確認の HTML は、入力欄と保存のボタンを持たない', { skip: AJV_SKIP }, () => {
  const set = { action: '作る', setId: 'a'.repeat(64), environment: ENV, files: [{ identity: 'a'.repeat(64), id: 'p1-1280px-light', screen: 'p1-abc123', url: '/a', width: 800, scheme: 'light', from: 'c.png', to: 'screens/a/vrt/800px-light.png', sha256: 'c'.repeat(64), imageWidth: 800, imageHeight: 600, truncated: false, change: '新規' }] };
  const html = made('preview', [], set);
  assert.ok(!/<input|<textarea|<select|<form/.test(html));
  assert.ok(html.includes('a'.repeat(64)));
});

test('HTML を 2 つ書き、材料がないとき 2 で終わる', { skip: AJV_SKIP }, async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-report-'));
  try {
    const run = (kind) => render(tmp, kind);
    assert.equal(run('result').status, 2);
    const e2e = path.join(tmp, 'e2e');
    fs.mkdirSync(path.join(tmp, 'result', '今の写真'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'result', '今の写真', 'c.png'), await makePng(4, 4, [1, 2, 3]));
    writeJson(path.join(tmp, 'plan.json'), fullPlan(e2e));
    writeJson(path.join(tmp, 'result', '結果.json'), fullResult([fullItem(1, '基準なし', { currentFile: '今の写真/c.png' })], '基準を作る'));
    assert.equal(run('result').status, 0);
    assert.ok(fs.existsSync(path.join(tmp, 'result', '見た目の差のレポート.html')));
    assert.equal(run('preview').status, 2, '書く一覧がないとき');
    writeJson(path.join(tmp, 'baseline-set.json'), { action: '作る', setId: 'b'.repeat(64), environment: ENV, files: [{ identity: 'a'.repeat(64), id: 'p1-1280px-light', screen: 'p1-abc123', url: '/a', width: 800, scheme: 'light', from: '今の写真/c.png', to: 'x.png', sha256: 'c'.repeat(64), imageWidth: 4, imageHeight: 4, truncated: false, change: '新規' }] });
    assert.equal(run('preview').status, 0);
    assert.match(fs.readFileSync(path.join(tmp, 'baseline-preview.html'), 'utf8'), /data:image\/png;base64,/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
