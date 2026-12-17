#!/usr/bin/env node
// 目的: show-result.mjs が、見出しと 6 行を出し、前の回の決定を今回の件数と別に数えることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の show-result.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const bin = (n) => path.join(here, '..', n);
const run = (n, ...a) => spawnSync(process.execPath, [bin(n), ...a], { encoding: 'utf8' });
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-result-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (rel, text) => { const p = path.join(tmp, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };

test('show-result: 見出しと 6 行を出し、前の回の決定を今回の件数と別に数える', () => {
  const l = w('s/決めた値の一覧.json', JSON.stringify({
    '版': '1',
    '決めた値': [
      { '仮の番号': 1, '決めた値': 'a', '決めた人': 'x', '決めた日': '2026-01-02', '由来': '今回の答え' },
      { '仮の番号': 2, '決めた値': 'b', '決めた人': 'x', '決めた日': '2026-01-02', '由来': '今回の答え' },
      { '仮の番号': 3, '決めた値': 'c', '決めた人': 'x', '決めた日': '2026-01-01', '由来': '前の回の決定' },
    ],
    '今は決めない': [4],
  }));
  const r = run('show-result.mjs', l, '/o/テストケース-単体-2.json', '/o/決めた記録-単体.json', '/o/テスト仕様書-単体-2.html');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trimEnd().split('\n'), [
    '**仮を決めました**',
    '- 決めた仮の件数: 2 件',
    '- 今は決めない仮の件数: 1 件',
    '- 前の回の決定を使った仮の件数: 1 件',
    '- 新しい版のテストケースの JSON: /o/テストケース-単体-2.json',
    '- 決めた記録: /o/決めた記録-単体.json',
    '- テスト仕様書の HTML: /o/テスト仕様書-単体-2.html',
  ]);
  assert.equal(run('show-result.mjs', path.join(tmp, 'ない.json'), 'a', 'b', 'c').status, 1);
  assert.equal(run('show-result.mjs').status, 2);
});
