#!/usr/bin/env node
// 目的: verify-hook.mjs が、偽の lint で違反の見本を終了コード 2、合格の見本を 0 と確かめ、見本を消すことを確かめる。実物の lint がある環境変数を渡したときは、実物でも確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/verify-hook.mjs、assets/check-file.template.mjs、環境変数 DESIGN_MD_LINT_NODE_MODULES(実物の lint を入れた node_modules のパス。なければ実物のテストを飛ばす)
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
import { pickCategory, samplesFor } from '../verify-hook.mjs';
import { SAMPLE_DESIGN } from '../make-sample.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'verify-hook.mjs');
const tokens = extract(SAMPLE_DESIGN);
const plan = { ツール: [{ 名前: 'stylelint', 種類: ['css'], 規則: [] }], tailwind: { 版: 'なし', entryのCSS: null } };

function mkProject(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'vh-')));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.mkdirSync(path.join(d, '.design-md-lint'));
  for (const [n, b] of Object.entries(buildConfigs(tokens, plan, null))) fs.writeFileSync(path.join(d, '.design-md-lint', n), b);
  fs.writeFileSync(path.join(d, 't.json'), JSON.stringify(tokens));
  return d;
}

test('違反の見本に使う値は、トークンにない値になる', () => {
  const c = pickCategory(tokens);
  assert.equal(c.prop, 'color');
  assert.ok(!Object.values(tokens.トークン.colors).map((x) => x.toLowerCase()).includes(c.bad));
  assert.equal(pickCategory({ トークン: { colors: {}, rounded: {}, spacing: {}, fontSize: {} } }), null);
});

test('見本は runner.json のツールの分だけ作る', () => {
  const c = pickCategory(tokens);
  assert.deepEqual(samplesFor({ ツール: [{ 識別: 'stylelint', 拡張子: ['css'] }] }, c).map((s) => s.name), ['bad.css', 'clean.css']);
  assert.ok(samplesFor({ ツール: [{ 識別: 'eslint', 拡張子: ['tsx'] }] }, c).some((s) => s.name === 'bad.tsx'));
});

test('偽の stylelint で、違反が 2、合格が 0 になり、見本のフォルダが消える', { skip: AJV_SKIP }, (t) => {
  const d = mkProject(t);
  const bin = path.join(d, 'node_modules', 'stylelint', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'stylelint.mjs'), `import fs from 'node:fs';
const f = process.argv[process.argv.length - 1];
const bad = fs.readFileSync(f, 'utf8').includes('#0a0b');
console.error(JSON.stringify([{ source: f, warnings: bad ? [{ rule: 'declaration-property-value-allowed-list', line: 1, column: 6, text: '違反' }] : [] }]));
process.exit(bad ? 2 : 0);
`);
  const r = spawnSync(process.execPath, [SCRIPT, d, path.join(d, 't.json'), path.join(d, 'v.json')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, 'v.json'), 'utf8')).確かめた.map((x) => x.結果), [2, 0]);
  assert.equal(fs.existsSync(path.join(d, '.design-md-lint', 'samples')), false);
});

test('lint が出力を JSON で返せないとき、終了コード 1 で止まらない(hook は 1)', { skip: AJV_SKIP }, (t) => {
  const d = mkProject(t);
  const bin = path.join(d, 'node_modules', 'stylelint', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'stylelint.mjs'), "console.error('設定が壊れている'); process.exit(78);\n");
  const r = spawnSync(process.execPath, [SCRIPT, d, path.join(d, 't.json'), path.join(d, 'v.json')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /期待の終了コード 2、結果 1/);
});

const REAL = process.env.DESIGN_MD_LINT_NODE_MODULES;
test('実物の lint で、css と scss と html の違反を止める', { skip: REAL ? AJV_SKIP : '道具(lint の node_modules)がない' }, (t) => {
  const d = mkProject(t);
  fs.symlinkSync(REAL, path.join(d, 'node_modules'));
  const r = spawnSync(process.execPath, [SCRIPT, d, path.join(d, 't.json'), path.join(d, 'v.json')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('実物の htmlhint と eslint で、style 属性と Tailwind の任意値の違反を止める', { skip: REAL ? AJV_SKIP : '道具(lint の node_modules)がない' }, (t) => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'vh-')));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.mkdirSync(path.join(d, '.design-md-lint'));
  fs.mkdirSync(path.join(d, 'src'));
  fs.writeFileSync(path.join(d, 'src', 'app.css'), '@import "tailwindcss";\n');
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ devDependencies: { tailwindcss: '^4.1.0' } }));
  const p2 = { ツール: [{ 名前: 'stylelint', 種類: ['html'], 規則: [] }, { 名前: 'htmlhint', 種類: ['html'], 規則: [] }, { 名前: 'eslint', 種類: ['jsx-tsx'], 規則: [] }], tailwind: { 版: '4', entryのCSS: 'src/app.css' } };
  for (const [n, b] of Object.entries(buildConfigs(tokens, p2, { 規則: [{ 答え: 'はい', 写し先: 'inline-style' }] }))) fs.writeFileSync(path.join(d, '.design-md-lint', n), b);
  fs.writeFileSync(path.join(d, 't.json'), JSON.stringify(tokens));
  fs.symlinkSync(REAL, path.join(d, 'node_modules'));
  const r = spawnSync(process.execPath, [SCRIPT, d, path.join(d, 't.json'), path.join(d, 'v.json')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const names = JSON.parse(fs.readFileSync(path.join(d, 'v.json'), 'utf8')).確かめた.map((x) => x.ファイル);
  assert.ok(names.some((n) => n.endsWith('inline-bad.html')) && names.some((n) => n.endsWith('bad.tsx')));
});
