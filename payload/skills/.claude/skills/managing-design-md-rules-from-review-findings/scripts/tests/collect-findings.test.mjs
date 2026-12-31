#!/usr/bin/env node
// 目的: collect-findings.mjs が、3 つの出どころの指摘を回に正規化して追記し、同じ結果を 2 回取り込まず、数えない指摘を外し、指紋の名前が 3 種類ある一覧も前の名前だけの一覧も 1 件も落とさずに取り込み、今のファイルと合わない引用と日付の形の外れを止めるかを確かめる
// 引数: なし
// 読むもの: 同じフォルダの 3 種類の指紋の見本/指摘の一覧.json(checking-ui-against-design-md の merge-findings.js、compare-findings.mjs、write-list-json.mjs を、make-sample.mjs の架空のプロジェクトで流して書いた一覧)。見本の部品は make-sample.mjs から読む
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { collect, lintUnit, uiFoldersIn } from '../common.mjs';
import { DESIGN_MD, writeExternal, writeProject, writeSarif } from '../make-sample.mjs';
import { StopError, readJson, writeJson } from '../common.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'collect-test-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const ruleLines = { 'Colors-01': DESIGN_MD.split('\n').findIndex((l) => l.startsWith('### Colors-01:')) + 1 };
const fresh = (name) => { const p = path.join(tmp, name); writeProject(p); return { project: p, rec: path.join(p, 'ui-review-writeback') }; };
const css = { ruleId: 'Colors-01', file: 'src/a.css', line: 2, quote: 'color: #333333;' };

test('lintUnit は、引用符の中と色の値と数値を <値> にして、同じ種類の違反を同じ単位にする', () => {
  assert.equal(lintUnit('Unexpected value "#ABCDEF" for property "color"'), 'Unexpected value "<値>" for property "<値>"');
  assert.equal(lintUnit('font-size 13px は使えない'), 'font-size <値> は使えない');
  assert.equal(lintUnit('color #333 は使えない'), lintUnit('color #444444 は使えない'));
});

test('突き合わせの指摘の一覧を回に取り込み、同じ結果をもう一度渡しても回は増えない', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('a');
  const folder = writeSarif(project, '2026-12-18-1030', 1, [css], ruleLines);
  const first = collect(project, rec, { ui: [folder] });
  assert.equal(first.追加した回.length, 1);
  const run = readJson(path.join(rec, '指摘の回の記録.json')).回[0];
  assert.equal(run.日時, '2026-12-18T10:30');
  assert.equal(run.指摘[0].単位, 'Colors-01');
  assert.equal(run.指摘[0].番号, 'F001');
  assert.equal(run.元のファイル, path.join('ui-check-results', '2026-12-18-1030', '指摘の一覧.json'));
  const second = collect(project, rec, { ui: [folder] });
  assert.deepEqual(second, { 追加した回: [], 既にあった回: first.追加した回 });
  assert.equal(readJson(path.join(rec, '指摘の回の記録.json')).回.length, 1);
});

test('前の回の写しと、直さないと決めた指摘は、数えない', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('b');
  const folder = writeSarif(project, '2026-12-18-1030', 1, [css, { ...css, file: 'src/b.css', quote: 'color: #444444;' }], ruleLines);
  const file = path.join(folder, '指摘の一覧.json');
  const sarif = readJson(file);
  sarif.runs[0].results[0].properties['前の回との比較'] = 'なくなった';
  sarif.runs[0].results[1].properties['直さない記録との照合'] = '直さないと決めた';
  writeJson(file, sarif);
  collect(project, rec, { ui: [folder] });
  assert.equal(readJson(path.join(rec, '指摘の回の記録.json')).回[0].指摘.length, 0);
});

