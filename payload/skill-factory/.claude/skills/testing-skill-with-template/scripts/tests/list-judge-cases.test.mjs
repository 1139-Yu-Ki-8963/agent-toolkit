#!/usr/bin/env node
// 目的: list-judge-cases.mjs が、AI が読んで判定するケースと実行の組を 1 組 1 行で並べ、組の一覧を渡したときはその組だけを出すかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'list-judge-cases.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'list-judge-cases-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  const planFile = path.join(tmp, 'テスト計画書.md');
  fs.writeFileSync(planFile, [
    '| 番号 | 確かめ方 | 期待する結果 | 期待の根拠 | 判定 |', '|---|---|---|---|---|',
    '| 10 | スキルを流して確かめる | 見出しを持つ | step 3-3 | AI が読んで判定する |',
    '| 2 | スキルを流して確かめる | 理由が同じ | step 4-1 | AI が読んで判定する |',
    '| 3 | スキルを流して確かめる | 比べる{見出し:中止した step; 一致; なし} | step 4-1 | 値を比べる |', '',
    '| シナリオの番号 | 含むケース | 実行の回数 |', '|---|---|---|',
    '| S1 | 2、3、10 | 2 |', '',
  ].join('\n'));
  const dir = path.join(tmp, 'run');
  fs.mkdirSync(dir);
  for (const n of [1, 2]) fs.writeFileSync(path.join(dir, `S1-${n}-実行の記録.md`), '## 中止した step\nなし\n');

  let r = run(planFile, dir);
  assert.equal(r.status, 0, '正常なら 0');
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines.length, 4, 'AI が読んで判定する 2 ケースと 2 回の実行で 4 行');
  assert.match(lines[0], /^ケースの番号: 2、シナリオの番号: S1、何回目か: 1、/, 'ケースの番号の小さい順に並べる');

  r = run(planFile, dir, '10:S1-2');
  assert.equal(r.stdout.trim().split('\n').length, 1, '組の一覧を渡したときはその組だけ');

  fs.rmSync(path.join(dir, 'S1-1-実行の記録.md'));
  fs.rmSync(path.join(dir, 'S1-2-実行の記録.md'));
  r = run(planFile, dir);
  assert.equal(r.stdout, '', '実行の記録が 0 件なら何も出さない');

  assert.equal(run(planFile).status, 2, '引数が足りないときは 2');
  console.log('list-judge-cases.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
