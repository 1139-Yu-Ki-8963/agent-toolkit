#!/usr/bin/env node
// 目的: temp-json.mjs が、形に合う JSON を読み書きし、読めない、形に合わない、Ajv を読めないの 3 つで、違う「ユーザーが次にすること」を持つ TempError を投げることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の temp-json.mjs、references/checked-spec.schema.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { readTemp, RETRY, TempError, writeTemp } from '../temp-json.mjs';

const PART = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'temp-json.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'temp-json-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const NAME = 'checked-spec';
const file = path.join(D, `${NAME}.json`);
const good = { version: '0.5.0', sha256: 'a'.repeat(64) };

test('形に合う JSON は、書いた中身のまま読める', { skip: AJV_SKIP }, () => {
  writeTemp(NAME, file, good);
  assert.deepEqual(readTemp(NAME, file), good);
});

test('形に合わない JSON は、書いた直後にも、外れの行を持つ TempError になる', { skip: AJV_SKIP }, () => {
  assert.throws(() => writeTemp(NAME, file, { ...good, sha256: 'x' }), (e) => e instanceof TempError && e.kind === 'shape' && e.lines.length > 0 && e.next === RETRY);
});

test('ないファイルと JSON でないファイルは、読めない TempError になる', () => {
  assert.throws(() => readTemp(NAME, path.join(D, 'ない.json')), (e) => e.kind === 'read' && /ない\.json を読めない/.test(e.reason));
  const bad = path.join(D, 'bad.json');
  fs.writeFileSync(bad, '{');
  assert.throws(() => readTemp(NAME, bad), (e) => e.kind === 'read');
});

test('Ajv を読めないときは、確かめを飛ばさずに、前提ツールの案内で止まる', () => {
  fs.writeFileSync(file, JSON.stringify(good));
  const code = `import { readTemp } from ${JSON.stringify(`file://${PART}`)}; try { readTemp(${JSON.stringify(NAME)}, ${JSON.stringify(file)}); } catch (e) { console.log(e.kind + ' ' + e.next); }`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(D, 'ない') } });
  assert.match(r.stdout, /^tool スキルの前提ツールのインストール/);
});
