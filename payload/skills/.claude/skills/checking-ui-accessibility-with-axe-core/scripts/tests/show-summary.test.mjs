#!/usr/bin/env node
// 目的: show-summary.mjs が、画面ごとの件数と 2 ファイルのパスと、前の回があるときの増減を出し、終わったあとに一時フォルダを消し、読めないときは一時フォルダを残して終了コード 2 で止まるかを確かめる
// 引数: なし
// 読むもの: ./raw-sample/raw-sample.json、../show-summary.mjs、../build-result.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../build-result.mjs';
import { summarize } from '../show-summary.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'show-summary.mjs');
const raw = JSON.parse(fs.readFileSync(path.join(here, 'raw-sample', 'raw-sample.json'), 'utf8'));
const inputs0 = { 検査したタグ: ['wcag2a'] };
const status = { json: { path: '/out/a.json', status: '新しく書いた' }, html: { path: '/out/a.html', status: '変更なし' } };

test('文面は、全体の件数、画面ごとの件数、開けなかった画面の理由、2 ファイルのパスを持ち、変更なしのパスに印を付ける', () => {
  const text = summarize(build(inputs0, raw), status, null);
  assert.match(text, /違反 6 件、要確認 1 件、開けなかった画面 1 件/);
  assert.match(text, /S1 http:\/\/localhost:3000\/orders: 違反 6 件、要確認 1 件\(実行した規則 64 件\)/);
  assert.match(text, /S2 http:\/\/localhost:3000\/missing: 開けなかった\(HTTP 404\)/);
  assert.match(text, /結果の JSON: \/out\/a\.json\n/);
  assert.match(text, /結果の HTML: \/out\/a\.html\(変更なし\)/);
  assert.ok(!text.includes('前の回との比較'));
});

test('前の回の結果があるときは、指紋で比べた増減を出す', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-summary-'));
  try {
    const prev = build(inputs0, raw);
    prev.runs[0].results.pop();
    const prevPath = path.join(tmp, 'prev.json');
    fs.writeFileSync(prevPath, JSON.stringify(prev));
    const work = path.join(tmp, 'work');
    fs.mkdirSync(work);
    fs.writeFileSync(path.join(work, 'inputs.json'), JSON.stringify({ ...inputs0, 前の回の結果: prevPath }));
    fs.writeFileSync(path.join(work, 'result.json'), JSON.stringify(build(inputs0, raw)));
    fs.writeFileSync(path.join(work, 'write-status.json'), JSON.stringify(status));
    const r = spawnSync(process.execPath, [script, '--tmp', work], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    // 同じ要素を 2 つの規則が指すと指紋が同じになり、比べるときは 1 件に数えるので、変わらないは 5 件になる
    assert.match(r.stdout, /前の回との比較: 新しく出た 1 件、変わらない 5 件、変わった 0 件、なくなった 0 件/);
    assert.ok(!fs.existsSync(work), '終わったあとに一時フォルダを消す');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('write-status.json がないときは、終了コード 2 で止まり、一時フォルダを残す', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-summary-bad-'));
  try {
    fs.writeFileSync(path.join(tmp, 'inputs.json'), JSON.stringify(inputs0));
    const r = spawnSync(process.execPath, [script, '--tmp', tmp], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /理由: /);
    assert.ok(fs.existsSync(tmp));
    assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
