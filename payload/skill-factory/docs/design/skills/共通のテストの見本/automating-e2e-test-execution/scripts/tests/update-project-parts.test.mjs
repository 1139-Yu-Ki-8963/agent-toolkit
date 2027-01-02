#!/usr/bin/env node
// 目的: update-project-parts.mjs が、案の JSON(欄「部品」か「改造した部品」)の部品をまとめて未確認か、実行し直しの結果の準備の検査 4 と 5 から決めた結果で書き、0 件では何もせず、同じ中身の未確認の件を書かず、終了コード 1 と 2 のときは準備情報を書かずに 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の update-project-parts.mjs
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'e2e-write.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'update-project-parts-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 部品の頭の 2 行を、定義の projectHeader の形(雛形の行と持ち主の行)にする。
const HEAD = '// 雛形: fixtures の雛形 1.0.0\n// プロジェクトが持つ。スキルは上書きしない\n';
const FIXTURES = { file: 'lib/fixtures.ts', template: 'fixtures の雛形', version: '1.0.0', wrote: '雛形のまま', lastCheck: '合格' };
const make = () => {
  const e2e = fs.mkdtempSync(path.join(tmp, 'e2e-'));
  fs.mkdirSync(path.join(e2e, 'info'));
  fs.mkdirSync(path.join(e2e, 'lib'));
  fs.writeFileSync(path.join(e2e, 'info', '準備情報.json'), JSON.stringify({ meta: {}, プロジェクトが持つ部品: [FIXTURES] }));
  fs.writeFileSync(path.join(e2e, 'lib', 'fixtures.ts'), `${HEAD}export const x = 1;\n`);
  fs.writeFileSync(path.join(e2e, 'lib', 'orders.ts'), `${HEAD}export const y = 1;\n`);
  // lib/data.ts は、持ち主の行を持たず、定義で持ち主がプロジェクトでない置き場の部品として置く。
  fs.writeFileSync(path.join(e2e, 'lib', 'data.ts'), 'export const z = 1;\n');
  return e2e;
};
let n = 0;
// 案の JSON を、テストのファイルの案(欄「部品」)か直し方の案(欄「改造した部品」)の形で一時フォルダに書く。
const plan = (e2e, field, parts) => {
  const p = path.join(e2e, `案-${++n}.json`);
  fs.writeFileSync(p, JSON.stringify(field === '部品' ? { 工程: '結合', 戻ったとき: true, テストのファイル: [], 部品: parts, 実行しない行: [], 実行しない行の提案: [], 決まらない: [] } : { 工程: '結合', 直すファイル: [], 改造した部品: parts, 仕分けの行: [] }));
  return p;
};
const run = (...a) => spawnSync(process.execPath, [script, 'parts', ...a], { encoding: 'utf8' });
const infoFile = (e2e) => path.join(e2e, 'info', '準備情報.json');
// 識別と番号は、すべての件が持つことだけを確かめ、ほかの欄を比べる
const parts = (e2e) => JSON.parse(fs.readFileSync(infoFile(e2e), 'utf8')).プロジェクトが持つ部品.map(({ 識別, 番号, ...rest }) => rest);
const numbers = (e2e) => Object.fromEntries(JSON.parse(fs.readFileSync(infoFile(e2e), 'utf8')).プロジェクトが持つ部品.map((x) => [x.file, x.番号]));
// rerun-fixed-tests.mjs の標準出力の最後の行の形({ prep: { passed, failedIds, violations }, outputs })で作る。
const rerun = (violations) => JSON.stringify({ prep: { passed: violations.length === 0, failedIds: [], violations }, outputs: [] });
// 中止のときの「理由: 」と「ユーザーが次にすること: 」の連続する 2 行を見分ける
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('例 1(図書の貸し出し): テストのファイルの案の部品をまとめて未確認で書き、既にある件の雛形と版を残し、ない件を追加する', () => {
  const e2e = make();
  const p = plan(e2e, '部品', [
    { パス: 'lib/fixtures.ts', 全文: '…', 何を調べて書いたか: '貸し出し中の本を作る fixture を追加した' },
    { パス: 'lib/orders.ts', 全文: '…', 何を調べて書いたか: '注文を作る関数を書いた' },
  ]);
  const r = run(e2e, '--plan', p, '未確認');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(parts(e2e), [
    { ...FIXTURES, wrote: '貸し出し中の本を作る fixture を追加した', lastCheck: '未確認' },
    { file: 'lib/orders.ts', template: 'なし', version: 'なし', wrote: '注文を作る関数を書いた', lastCheck: '未確認' },
  ]);
  assert.equal(r.stdout, '書いた: lib/fixtures.ts(未確認)\n書いた: lib/orders.ts(未確認)\n');
});

test('例 2(注文の一覧): 直し方の案の改造した部品に、準備の検査 4 と 5 がどちらも合格なら「合格」を書く', () => {
  const e2e = make();
  const p = plan(e2e, '改造した部品', [{ パス: 'lib/orders.ts', 何を調べて書いたか: '注文を作る関数を書いた' }]);
  assert.equal(run(e2e, '--plan', p, '未確認').status, 0);
  const r = run(e2e, '--plan', p, '--rerun-result', rerun([]));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(parts(e2e)[1], { file: 'lib/orders.ts', template: 'なし', version: 'なし', wrote: '注文を作る関数を書いた', lastCheck: '合格' });
});

