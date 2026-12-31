#!/usr/bin/env node
// 目的: build-design-md.mjs の readTemp と writeTemp(共通の 決まり/まとめ.sql/受け渡し.sql)が、形に合う JSON を読み書きし、読めない、形に合わないの 2 つで、違う「ユーザーが次にすること」を持つ Stop を投げることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-design-md.mjs、共通の 決まり/まとめ.sql/受け渡し.sql、references/checked-spec.schema.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTemp, Stop, writeTemp } from '../build-design-md.mjs';

const RETRY = 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。';

const PART = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'build-design-md.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'temp-json-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const NAME = 'checked-spec';
const file = path.join(D, `${NAME}.json`);
const good = { version: '0.5.0', sha256: 'a'.repeat(64) };

test('形に合う JSON は、書いた中身のまま読める', () => {
  writeTemp(NAME, file, good);
  assert.deepEqual(readTemp(NAME, file), good);
});

test('形に合わない JSON は、書いた直後にも、外れの場所を持つ Stop になる', () => {
  assert.throws(() => writeTemp(NAME, file, { ...good, sha256: 'x' }), (e) => e instanceof Stop && e.code === 2 && /形のファイル checked-spec\.schema\.json に合わない\(\/sha256/.test(e.reason) && e.next === RETRY);
});

test('ないファイルと JSON でないファイルは、読めない Stop になる', () => {
  assert.throws(() => readTemp(NAME, path.join(D, 'ない.json')), (e) => /ない\.json を読めない\(ENOENT/.test(e.reason) && e.next === RETRY);
  const bad = path.join(D, 'bad.json');
  fs.writeFileSync(bad, '{');
  assert.throws(() => readTemp(NAME, bad), (e) => /bad\.json を読めない\(Expected property name/.test(e.reason) && e.next === RETRY);
});

