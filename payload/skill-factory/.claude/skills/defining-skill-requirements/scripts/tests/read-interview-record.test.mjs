#!/usr/bin/env node
// 目的: read-interview-record.mjs が、聞き取りの記録がないときに「なし」と終了コード 0、章「進んだ段階」が「判定まで」で 10、「事実確認まで」で 11、形が違うときと引数がないときに理由とユーザーが次にすることの 2 行で止まるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の read-interview-record.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-interview-record.mjs');
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const withTmp = (fn) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-interview-record-'));
  try { fn(tmp); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};
const record = (stage) => `# 聞き取りの記録\n\n## 進んだ段階\n\n${stage}\n\n## 依頼の文\n\n議事録を要約して\n`;

test('聞き取りの記録がないときは「なし」と終了コード 0', () => withTmp((tmp) => {
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'なし\n');
}));

test('「判定まで」は 10、「事実確認まで」は 11 で、全文を出す。末尾の / があっても同じ', () => withTmp((tmp) => {
  fs.writeFileSync(path.join(tmp, '聞き取りの記録.md'), record('判定まで'));
  let r = run(`${tmp}/`);
  assert.equal(r.status, 10, r.stderr);
  assert.equal(r.stdout, record('判定まで'));
  fs.writeFileSync(path.join(tmp, '聞き取りの記録.md'), record('事実確認まで'));
  r = run(tmp);
  assert.equal(r.status, 11, r.stderr);
}));

test('章「進んだ段階」がないか値が違うときは終了コード 1 と 2 行の理由', () => withTmp((tmp) => {
  fs.writeFileSync(path.join(tmp, '聞き取りの記録.md'), record('下書きまで'));
  let r = run(tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*聞き取りの記録\.md の形が、聞き取りの記録の形と違う\(章「進んだ段階」の値「下書きまで」が、「判定まで」と「事実確認まで」のどちらでもない\)。\nユーザーが次にすること: 別の出力先のフォルダを決めてから、もう一度実行する。\n$/);
  fs.writeFileSync(path.join(tmp, '聞き取りの記録.md'), '# 聞き取りの記録\n');
  r = run(tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /章「進んだ段階」がないか、値を持たない/);
}));

test('引数がないと終了コード 2', () => {
  const r = run();
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
});