test('準備の検査 4 だけ、5 だけ、4 と 5 が合格でないときは、その番号の不合格をすべての部品に書く', () => {
  const e2e = make();
  const p = plan(e2e, '改造した部品', [{ パス: 'lib/fixtures.ts', 何を調べて書いたか: '直した' }, { パス: 'lib/orders.ts', 何を調べて書いたか: '書いた' }]);
  const setup = 'work/results/setup/report.json: summary.failed が 1';
  const prep = 'work/results/prep/report.json: 「[準備] 結合-TC-001」が failed';
  for (const [v, want] of [[[setup], '不合格: 準備の検査 4 が合格でない'], [[prep], '不合格: 準備の検査 5 が合格でない'], [[setup, prep], '不合格: 準備の検査 4、5 が合格でない']]) {
    const r = run(e2e, '--plan', p, '--rerun-result', rerun(v));
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(parts(e2e).map((x) => [x.wrote, x.lastCheck]), [['直した', want], ['書いた', want]]);
  }
});

test('部品が 0 件のときは、準備情報を読まず書かずに 0 で終わる(実行し直しの結果が壊れていても)', () => {
  const e2e = make();
  fs.writeFileSync(infoFile(e2e), '{ 壊れた');
  const p = plan(e2e, '部品', []);
  for (const a of [['未確認'], ['--rerun-result', '壊れた']]) {
    const r = run(e2e, '--plan', p, ...a);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '部品が 0 件なので、準備情報を書かない\n');
  }
  assert.equal(fs.readFileSync(infoFile(e2e), 'utf8'), '{ 壊れた');
});

test('未確認のとき、今の wrote が同じで lastCheck が未確認の件は書かず、すべてが同じなら準備情報を書き換えない', () => {
  const e2e = make();
  const p = plan(e2e, '改造した部品', [{ パス: 'lib/orders.ts', 何を調べて書いたか: '注文を作る関数を書いた' }]);
  assert.equal(run(e2e, '--plan', p, '未確認').status, 0);
  const before = fs.readFileSync(infoFile(e2e), 'utf8');
  // 末尾の改行 1 つを除き、改行で終わらない準備情報.json を作る
  fs.writeFileSync(infoFile(e2e), before.replace(/\n$/, ''));
  const r = run(e2e, '--plan', p, '未確認');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '書かない(同じ中身): lib/orders.ts\n');
  // 書き換えていれば末尾の改行が戻るので、末尾の改行がないままかで、書かなかったことを確かめる。
  assert.equal(fs.readFileSync(infoFile(e2e), 'utf8'), before.replace(/\n$/, ''));
  // lastCheck が未確認でない件(既にある lib/fixtures.ts の「合格」)は、wrote が同じでも未確認を書く。
  const same = plan(e2e, '部品', [{ パス: 'lib/fixtures.ts', 全文: '…', 何を調べて書いたか: '雛形のまま' }]);
  assert.equal(run(e2e, '--plan', same, '未確認').status, 0);
  assert.equal(parts(e2e)[0].lastCheck, '未確認');
});

test('持ち主の行がない部品が 1 件でもあれば、終了コード 1 で 2 行を出し、ほかの部品も書かない', () => {
  const e2e = make();
  const before = fs.readFileSync(infoFile(e2e), 'utf8');
  fs.writeFileSync(path.join(e2e, 'lib', 'orders.ts'), 'export const y = 1;\n');
  const p = plan(e2e, '改造した部品', [{ パス: 'lib/fixtures.ts', 何を調べて書いたか: '直した' }, { パス: 'lib/orders.ts', 何を調べて書いたか: '書いた' }]);
  const r = run(e2e, '--plan', p, '未確認');
  assert.equal(r.status, 1);
  const err = r.stderr.split('\n');
  assert.ok(err[1].startsWith('理由: lib/orders.ts が、頭に持ち主の行「// プロジェクトが持つ。スキルは上書きしない」を持たないか、持ち主がプロジェクトでこのスキルが作るか書き換える置き場にない('), r.stderr);
  assert.ok(err[1].includes('の頭の 5 行に「// プロジェクトが持つ。スキルは上書きしない」がない'), r.stderr);
  assert.equal(err[2], 'ユーザーが次にすること: その部品の頭に持ち主の行を戻すか、setting-up-e2e-test-harness で部品を作り直してから、もう一度依頼する。');
  assert.equal(fs.readFileSync(infoFile(e2e), 'utf8'), before);
});

