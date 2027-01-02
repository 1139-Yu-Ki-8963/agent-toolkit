#!/usr/bin/env node
// 目的: copy-skill.mjs が、対象のスキルのフォルダを、まだない写しのフォルダに写し、写しのフォルダが既にあるときは中止の 2 行で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の copy-skill.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'copy-skill.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'copy-skill-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('まだない写しのフォルダに写し、既にあるときは中止する', () => {
  const skill = path.join(tmp, 'skill');
  fs.mkdirSync(path.join(skill, 'references'), { recursive: true });
  fs.writeFileSync(path.join(skill, 'references', '決まり.md'), '数える。\n');
  fs.symlinkSync(skill, path.join(tmp, 'link'));
  const dest = path.join(tmp, 'w', '直す前の写し');
  fs.mkdirSync(path.dirname(dest));
  const r = spawnSync(process.execPath, [script, path.join(tmp, 'link'), dest], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(dest, 'references', '決まり.md'), 'utf8'), '数える。\n');
  const again = spawnSync(process.execPath, [script, skill, dest], { encoding: 'utf8' });
  assert.equal(again.status, 1);
  assert.match(again.stderr, /^理由: .* の写しを一時フォルダに作れない。\nユーザーが次にすること: 一時フォルダの権限と空きを確かめてから、もう一度実行する。\n$/);
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
