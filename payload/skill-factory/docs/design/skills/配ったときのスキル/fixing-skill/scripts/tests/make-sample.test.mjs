#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに、直したスキルのファイルの見本(SKILL.md と references/ログの要約の決まり.md)を、2 回流しても同じ中身で書くかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('直したスキルのファイルの見本を、同じ中身で書く', () => {
  const read = (d) => ['SKILL.md', 'references/ログの要約の決まり.md'].map((f) => fs.readFileSync(path.join(d, 'skills', 'summarizing-logs', f), 'utf8'));
  const a = path.join(tmp, 'a');
  const b = path.join(tmp, 'b');
  assert.equal(spawnSync(process.execPath, [script, a], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, [script, b], { encoding: 'utf8' }).status, 0);
  const [skill, ref] = read(a);
  assert.match(skill, /^- 扱わない依頼: ログファイルを書き換える依頼、2 本以上のログファイルをまとめて要約する依頼$/m);
  assert.match(ref, /^実行者は、ERROR を含む行と WARN を含む行を数える。$/m);
  assert.deepEqual(read(a), read(b));
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