test('持ち主がプロジェクトでない置き場(lib/data.ts)と、作るか書き換えるの扱いがない置き場(lib/users.mjs)は終了コード 1 で書かない', () => {
  const e2e = make();
  fs.writeFileSync(path.join(e2e, 'lib', 'users.mjs'), `${HEAD}export const userFor = (n) => n;\n`);
  for (const file of ['lib/data.ts', 'lib/users.mjs']) {
    const r = run(e2e, '--plan', plan(e2e, '改造した部品', [{ パス: file, 何を調べて書いたか: '直した' }]), '--rerun-result', rerun([]));
    assert.equal(r.status, 1, r.stderr);
    // 扱いのある置き場の外のパスが、外れになることを確かめる
    assert.match(r.stderr, /このスキルに作るか書き換えるの扱いがある置き場にない/);
    twoLines(r);
  }
  assert.deepEqual(parts(e2e), [FIXTURES]);
});

test('引数の誤り、案の JSON の誤り、実行し直しの結果が準備の検査 4 と 5 の合否を持たないときは、終了コード 2 で 2 行を出し書かない', () => {
  const e2e = make();
  const before = fs.readFileSync(infoFile(e2e), 'utf8');
  const good = plan(e2e, '改造した部品', [{ パス: 'lib/fixtures.ts', 何を調べて書いたか: '直した' }]);
  const broken = path.join(e2e, '壊れた.json');
  fs.writeFileSync(broken, '{ 壊れた');
  const cases = [
    [e2e, 'lib/fixtures.ts', '直した', '未確認'],
    [e2e, '--plan', good, '合格'],
    [e2e, '--plan', good],
    [e2e, '--plan', broken, '未確認'],
    [e2e, '--plan', plan(e2e, '部品', [{ パス: 'lib/fixtures.ts' }]), '未確認'],
    [e2e, '--plan', path.join(e2e, 'ない.json'), '未確認'],
    [e2e, '--plan', good, '--rerun-result', '壊れた'],
    [e2e, '--plan', good, '--rerun-result', JSON.stringify({ prep: null, outputs: [] })],
    [e2e, '--plan', good, '--rerun-result', JSON.stringify({ prep: { passed: false, failedIds: [], violations: [] }, outputs: [] })],
  ];
  for (const a of cases) {
    const r = run(...a);
    assert.equal(r.status, 2, `${a.join(' ')}\n${r.stderr}`);
    // 「理由: 」の行が、部品の一覧を書けないことを持つことを確かめる
    assert.match(r.stderr, /^理由: プロジェクトが持つ部品の一覧を書けない\(/m);
    twoLines(r);
  }
  // 欄「部品」と「改造した部品」の両方を持つ案は、どちらの案かが決まらないので 2 とする。
  const both = path.join(e2e, '両方.json');
  fs.writeFileSync(both, JSON.stringify({ 部品: [], 改造した部品: [] }));
  assert.equal(run(e2e, '--plan', both, '未確認').status, 2);
  assert.equal(fs.readFileSync(infoFile(e2e), 'utf8'), before);
});

test('準備情報が JSON でないときは終了コード 2 で、準備情報のパスを埋めた 2 行を出す', () => {
  const e2e = make();
  fs.writeFileSync(infoFile(e2e), '{ 壊れた');
  const r = run(e2e, '--plan', plan(e2e, '改造した部品', [{ パス: 'lib/fixtures.ts', 何を調べて書いたか: '直した' }]), '未確認');
  assert.equal(r.status, 2);
  // 壊れた準備情報.json が読めないことまで、理由の行が持つことを確かめる
  assert.match(r.stderr, /^理由: プロジェクトが持つ部品の一覧を書けない\(.*準備情報\.json を JSON として読めない/m);
  assert.ok(r.stderr.includes(`ユーザーが次にすること: \`${infoFile(e2e)}\` があり JSON として読めるかを確かめてから、もう一度依頼する。`), r.stderr);
});

test('識別と番号を補い、ほかのスキルが振った番号を保つ。前の版が空の字で書いた値では止まらず、書くときに埋める', () => {
  const e2e = make();
  fs.writeFileSync(infoFile(e2e), JSON.stringify({ meta: { title: 'x', resultsAt: '' }, プロジェクトが持つ部品: [{ ...FIXTURES, wrote: '', 番号: 'B007' }] }));
  const p = plan(e2e, '改造した部品', [{ パス: 'lib/orders.ts', 何を調べて書いたか: '注文を作る関数を書いた' }]);
  assert.equal(run(e2e, '--plan', p, '未確認').status, 0);
  assert.deepEqual(numbers(e2e), { 'lib/fixtures.ts': 'B007', 'lib/orders.ts': 'B008' });
  assert.equal(parts(e2e)[0].wrote, '前の版が空で書いた値');
  assert.deepEqual(JSON.parse(fs.readFileSync(infoFile(e2e), 'utf8')).meta, { title: 'x' });
});

test('部品の件が形に合わないときは、終了コード 2 で 2 行を出し、書かない', () => {
  const e2e = make();
  const broken = JSON.stringify({ meta: {}, プロジェクトが持つ部品: [{ ...FIXTURES, version: 1 }] });
  fs.writeFileSync(infoFile(e2e), broken);
  const r = run(e2e, '--plan', plan(e2e, '改造した部品', [{ パス: 'lib/orders.ts', 何を調べて書いたか: '書いた' }]), '未確認');
  assert.equal(r.status, 2);
  twoLines(r);
  assert.equal(fs.readFileSync(infoFile(e2e), 'utf8'), broken);
});
