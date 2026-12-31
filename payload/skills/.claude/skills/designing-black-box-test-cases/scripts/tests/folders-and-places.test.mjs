#!/usr/bin/env node
// 目的: 出力先のフォルダの決め方、確定した置き場から読む設計書の見出し、委任先に渡すテストケースの表、仕様の決まりの「挙げた人」の欄、HTML の同じ名前の資料の表示と、空白、日本語、かっこ、#、% を含むフォルダで、受注のあとに返品を作っても受注の出力が変わらないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../ の各スクリプト、../../references/途中の結果.schema.json、./scenario-fixtures.js、./pipeline-helpers.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import スキル from '../../../共通/scripts/スキル.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { scenarioJson, withCases } = require('./scenario-fixtures.js');
const { casesPart } = require('./pipeline-helpers.js');
const script = (name) => path.join(here, '..', name);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'folders-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 空白、日本語、かっこ、#、% を含む作業フォルダ
const root = path.join(tmp, '作業 フォルダ (新) #1 50%');
fs.mkdirSync(root, { recursive: true });
const { argv, pickBaseRoute } = await import('./呼び方.mjs');
const run = (name, ...args) => spawnSync(process.execPath, argv(path.join(here, '..'), name, args), { encoding: 'utf8', cwd: root });
const decide = (out, stage, scn) => run('../../共通/scripts/shared/書き出す.mjs', '決まり/まとめ.sql/出力先のフォルダ.sql', ...(out === undefined ? [] : ['出力先:=' + out]), ...(stage === undefined ? [] : ['工程:=' + stage]), ...(scn === undefined ? [] : ['シナリオ=' + scn]));
const ok = (r) => { assert.equal(r.status, 0, r.stderr + r.stdout); return r.stdout; };
const put = (rel, value) => { const p = path.resolve(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof value === 'string' ? value : JSON.stringify(value)); return p; };

test('出力先のフォルダは、単体はそのまま、結合と総合は業務の名前のフォルダになる。シナリオの JSON がそこに無いときと、業務の名前が無いときは止まる', () => {
  const S = scenarioJson('結合');
  const scn = put('out/受注/シナリオ-結合.json', S);
  assert.equal(ok(decide('docs/', '単体')), 'docs\n');
  assert.equal(ok(decide('out', '結合', scn)), path.join('out', '受注') + '\n');
  const other = decide('out/受注', '結合', scn);
  assert.equal(other.status, 1);
  assert.match(other.stderr, /^理由: .*\nユーザーが次にすること: /);
  delete S.入力の定義;
  const old = decide('old', '総合', put('old/シナリオ-総合.json', S));
  assert.equal(old.status, 1);
  assert.match(old.stderr, /作り直して/);
  assert.equal(decide('out', '結合').status, 2);
  assert.equal(decide().status, 2);
});

test('確定した置き場から、読む設計書の見出しと行の範囲を出す。置き場に無い見出しは出さない', () => {
  put('設計 (新) #1 50%/受注の画面.md', '# 受注の画面\n\n## 入力\n\n受注の数を入れる。\n\n## 一覧\n\n受注を並べる。\n');
  const S = scenarioJson('結合');
  S.確定した置き場 = [{ 情報: '画面', 種類: '詳細設計', ファイル: '設計 (新) #1 50%/受注の画面.md', 見出し: '入力', 行の範囲: '3-5' }];
  const out = JSON.parse(ok(run('places-to-headings.mjs', put('places/シナリオ-結合.json', S), root)));
  assert.deepEqual(out.map((h) => [h.ファイル, h.見出し, h.行の範囲]), [['設計 (新) #1 50%/受注の画面.md', '入力', '3-6']]);
});

test('委任先に渡すテストケースの表は、途中の結果の JSON の全件を 1 行ずつ持つ', () => {
  const one = (id) => ({ ID: id, 対象: '処理：受注', テスト観点: '観点', 確かめること: 'a | b', 前提条件: '受注が\n0 件', 準備: 'なし', 手順: [{ 手順: '入れる。', 期待結果: '' }, { 手順: '押す。', 期待結果: '登録される。' }] });
  const table = path.join(root, '表 #1.md');
  ok(run('make-case-table.mjs', put('5-2.json', { 決まりと突き合わせたテストケース: [one('TC-001'), one('TC-002')] }), table));
  const lines = fs.readFileSync(table, 'utf8').trimEnd().split('\n');
  assert.equal(lines.length, 4);
  assert.equal(lines[2], '| TC-001 | 処理：受注 | 観点 | a \\| b | 受注が 0 件 | なし | 1. 入れる。 2. 押す。 | 2. 登録される。 |');
  ok(run('make-case-table.mjs', put('5-5.json', { 期待結果の漏れを見たテストケース: [] }), table));
  assert.equal(fs.readFileSync(table, 'utf8'), 'なし\n');
  assert.equal(run('make-case-table.mjs', put('bad.json', {}), table).status, 1);
  assert.equal(run('make-case-table.mjs').status, 2);
});

