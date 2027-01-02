#!/usr/bin/env node
// 目的: list-target-files.mjs が、突き合わせの対象のファイルだけを文字の順に出して 0 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空のスキルのフォルダを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'list-target-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'test-list-target-files-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  const dir = path.join(tmp, 'trying-fixture');
  const files = [
    'SKILL.md', 'guide.html', 'references/全スキル共通の決まり.md', 'scripts/a.mjs', 'scripts/tests/test-a.mjs',
    'scripts/tests/見本のアプリ/index.js', 'tests/テスト計画書.md', '構成の案.md', '依頼の一覧.md', '.tools/.gitignore',
    'ui/state.json', '要件定義書.md',
  ];
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), 'x\n');
  }
  const r = run(dir);
  assert.equal(r.status, 0, `出せたときは 0: ${r.stderr}`);
  const got = r.stdout.trim().split('\n').map((l) => path.relative(dir, l).split(path.sep).join('/'));
  // 作業のフォルダの成果物(tests/、構成の案.md、依頼の一覧.md)と、. で始まるものと、テストの見本のフォルダは外し、木の図にない ui/ と要件定義書.md は残す。
  assert.deepEqual(got, ['SKILL.md', 'guide.html', 'references/全スキル共通の決まり.md', 'scripts/a.mjs', 'scripts/tests/test-a.mjs', 'ui/state.json', '要件定義書.md'].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), `対象のファイルだけを出す: ${r.stdout}`);
  assert.equal(run().status, 2, '引数がないときは 2');
  assert.equal(run(path.join(tmp, 'ない')).status, 2, 'フォルダがないときは 2');
  console.log('test-list-target-files.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
