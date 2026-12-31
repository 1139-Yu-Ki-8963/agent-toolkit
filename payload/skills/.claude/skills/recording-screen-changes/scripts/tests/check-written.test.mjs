#!/usr/bin/env node
// 目的: 書いたファイルの確かめが、合う記録で 0、外れた記録で 5、引数なしで 2 になることを確かめる
// 引数: なし
// 読むもの: .tools の Ajv(ないときは飛ばす)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const run = (...a) => spawnSync(process.execPath, [script, '決まり/check-written.sql', ...a.map((x) => `一時:=${x}`)], { encoding: 'utf8' });

test('決まり/check-written.sql の終了コードと、後のフォルダがないときの値', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rsc-cw-'));
  try {
    const record = { 撮った日時: 'a', 幅: [800], 隠す箇所: [], 環境: { platform: 'x', browserVersion: '1', devicePixelRatio: 1, locale: 'ja', timezone: 't' },
      画面: [{ 識別: 'screen-000000000000', 番号: '画面01', パス: '/', 名前: '/', 利用者: null, 状態: '撮れた', 理由: null, 利用者の候補: null, 写真: [{ 幅: 800, ファイル: null, sha256: null, 安定: false }] }] };
    fs.writeFileSync(path.join(tmp, '前の記録.json'), JSON.stringify(record));
    fs.writeFileSync(path.join(tmp, '出力.json'), JSON.stringify({ アプリのリポジトリ: tmp, 証跡のフォルダ: tmp, 後のフォルダ: null, 表示の行: ['a'] }));
    const good = run(tmp);
    assert.equal(good.status, 0, good.stderr);
    assert.equal(JSON.parse(good.stdout).後のフォルダ, `${tmp}/後なし`);
    fs.writeFileSync(path.join(tmp, '前の記録.json'), '{}');
    assert.equal(run(tmp).status, 5);
    assert.equal(run().status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
