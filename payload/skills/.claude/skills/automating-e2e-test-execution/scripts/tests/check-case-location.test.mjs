#!/usr/bin/env node
// 目的: check-case-location.mjs が、場所のファイルが依頼の md を指し md が決まった形(1 行目、15 列の最初の表、節「仮に決めた点」、表の行)を持つときに 0、場所のファイルがないか違う md を指すときと md が決まった形を持たないときに 1、呼び出しの誤りと md がないときに 2 で終わり、中止のときに「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-case-location.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-case-location.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-case-location-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const e2e = path.join(tmp, 'app', 'e2e');
const md = path.join(tmp, 'docs', 'テストケース-結合.md');
const place = path.join(e2e, 'cases', '結合', 'テストケースの場所.txt');
fs.mkdirSync(path.dirname(place), { recursive: true });
fs.mkdirSync(path.dirname(md), { recursive: true });
const RESULT = '結果(合格、不合格、保留)';
const cols = (result = RESULT) => ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', 'つながる前の行', '準備', '手順', '期待結果', result, '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const ROW = '| TC-001 | 対象 | 観点 | こと | 技法 | だれ: 店員。 | なし | 値 | 1. 押す。 | 1. 出る。 |  |  |  |  |  |';
const KARI = '## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n';
// designing-black-box-test-cases の形の元の md を作る。
const mdText = ({ title = '# 結合のテストケース', names = cols(), rows = [ROW], kari = KARI } = {}) =>
  `${title}\n\n- テストベース: 設計書.md\n\n| ${names.join(' | ')} |\n|${names.map(() => '---').join('|')}|\n${rows.map((r) => `${r}\n`).join('')}\n${kari}`;
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8', cwd: tmp });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const NEXT = /^ユーザーが次にすること: designing-black-box-test-cases でテストケースの md を作って承認し、setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する。$/m;
const reason = (list) => new RegExp(`^理由: ${md.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} を読めないか、1 行目が「# 結合のテストケース」でないか、テストケースの md に、列か節 ${list.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} がない。$`, 'm');

test('場所のファイルの 1 行目が依頼の md の絶対パスで、md が決まった形なら 0 で、相対パスの依頼も同じに扱う', () => {
  fs.writeFileSync(md, mdText());
  fs.writeFileSync(place, `${md}\n`);
  const r = run(e2e, '結合', 'docs/テストケース-結合.md');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `テストケースの md: ${md}`);
});

test('結果の列が古い名前 結果(合格、不合格、未実施) の md も 0', () => {
  fs.writeFileSync(md, mdText({ names: cols('結果(合格、不合格、未実施)') }));
  fs.writeFileSync(place, `${md}\n`);
  const r = run(e2e, '結合', md);
  assert.equal(r.status, 0, r.stderr);
});

test('場所のファイルが違う md を指すときと、ないときは 1 で、2 行を出す', () => {
  fs.writeFileSync(md, mdText());
  fs.writeFileSync(place, '/other/テストケース-結合.md\n');
  let r = run(e2e, '結合', md);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.match(r.stderr, /setting-up-e2e-test-data が準備した md\(\/other\/テストケース-結合\.md\)/);
  fs.rmSync(place);
  r = run(e2e, '結合', md);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /準備した md\(なし\)/);
});

test('1 行目が「# <工程>のテストケース」でないときは 1 で、足りないものに「1 行目」を入れる', () => {
  fs.writeFileSync(md, mdText({ title: '# 単体のテストケース' }));
  fs.writeFileSync(place, `${md}\n`);
  const r = run(e2e, '結合', md);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.match(r.stderr, reason('1 行目'));
  assert.match(r.stderr, NEXT);
  assert.equal(r.stdout.trim(), `テストケースの md: ${md}`);
});

test('足りない列と、節「仮に決めた点」と、表の行がないときは 1 で、足りないものを読点で並べる', () => {
  fs.writeFileSync(md, mdText({ names: cols().filter((c) => !['準備', RESULT].includes(c)), rows: [], kari: '## 補足\n\nなし\n' }));
  fs.writeFileSync(place, `${md}\n`);
  const r = run(e2e, '結合', md);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.match(r.stderr, reason(`準備、${RESULT}、節「仮に決めた点」、表の行`));
  assert.match(r.stderr, NEXT);
});

test('表を持たない md は、15 列のすべてと表の行がないとする', () => {
  fs.writeFileSync(md, `# 結合のテストケース\n\n${KARI.split('\n')[0]}\n\nなし\n`);
  fs.writeFileSync(place, `${md}\n`);
  const r = run(e2e, '結合', md);
  assert.equal(r.status, 1);
  assert.match(r.stderr, reason(`${cols().join('、')}、表の行`));
});

test('md を読めないとき(フォルダを指すとき)は 1 で、1 行目と 15 列と節と表の行のすべてを並べる', () => {
  const dir = path.join(tmp, 'docs', 'フォルダ.md');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(place, `${dir}\n`);
  const r = run(e2e, '結合', dir);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.match(r.stderr, new RegExp(`列か節 1 行目、ID、.*、証跡と不具合の番号、節「仮に決めた点」、表の行 がない。$`, 'm'));
});

test('md がないときと、引数が足りないか工程が区切りの字を持つときは 2 で、2 行を出す', () => {
  fs.writeFileSync(md, mdText());
  let r = run(e2e, '結合', path.join(tmp, 'ない.md'));
  assert.equal(r.status, 2);
  twoLines(r);
  r = run(e2e, '結合');
  assert.equal(r.status, 2);
  twoLines(r);
  assert.equal(run(e2e, '../x', md).status, 2);
});
