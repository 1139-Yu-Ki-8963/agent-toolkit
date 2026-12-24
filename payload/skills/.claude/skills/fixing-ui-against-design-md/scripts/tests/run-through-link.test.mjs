#!/usr/bin/env node
// 目的: このスキルのスクリプトを、スキルのフォルダへのリンク(シンボリックリンク)越しに直接実行しても、本体が動き、引数の誤りを 2 行の表示と終了コード 2 で返すことと、import しただけでは本体が動かないことを、スクリプトごとに確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のフォルダの、直接実行して使う 15 本のスクリプト(下の一覧 SCRIPTS)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-through-link-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const link = path.join(base, 'スキル');
fs.symlinkSync(skill, link);

// 値が true のスクリプトは、ほかのスクリプトが import するので、直接実行したときだけ本体を動かす
const SCRIPTS = {
  'append-skip-list.mjs': false,
  'apply-fixes.js': false,
  'check-fix-plan.mjs': false,
  'check-fix-review.mjs': true,
  'check-photo-judgement.mjs': true,
  'collect-access-sources.mjs': true,
  'find-project-folder.mjs': false,
  'make-fix-draft.mjs': true,
  'make-fix-review.mjs': true,
  'next.mjs': true,
  'read-findings.mjs': false,
  'run-checks.mjs': false,
  'settle-photo-check.mjs': true,
  'show-fix-report.mjs': false,
  'write-fixes.mjs': false,
};

for (const [name, imported] of Object.entries(SCRIPTS)) {
  test(`${name}: リンク越しに引数なしで実行すると、終了コード 2 と 2 行で終わる`, () => {
    // フォルダのリンクと、スクリプトのファイルのリンクの両方で確かめる
    const file = path.join(base, name);
    fs.symlinkSync(path.join(skill, 'scripts', name), file);
    for (const script of [path.join(link, 'scripts', name), file]) {
      const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
      assert.equal(r.status, 2, `${script}: ${r.stderr}`);
      // 止まるときの 2 行が、理由、次にすることの順に続くことを見る
      assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
    }
  });
  if (imported) {
    test(`${name}: import しただけでは、本体が動かない`, () => {
      const code = `await import(${JSON.stringify(pathToFileURL(path.join(skill, 'scripts', name)).href)})`;
      // 引数の 1 つ目が、ないファイルのパスのときも、止まらない
      for (const more of [[], [path.join(base, 'ない.mjs')]]) {
        const r = spawnSync(process.execPath, ['--input-type=module', '-e', code, ...more], { encoding: 'utf8' });
        assert.equal(r.status, 0, r.stderr);
        assert.equal(r.stdout + r.stderr, '');
      }
    });
  }
}
