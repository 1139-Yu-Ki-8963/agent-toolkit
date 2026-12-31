#!/usr/bin/env node
// 目的: 決まり/e2eを動かす.json の行 find-selection が、直す対象の一覧と同じフォルダの 直す指摘の選択.json を探し、形とつながりに合い、スクリプトが書き、一覧の版が今の一覧と合う最後の承認があればパスを出し(0)、形に外れれば 1、選択のファイルがないか使える承認がなければ 5(前の形か、一覧の指摘とつながらない承認を使わないときは理由の 1 行)、引数の誤りは 2 になるかと、承認の確かめに使う一時フォルダが残らないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/e2eを動かす.json の行 find-selection と sarif-findings.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(HERE, "..", "../../共通/scripts/shared", "e2eを動かす.mjs");
const require = createRequire(import.meta.url);
const { identitiesOf, listVersion, readSarif } = require('../../../共通/scripts/sarif-findings.js');
const { toSarif, legacyItem } = require('../../../共通/scripts/tests/sarif-fixture.js');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-selection-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, 'find-selection', ...a], { encoding: 'utf8' });
// 標準エラーが、理由と次にすることの 2 行を持つことを確かめるため
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const list = (numbers) => JSON.stringify(toSarif(numbers.map((n) => legacyItem(n, '直す'))));
// 例(login 画面): 結果のフォルダに、指摘 2 件の一覧と、終わり方を持つ照合の記録を置く
const make = (end) => {
  const d = fs.mkdtempSync(path.join(base, 'result-'));
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), list([1, 2]));
  fs.mkdirSync(path.join(d, '照合の記録'));
  fs.writeFileSync(path.join(d, '照合の記録', '確定した入力.json'), JSON.stringify({ 終わり方: end }));
  return d;
};
// 承認 1 件の既定は、番号 1 を直し、番号 2 を直さない。old があるときは、前の一覧の版の承認を先頭に置く
const point = (d, number, rest = {}, file = '指摘の一覧.json') => ({ ...identitiesOf(readSarif(path.join(d, file))).find((x) => x.number === number), ...rest });
const approval = (d, over = {}, file = '指摘の一覧.json') => ({ 一覧: file, 一覧の版: listVersion(fs.readFileSync(path.join(d, file))), 承認した日: '2026-12-17', fix: over.fix ?? [point(d, 1, {}, file)], skip: over.skip ?? [point(d, 2, { reason: '独自の表示のため' }, file)], 選んだもの: 'checking-ui-against-design-md のチャットの答え', ...over });
const select = (d, over = {}, extra = [], file = '指摘の一覧.json') => fs.writeFileSync(path.join(d, '直す指摘の選択.json'), JSON.stringify({ 承認: [...extra, approval(d, over, file)] }));

test('選択のファイルがないと、終わり方によらず 5 になり、標準出力に何も出さない', () => {
  for (const end of ['報告まで', '修正まで']) {
    const r = run(make(end));
    assert.equal(r.status, 5, end);
    assert.equal(r.stdout, '');
  }
});

