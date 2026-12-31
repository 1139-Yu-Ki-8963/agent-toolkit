#!/usr/bin/env node
// 目的: 見本でhookを動かす.mjs の default の関数を、正しい入力と、足りない入力で実際に動かして確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../見本でhookを動かす.mjs、../make-sample.mjs の見本の DESIGN.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import run from '../見本でhookを動かす.mjs';
import { extract, SAMPLE_DESIGN } from '../make-sample.mjs';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'hook-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('入力が足りないときは、何も出さない', () => {
  assert.deepEqual(run({ プロジェクト: tmp }, null, {}), {});
});

test('runner.json がないときは、誤りを投げる', () => {
  assert.throws(() => run({ プロジェクト: tmp, 出力: 'v.json' }, null, { runner: 'r', 値: 'v' }), /runner\.json がない/);
});

test('正しい入力では、見本ごとの終了コードを返し、見本を消す', () => {
  const project = path.join(tmp, 'p');
  const dir = path.join(project, '.design-md-lint');
  fs.mkdirSync(dir, { recursive: true });
  const runner = path.join(dir, 'runner.json');
  const values = path.join(project, 'v.json');
  fs.writeFileSync(runner, JSON.stringify({ ツール: [{ 識別: 'stylelint', 番号: 'T001', 拡張子: ['css'], 規則: ['x'] }] }));
  fs.writeFileSync(values, JSON.stringify(extract(SAMPLE_DESIGN)));
  // 偽の検査: 違反の見本だけを終了コード 2 にする
  fs.writeFileSync(path.join(dir, 'check-file.mjs'), "import fs from 'node:fs';\nprocess.exit(JSON.parse(fs.readFileSync(0, 'utf8')).tool_input.file_path.endsWith('bad.css') ? 2 : 0);\n");
  const got = run({ プロジェクト: project, 出力: values }, null, { runner, 値: values });
  assert.deepEqual(got['見本の結果'].map((x) => [x.名, x.終了]), [['bad.css', 2], ['clean.css', 0]]);
  assert.ok(!fs.existsSync(path.join(dir, 'samples')));
});
