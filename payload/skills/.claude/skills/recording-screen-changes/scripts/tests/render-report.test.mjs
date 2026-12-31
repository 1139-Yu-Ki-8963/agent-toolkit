#!/usr/bin/env node
// 目的: レポートの HTML が、文を安全に埋め、写真を中に持ち、疑いを出すことを確かめる
// 引数: なし
// 読むもの: assets/report.css と assets/report.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../../../共通/scripts/shared/HTMLを作る.mjs';
const renderReport = (result, base) => build(fileURLToPath(new URL('../../assets/レポート.json', import.meta.url)), result, { base });

test('1 つのファイルに写真を入れ、文をタグとして解かない', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rsc-rep-'));
  try {
    fs.writeFileSync(path.join(tmp, 'a.png'), 'png');
    const html = renderReport({ 前の日時: 'A', 後の日時: 'B', 反映されていない疑い: true, 画面: [{ 結果: '変わらない', 修正: ['</script><b>'], 幅ごと: [{ 前の写真: 'a.png', 後の写真: null, 違う所: null }] }] }, tmp);
    assert.ok(!html.includes('</script><b>'));
    assert.match(html, /data:image\/png;base64,cG5n/);
    assert.match(html, /反映されていない疑い/);
    assert.match(html, /変わらない画面 1/);
    assert.doesNotMatch(html, /src="https?:/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('撮った画面にない修正の欄に、番号とファイルと画面のパスを出す', () => {
  const base = { 前の日時: 'A', 後の日時: 'B', 反映されていない疑い: false, 画面: [] };
  const html = renderReport({ ...base, 撮った画面にない修正: [{ パス: '/other', 修正: ['文だけの<b>修正'] }, { パス: null, 修正: [{ 番号: 7, 文: '共通のボタンの色を直した', ファイル: ['src/button.css'] }] }] }, '.');
  const part = /<details class="unplaced"[\s\S]*?<\/details>/.exec(html)[0];
  assert.match(part, /撮った画面にない修正 2 件/);
  assert.match(part, /\/other\(撮っていない画面\)/);
  assert.match(part, /文だけの&lt;b&gt;修正/);
  assert.match(part, /番号 7<\/b> 共通のボタンの色を直した<small>src\/button\.css/);
  assert.doesNotMatch(renderReport(base, '.'), /class="unplaced"/);
});
