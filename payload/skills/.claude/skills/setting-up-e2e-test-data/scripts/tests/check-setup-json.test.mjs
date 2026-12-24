#!/usr/bin/env node
// 目的: check-setup-json.mjs が、テストケースの場所 JSON、テストデータの計画 JSON、突き合わせ JSON の、欄の抜け、空の値、決まった値の外の値、決まった欄の外の欄を外れにし、決まった形を通すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-setup-json.mjs と、同じフォルダの 見本の JSON/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePlace, validatePlan, validateMatching } from '../check-setup-json.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-setup-json.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-setup-json-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const clone = (o) => JSON.parse(JSON.stringify(o));
const cli = (kind, obj) => { const p = path.join(tmp, `${Math.random()}.json`); fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj)); return spawnSync(process.execPath, [script, kind, p], { encoding: 'utf8' }); };

// 架空のアプリ「注文の店」の、決まった形の見本
const PLACE = { 'テストケースの JSON': '/srv/work/docs/テスト/テストケース-結合.json' };
const PLAN = {
  工程: '結合',
  行: [
    { ID: 'TC-001', 作るデータ: '受付前の注文 1 件', 作るとき: 'テストの前', 消すとき: 'テストのあと', 消し方: '注文を消す', 読むデータ: '注文の状態を読む', fixture: 'pendingOrder' },
    { ID: 'TC-002', 作るデータ: 'なし', 作るとき: 'なし', 消すとき: 'なし', 消し方: 'なし', 読むデータ: 'なし', fixture: 'なし' },
  ],
  作らない理由: [{ ID: 'TC-002', 理由: '表示だけを確かめる。' }],
  fixtureごとの作るデータ: [{ fixture: 'pendingOrder', 作るデータ: '受付前の注文を作る。' }],
  決めた経緯: ['アプリの API を選んだ。'],
  アプリが書く表: ['orders'],
};
const MATCH = {
  工程: '結合',
  行: [
    { ID: 'TC-001', 種類: '一致', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: 'src/orders.ts:24' },
    { ID: 'TC-006', 種類: '不一致、値を決めていない', 扱い: '期待結果のまま書く', アプリの実際: '「取り消し済み」と出る', 不具合の候補: 'はい', つながり: '合う', 根拠: 'src/list.tsx:41' },
  ],
  テストケースの修正の提案: [
    { ID: 'TC-006', 元の文: '「取り消し」と出る。', 直す案: '「取り消し済み」と出る。', 根拠: 'docs/設計/注文.md:88', 承認: '未承認' },
    { ID: 'TC-001', 元の文: '店員', 直す案: '北店の店員', 根拠: 'テストケースが役割か所属を決めていない。決める値がない', 承認: 'する' },
  ],
};

test('決まった形の 3 つの JSON は外れがなく、CLI は終了コード 0 と「問題なし:」の行を出す', () => {
  assert.deepEqual(validatePlace(PLACE), []);
  assert.deepEqual(validatePlan(PLAN), []);
  assert.deepEqual(validateMatching(MATCH), []);
  for (const [kind, obj] of [['place', PLACE], ['plan', PLAN], ['matching', MATCH]]) {
    const r = cli(kind, obj);
    assert.equal(r.status, 0, r.stderr);
    // 出力が「問題なし」の行で始まることを確かめるため
    assert.match(r.stdout, /^問題なし: /);
  }
  // 行と提案が 0 件の突き合わせ(前の写しの初めの形)も受ける
  assert.deepEqual(validateMatching({ 工程: '結合', 行: [], テストケースの修正の提案: [] }), []);
});