test('今のファイルにない引用は止め、--除く で外せる。日付の形でない結果のフォルダは止める', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('c');
  const folder = writeSarif(project, '2026-12-18-1030', 1, [{ ...css, quote: 'color: #999999;' }], ruleLines);
  assert.throws(() => collect(project, rec, { ui: [folder] }), (e) => e instanceof StopError && e.code === 1 && /--除く ui-/.test(e.fix));
  const id = e0(() => collect(project, rec, { ui: [folder] })).fix.match(/ui-[0-9a-f]{16}/)[0];
  assert.deepEqual(collect(project, rec, { ui: [folder], 除く: [id] }).追加した回, []);
  const bad = path.join(project, 'ui-check-results', 'latest');
  fs.mkdirSync(bad, { recursive: true });
  assert.throws(() => collect(project, rec, { ui: [bad] }), (e) => e instanceof StopError && e.code === 2);
});

function e0(f) { try { f(); } catch (e) { return e; } return null; }

test('axe-core の外部の検査の指摘を、単位つきの回に取り込む', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('d');
  const file = path.join(project, 'axe.json');
  writeExternal(file, '2026-12-18T11:00', 'color-contrast');
  const r = collect(project, rec, { external: [file] });
  assert.match(r.追加した回[0], /^axe-[0-9a-f]{16}$/);
  const run = readJson(path.join(rec, '指摘の回の記録.json')).回[0];
  assert.equal(run.出どころ, 'axe-core');
  assert.equal(run.指摘[0].画面の指摘, true);
});

test('lint のパッケージがないときは 9、ほかの理由で動かないときは 2', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('lint-9');
  fs.mkdirSync(path.join(project, '.design-md-lint'));
  const put = (text, code = 1) => fs.writeFileSync(path.join(project, '.design-md-lint', 'check-file.mjs'), `console.error(${JSON.stringify(text)}); process.exit(${code});`);
  // 今の hook の検査は、足りないパッケージを 2 で返す
  put('design-md-lint: lint のパッケージが足りず、このファイルを検査できていない。\n- stylelint/bin/stylelint.mjs が node_modules にない', 2);
  assert.throws(() => collect(project, rec, { lint: true }), (e) => e instanceof StopError && e.code === 9);
  put('design-md-lint: stylelint が node_modules にない。npm install を実行する');
  assert.throws(() => collect(project, rec, { lint: true }), (e) => e instanceof StopError && e.code === 9 && /1 回だけ聞き、入れて/.test(e.fix));
  // パスで書いた設定のファイルがないのは、パッケージの不足ではない
  put("design-md-lint: eslint の出力を JSON として読めない(終了コード 2): Cannot find module './x.cjs'");
  assert.throws(() => collect(project, rec, { lint: true }), (e) => e instanceof StopError && e.code === 2);
  put('design-md-lint: stylelint の出力を JSON として読めない(終了コード 78)。stylelint の設定と版を確かめ、直らなければ npm install を実行する');
  assert.throws(() => collect(project, rec, { lint: true }), (e) => e instanceof StopError && e.code === 2);
});

test('lint の検査は、check-file.mjs の標準エラーの行を読み、lint の仕組みがないときは止まる', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('e');
  assert.throws(() => collect(project, rec, { lint: true }), (e) => e instanceof StopError && e.code === 2 && /setting-up-design-md-lint-hook/.test(e.fix));
  fs.mkdirSync(path.join(project, '.design-md-lint'));
  fs.writeFileSync(path.join(project, '.design-md-lint', 'check-file.mjs'), [
    "import fs from 'node:fs';",
    "const f = JSON.parse(fs.readFileSync(0, 'utf8')).tool_input.file_path;",
    "const rel = f.split('/src/')[1];",
    "if (rel === 'a.css') { console.error('DESIGN.md の規則の違反が 1 件ある。'); console.error(`- src/a.css:2:3 Unexpected value \"#333333\" for property \"color\"`); process.exit(2); }",
    '',
  ].join('\n'));
  const r = collect(project, rec, { lint: true });
  assert.match(r.追加した回[0], /^lint-/);
  const run = readJson(path.join(rec, '指摘の回の記録.json')).回[0];
  assert.equal(run.指摘.length, 1);
  assert.equal(run.指摘[0].単位, 'lint:Unexpected value "<値>" for property "<値>"');
  assert.equal(run.指摘[0].引用, 'color: #333333;');
});

