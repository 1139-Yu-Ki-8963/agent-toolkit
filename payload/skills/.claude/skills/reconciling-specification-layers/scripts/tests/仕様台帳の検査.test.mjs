#!/usr/bin/env node
// 目的: 仕様台帳の検査.mjs が、正しい入力の check-inputs を終了コード 0 で通し、壊れた spec.db を終了コード 1、引数の誤りと動作の名前の誤りを終了コード 2 で止めることを確かめる
// 引数: なし
// 読むもの: ../仕様台帳の検査.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { addRun, createLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { tmpDir } from './ledger-fixture.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '仕様台帳の検査.mjs');
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('check-inputs の正しい入力と壊れた入力', () => {
  const tmp = tmpDir('ledger-cli-');
  try {
    const [docs, code, tests, spec, bad] = ['docs', 'src', 'tests', 'spec', 'bad'].map((n) => { const d = path.join(tmp, n); fs.mkdirSync(d); return d; });
    const folders = ['--docs', docs, '--code', code, '--tests', tests];
    const db = createLedger(path.join(spec, 'spec.db'));
    addRun(db, '{}');
    db.close();
    const ok = run('check-inputs', spec, ...folders);
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(JSON.parse(ok.stdout).確定した入力.設定の出どころ, '既定の値');
    fs.writeFileSync(path.join(bad, 'spec.db'), 'これは SQLite でない');
    const broken = run('check-inputs', bad, ...folders);
    assert.equal(broken.status, 1, broken.stderr);
    assert.match(broken.stderr, /理由: /);
    assert.equal(run('check-inputs', spec).status, 2);
    assert.equal(run('ない動作').status, 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