test('一覧の版が合う承認があると、選択のファイルの絶対パスを出して 0 になる', { skip: AJV_SKIP }, () => {
  const d = make('修正まで');
  select(d);
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${path.join(d, '直す指摘の選択.json')}\n`);
});

test('一覧の版が今の一覧と違う承認と、前の HTML が保存した形の承認(欄「選んだもの」がない)と、指紋と規則を持たない前の形の承認だけのときは、使わずに 5 になり、標準出力に理由の 1 行を出し、記録を変えない', { skip: AJV_SKIP }, () => {
  for (const [over, why] of [[{ 一覧の版: 'a'.repeat(64) }, '一覧の名前か一覧の版が、今の一覧'], [{ 選んだもの: undefined }, '欄「選んだもの」がない'], [{ fix: [{ number: 1 }] }, '指紋と規則の番号を持たない'], [{ skip: [{ number: 2, reason: '理由' }] }, '指紋と規則の番号を持たない']]) {
    const d = make('報告まで');
    select(d, over);
    const before = fs.readFileSync(path.join(d, '直す指摘の選択.json'), 'utf8');
    const r = run(d);
    assert.equal(r.status, 5, r.stderr);
    assert.ok(r.stdout.startsWith('前の承認は使わない: ') && r.stdout.includes(why) && r.stdout.split('\n').length === 2, r.stdout);
    assert.equal(fs.readFileSync(path.join(d, '直す指摘の選択.json'), 'utf8'), before);
  }
  // 前の形の承認があとにあっても、使える承認を使う
  const d = make('修正まで');
  const { 選んだもの, ...old } = approval(d);
  fs.writeFileSync(path.join(d, '直す指摘の選択.json'), JSON.stringify({ 承認: [approval(d), old] }));
  assert.equal(run(d).status, 0, 選んだもの);
});

test('前の一覧の版の承認があとにあっても、一覧の版が合う承認があれば 0 になる。合う承認がないと 5 になる', { skip: AJV_SKIP }, () => {
  const d = make('報告まで');
  const old = approval(d, { 一覧の版: 'b'.repeat(64) });
  select(d, {}, [old]);
  assert.equal(run(d).status, 0);
  fs.writeFileSync(path.join(d, '直す指摘の選択.json'), JSON.stringify({ 承認: [approval(d), old] }));
  assert.equal(run(d).status, 0, '一覧の版が合う承認が先にあっても、合う承認があれば使う');
  fs.writeFileSync(path.join(d, '直す指摘の選択.json'), JSON.stringify({ 承認: [old] }));
  assert.equal(run(d).status, 5);
});

test('選択のファイルが形に合わないと(旧い形、欄の抜け、書いていない欄)、外れの行を出して 1 になる', { skip: AJV_SKIP }, () => {
  const d = make('報告まで');
  const sel = path.join(d, '直す指摘の選択.json');
  for (const body of [{ 一覧: '指摘の一覧.json', 一覧の版: 'a1', fix: [1], skip: [], plans: {}, 確かめの印: 'x' }, { 承認: [] }, { 承認: [{ ...approval(d), 余分: 1 }] }, { 承認: [{ ...approval(d), 承認した日: '12/17' }] }]) {
    fs.writeFileSync(sel, JSON.stringify(body));
    const r = run(d);
    assert.equal(r.status, 1, JSON.stringify(body));
    twoLines(r);
    // 外れの行が、欄の場所(/ で始まる)から始まることを確かめるため
    assert.match(r.stderr, /^\/.*: /m, '欄の場所を持つ外れの行');
  }
  fs.writeFileSync(sel, '{');
  assert.equal(run(d).status, 1);
});

test('承認の番号が一覧にないか、番号が指紋か規則と食い違うと、承認を使わずに 5 になり、外れの行と理由を出す', { skip: AJV_SKIP }, () => {
  const d = make('報告まで');
  select(d, { fix: [point(d, 1), point(d, 1, { number: 9 })] });
  const r = run(d);
  assert.equal(r.status, 5);
  assert.ok(r.stdout.startsWith('前の承認は使わない: ') && r.stdout.includes('同じ指摘を指さない'), r.stdout);
  // つながりの確かめが、外れた番号の欄の場所を出すことを確かめるため
  assert.match(r.stderr, /\/fix\/1\/number: 値 9 が/);
  select(d, { skip: [point(d, 2, { number: 8, reason: '理由' })] });
  const r2 = run(d);
  assert.equal(r2.status, 5);
  // 直さない番号の欄も、同じ形で出すことを確かめるため
  assert.match(r2.stderr, /\/skip\/0\/number: 値 8 が/);
  // 番号 1 と規則はどちらも一覧にあるが、別の規則の指摘を指す
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify(toSarif([legacyItem(1, '直す'), legacyItem(2, '直す', { rule_id: 'Layout-01' })])));
  select(d, { fix: [point(d, 1, { ruleId: 'Layout-01' })] });
  const r3 = run(d);
  assert.equal(r3.status, 5);
  assert.ok(r3.stderr.includes('/fix/0: 番号 1 の指紋と規則が、一覧の指摘 1 と合わない(同じ指紋と規則の指摘: 2)'), r3.stderr);
});

test('承認の番号が一覧にあってもなくても、終わったあとに一時フォルダが残らない', { skip: AJV_SKIP }, () => {
  for (const [fix, code] of [[1, 0], [9, 5]]) {
    const d = make('報告まで');
    select(d, { fix: [point(d, 1, { number: fix })] });
    const TMPDIR = fs.mkdtempSync(path.join(base, 'tmpdir-'));
    const r = spawnSync(process.execPath, [script, 'find-selection', d], { encoding: 'utf8', env: { ...process.env, TMPDIR } });
    assert.equal(r.status, code, r.stderr);
    if (code === 5) assert.ok(r.stdout.includes('同じ指摘を指さない'), r.stdout);
    assert.deepEqual(fs.readdirSync(TMPDIR), []);
  }
});

test('最も大きい回の調べ直しの結果.json と同じフォルダの選択のファイルを探す(回は数で比べる)', { skip: AJV_SKIP }, () => {
  const d = make('報告まで');
  for (const n of [9, 10]) { fs.mkdirSync(path.join(d, `調べ直し-${n}`)); fs.writeFileSync(path.join(d, `調べ直し-${n}`, '調べ直しの結果.json'), list([n])); }
  const r10 = path.join(d, '調べ直し-10');
  select(r10, { fix: [point(r10, 10, {}, '調べ直しの結果.json')], skip: [] }, [], '調べ直しの結果.json');
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${path.join(r10, '直す指摘の選択.json')}\n`);
});

