#!/usr/bin/env node
// 目的: プロジェクトに書く検査のスクリプト(assets/check-file.template.mjs の写し)が、日本語と空白を含むフォルダで動くことと、CSS の構文の誤りを違反として出して終了コード 2 で終わることと、構文の誤りがないファイルの DESIGN.md にない色を違反として出すことと、決まり/verify-hook.sql が構文の誤りのファイルを数えることを確かめる(報告の行は tests/表/make-report.表.json)
// 引数: なし(node --test で実行する)
// 読むもの: assets/check-file.template.mjs、scripts/決まり/verify-hook.sql、環境変数 DESIGN_MD_LINT_NODE_MODULES(実物の lint を入れた node_modules のパス。なければ実物のテストを飛ばす)
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildConfigs } from '../make-sample.mjs';
import { extract } from '../make-sample.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { args } from './hook-samples.mjs';
import { SAMPLE_DESIGN } from '../make-sample.mjs';

// 値は 決まり/extract-design-tokens.sql(形の確かめに Ajv を使う)で読むので、Ajv がないときは読まず、テストを飛ばす
const tokens = AJV_SKIP ? null : extract(SAMPLE_DESIGN);
const plan = { ツール: [{ 名前: 'stylelint', 種類: ['css'], 規則: [] }], tailwind: { 版: 'なし', entryのCSS: null } };
const REAL = process.env.DESIGN_MD_LINT_NODE_MODULES;
const bad = { prop: 'color', bad: '#0a0b13' };

// 日本語と空白を含む名前のフォルダに、プロジェクトを作る
function mkProject(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'cf-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const d = path.join(base, '日本語 の フォルダ');
  fs.mkdirSync(path.join(d, '.design-md-lint'), { recursive: true });
  for (const [n, b] of Object.entries(buildConfigs(tokens, plan, null))) fs.writeFileSync(path.join(d, '.design-md-lint', n), b);
  return d;
}

function runCheck(d, file) {
  const input = JSON.stringify({ tool_name: 'Write', tool_input: { file_path: file }, cwd: d });
  return spawnSync(process.execPath, [path.join(d, '.design-md-lint', 'check-file.mjs')], { input, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: d } });
}

function fakeStylelint(d, body) {
  const bin = path.join(d, 'node_modules', 'stylelint', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'stylelint.mjs'), body);
}

test('日本語と空白を含むフォルダでも、検査のスクリプトが runner.json を読んで違反を出す', { skip: AJV_SKIP }, (t) => {
  const d = mkProject(t);
  fakeStylelint(d, `console.error(JSON.stringify([{ source: 'a', warnings: [{ rule: 'declaration-property-value-allowed-list', line: 2, column: 3, text: '違反の文' }] }])); process.exit(2);\n`);
  const f = path.join(d, 'a.css');
  fs.writeFileSync(f, `.x {\n  ${bad.prop}: ${bad.bad};\n}\n`);
  const r = runCheck(d, f);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /a\.css:2:3 違反の文/);
});

test('CSS の構文の誤りを、ファイルと行と内容を持つ 1 件として標準エラーに出し、終了コード 2 で終わる', { skip: AJV_SKIP }, (t) => {
  const d = mkProject(t);
  fakeStylelint(d, `console.error(JSON.stringify([{ source: 'a', warnings: [{ rule: 'CssSyntaxError', line: 3, column: 3, text: 'Unknown word float-R (CssSyntaxError)' }] }])); process.exit(2);\n`);
  const f = path.join(d, 'a.css');
  fs.writeFileSync(f, '.x {\n  color: red;\n  float-R\n}\n');
  const r = runCheck(d, f);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /a\.css:3:3 Unknown word float-R/);
  assert.match(r.stderr, /このファイルは構文の誤りのため、DESIGN\.md の値の検査ができていない/);
});

test('lint のパッケージがないときと、設定が読むパッケージがないときは、聞いて入れて続ける文を出し、終了コード 2 で終わる。パスで書いたファイルがないときは 1', { skip: AJV_SKIP }, (t) => {
  const d = mkProject(t);
  const f = path.join(d, 'a.css');
  fs.writeFileSync(f, '.x { color: red; }\n');
  const none = runCheck(d, f);
  assert.equal(none.status, 2, none.stderr);
  assert.match(none.stderr, /ユーザーに 1 回だけ聞く。入れるなら、AI が入れて/);
  assert.match(none.stderr, /stylelint\.mjs が node_modules にない/);
  fakeStylelint(d, `console.error("Error: Cannot find module 'postcss-html'"); process.exit(1);\n`);
  const inner = runCheck(d, f);
  assert.equal(inner.status, 2, inner.stderr);
  assert.match(inner.stderr, /postcss-html がない/);
  fakeStylelint(d, `console.error("Error: Cannot find module '/x/stylelint.config.mjs'"); process.exit(1);\n`);
  assert.equal(runCheck(d, f).status, 1);
});

