#!/usr/bin/env node
// 目的: write-outputs.mjs が、結果の JSON と HTML を出力先に書き、同じ中身では書かず(終了コード 3)、中身が違う既存のファイルがあるときは確認なしに上書きせず(終了コード 4)、HTML の中の値を逸脱せずに出し、違反と要確認を別の章に出すかを確かめる
// 引数: なし
// 読むもの: ./raw-sample/raw-sample.json、../write-outputs.mjs、../build-result.mjs、../decide-inputs.mjs、../../assets/。これらが読む references/ と assets/ の形のファイルと部品、.tools/ の Ajv 一式を含む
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
import { readAssets, renderHtml } from '../write-outputs.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'write-outputs.mjs');
const raw = JSON.parse(fs.readFileSync(path.join(here, 'raw-sample', 'raw-sample.json'), 'utf8'));

function setup(name) {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), `write-outputs-${name}-`));
  const tmp = path.join(root, 'tmp');
  const out = path.join(root, 'out');
  fs.mkdirSync(tmp);
  const inputs = { ...decide({ url: ['http://localhost:3000/orders'], out }), 一時フォルダ: tmp };
  fs.writeFileSync(path.join(tmp, 'inputs.json'), JSON.stringify(inputs));
  fs.writeFileSync(path.join(tmp, 'result.json'), JSON.stringify(build(inputs, raw), null, 2) + '\n');
  return { root, tmp, out, inputs };
}
const run = (tmp, ...more) => spawnSync(process.execPath, [script, '--tmp', tmp, ...more], { encoding: 'utf8' });

test('HTML は、違反の章と要確認の章を別に持ち、要素の html の記号を逸脱し、切り替えのボタンの script を持つ', () => {
  const result = build({ 検査したタグ: ['wcag2a'] }, raw);
  result.runs[0].results[0].properties.html = '<img src=x onerror="alert(1)">';
  const html = renderHtml(result, readAssets());
  assert.ok(html.includes('<h3>違反(6 件)</h3>'));
  assert.ok(html.includes('<h3>要確認(1 件)</h3>'));
  assert.ok(html.includes('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'));
  assert.ok(!html.includes('<img src=x onerror'));
  assert.ok(html.includes('so-theme-toggle'));
  assert.match(html, /開けなかった/);
});

test('出力先がないときは書き、同じ中身の 2 回目は「変更なし」で書かず、終了コード 3 にする', { skip: AJV_SKIP }, () => {
  const { root, tmp, inputs } = setup('same');
  try {
    assert.equal(run(tmp).status, 0);
    assert.deepEqual(Object.values(JSON.parse(fs.readFileSync(path.join(tmp, 'write-status.json'), 'utf8'))).map((x) => x.status), ['新しく書いた', '新しく書いた']);
    const before = fs.statSync(inputs.結果のJSON).mtimeMs;
    assert.equal(run(tmp).status, 3);
    assert.deepEqual(Object.values(JSON.parse(fs.readFileSync(path.join(tmp, 'write-status.json'), 'utf8'))).map((x) => x.status), ['変更なし', '変更なし']);
    assert.equal(fs.statSync(inputs.結果のJSON).mtimeMs, before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('中身の違う既存のファイルは、--overwrite yes がないと終了コード 4 で何も書かず、付けると上書きする', { skip: AJV_SKIP }, () => {
  const { root, tmp, out, inputs } = setup('diff');
  try {
    fs.mkdirSync(out);
    fs.writeFileSync(inputs.結果のJSON, '{"古い":true}\n');
    const r = run(tmp);
    assert.equal(r.status, 4);
    assert.equal(r.stdout, `${inputs.結果のJSON}\n`);
    assert.equal(fs.readFileSync(inputs.結果のJSON, 'utf8'), '{"古い":true}\n');
    assert.ok(!fs.existsSync(inputs.結果のHTML), '確認の前に HTML を書かない');
    const ok = run(tmp, '--overwrite', 'yes');
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(JSON.parse(fs.readFileSync(inputs.結果のJSON, 'utf8')).version, '2.1.0');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('引数がないときは、終了コード 2 で止まる', () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});

test('result.json がないときは、終了コード 2 で止まる', { skip: AJV_SKIP }, () => {
  const { root, tmp } = setup('none');
  try {
    fs.rmSync(path.join(tmp, 'result.json'));
    const r = run(tmp);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /ユーザーが次にすること: /);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