test('場所の JSON: 欄の抜け、余りの欄、空の値、絶対パスでない値を外れにする', () => {
  // 空のオブジェクトで、欄の抜けのエラーが出ることを確かめるため
  assert.match(validatePlace({}).join('\n'), /テストケースの JSON: 欄がない/);
  // 余りの欄を持つと、決まった欄の外のエラーが出ることを確かめるため
  assert.match(validatePlace({ ...PLACE, 余り: 'x' }).join('\n'), /余り: 決まった欄の外の欄/);
  // 値が空だと、空の値のエラーが出ることを確かめるため
  assert.match(validatePlace({ 'テストケースの JSON': '' }).join('\n'), /空の値/);
  // 相対パスを渡すと、絶対パスでないエラーが出ることを確かめるため
  assert.match(validatePlace({ 'テストケースの JSON': 'docs/a.json' }).join('\n'), /絶対パスでない/);
  // 配列を渡すと、オブジェクトでないエラーが出ることを確かめるため
  assert.match(validatePlace([]).join('\n'), /オブジェクトでない/);
  assert.equal(cli('place', {}).status, 1);
});

test('テストデータの計画の JSON: 欄の抜け、空の値、決まった値の外の工程、余りの欄、重複した ID、行にない ID の理由を外れにする', () => {
  for (const k of ['工程', '行', '作らない理由', 'fixtureごとの作るデータ', '決めた経緯', 'アプリが書く表']) {
    const o = clone(PLAN); delete o[k];
    // 消した欄の名前を添えた欄の抜けのエラーが出ることを確かめるため
    assert.match(validatePlan(o).join('\n'), new RegExp(`${k}: 欄がない`), k);
  }
  for (const k of ['ID', '作るデータ', '作るとき', '消すとき', '消し方', '読むデータ', 'fixture']) {
    const gap = clone(PLAN); delete gap.行[0][k];
    // 行から消した欄の名前を添えたエラーが出ることを確かめるため
    assert.match(validatePlan(gap).join('\n'), new RegExp(`${k}: 欄がない`), `${k} の抜け`);
    const empty = clone(PLAN); empty.行[0][k] = '';
    // 行で空にした欄の名前を添えたエラーが出ることを確かめるため
    assert.match(validatePlan(empty).join('\n'), new RegExp(`${k}: 空の値`), `${k} の空`);
  }
  // 工程が決まった値の外だと、エラーが出ることを確かめるため
  assert.match(validatePlan({ ...clone(PLAN), 工程: '設計' }).join('\n'), /工程: 決まった値/);
  // 計画の余りの欄が、エラーになることを確かめるため
  assert.match(validatePlan({ ...clone(PLAN), 余り: 1 }).join('\n'), /余り: 決まった欄の外の欄/);
  const dup = clone(PLAN); dup.行[1].ID = 'TC-001';
  // 行の ID の重複が、エラーになることを確かめるため
  assert.match(validatePlan(dup).join('\n'), /ID TC-001 が重複/);
  const ghost = clone(PLAN); ghost.作らない理由[0].ID = 'TC-099';
  // 作らない理由が行にない ID を指すと、エラーが出ることを確かめるため
  assert.match(validatePlan(ghost).join('\n'), /行にない ID: TC-099/);
  const noWhy = clone(PLAN); noWhy.決めた経緯 = [];
  // 決めた経緯が空の配列だと、件数の足りないエラーが出ることを確かめるため
  assert.match(validatePlan(noWhy).join('\n'), /1 件以上が要る/);
  const emptyItem = clone(PLAN); emptyItem.アプリが書く表 = [''];
  // 表の名前が空の字だと、空の値のエラーが出ることを確かめるため
  assert.match(validatePlan(emptyItem).join('\n'), /空の値/);
  assert.equal(cli('plan', { ...clone(PLAN), 工程: '設計' }).status, 1);
});

