#!/usr/bin/env node
// 目的: 決まり/show-summary.sql が、画面ごとの件数と 2 ファイルのパスと、前の回があるときの増減を出し、一時フォルダを残し、読めないときは終了コード 2 で止まるかを確かめる
// 引数: なし
// 読むもの: ./raw-sample/raw-sample.json、../決まり/show-summary.sql、../build-result.mjs、../decide-inputs.mjs。これらが読む references/ と assets/ の形のファイルと部品、.tools/ の Ajv 一式を含む
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../build-result.mjs';
import { decide } from '../decide-inputs.mjs';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = [path.join(here, '..', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/show-summary.sql'];
const rules = path.join(here, '..', '決まり/show-summary.sql');
// 一時フォルダの JSON と同じ名前で書いて、決まりに読ませる
const summarize = (結果, 書いた, 前, 生) => {
  const 一時 = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'summary-'));
  try {
    for (const [name, v] of Object.entries({ inputs: { 前の回の結果: 前 ? 'あり' : null }, result: 結果, 'write-status': 書いた, previous: 前, raw: 生 })) if (v) fs.writeFileSync(path.join(一時, `${name}.json`), JSON.stringify(v));
    return judgeSync({ rules: rules, inputs: { 一時: { 値: 一時 } } }).出す物.表示[0];
  } finally { fs.rmSync(一時, { recursive: true, force: true }); }
};
const compareResults = (prev, cur) => {
  const run = cur.runs[0];
  const full = { runs: [{ ...run, properties: { 件数: { 違反: 0, 要確認: 0, 開けなかった画面: 0 }, 画面: [] } }] };
  const m = summarize(full, { json: { path: 'a' }, html: { path: 'b' } }, prev).match(/新しく出た (\d+) 件、変わらない (\d+) 件、変わった (\d+) 件、なくなった (\d+) 件/);
  return { 新しく出た: Number(m[1]), 変わらない: Number(m[2]), 変わった: Number(m[3]), なくなった: Number(m[4]) };
};
const raw = JSON.parse(fs.readFileSync(path.join(here, 'raw-sample', 'raw-sample.json'), 'utf8'));
const inputs0 = { ...decide({ url: ['http://localhost:3000/orders'], out: 'out' }), 一時フォルダ: 'tmp' };
const status = { json: { path: '/out/a.json', status: '新しく書いた' }, html: { path: '/out/a.html', status: '変更なし' } };

test('文面は、全体の件数、画面ごとの件数、開けなかった画面の理由、2 ファイルのパスを持ち、変更なしのパスに印を付ける', () => {
  const text = summarize(build(inputs0, raw), status, null);
  assert.match(text, /違反 6 件、要確認 1 件、開けなかった画面 1 件/);
  assert.ok(text.includes('S1 http://localhost:3000/orders: 違反 6 件、要確認 1 件(実行した規則 64 件)'));
  assert.ok(text.includes('S2 http://localhost:3000/missing: 開けなかった(HTTP 404)'));
  assert.ok(text.includes('結果の JSON: /out/a.json\n'));
  assert.ok(text.includes('結果の HTML: /out/a.html(変更なし)'));
  assert.ok(!text.includes('前の回との比較'));
});

test('前の回の結果があるときは、一時フォルダの写しと指紋で比べた増減を出し、一時フォルダを残す', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-summary-'));
  try {
    const prev = build(inputs0, raw);
    prev.runs[0].results.pop();
    const work = path.join(tmp, 'work');
    fs.mkdirSync(work);
    fs.writeFileSync(path.join(work, 'inputs.json'), JSON.stringify({ ...inputs0, 前の回の結果: '/out/a.json' }));
    fs.writeFileSync(path.join(work, 'previous.json'), JSON.stringify(prev));
    fs.writeFileSync(path.join(work, 'raw.json'), JSON.stringify(raw));
    fs.writeFileSync(path.join(work, 'result.json'), JSON.stringify(build(inputs0, raw)));
    fs.writeFileSync(path.join(work, 'write-status.json'), JSON.stringify(status));
    const r = spawnSync(process.execPath, [...cli, `一時:=${work}`], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /前の回との比較: 新しく出た 1 件、変わらない 6 件、変わった 0 件、なくなった 0 件/);
    assert.ok(fs.existsSync(path.join(work, 'result.json')), '中間成果物を消すのは、手順の step にする');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('同じ要素を 2 つの規則が指す件も 1 件ずつ数え、同じ要素の規則が変わった件は「変わった」にする', () => {
  const one = (ruleId, text = 'あ') => ({ ruleId, level: 'error', message: { text }, partialFingerprints: { 'fileQuote/v1': 'x' } });
  const run = (...results) => ({ runs: [{ results }] });
  const n = (a, b, c, d) => ({ 新しく出た: a, 変わらない: b, 変わった: c, なくなった: d });
  assert.deepEqual(compareResults(run(one('a'), one('b')), run(one('b'), one('a'))), n(0, 2, 0, 0));
  assert.deepEqual(compareResults(run(one('a')), run(one('a'), one('b'))), n(1, 1, 0, 0));
  assert.deepEqual(compareResults(run(one('a'), one('b')), run(one('b'))), n(0, 1, 0, 1));
  assert.deepEqual(compareResults(run(one('a')), run(one('c'))), n(0, 0, 1, 0));
  assert.deepEqual(compareResults(run(one('a')), run(one('a', 'い'))), n(0, 0, 1, 0));
});

test('write-status.json がないときは、終了コード 2 で止まる', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-summary-bad-'));
  try {
    fs.writeFileSync(path.join(tmp, 'inputs.json'), JSON.stringify(inputs0));
    fs.writeFileSync(path.join(tmp, 'raw.json'), JSON.stringify(raw));
    fs.writeFileSync(path.join(tmp, 'result.json'), JSON.stringify(build(inputs0, raw)));
    const r = spawnSync(process.execPath, [...cli, `一時:=${tmp}`], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('write-status.json を JSON として読めない'), r.stderr);
    assert.equal(spawnSync(process.execPath, cli, { encoding: 'utf8' }).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
