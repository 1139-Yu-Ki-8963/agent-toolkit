#!/usr/bin/env node
// 目的: copy-common-files.mjs が、出力先のフォルダに書かずに、3 本をこのスキルと同じ中身で書く中身のフォルダに写し、出力先のフォルダの今の中身と違うファイルだけの書く先と書く中身のフォルダの中のパスの組(絶対パス)と、中身が同じファイルの一覧を出して終了コード 0 で終わるかと、写せないときに 1、引数が足りないときに 2 で終わるかを確かめる
// 引数: なし
// 読むもの: このスキルの references/全スキル共通の決まり.md、scripts/check-final-outputs.mjs、scripts/tests/check-final-outputs.test.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'copy-common-files.mjs');
const skillDir = path.join(here, '..', '..');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'copy-common-files-')));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const files = ['references/全スキル共通の決まり.md', 'scripts/check-final-outputs.mjs', 'scripts/tests/check-final-outputs.test.mjs'];
try {
  const draft = path.join(tmp, '書く中身');
  const out = path.join(tmp, 'skills', 'a');
  const own = path.join(out, 'scripts', 'own.mjs');
  fs.mkdirSync(path.dirname(own), { recursive: true });
  fs.writeFileSync(own, '#!/usr/bin/env node\n', { mode: 0o644 });
  const r = run(draft, out);
  assert.equal(r.status, 0, `写せるときは 0(${r.stderr})`);
  for (const rel of files) {
    assert.equal(fs.readFileSync(path.join(draft, rel), 'utf8'), fs.readFileSync(path.join(skillDir, rel), 'utf8'), `${rel} がこのスキルと同じ中身`);
  }
  let j = JSON.parse(r.stdout);
  assert.deepEqual(j.写したファイルの一覧, files);
  assert.deepEqual(j.書くファイルの一覧, files.map((rel) => ({ 書く先: `${out}/${rel}`, 一時フォルダの中のパス: `${draft}/${rel}` })));
  assert.deepEqual(j.中身が同じファイルの一覧, []);
  assert.deepEqual(fs.readdirSync(out, { recursive: true }).sort(), ['scripts', 'scripts/own.mjs'], '出力先のフォルダに書かない');
  assert.equal(fs.statSync(own).mode & 0o777, 0o644, '出力先のフォルダのファイルの権限を変えない');

  // 出力先のフォルダに同じ中身があるファイルは書くファイルの一覧に入れず、違う中身のファイルだけを入れる
  const same = path.join(out, files[0]);
  fs.mkdirSync(path.dirname(same), { recursive: true });
  fs.copyFileSync(path.join(skillDir, files[0]), same);
  fs.writeFileSync(path.join(out, files[1]), '古い中身\n');
  const r2 = run(draft, out);
  assert.equal(r2.status, 0, r2.stderr);
  j = JSON.parse(r2.stdout);
  assert.deepEqual(j.書くファイルの一覧, files.slice(1).map((rel) => ({ 書く先: `${out}/${rel}`, 一時フォルダの中のパス: `${draft}/${rel}` })));
  assert.deepEqual(j.中身が同じファイルの一覧, [`${out}/${files[0]}`]);
  assert.equal(fs.readFileSync(path.join(out, files[1]), 'utf8'), '古い中身\n', '違う中身のファイルも書かない');
  const blocked = path.join(tmp, 'ファイル');
  fs.writeFileSync(blocked, 'x\n');
  const r1 = run(blocked, out);
  assert.equal(r1.status, 1, '写せないときは 1');
  assert.match(r1.stderr, /^理由: 全スキル共通のファイルを .* に写せない/);
  assert.equal(run(draft).status, 2, '引数が足りないときは 2');
  console.log('copy-common-files.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
