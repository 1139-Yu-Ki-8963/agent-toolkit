#!/usr/bin/env node
// 目的: check-decision-results.mjs が、5 つの結果の JSON の形、根拠の引用、件数、食い違いの外れを、終了コード 1 と標準エラーで返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-decision-results.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SHAPES, UNDECIDED } from '../check-decision-results.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-decision-results.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'decision-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); return p; };
const repo = path.join(tmp, 'app');
const md = w(path.join(tmp, 'cases.md'), '| ID | 前提条件 |\n|---|---|\n| TC-001 | a |\n| TC-002 | b |\n');
w(path.join(repo, 'README.md'), '# app\n');
w(path.join(repo, 'src', 'a.ts'), 'export const label = "確定";\n');
w(path.join(repo, 'e2e', 'e2e.config.ts'), "web({ locale: 'ja-JP' })\n");
w(path.join(repo, 'e2e', 'lib', 'users.mjs'), 'const ADDED_IN_TEST = false;\n');
const run = (kind, obj, withMd = true) => {
  const j = w(path.join(tmp, `r-${Math.random()}.json`), JSON.stringify(obj));
  return spawnSync(process.execPath, [script, kind, repo, j, ...(withMd ? [md] : [])], { encoding: 'utf8' });
};
const ev = { file: 'src/a.ts', line: 1, quote: 'label' };

test('survey: 土台の実行で、リポジトリの直下の標準の文書がすべて挙がっていれば合格する', () => {
  const base = { 実行の種類: '土台の実行', 工程: '土台', '元の md の絶対パス': 'なし', 場所のファイルのパス: 'なし', 標準の文書: ['README.md'], 読まなかった範囲: [] };
  assert.equal(run('survey', base, false).status, 0);
  const r = run('survey', { ...base, 標準の文書: [] }, false);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /標準の文書が、リポジトリの直下にあるファイル/);
});

test('survey: md ありの実行は、場所のファイルのパスが決まった形でないと外れる', () => {
  const ok = { 実行の種類: 'md ありの実行', 工程: '結合', '元の md の絶対パス': md, 場所のファイルのパス: path.join(repo, 'e2e', 'cases', '結合', 'テストケースの場所.txt'), 標準の文書: ['README.md'], 読まなかった範囲: [] };
  assert.equal(run('survey', ok, false).status, 0);
  assert.equal(run('survey', { ...ok, 場所のファイルのパス: '/x' }, false).status, 1);
});

const row = (ID, 作るデータ = 'なし') => (作るデータ === 'なし'
  ? { ID, 作るデータ, 作るとき: 'なし', 消すとき: 'なし', 消し方: 'なし', 読むデータ: 'なし', fixture: 'なし' }
  : { ID, 作るデータ, 作るとき: 'テストの前', 消すとき: 'テストのあと', 消し方: '名前の頭で消す', 読むデータ: '件数', fixture: 'f', 根拠: ev });

test('plan: ID が元の md と同じで、根拠の引用が行にあれば合格し、引用が違うと外れる', () => {
  assert.equal(run('plan', { 行: [row('TC-001'), row('TC-002', '会員')] }).status, 0);
  const bad = run('plan', { 行: [row('TC-001'), { ...row('TC-002', '会員'), 根拠: { ...ev, quote: '存在しない字' } }] });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /引用/);
  assert.equal(run('plan', { 行: [row('TC-001')] }).status, 1);
});

test('plan: 作るデータが「なし」なのに消し方が「なし」でないと外れる', () => {
  const r = run('plan', { 行: [{ ...row('TC-001'), 消し方: '消す' }, row('TC-002')] });
  assert.equal(r.status, 1);
});

test('prep: locale の引用と ADDED_IN_TEST が合えば合格し、食い違うと外れる', () => {
  const ok = { 決めたファイル: ['e2e.config.ts', 'lib/users.mjs'], 中身: {}, addedInTest: false, locale: { value: 'ja-JP', file: 'e2e.config.ts', line: 1, quote: "locale: 'ja-JP'" } };
  assert.equal(run('prep', ok, false).status, 0);
  assert.equal(run('prep', { ...ok, addedInTest: true }, false).status, 1);
  assert.equal(run('prep', { ...ok, 決めたファイル: ['lib/ない.ts'] }, false).status, 1);
  assert.equal(run('prep', { ...ok, 中身: undefined }, false).status, 1);
});

test('prep: まだ書いていないファイルは、欄「中身」の決めた全文で確かめる', () => {
  const decided = { 'lib/新しい.ts': 'export const a = 1;\n', 'e2e.config.ts': "x\nweb({ locale: 'en-US' })\n", 'lib/users.mjs': 'const ADDED_IN_TEST = true;\n' };
  const ok = { 決めたファイル: Object.keys(decided), 中身: decided, addedInTest: true, locale: { value: 'en-US', file: 'e2e.config.ts', line: 2, quote: "locale: 'en-US'" } };
  assert.equal(run('prep', ok, false).status, 0, run('prep', ok, false).stderr);
  const r = run('prep', { ...ok, addedInTest: false, locale: { ...ok.locale, line: 1 } }, false);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /addedInTest が lib\/users\.mjs の ADDED_IN_TEST\(true\)と違う/);
  assert.match(r.stderr, /e2e\.config\.ts の 1 行目が、引用/);
});

