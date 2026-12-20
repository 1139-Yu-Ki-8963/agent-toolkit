#!/usr/bin/env node
// 目的: render-report.mjs が、比べた結果から、画像を埋め込んだ外のファイルを読まない 1 ファイルの HTML(共通の CSS と切り替えのボタンの JS を持つ)を書き、基準の確認の HTML を入力欄なしで書くかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPreview, renderResult } from '../render-report.mjs';
import { makePng, writeJson } from '../vrt-lib.mjs';
import { fullItem, fullPlan, fullResult } from './fixtures.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'render-report.mjs');
const ENV = { platform: 'darwin', browserVersion: '150.0.1', devicePixelRatio: 1, locale: 'ja-JP', timezone: 'Asia/Tokyo' };
const item = (n, status, extra = {}) => ({ number: `R00${n}`, url: `/p${n}<b>`, width: 1280, scheme: 'dark', status, diffPixels: 0, diffRatio: 0, box: null, note: '備考', baselineFile: null, currentFile: null, diffFile: null, ...extra });

test('renderResult は、差のある画面に 3 枚の画像と箱を持たせ、文字を HTML の記号にし、共通の CSS と切り替えの JS を持つ', () => {
  const result = { version: 1, mode: '比べる', environment: ENV, summary: { total: 2, same: 1, diff: 1, other: 0 }, items: [item(1, '同じ'), item(2, '差あり', { diffPixels: 9, diffRatio: 0.5, box: { x: 1, y: 2, width: 3, height: 4 }, baselineFile: 'b.png', currentFile: '今の写真/c.png', diffFile: '差の画像/d.png' })] };
  const html = renderResult(result, ({ kind, file }) => `data:x/${kind}/${file}`);
  assert.match(html, /<!doctype html>/);
  assert.ok(html.includes('/p1&lt;b&gt;'), 'URL の記号を置き換える');
  assert.ok(html.includes('data:x/baseline/b.png') && html.includes('data:x/result/今の写真/c.png') && html.includes('data:x/result/差の画像/d.png'));
  assert.match(html, /違う画素を囲む箱: x 1、y 2、幅 3、高さ 4/);
  assert.match(html, /--so-accent:/);
  assert.match(html, /so-theme-toggle/);
  assert.ok(!/<link |<script src|<img[^>]*src="(?!data:)/.test(html), '外のファイルを読まない');
  assert.match(renderResult({ ...result, summary: { total: 1, same: 1, diff: 0, other: 0 }, items: [item(1, '同じ')] }, () => ''), /差のある画面はない/);
});

test('renderPreview は、入力欄と保存のボタンを持たない', () => {
  const set = { action: '作る', setId: 'a'.repeat(64), files: [{ url: '/a', width: 800, scheme: 'light', change: '新規', to: 'screens/a/vrt/800px-light.png', imageWidth: 800, imageHeight: 600, truncated: false, from: '今の写真/a.png' }] };
  const html = renderPreview(set, () => 'data:x');
  assert.ok(!/<input|<textarea|<select|<form/.test(html));
  assert.ok(html.includes('a'.repeat(64)));
});

test('render-report.mjs は、結果の HTML と基準の確認の HTML を書き、材料がないとき 2 で終わる', async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-report-'));
  try {
    const run = (kind) => spawnSync(process.execPath, [script, '--kind', kind, '--tmp', tmp], { encoding: 'utf8' });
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
