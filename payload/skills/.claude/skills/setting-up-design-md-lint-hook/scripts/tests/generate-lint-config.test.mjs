#!/usr/bin/env node
// 目的: generate-lint-config.mjs が、値から lint の設定と検査のスクリプトを書き、同じ中身のファイルを書き直さないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/generate-lint-config.mjs
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildConfigs } from '../generate-lint-config.mjs';
import { extract } from '../extract-design-tokens.mjs';
import { SAMPLE_DESIGN } from '../make-sample.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'generate-lint-config.mjs');
const tokens = extract(SAMPLE_DESIGN);
const plan = (names) => ({ ツール: names.map((n) => ({ 名前: n, 種類: n === 'eslint' ? ['jsx-tsx'] : n === 'htmlhint' ? ['html'] : ['css', 'html'], 規則: [] })), tailwind: { 版: '4', entryのCSS: 'src/app.css' } });
const mapping = (to) => ({ 規則: [{ 規則の番号: 'Colors-01', 答え: 'はい', 写し先: to }] });

test('stylelint の設定は、トークンの値と var(--) だけを許す', () => {
  const f = buildConfigs(tokens, plan(['stylelint']), null);
  const cfg = JSON.parse(f['stylelint.config.mjs'].replace(/^export default /, '').replace(/;\n$/, ''));
  const colorRe = Object.entries(cfg.rules['declaration-property-value-allowed-list']).find(([k]) => k.includes('background-color'))[1][0];
  const re = new RegExp(colorRe.slice(1, colorRe.lastIndexOf('/')), 'i');
  assert.ok(re.test('#1a1a1c') && re.test('var(--x)') && !re.test('#999999'));
  assert.ok(f['runner.json'] && f['check-file.mjs']);
  assert.equal(f['htmlhint.json'], undefined);
});

test('htmlhint は、style 属性の規則への写しがあるときだけ設定する', () => {
  assert.equal(buildConfigs(tokens, plan(['stylelint', 'htmlhint']), null)['htmlhint.json'], undefined);
  const f = buildConfigs(tokens, plan(['stylelint', 'htmlhint']), mapping('inline-style'));
  assert.match(f['htmlhint.json'], /inline-style-disabled/);
  assert.ok(JSON.parse(f['runner.json']).ツール.htmlhint);
});

test('eslint の設定は、entry の CSS と任意値の禁止を持つ', () => {
  const f = buildConfigs(tokens, plan(['eslint']), null);
  assert.match(f['eslint.config.mjs'], /src\/app\.css/);
  assert.match(f['eslint.config.mjs'], /rounded/);
});

test('2 回目の実行は、同じ中身のファイルを書かない', { skip: AJV_SKIP }, (t) => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'gl-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 't.json'), JSON.stringify(tokens));
  fs.writeFileSync(path.join(d, 'p.json'), JSON.stringify({ ...plan(['stylelint']), 入れるパッケージ: [], すでにあるパッケージ: [], 対応外: [] }));
  const run = () => JSON.parse(spawnSync(process.execPath, [SCRIPT, path.join(d, 't.json'), path.join(d, 'p.json'), '-', d], { encoding: 'utf8' }).stdout);
  assert.equal(run().書いた.length, 3);
  const second = run();
  assert.deepEqual(second.書いた, []);
  assert.equal(second.変更なし.length, 3);
});