test('引数がないか、一覧を読めないフォルダのときは 2 になる', () => {
  const r = run();
  assert.equal(r.status, 2);
  twoLines(r);
  const r2 = run(path.join(base, 'ない'));
  assert.equal(r2.status, 2);
  twoLines(r2);
});

test('想定外の誤りも、終了コード 2 と標準エラーの 2 行で終わり、一時フォルダを残さない', { skip: AJV_SKIP }, () => {
  const d = make('報告まで');
  select(d);
  // 一覧の版を計算する処理が誤りを投げるようにして、想定外の誤りを起こす
  const breaker = path.join(base, '誤りを起こす.cjs');
  fs.writeFileSync(breaker, "require('node:crypto').createHash = () => { throw new Error('壊した'); };");
  const TMPDIR = fs.mkdtempSync(path.join(base, 'tmpdir-'));
  const r = spawnSync(process.execPath, ['--require', breaker, script, 'find-selection', d], { encoding: 'utf8', env: { ...process.env, TMPDIR } });
  assert.equal(r.status, 2, r.stderr);
  assert.ok(r.stderr.includes('想定外の誤り') && r.stderr.trim().split('\n').length === 2, r.stderr);
  twoLines(r);
  assert.deepEqual(fs.readdirSync(TMPDIR), []);
});

test('シンボリックリンク越しに実行しても、選択のファイルのパスを出して 0 になる', { skip: AJV_SKIP }, () => {
  const d = make('報告まで');
  select(d);
  const link = path.join(base, 'リンク');
  // スキルのフォルダへのリンクから ../../共通 をたどると、字の計算でリンクの隣になるので、スキルの置き場ごとリンクする
  fs.symlinkSync(path.join(HERE, '..', '..', '..'), link, 'dir');
  const r = spawnSync(process.execPath, [path.join(link, 'fixing-ui-against-design-md', 'scripts', '../../共通/scripts/shared', 'e2eを動かす.mjs'), 'find-selection', d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${path.join(d, '直す指摘の選択.json')}\n`);
});