test('draft: 不一致は根拠とアプリの実際が要り、値を決めていない行に試しを書くと外れる', () => {
  const ok = { 行: [{ ID: 'TC-001', 種類: '一致', アプリの実際: 'なし', 試しを書く: true }, { ID: 'TC-002', 種類: '不一致', アプリの実際: '確定と出る', 根拠: ev, 試しを書く: true }] };
  assert.equal(run('draft', ok).status, 0);
  const noEv = { 行: [ok.行[0], { ...ok.行[1], 根拠: undefined }] };
  assert.equal(run('draft', noEv).status, 1);
  const tried = { 行: [{ ...ok.行[0], 種類: '値を決めていない' }, ok.行[1]] };
  assert.equal(run('draft', tried).status, 1);
});

const needsMd = w(path.join(tmp, 'needs.md'), '| ID | 前提条件 |\n|---|---|\n| TC-001 | だれ: 北店の店員。画面: 一覧(/list)。データ: 注文が 1 件ある。 |\n| TC-002 | だれ: 倉庫係か仮-1。画面: 一覧(/list)。データ: なし。 |\n');
const runNeeds = (obj) => spawnSync(process.execPath, [script, 'needs', repo, w(path.join(tmp, `n-${Math.random()}.json`), JSON.stringify(obj)), needsMd], { encoding: 'utf8' });
const needsOk = {
  利用者: [{ 呼び名: '北店の店員', 役割: '店員', 所属: '北店', ID: ['TC-001'], 作らない: false }, { 呼び名: '倉庫係か仮-1', 役割: '倉庫係', 所属: 'なし', ID: ['TC-002'], 作らない: true }],
  データ: [{ 文: '注文が 1 件ある', ID: ['TC-001'], 作らない: false }],
  役割か所属を決めていない行: [{ ID: 'TC-001', 元の文: 'だれ: 北店の店員。', 直す案: 'だれ: 北店の店長。', 根拠: 'テストケースが役割か所属を決めていない。docs/x.md:1' }],
};

test('needs: 呼び名と文が元の md にあり、ID が元の md の ID で、仮-番号の組だけが作らないなら合格する', () => {
  assert.equal(runNeeds(needsOk).status, 0, runNeeds(needsOk).stderr);
});

test('needs: md にない呼び名、呼び名の外の役割、ない ID、仮-番号の作らないの食い違い、根拠の頭の違いで外れる', () => {
  const bad = structuredClone(needsOk);
  bad.利用者[0].呼び名 = '南店の店員';
  bad.利用者[1].作らない = false;
  bad.データ[0].ID = ['TC-009'];
  bad.役割か所属を決めていない行[0].根拠 = '役割がない';
  const r = runNeeds(bad);
  assert.equal(r.status, 1);
  for (const x of [/呼び名「南店の店員」が元の md にない/, /仮-番号を持つ呼び名だけ/, /ID TC-009 が元の md の ID にない/, /根拠が「テストケースが役割か所属を決めていない。」で始まらない/]) assert.match(r.stderr, x);
});

test('呼び出しの誤りは終了コード 2 で止まる', () => {
  assert.equal(spawnSync(process.execPath, [script, 'x', repo, 'a'], { encoding: 'utf8' }).status, 2);
  assert.equal(run('plan', { 行: [] }, false).status, 2);
  assert.equal(run('needs', needsOk, false).status, 2);
});

test('結果が「決まらない」を持つと、終了コード 1 と、決まらない欄の名前を出す', () => {
  const s = run('survey', { 実行の種類: UNDECIDED, 工程: '結合', 標準の文書: [], 読まなかった範囲: [] }, false);
  assert.equal(s.status, 1);
  assert.match(s.stderr, /実行の種類: 値が「決まらない」/);
  const d = run('draft', { 行: [{ ID: 'TC-001', 種類: UNDECIDED, 試しを書く: false }, { ID: 'TC-002', 種類: '一致', アプリの実際: 'なし', 試しを書く: true }] });
  assert.equal(d.status, 1);
  assert.match(d.stderr, /行\[0\]\.種類: 値が「決まらない」/);
});

test('失敗の文は、直す箇所と直し方を持つ', () => {
  const r = run('plan', { 行: [row('TC-001'), { ...row('TC-002', '会員'), 根拠: { ...ev, quote: '存在しない字' } }] });
  assert.equal(r.status, 1);
  for (const line of r.stderr.trim().split('\n')) assert.match(line, /^行 TC-002 の根拠: .+\(直し方: .+\)$/);
});

test('SHAPES の閉じた選択肢は、リファレンスの章の形と同じ語を持つ', () => {
  const ref = fs.readFileSync(path.join(path.dirname(script), '..', 'references', '決めた結果の JSON の形.md'), 'utf8');
  const chapters = ref.split(/^## /m).slice(1);
  assert.equal(chapters.length, 5);
  for (const c of chapters) assert.ok(c.includes(UNDECIDED), c.split('\n')[0]);
  for (const v of [...SHAPES.survey.実行の種類, ...SHAPES.draft.種類, SHAPES.needs.所属なしの値, SHAPES.needs.決めていない行の根拠の頭]) assert.ok(ref.includes(`「${v}」`), v);
});