test('途中の結果の仕様の決まりは、挙げた人(2 人か 1 人)を持つ', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'references', '途中の結果.schema.json'), 'utf8'));
  const rule = schema.$defs.仕様の決まり;
  assert.ok(rule.required.includes('挙げた人'));
  assert.deepEqual(rule.properties.挙げた人.enum, ['2 人', '1 人']);
});

// 業務 1 つ分の、テストケースの JSON と HTML を、出力先の下の業務の名前のフォルダに書く
const make = (business) => {
  const S = scenarioJson('結合');
  S.入力の定義.業務の名前 = business;
  const scn = put(path.join('out #1', business, 'シナリオ-結合.json'), S);
  for (const r of S.節.業務の資料への指摘) {
    const at = path.join(path.dirname(scn), r.ファイル);
    if (!fs.existsSync(at)) put(at, Array.from({ length: 60 }, (_, i) => (i + 1 === r.行 ? r.引用 : (i + 1) + ' 行目の文')).join('\n') + '\n');
  }
  const folder = ok(decide('out #1', '結合', scn)).trimEnd();
  const part1 = path.join(root, 'part', business, 'part1.json');
  ok(run('take-scenario-parts.js', scn, part1, '--chosen', 'すべての候補'));
  const json = path.join(root, folder, 'テストケース-結合.json');
  ok(run('write-test-cases-json.js', json, part1, put(path.join('part', business, 'cases.json'), casesPart(withCases('結合')))));
  const html = path.join(root, folder, 'テスト仕様書-結合.html');
  ok(run('../../共通/scripts/shared/HTMLを作る.mjs', script('shared/テスト仕様書/画面.json'), json, html));
  return path.join(root, folder);
};
const snapshot = (dir) => Object.fromEntries(fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort().map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));

test('空白、日本語、かっこ、#、% を含むフォルダで書け、受注のあとに返品を作っても受注の出力は変わらない', () => {
  const first = make('受注');
  const before = snapshot(first);
  assert.ok(before['テストケース-結合.json'] && before['テスト仕様書-結合.html']);
  const second = make('返品');
  assert.notEqual(second, first);
  assert.ok(fs.existsSync(path.join(second, 'テスト仕様書-結合.html')));
  assert.deepEqual(snapshot(first), before);
});

test('HTML は、同じ名前の資料を、見分けが付くところまで上のフォルダを付けて出す', () => {
  const J = JSON.parse(fs.readFileSync(path.join(here, '見本の JSON', 'テストケース-単体.json'), 'utf8'));
  const old = J.テストベース[0];
  const other = '/資料 (新)/返品 業務/' + path.basename(old);
  J.節.テストベースへの指摘[0].問題 = other + ' と ' + J.節.テストベースへの指摘[0].問題;
  J.テストベース.push(other);
  J.節.読んだ範囲.ファイル.push({ ...J.節.読んだ範囲.ファイル[0], テストベースのファイル: other });
  const html = path.join(root, 'same', 'a.html');
  ok(run('../../共通/scripts/shared/HTMLを作る.mjs', script('shared/テスト仕様書/画面.json'), put('same/テストケース-単体.json', J), html));
  const out = fs.readFileSync(html, 'utf8');
  assert.ok(out.includes('<li>' + old.split('/').slice(-2).join('/') + '</li>'), '元の資料');
  const shown = other.split('/').slice(-2).join('/');
  assert.ok(out.includes('<li>' + shown + '</li>'), '返品の資料');
  assert.ok(out.includes(shown + ' と '), '文の中の資料');
  // <script> の中の元のデータは、全部のパスを持つので外して見る
  assert.ok(!out.replace(/<script[\s\S]*?<\/script>/g, '').includes('資料 (新)'), '画面の文の中に、上のフォルダの全部を出さない');
});