test('--ui-root は、結果の置き場の直下の、日時の名前で指摘の一覧.json を持つフォルダだけを、名前の順に取り込む。0 件のときは止まる', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('f');
  writeSarif(project, '2026-12-19-0900', 2, [{ ...css, file: 'src/b.css', quote: 'color: #444444;' }], ruleLines);
  writeSarif(project, '2026-12-18-1030', 1, [css], ruleLines);
  fs.mkdirSync(path.join(project, 'ui-check-results', 'memo'), { recursive: true });
  const root = path.join(project, 'ui-check-results');
  assert.deepEqual(uiFoldersIn(root).map((p) => path.basename(p)), ['2026-12-18-1030', '2026-12-19-0900']);
  assert.equal(collect(project, rec, { uiRoot: [root] }).追加した回.length, 2);
  assert.deepEqual(readJson(path.join(rec, '指摘の回の記録.json')).回.map((r) => r.日時), ['2026-12-18T10:30', '2026-12-19T09:00']);
  assert.throws(() => collect(project, rec, { uiRoot: [path.join(project, 'ない')] }), (e) => e instanceof StopError && e.code === 2);
});

// 取り込んだ回 1 件を、仕分けの決まり(決まり/classify-repeats.sql)に渡して、仕分けた単位を返す
function sortRun(project, run) {
  const rec = path.join(project, 'sort-run');
  writeJson(path.join(rec, '指摘の回の記録.json'), { 回: [run] });
  fs.writeFileSync(path.join(project, 'DESIGN.md'), DESIGN_MD);
  const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const out = path.join(rec, '仕分け結果.json');
  const r = spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), '決まり/classify-repeats.sql', '--事実', 'common.mjs', 'プロジェクト:=' + project, '記録の置き場:=' + rec, '出力:=' + out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return readJson(out).単位[0];
}

const THREE_NAMES = path.join(path.dirname(fileURLToPath(import.meta.url)), '3 種類の指紋の見本', '指摘の一覧.json');
// 見本の一覧を結果のフォルダに置く。change で、置く前の一覧を変える
function placeThreeNames(project, change = () => {}) {
  fs.writeFileSync(path.join(project, 'src', 'form.html'), '<input name="title">\n<input name="nick">\n');
  const sarif = readJson(THREE_NAMES);
  change(sarif.runs[0].results);
  const folder = path.join(project, 'ui-check-results', '2026-12-24-1000');
  writeJson(path.join(folder, '指摘の一覧.json'), sarif);
  return { folder, results: sarif.runs[0].results };
}
const namesOf = (results) => [...new Set(results.flatMap((r) => Object.keys(r.partialFingerprints)))].sort();
// 取り込んだ回が、一覧の指摘の全件を、一覧の並びのまま持つことを確かめる
function assertAllCollected(project, rec, { folder, results }) {
  assert.equal(collect(project, rec, { ui: [folder] }).追加した回.length, 1);
  const run = readJson(path.join(rec, '指摘の回の記録.json')).回[0];
  assert.deepEqual(run.指摘.map((f) => f.文), results.map((r) => r.message.text));
  assert.equal(run.指摘.length, 6);
  // このスキルの識別は、一覧の指紋の名前によらず、ファイルと引用から作る fileQuote/v1 の形になる
  for (const f of run.指摘) assert.match(f.識別, /^fileQuote\/v1:[0-9a-f]{32}$/);
  const unit = sortRun(project, run);
  assert.deepEqual([unit.単位, unit.箇所数, unit.確かめる場所], ['Colors-01', 6, 'コードと画面']);
  return run.指摘;
}

