#!/usr/bin/env node
// 目的: make-rule-skeletons.mjs が、規則に振り分けた文ごとの塊を節の順に書き、その出典の引用が check-placed-sentences.mjs を通る形であることと、引数がないときに終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-rule-skeletons.mjs、check-placed-sentences.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unplaced } from '../check-placed-sentences.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-rule-skeletons.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'skeletons-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

test('規則ごとの塊を節の順に書き、採らなかった側の行を持つ', () => {
  const doc = {
    texts: [{ file: '/p/docs/ds/parts/button.md' }, { file: '/p/docs/ds/color.md' }],
    candidates: [
      { 番号: 1, file: '/p/docs/ds/parts/button.md', line: 3, text: '- ボタンは 1 つにする。' },
      { 番号: 2, file: '/p/docs/ds/color.md', line: 1, text: '主の色は青とする。' },
      { 番号: 3, file: '/p/docs/ds/color.md', line: 2, text: '主の色は赤とする。' },
    ],
  };
  const rule = (置く節, 規則の文, 引用, 番号) => ({ 置く節, 規則の文, 引用, 番号, 重さ: '直す', 確かめる場所: 'コード', 合格の例: '良い', 違反の例: '悪い' });
  const result = {
    規則: [rule('Components', 'ボタンは 1 つ', 'ボタンは 1 つにする。', [1]), rule('Colors', '主の色は青', '主の色は青とする。', [2, 3])],
    食い違う決まりの組: [{ 勧める側の引用: '主の色は青とする。', 採らなかった側の引用: '主の色は赤とする。', 理由: '章が新しい' }],
  };
  fs.writeFileSync(path.join(D, 'rule-1.json'), JSON.stringify(doc));
  fs.writeFileSync(path.join(D, 'rules-1.json'), JSON.stringify(result));
  const r = spawnSync(process.execPath, [script, D], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { skeletons: 2 });
  const text = fs.readFileSync(path.join(D, '規則の骨組み.md'), 'utf8');
  assert.ok(text.startsWith('### Colors-<規則の番号>: 主の色は青\n- 出典: S<1 件目の文書の出典の番号> color.md 「主の色は青とする。」\n'));
  assert.match(text, /- 採らなかった決まり: S<1 件目の文書の出典の番号> color\.md 「主の色は赤とする。」\(採らなかった理由: 章が新しい\)/);
  assert.match(text, /parts\/button\.md 「ボタンは 1 つにする。」/);
  const filled = text.replace(/S<[^>]+>/g, 'S1');
  const candidates = { sentences: doc.candidates.map((c) => ({ key: `1:${c.番号}`, file: c.file, line: c.line, text: c.text })) };
  assert.deepEqual(unplaced(candidates, { 文: { '1:1': '規則', '1:2': '規則', '1:3': '規則' } }, filled, ''), []);
});

test('引数がないときは終了コード 2 と中止の 2 行', () => {
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});
