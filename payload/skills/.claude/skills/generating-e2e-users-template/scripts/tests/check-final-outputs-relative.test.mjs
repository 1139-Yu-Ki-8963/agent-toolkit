#!/usr/bin/env node
// 目的: SKILL.md の全体の決まりが決める step 7-1 のコマンドを、依頼の出力先のフォルダが相対パス(使い方の例の projects/sample-shop/e2e/ の形)のときに、依頼を受けたフォルダで流すと、終了コード 0 になることを確かめる(作業フォルダにアプリのリポジトリのパスを渡すと、相対パスが二重につながって中止したため)
// 引数: なし
// 読むもの: スキルのフォルダの SKILL.md と scripts/check-final-outputs.mjs と scripts/make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skillDir = path.join(here, '..', '..');
const text = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
const step = text.slice(text.indexOf('## 全体像'), text.indexOf('### 開始時の入力'));
// 全体の決まりの、step 7-1 のコマンドの行(バッククォートで囲んだ node の行)を取る
const cmd = /`(node "<SKILL\.md があるフォルダ>\/scripts\/check-final-outputs\.mjs"[^`]*)`/.exec(step);
assert.ok(cmd, '全体の決まりが、step 7-1 の check-final-outputs.mjs のコマンドを持つ');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-final-outputs-relative-test-'));
try {
  const repo = path.join(tmp, 'projects', 'sample-shop');
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true });
  assert.equal(spawnSync(process.execPath, [path.join(skillDir, 'scripts', 'make-sample.mjs'), repo]).status, 0, '見本の出力を書く');
  // 山かっこを、依頼の相対パスの値で埋め、引数の並びに分ける(値は二重引用符で囲まれている)
  const filled = cmd[1]
    .replaceAll('<SKILL.md があるフォルダ>', skillDir)
    .replaceAll('<出力先のフォルダ>', 'projects/sample-shop/e2e/')
    .replaceAll('<ツールのフォルダのパス>', path.join(repo, 'tools'))
    .replaceAll('<アプリのリポジトリのパス>', 'projects/sample-shop');
  assert.ok(!/<[^<>]+>/.test(filled), `コマンドの山かっこを、すべて埋められる(${filled})`);
  const args = [...filled.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  const r = spawnSync(process.execPath, args, { cwd: tmp, encoding: 'utf8' });
  assert.equal(r.status, 0, `相対パスの依頼で、依頼を受けたフォルダから流すと終了コード 0(${r.stderr})`);
  console.log('check-final-outputs-relative.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