test('指紋の名前が 3 種類ある一覧の指摘を、1 件も落とさずに取り込む', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('g');
  const placed = placeThreeNames(project);
  assert.deepEqual(namesOf(placed.results), ['fileLine/v1', 'fileQuote/v1', 'screenPlace/v1']);
  const props = placed.results.map((r) => r.properties);
  assert.ok(props.some((p) => p['値が要る']) && props.some((p) => p['上限の根拠']), '見本が、欄「値が要る」と欄「上限の根拠」を持つ');
  const found = assertAllCollected(project, rec, placed);
  assert.deepEqual(found.map((f) => f.ファイル), [null, 'src/a.css', 'src/b.css', 'src/c.css', 'src/form.html', 'src/form.html']);
  assert.deepEqual(found.map((f) => f.画面の指摘), [true, false, true, false, false, false]);
  // 行と合うと確かめた引用だけが残り、推し量ったファイルの合わない引用と、引用の代わりのファイルのパスは残らない
  assert.deepEqual(found.map((f) => [f.行, f.引用]), [[null, null], [2, 'color: #333333;'], [null, null], [null, null], [1, '<input name="title">'], [2, '<input name="nick">']]);
});

test('行だけで識別する指摘が同じファイルに 2 件あるときは、2 箇所と数え、同じ行の指摘は 1 箇所と数える', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('k');
  const { folder } = placeThreeNames(project, (results) => {
    const base = results.find((r) => r.partialFingerprints['fileLine/v1']);
    const number = Math.max(...results.map((r) => r.properties.number));
    // 1 件目は別の行、2 件目は元の指摘と同じ行とする
    for (const [i, print] of [`fileLine/v1:${'b'.repeat(32)}`, base.partialFingerprints['fileLine/v1']].entries()) {
      const copy = structuredClone(base);
      copy.partialFingerprints = { 'fileLine/v1': print };
      copy.properties.number = number + 1 + i;
      results.push(copy);
    }
  });
  collect(project, rec, { ui: [folder] });
  const run = readJson(path.join(rec, '指摘の回の記録.json')).回[0];
  assert.equal(run.指摘.length, 8);
  const unit = sortRun(project, run);
  assert.equal(unit.箇所数, 7);
});

test('前の版の、指紋の名前が fileQuote/v1 だけの一覧も、1 件も落とさずに取り込む', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('h');
  const placed = placeThreeNames(project, (results) => {
    // 前の版は、どの作り方の指紋も fileQuote/v1 の名前で書くので、名前のあとの 32 桁を残して名前をそろえる
    for (const r of results) r.partialFingerprints = { 'fileQuote/v1': `fileQuote/v1:${Object.values(r.partialFingerprints)[0].split(':')[1]}` };
  });
  assert.deepEqual(namesOf(placed.results), ['fileQuote/v1']);
  assertAllCollected(project, rec, placed);
});

test('引用が今のファイルと合わない画面の指摘は、推し量ったファイルのときだけ取り込み、決まったファイルのときは止める', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('i');
  const { folder } = placeThreeNames(project, (results) => { results.find((r) => r.properties['画面']?.file_guessed).properties['画面'].file_guessed = false; });
  assert.throws(() => collect(project, rec, { ui: [folder] }), (e) => e instanceof StopError && e.code === 1 && e.message.includes('src/b.css:9'));
});

test('名前が決まった 3 種類でない指紋と、指紋のない指摘と、指紋を 2 つ持つ指摘は、形の外れで止める', { skip: AJV_SKIP }, () => {
  const { project, rec } = fresh('j');
  const hash = 'a'.repeat(32);
  for (const prints of [{ 'other/v1': `other/v1:${hash}` }, {}, { 'fileQuote/v1': `fileQuote/v1:${hash}`, 'fileLine/v1': `fileLine/v1:${hash}` }, { 'fileLine/v1': `screenPlace/v1:${hash}` }]) {
    const { folder } = placeThreeNames(project, (results) => { results[0].partialFingerprints = prints; });
    assert.throws(() => collect(project, rec, { ui: [folder] }), (e) => e instanceof StopError && e.code === 1 && e.message.includes('partialFingerprints'), JSON.stringify(prints));
  }
});