test('突き合わせの JSON: 欄の抜け、空の値、決まった値の外の値(種類、扱い、不具合の候補、つながり、承認)、余りの欄を外れにする', () => {
  for (const k of ['工程', '行', 'テストケースの修正の提案']) {
    const o = clone(MATCH); delete o[k];
    // 突き合わせから消した欄の名前を添えたエラーが出ることを確かめるため
    assert.match(validateMatching(o).join('\n'), new RegExp(`${k}: 欄がない`), k);
  }
  for (const k of ['ID', '種類', '扱い', 'アプリの実際', '不具合の候補', 'つながり', '根拠']) {
    const gap = clone(MATCH); delete gap.行[0][k];
    // 突き合わせの行から消した欄の名前を添えたエラーが出ることを確かめるため
    assert.match(validateMatching(gap).join('\n'), new RegExp(`${k}: 欄がない`), `${k} の抜け`);
    const empty = clone(MATCH); empty.行[0][k] = '';
    assert.ok(validateMatching(empty).length > 0, `${k} の空`);
  }
  for (const k of ['ID', '元の文', '直す案', '根拠', '承認']) {
    const gap = clone(MATCH); delete gap.テストケースの修正の提案[0][k];
    // 提案の行から消した欄の名前を添えたエラーが出ることを確かめるため
    assert.match(validateMatching(gap).join('\n'), new RegExp(`${k}: 欄がない`), `提案の ${k} の抜け`);
    const empty = clone(MATCH); empty.テストケースの修正の提案[0][k] = '';
    assert.ok(validateMatching(empty).length > 0, `提案の ${k} の空`);
  }
  const kind = clone(MATCH); kind.行[0].種類 = '似ている';
  // 種類が決まった値の外だと、エラーが出ることを確かめるため
  assert.match(validateMatching(kind).join('\n'), /種類: 決まった値/);
  const kind2 = clone(MATCH); kind2.行[0].種類 = '一致、一致';
  // 種類の中の同じ値の重なりが、エラーになることを確かめるため
  assert.match(validateMatching(kind2).join('\n'), /種類 一致 が重複/);
  const handling = clone(MATCH); handling.行[0].扱い = 'アプリの実際に合わせて書く';
  // 扱いが決まった値の外だと、エラーが出ることを確かめるため
  assert.match(validateMatching(handling).join('\n'), /扱い: 決まった値/);
  const bug = clone(MATCH); bug.行[0].不具合の候補 = '割れたまま';
  // 不具合の候補が決まった値の外だと、エラーが出ることを確かめるため
  assert.match(validateMatching(bug).join('\n'), /不具合の候補: 決まった値/);
  const link = clone(MATCH); link.行[0].つながり = '割れたまま';
  // つながりが決まった値の外だと、エラーが出ることを確かめるため
  assert.match(validateMatching(link).join('\n'), /つながり: 決まった値/);
  for (const bad of ['', '空', 'はい', 'OK']) {
    const a = clone(MATCH); a.テストケースの修正の提案[0].承認 = bad;
    // 承認が決まった値の外だと、選べる値を添えたエラーが出ることを確かめるため
    assert.match(validateMatching(a).join('\n'), /承認: 決まった値\(未承認、する、しない\)/, `承認 ${bad}`);
  }
  for (const ok of ['未承認', 'する', 'しない']) {
    const a = clone(MATCH); a.テストケースの修正の提案[0].承認 = ok;
    assert.deepEqual(validateMatching(a), [], `承認 ${ok}`);
  }
  // 突き合わせの余りの欄が、エラーになることを確かめるため
  assert.match(validateMatching({ ...clone(MATCH), 余り: 1 }).join('\n'), /余り: 決まった欄の外の欄/);
  const dup = clone(MATCH); dup.行[1].ID = 'TC-001';
  // 突き合わせの行の ID の重複が、エラーになることを確かめるため
  assert.match(validateMatching(dup).join('\n'), /ID TC-001 が重複/);
  assert.equal(cli('matching', { ...clone(MATCH), 工程: '' }).status, 1);
});

test('CLI: JSON でない字は終了コード 1、引数の誤りは 2', () => {
  assert.equal(cli('plan', '# 計画\n').status, 1);
  assert.equal(spawnSync(process.execPath, [script, 'plan'], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [script, 'other', 'x.json'], { encoding: 'utf8' }).status, 2);
});

test('見本の JSON の 3 つの見本は、検査を通る', () => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '見本の JSON');
  for (const [kind, name, fn] of [['place', 'テストケースの場所.json', validatePlace], ['plan', 'テストデータの計画.json', validatePlan], ['matching', '突き合わせ.json', validateMatching]]) {
    const obj = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    assert.deepEqual(fn(obj), [], name);
    assert.equal(spawnSync(process.execPath, [script, kind, path.join(dir, name)], { encoding: 'utf8' }).status, 0, name);
  }
});
