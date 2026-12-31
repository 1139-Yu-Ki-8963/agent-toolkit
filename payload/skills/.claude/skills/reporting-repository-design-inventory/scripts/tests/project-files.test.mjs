#!/usr/bin/env node
// 目的: project-files.mjs が、画面のファイル、文書、css を分け、外すフォルダと秘密の情報のファイルを入れず、読み込みの先を探すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の project-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { classify, findCss } from '../project-files.mjs';
import { writeFixture } from '../make-sample.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('画面のファイルと文書を分け、DESIGN.md と docs の画面のファイルと node_modules は入れない', { skip: AJV_SKIP }, () => {
  const p = writeFixture(path.join(tmp, 'p'));
  fs.writeFileSync(path.join(p, '.env'), 'x');
  for (const d of ['design-md-results', 'ui-check-results', 'design-system-results']) {
    fs.mkdirSync(path.join(p, d));
    fs.writeFileSync(path.join(p, d, 'a.html'), '<b></b>');
  }
  const r = classify(p);
  assert.ok(!r.画面.some((f) => f.includes('-results/')));
  r.外したフォルダ = r.外したフォルダ.filter((d) => !d.endsWith('-results'));
  assert.deepEqual(r.画面, ['app/css/main.css', 'src/App.jsx', 'src/List.vue', 'src/order.html']);
  assert.deepEqual(r.文書, ['README.md', 'docs/design-rule.md']);
  assert.deepEqual(r.外したフォルダ, ['node_modules']);
  assert.deepEqual(r.画面だけ外したフォルダ, ['docs']);
  assert.equal(findCss(p, 'src/order.html', '/css/main.css?v=1'), path.join(p, 'app/css/main.css'));
  assert.equal(findCss(p, 'src/order.html', 'https://cdn.example.com/ext.css'), null);
});

test('設定の JSON の拡張子、フォルダ、ファイルの名前の形で、一覧になかった書き方も、今まであった書き方と同じに分ける', { skip: AJV_SKIP }, () => {
  const p = path.join(tmp, 'notation');
  const files = {
    'tailwind.config.js': '', 'uno.config.ts': '', 'theme.config.mjs': '',
    '.next/a.html': '<b></b>', '.svelte-kit/b.html': '<b></b>', '.output/c.html': '<b></b>',
    'tests/d.html': '<b></b>', 'cypress/e.html': '<b></b>',
    'src/A.story.tsx': '', 'src/A.stories.tsx': '', 'src/page.njk': '<b></b>', 'src/page.html': '<b></b>',
  };
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.join(p, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(p, rel), text);
  }
  const r = classify(p);
  assert.deepEqual(r.設定, ['tailwind.config.js', 'theme.config.mjs', 'uno.config.ts']);
  assert.deepEqual(r.外したフォルダ, ['.next', '.output', '.svelte-kit']);
  assert.deepEqual(r.画面だけ外したフォルダ, ['cypress', 'tests']);
  assert.deepEqual(r.画面, ['src/page.html', 'src/page.njk']);
});