test('実物の stylelint で、構文の誤りのある CSS は終了コード 2 でその行を出し、構文の誤りのない CSS は DESIGN.md にない色の行を違反として出す', { skip: REAL ? false : '道具(lint の node_modules)がない' }, (t) => {
  const d = mkProject(t);
  fs.symlinkSync(REAL, path.join(d, 'node_modules'));
  const broken = path.join(d, 'broken.css');
  fs.writeFileSync(broken, '.x {\n  color: red;\n  float-R\n}\n');
  const r1 = runCheck(d, broken);
  assert.equal(r1.status, 2, r1.stderr);
  assert.match(r1.stderr, /broken\.css:3:\d+ /);
  assert.match(r1.stderr, /構文の誤りのため、DESIGN\.md の値の検査ができていない/);
  const colorBad = path.join(d, 'color.css');
  fs.writeFileSync(colorBad, `.x {\n  ${bad.prop}: ${bad.bad};\n}\n`);
  const r2 = runCheck(d, colorBad);
  assert.equal(r2.status, 2, r2.stderr);
  assert.match(r2.stderr, /color\.css:2:\d+ /);
  assert.ok(!r2.stderr.includes('構文の誤り'));
});

test('verify-hook は、構文の誤りのある CSS のファイルと行を数え、構文の誤りがなければ数えない', { skip: REAL ? false : '道具(lint の node_modules)がない' }, (t) => {
  const d = mkProject(t);
  fs.symlinkSync(REAL, path.join(d, 'node_modules'));
  fs.writeFileSync(path.join(d, 't.json'), JSON.stringify(tokens));
  const broken = () => { const r = spawnSync(process.execPath, args(d, path.join(d, 't.json'), path.join(d, 'v.json')), { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return JSON.parse(fs.readFileSync(path.join(d, 'v.json'), 'utf8')).構文の誤りのファイル; };
  fs.mkdirSync(path.join(d, 'src'));
  fs.writeFileSync(path.join(d, 'src', 'ok.css'), '.x { color: var(--c); }\n');
  assert.equal(broken(), undefined);
  fs.writeFileSync(path.join(d, 'src', 'broken.css'), '.x {\n  color: red;\n  float-R\n}\n');
  assert.deepEqual(broken(), [{ ファイル: 'src/broken.css', 行: 3 }]);
});

test('標準入力が JSON でないときと、runner.json の形が違うとき、理由を標準エラーに出し、終了コード 1 で終わる', { skip: AJV_SKIP }, (t) => {
  const d = mkProject(t);
  const script = path.join(d, '.design-md-lint', 'check-file.mjs');
  const r1 = spawnSync(process.execPath, [script], { input: '{ 壊れた', encoding: 'utf8' });
  assert.equal(r1.status, 1);
  assert.match(r1.stderr, /標準入力の PostToolUse の JSON を読めない/);
  fs.writeFileSync(path.join(d, '.design-md-lint', 'runner.json'), '{"ツール":{"stylelint":{}}}');
  const f = path.join(d, 'a.css');
  fs.writeFileSync(f, '');
  const r2 = runCheck(d, f);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /runner\.schema\.json の形に合わない/);
});

test('runner.json の番号の抜け、決めていない欄、空の一覧を、終了コード 1 で指す', { skip: AJV_SKIP }, (t) => {
  const d = mkProject(t);
  const file = path.join(d, '.design-md-lint', 'runner.json');
  const f = path.join(d, 'a.css');
  fs.writeFileSync(f, '');
  const tool = { 識別: 'stylelint', 番号: 'T001', 拡張子: ['css'], 規則: ['x'] };
  const { 番号, ...noNumber } = tool;
  for (const [tools, want] of [[[noNumber], /番号: 欄がない/], [[{ ...tool, 番号: '1' }], /書き方が/], [[{ ...tool, 余分: 1 }], /余分: 決めていない欄/], [[], /件数が足りない/]]) {
    fs.writeFileSync(file, JSON.stringify({ ツール: tools }));
    const r = runCheck(d, f);
    assert.equal(r.status, 1);
    assert.match(r.stderr, want);
  }
});
