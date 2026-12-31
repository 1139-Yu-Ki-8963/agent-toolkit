#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/報告.sql が、見本の JSON から雛形の差し込み位置をすべて埋めた HTML を書き、特殊文字を逃がし、足りない入力で 1 か 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: scripts/tests/build-report-fixture/report.json、assets/report-template.html、samples/textlint.html
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', '書き出す.mjs');
const fixture = path.join(here, 'build-report-fixture', 'report.json');
const sample = path.join(here, '..', '..', 'samples', 'textlint.html');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'build-report-'));
const run = (input, out) => spawnSync(process.execPath, [script, '決まり/まとめ.sql/報告.sql', ...(input ? [`報告=${input}`] : []), ...(out ? [`出力:=${out}`] : [])], { encoding: 'utf8' });
try {
  const out = path.join(tmp, 'sub', 'report.html');
  const ok = run(fixture, out);
  assert.equal(ok.status, 0, `見本の JSON で 0 になる: ${ok.stderr}`);
  const html = fs.readFileSync(out, 'utf8');
  assert.equal(/\{\{[A-Z_]+\}\}/.test(html), false, '差し込み位置が残らない');
  assert.ok(html.includes('<div class="tabs"><label for="tab-findings">指摘 <span>5 か所</span></label><label for="tab-rules">規則 <span>30 のうち 5 に指摘</span></label></div>'), '件数が JSON から計算される');
  assert.ok(html.includes('指摘なし 25'), '指摘なしの規則の数が計算される');
  assert.ok(html.slice(0, html.indexOf('</head>')).includes("<script>/* skill-output-theme.js ここから */") && html.includes('so-theme-toggle'), '切り替えの JS を <head> の中に持つ');
  assert.equal(html, fs.readFileSync(sample, 'utf8'), 'samples/textlint.html が、見本の JSON から作った HTML と 1 字も違わない');

  const data = JSON.parse(fs.readFileSync(fixture, 'utf8'));
  data.files[0].findings[0].before = '<script>alert(1)</script> & ';
  const esc = path.join(tmp, 'esc.json');
  fs.writeFileSync(esc, JSON.stringify(data));
  assert.equal(run(esc, path.join(tmp, 'esc.html')).status, 0, '特殊文字を含む JSON で 0 になる');
  const escHtml = fs.readFileSync(path.join(tmp, 'esc.html'), 'utf8');
  assert.ok(escHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; '), '< > & が逃がされる');
  assert.equal(escHtml.includes('<script>alert(1)'), false, 'script の要素が残らない');

  delete data.files[0].findings[0].reasons;
  const bad = path.join(tmp, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify(data));
  const r1 = run(bad, path.join(tmp, 'bad.html'));
  assert.equal(r1.status, 1, 'reasons がない JSON は 1');
  assert.ok(r1.stderr.includes('reasons'), '直す箇所が標準エラーに出る');
  assert.equal(fs.existsSync(path.join(tmp, 'bad.html')), false, '1 で終わるときは HTML を書かない');

  fs.writeFileSync(path.join(tmp, 'broken.json'), '{');
  assert.equal(run(path.join(tmp, 'broken.json'), path.join(tmp, 'x.html')).status, 2, 'JSON として読めないときは 2');
  assert.equal(run(path.join(tmp, 'none.json'), path.join(tmp, 'x.html')).status, 2, 'ファイルがないときは 2');
  assert.equal(run(fixture).status, 2, '引数が足りないときは 2');
  console.log('build-report.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
