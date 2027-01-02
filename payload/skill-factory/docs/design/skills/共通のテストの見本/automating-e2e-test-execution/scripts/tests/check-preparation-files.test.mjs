#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/準備のファイル.sql が、node_modules がリンクのときに package-lock.json を見ないかを確かめる(リンクは表で作れないので、この 1 件だけをここに持つ)
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/まとめ.sql/準備のファイル.sql と shared/確かめる.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '確かめる.mjs');
const rules = path.join(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared'), '..', '決まり/まとめ.sql/準備のファイル.sql');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-preparation-files-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const FILES = ['info/準備情報.json', 'cases/結合/テストケースの場所.json', 'cases/結合/テストデータの計画.json', 'cases/結合/突き合わせ.json', 'package.json', '.npmrc', 'package-lock.json', 'e2e.config.ts', 'lib/services/app/app.ts', 'lib/data.ts', 'lib/fixtures.ts', 'lib/auth.setup.e2e.ts', 'lib/users.mjs'];
// テスト準備の一式を持つ e2e のフォルダを作る。skip のファイルは置かない。
const make = (skip = []) => {
  const e2e = path.join(fs.mkdtempSync(path.join(tmp, 'app-')), 'e2e');
  for (const f of FILES.filter((x) => !skip.includes(x))) { fs.mkdirSync(path.dirname(path.join(e2e, f)), { recursive: true }); fs.writeFileSync(path.join(e2e, f), 'x\n'); }
  return e2e;
};
const run = (e2e, stage, md) => spawnSync(process.execPath, [script, rules, `e2e:=${e2e}`, `工程:=${stage}`, `テストケース:=${md}`], { encoding: 'utf8', cwd: tmp });
const MD = 'docs/テストケース-結合.json';

test('node_modules がシンボリックリンクのときは、package-lock.json がなくても 0 で、ないときは 1', () => {
  const e2e = make(['package-lock.json']);
  let r = run(e2e, '結合', MD);
  assert.equal(r.status, 1);
  // 足りないファイルが 1 つのときに、その名前を理由に出すことを確かめるため
  assert.match(r.stdout, /足りないファイル package-lock\.json がある/);
  fs.mkdirSync(path.join(tmp, 'shared-node_modules'), { recursive: true });
  fs.symlinkSync(path.join(tmp, 'shared-node_modules'), path.join(e2e, 'node_modules'));
  r = run(e2e, '結合', MD);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /あったファイル: 12 件\(見たファイル 12 件\)/);
});

