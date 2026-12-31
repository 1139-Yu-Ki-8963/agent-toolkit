#!/usr/bin/env node
// 目的: 一時のテストを置いて流し、終わったら消すことと、結果の読み方を、ブラウザなしの代わりの実行の仕組みで確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { capture } from '../画面の記録.mjs';

test('一時のテストを消し、結果のない撮影は missing にする', async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rsc-cap-'));
  try {
    const e2e = path.join(tmp, 'e2e');
    fs.mkdirSync(path.join(e2e, 'lib'), { recursive: true });
    // 代わりの実行の仕組みは、1 件目の結果だけを書いて、失敗で終わる。
    fs.writeFileSync(path.join(e2e, 'lib', 'run-e2e.mjs'), "import fs from 'node:fs';\nconst job = JSON.parse(fs.readFileSync(process.env.RSC_JOB, 'utf8'));\nfs.writeFileSync(`${job.outDir}/a.json`, JSON.stringify({ id: 'a', ok: true, closed: '応答が 404' }));\nprocess.exit(1);\n");
    const out = await capture(e2e, tmp, [{ id: 'a' }, { id: 'b' }]);
    assert.equal(out.get('a').closed, '応答が 404');
    assert.equal(out.get('b').missing, true);
    assert.ok(!fs.existsSync(path.join(e2e, 'cases')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