test('テストの種類が「シナリオテストだけ」の、1 シナリオ 1 件のテストケースは、束ねて書く確かめ、つながりの確かめ、工程の範囲の確かめを通る', () => {
  const S = scenarioJson('結合');
  S.テストの決めごと = S.テストの決めごと.map((d) => (d.決めごと === 'テストの種類' ? { ...d, 値: 'シナリオテストだけ', 根拠: '定義' } : d));
  const scn = put('only/シナリオ-結合.json', S);
  for (const r of S.節.業務の資料への指摘) put(path.join('only', r.ファイル), Array.from({ length: 60 }, (_, i) => (i + 1 === r.行 ? r.引用 : (i + 1) + ' 行目の文')).join('\n') + '\n');
  const J = withCases('結合');
  const all = J.テストケース;
  const ids = new Map();
  J.テストケース = pickBaseRoute(S).シナリオ.map((r, i) => {
    const mine = all.filter((c) => c.シナリオ === r.ID);
    const ID = 'TC-00' + (i + 1);
    for (const c of mine) ids.set(c.ID, ID);
    return { ...mine[0], ID, 対象: r.テストする対象[0], テストの種類: 'シナリオテスト(画面の業務の流れ)', 先に行うテストケース: [], 手順: mine.flatMap((c) => c.手順) };
  });
  // 節が指す ID を、まとめたあとの ID に置き換える
  const renamed = (list) => [...new Set(list.map((id) => ids.get(id) || id))];
  for (const row of J.節.網羅) row.テストケース = renamed(row.テストケース);
  for (const row of J.節.トレーサビリティ) row.テストケース = renamed(row.テストケース);
  J.節.今回の状態.これまでに振った最大の番号.TC = J.テストケース.length;
  const part1 = path.join(root, 'only', 'part1.json');
  ok(run('take-scenario-parts.js', scn, part1, '--chosen', 'すべての候補'));
  const json = path.join(root, 'only', 'テストケース-結合.json');
  ok(run('write-test-cases-json.js', json, part1, put('only/cases.json', casesPart(J))));
  ok(run('check-scenario-links.js', json));
  ok(run('../../共通/scripts/shared/書き出す.mjs', '決まり/まとめ.sql/工程の範囲.sql', `対象=${json}`));
});

test('テストケースの JSON は、シナリオの JSON の形にある足りない箇所の種類の全部を受けて、HTML に出す', () => {
  const load = (name) => JSON.parse(fs.readFileSync(スキル.part(path.join(here, '..', '..', 'references', name)), 'utf8'));
  const kinds = load('シナリオの JSON の形.schema.json').$defs.足りない箇所の行.properties.種類.enum;
  assert.deepEqual(load('テストケースの JSON の形.schema.json').properties.節.properties.足りない箇所.items.properties.種類.enum, kinds);
  const S = scenarioJson('結合');
  const row = S.節.足りない箇所[0];
  S.節.足りない箇所 = kinds.map((kind) => ({ ...row, 種類: kind, 名前: kind + 'の行' }));
  const scn = put('kinds/シナリオ-結合.json', S);
  for (const r of S.節.業務の資料への指摘) put(path.join('kinds', r.ファイル), Array.from({ length: 60 }, (_, i) => (i + 1 === r.行 ? r.引用 : (i + 1) + ' 行目の文')).join('\n') + '\n');
  const part1 = path.join(root, 'kinds', 'part1.json');
  ok(run('take-scenario-parts.js', scn, part1, '--chosen', 'すべての候補'));
  const J = withCases('結合');
  const cases = casesPart(J);
  delete cases.節.足りない箇所;
  const json = path.join(root, 'kinds', 'テストケース-結合.json');
  ok(run('write-test-cases-json.js', json, part1, put('kinds/cases.json', cases)));
  const html = path.join(root, 'kinds', 'a.html');
  ok(run('../../共通/scripts/shared/HTMLを作る.mjs', script('shared/テスト仕様書/画面.json'), json, html));
  const out = fs.readFileSync(html, 'utf8');
  for (const kind of ['業務の名前', '情報の項目']) assert.ok(out.includes(kind + ': ' + kind + 'の行'), kind);
});

test('出力先のフォルダの行は、直下のほかのファイルを確かめから外す注記を持つ', async () => {
  const { readFileSync } = await import('node:fs');
  const row = readFileSync(new URL('../../SKILL.md', import.meta.url), 'utf8').split('\n').find((l) => l.startsWith('| 出力先のフォルダ | フォルダ |'));
  assert.ok(row.includes('(既にあるファイルと並べて書く)'), row);
});

test('画面の項目と操作の名前と状態の値の置き場は、テストケースを書くときに読む見出しに出て、使い方が入力の読み方にある', () => {
  put('docs/言葉.md', '# 画面の項目\n\n- 登録ボタン\n\n# 状態の値\n\n- 承認済み\n');
  const json = put('out/言葉/シナリオ-結合.json', { 確定した置き場: [
    { 情報: '画面の項目と操作の名前', 種類: '詳細設計', ファイル: 'docs/言葉.md', 見出し: '画面の項目' },
    { 情報: '状態の値', 種類: '詳細設計', ファイル: 'docs/言葉.md', 見出し: '状態の値' },
  ] });
  const got = JSON.parse(ok(run('places-to-headings.mjs', json, root)));
  assert.deepEqual(got.map((h) => [h.情報, h.行の範囲]), [[['画面の項目と操作の名前'], '1-4'], [['状態の値'], '5-7']]);
  const rule = fs.readFileSync(path.join(here, '..', '..', 'references', 'シナリオからのテストケースの作り方.md'), 'utf8');
  for (const name of ['画面の項目と操作の名前', '状態の値']) assert.ok(rule.includes(name), name);
});
