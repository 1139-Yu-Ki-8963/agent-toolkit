#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダにテスト仕様書の HTML(単体と結合)とチャットの報告だけを書き、HTML のすべてのリンクの先のファイルがあり、2 回流しても同じ中身になり、見本の JSON を書き換えず、引数がないときに終了コード 2 を返すかを確かめる。
// 引数: なし
// 読むもの: ../make-sample.mjs、scripts/tests/見本の JSON/テストケース-結果-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-sample.mjs');
const source = path.join(here, '見本の JSON', 'テストケース-結果-単体.json');
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const html = (dir) => fs.readFileSync(path.join(dir, 'テスト仕様書.html'), 'utf8');
try {
  const before = sha(source);
  const dir = path.join(tmp, '見本');
  const first = run(dir);
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['チャットの報告.txt', 'テスト仕様書-結合.html', 'テスト仕様書.html'], '見本のフォルダに HTML とチャットの報告だけがある');
  const report = fs.readFileSync(path.join(dir, 'チャットの報告.txt'), 'utf8');
  assert.ok(report.startsWith('テストケースを作りました\n- テストケースの JSON: docs/テストケース-単体.json\n') && !report.includes(tmp), '架空の置き場のパスを持つ');
  const join = fs.readFileSync(path.join(dir, 'テスト仕様書-結合.html'), 'utf8');
  assert.ok(join.includes('class="biz-group"') && join.includes('元にしたシナリオ: '), '結合の見本は、業務ごとの塊と、元にしたシナリオの文を持つ');
  for (const name of ['テスト仕様書.html', 'テスト仕様書-結合.html']) {
    const text = fs.readFileSync(path.join(dir, name), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
    const files = [...text.matchAll(/(?:href|src)="([^"#][^"]*)"/g)].map((m) => m[1]).filter((u) => !/^(?:https?|data|mailto):/.test(u));
    assert.deepEqual(files.filter((u) => !fs.existsSync(path.join(dir, decodeURIComponent(u.split('#')[0])))), [], `${name} のすべてのリンクの先のファイルがある`);
  }
  const one = html(dir);
  assert.ok(one.includes('data-stat="消化率"') && one.includes('TC-003'), '結果入りの見本から作った HTML である');
  assert.equal(run(dir).status, 0);
  assert.equal(html(dir), one, '同じフォルダで 2 回流しても、中身が 1 字も違わない');
  const other = path.join(tmp, '別の見本');
  assert.equal(run(other).status, 0, '別のフォルダでも書ける');
  assert.equal(html(other), one, '別のフォルダに書いても、中身が 1 字も違わない');
  assert.equal(sha(source), before, '見本の JSON を書き換えない');
  const none = run();
  assert.equal(none.status, 2, '引数がないときは 2');
  assert.ok(none.stderr.length > 0, '引数がないときは標準エラーに理由を出す');
  console.log('make-sample.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
