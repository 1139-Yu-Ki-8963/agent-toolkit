#!/usr/bin/env node
// 目的: 決まり/generate-lint-config.sql が、値から lint の設定と検査のスクリプトの下書きを作ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/決まり/generate-lint-config.sql、scripts/make-sample.mjs の buildConfigs()
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildConfigs } from '../make-sample.mjs';
import { extract } from '../make-sample.mjs';
import { SAMPLE_DESIGN } from '../make-sample.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
// 値は 決まり/extract-design-tokens.sql(形の確かめに Ajv を使う)で読むので、Ajv がないときは読まず、テストを飛ばす
const tokens = AJV_SKIP ? null : extract(SAMPLE_DESIGN);
const plan = (names) => ({ ツール: names.map((n) => ({ 名前: n, 種類: n === 'eslint' ? ['jsx-tsx'] : n === 'htmlhint' ? ['html'] : ['css', 'html'], 規則: [] })), tailwind: { 版: '4', entryのCSS: 'src/app.css' } });
const mapping = (to) => ({ 規則: [{ 規則の番号: 'Colors-01', 答え: 'はい', 写し先: to }] });

test('stylelint の設定は、トークンの値と var(--) だけを許す', { skip: AJV_SKIP }, () => {
  const f = buildConfigs(tokens, plan(['stylelint']), null);
  // 設定は ES モジュールの文字列なので、JSON として読めるように、前の export default と後ろの「;」を除く
  const cfg = JSON.parse(f['stylelint.config.mjs'].replace(/^export default /, '').replace(/;\n$/, ''));
  const colorRe = Object.entries(cfg.rules['declaration-property-value-allowed-list']).find(([k]) => k.includes('background-color'))[1][0];
  // stylelint は「/正規表現/i」の文字列で受け取るので、テストでも同じ正規表現にするために、両端の「/」と末尾の i を分ける
  const re = new RegExp(colorRe.slice(1, colorRe.lastIndexOf('/')), 'i');
  assert.ok(re.test('#1a1a1c') && re.test('var(--x)') && !re.test('#999999'));
  assert.ok(f['runner.json'] && f['check-file.mjs']);
  assert.equal(f['htmlhint.json'], undefined);
});

test('htmlhint は、style 属性の規則への写しがあるときだけ設定する', { skip: AJV_SKIP }, () => {
  assert.equal(buildConfigs(tokens, plan(['stylelint', 'htmlhint']), null)['htmlhint.json'], undefined);
  const f = buildConfigs(tokens, plan(['stylelint', 'htmlhint']), mapping('inline-style'));
  assert.match(f['htmlhint.json'], /inline-style-disabled/);
  assert.deepEqual(JSON.parse(f['runner.json']).ツール.map((x) => [x.識別, x.番号]), [['stylelint', 'T001'], ['htmlhint', 'T002']]);
});

test('eslint の設定は、entry の CSS と任意値の禁止を持つ', { skip: AJV_SKIP }, () => {
  const f = buildConfigs(tokens, plan(['eslint']), null);
  assert.match(f['eslint.config.mjs'], /src\/app\.css/);
  assert.match(f['eslint.config.mjs'], /rounded/);
});

test('下書きを、渡したフォルダの .design-md-lint/ に書く', { skip: AJV_SKIP }, (t) => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'gl-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 't.json'), JSON.stringify(tokens));
  fs.writeFileSync(path.join(d, 'p.json'), JSON.stringify({ ...plan(['stylelint']), 入れるパッケージ: [], 入れるパッケージの引数: 'なし', すでにあるパッケージ: [], 対応外: [] }));
  const r = spawnSync(process.execPath, [SCRIPT, '決まり/generate-lint-config.sql', '--形', '値=../references/値.schema.json', '--形', '計画=../references/lintの計画.schema.json', `値=${path.join(d, 't.json')}`, `計画=${path.join(d, 'p.json')}`, '仕分け=-', `出力:=${path.join(d, 'out')}`], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(path.join(d, 'out', '.design-md-lint')).sort(), ['check-file.mjs', 'runner.json', 'runner.schema.json', 'stylelint.config.mjs']);
});
