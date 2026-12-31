#!/usr/bin/env node
// 目的: write-outputs.mjs の --check yes が、書いた 2 ファイルがこの回の結果と同じときだけ合格にし、ファイルがないときと中身が違うときに終了コード 1 で止まるかを確かめる
// 引数: なし
// 読むもの: ./raw-sample/raw-sample.json、../write-outputs.mjs、../build-result.mjs、../decide-inputs.mjs。これらが読む references/ と assets/ の形のファイルと部品、.tools/ の Ajv 一式を含む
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
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const raw = JSON.parse(fs.readFileSync(path.join(here, 'raw-sample', 'raw-sample.json'), 'utf8'));
const run = (name, ...args) => spawnSync(process.execPath, [path.join(here, '..', name), ...args], { encoding: 'utf8' });

test('書いた直後は合格。HTML を変えると、JSON を消すと、それぞれ終了コード 1 で、そのファイルを理由に出す', { skip: AJV_SKIP }, () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-'));
  try {
    const tmp = path.join(root, 'tmp');
    fs.mkdirSync(tmp);
    const inputs = { ...decide({ url: ['http://localhost:3000/orders'], out: path.join(root, 'out') }), 一時フォルダ: tmp };
    fs.writeFileSync(path.join(tmp, 'inputs.json'), JSON.stringify(inputs));
    fs.writeFileSync(path.join(tmp, 'result.json'), JSON.stringify(build(inputs, raw)));
    assert.equal(run('write-outputs.mjs', '--tmp', tmp).status, 0);
    const ok = run('write-outputs.mjs', '--tmp', tmp, '--check', 'yes');
    assert.equal(ok.status, 0, ok.stderr);
    fs.appendFileSync(inputs.結果のHTML, ' ');
    const html = run('write-outputs.mjs', '--tmp', tmp, '--check', 'yes');
    assert.equal(html.status, 1);
    assert.ok(html.stderr.includes('理由: 書いた HTML の中身: '));
    fs.rmSync(inputs.結果のJSON);
    const json = run('write-outputs.mjs', '--tmp', tmp, '--check', 'yes');
    assert.equal(json.status, 1);
    assert.ok(json.stderr.includes(`${inputs.結果のJSON} がない`));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('--tmp がないときは、終了コード 2 で止まる', () => {
  assert.equal(run('write-outputs.mjs', '--check', 'yes').status, 2);
});
