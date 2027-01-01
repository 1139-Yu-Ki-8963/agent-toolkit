#!/usr/bin/env node
// 目的: read-preparation-info.mjs が、空の字の値を持つ前の版の準備情報を今の形に直し、部品の件の外れだけを出すかを確かめる
// 引数: なし
// 読むもの: 1 つ上のフォルダの read-preparation-info.mjs と 確かめる.mjs の形、references/準備情報.schema.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は全件合格、1 は 1 件以上失敗
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fillEmpty, partProblems, EMPTY_BEFORE } from '../../../共通/scripts/read-preparation-info.mjs';
import { runShape as run } from '../../../共通/scripts/shared/確かめる.mjs';

const own = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'references', '準備情報.schema.json');
// スキルの references/ にないときは、共通/ にまとまった 1 つを読む
const schemaFile = fs.existsSync(own) ? own : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '共通', 'references', '準備情報.schema.json');
const schema = JSON.parse(fs.readFileSync(schemaFile, 'utf8'));
// 形のファイルのすべての欄を持つ値を作る。決まった形を持たない字は、前の版が書けた空の字にする
const KEEP = { '^[a-z0-9][a-z0-9-]*$': 'a', '^[0-9a-f]{12}$': '0123456789ab', '^B[0-9]{3,}$': 'B001', '^J[0-9]{3,}$': 'J001' };
function every(raw) {
  const n = raw.$ref ? { ...raw.$ref.slice(2).split('/').reduce((o, k) => o[k], schema), ...raw } : raw;
  if (n.oneOf) return every(n.oneOf[0]);
  if (n.type === 'object') return Object.fromEntries(Object.entries(n.properties).map(([k, v]) => [k, every(v)]));
  if (n.type === 'array') return [every(n.items)];
  if (n.type === 'integer') return 1;
  if (n.enum) return n.enum[0];
  // 決まった形の欄には、その形に合う値を入れる(空の字は、形の外れになるため)
  if (n.pattern) return KEEP[n.pattern] ?? ['なし', '未確認', 'テストの中で作る'].find((s) => new RegExp(n.pattern, 'u').test(s));
  return '';
}
const shapeOf = (data) => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-preparation-info-'));
  try { const p = path.join(dir, 'a.json'); fs.writeFileSync(p, JSON.stringify(data)); return run(schemaFile, p); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};

// 空の字の準備情報を埋めたあとに、空のまま残る欄の場所
const asIs = (data) => { const out = []; (function walk(v, at) { if (v === '') out.push(at); else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], [...at, k]); })(fillEmpty(data).data, []); return out; };
const set = (data, at, value) => { let o = data; for (const k of at.slice(0, -1)) o = o[k]; o[at.at(-1)] = value; };

test('URL、パス、コマンド、DB の問い合わせ、消す行の条件は、文で埋めずに空のまま残し、形の確かめに値がないと出す', () => {
  const old = every(schema);
  const left = asIs(old).map((at) => at.join('.'));
  for (const want of ['ログイン.urls.loginUrl.value', 'ログイン.urls.homeUrl.value', '環境.processes.0.start', '環境.processes.0.cwd', '環境.processes.0.stop', '画面.screens.0.url', '画面.caseScreens.0.url', '画面.language.locale.value', 'データ.db.command.value', 'データ.db.marker.value', 'データ.counting.listQuery.value', 'データ.counting.dbFile.value', 'データ.cleanupRows.0.name', 'データ.cleanupRows.0.value', 'データ.kinds.0.remove', 'テストの実行.commands.0.command', 'テストの実行.commands.0.cwd']) assert.ok(left.includes(`categories.${want}`), want);
  assert.equal(shapeOf(fillEmpty(old).data).code, 1);
  // 立てて止める形では、起動済みの環境の URL を接続に使わないので、埋める
  assert.equal(left.includes('categories.環境.shape.runningUrl.value'), false);
  old.categories.環境.shape.shape.value = '起動済みのテスト専用の環境を使う';
  assert.equal(fillEmpty(old).data.categories.環境.shape.runningUrl.value, '');
});

test('アプリの作りによって値がないのが正しい欄は、その作りのときだけ「なし」を入れて止めない', () => {
  const old = every(schema);
  const c = old.categories;
  c.データ.kinds[0].name = '未読の通知がない';
  c.ログイン.elements = [];
  c.ログイン.facts = [];
  // 役割の行があるアプリはログインを持つので、URL を「なし」にしない
  assert.equal(fillEmpty(old).data.categories.ログイン.urls.loginUrl.value, '');
  c.アカウント.roles = [];
  let now = fillEmpty(old).data.categories;
  assert.deepEqual([now.ログイン.urls.loginUrl.value, now.ログイン.urls.homeUrl.value, now.環境.shape.runningUrl.value], ['なし', 'なし', 'なし']);
  assert.deepEqual([now.データ.kinds[0].create, now.データ.kinds[0].remove, now.データ.kinds[0].count], ['なし', 'なし', '']);
  assert.equal(now.データ.counting.dbFile.value, '');
  // 「なし」を入れた欄は、欄の場所と理由を 1 件ずつ返す
  const { none, filled } = fillEmpty(old);
  const login = none.find((x) => x.at === '$.categories.ログイン.urls.loginUrl.value');
  assert.ok(login.reason.includes('ログインを持たないアプリとみなした(推測)'), login.reason);
  assert.ok(none.every((x) => x.reason && !filled.includes(x.at)));
  assert.equal(now.環境.processes[0].healthUrl, EMPTY_BEFORE);
  c.環境.shape.shape.value = '起動済みのテスト専用の環境を使う';
  now = fillEmpty(old).data.categories;
  assert.equal(now.データ.counting.dbFile.value, 'なし');
});

test('説明の欄が空の字の前の版の準備情報は、埋めると今の形に合う', () => {
  const old = every(schema);
  // 値をそのまま使う欄だけに、値を入れる
  for (const at of asIs(old)) set(old, at, 'x');
  // caseIds は、空の字の要素のほかに要素を持つ一覧、sources は、空の字だけの一覧とする
  for (const r of old.categories.データ.requiredData) r.caseIds = ['TC-001', ''];
  assert.equal(shapeOf(old).code, 1);
  const r = fillEmpty(old);
  assert.deepEqual(shapeOf(r.data), { code: 0, lines: [] });
  assert.equal(r.data.categories.ログイン.facts[0].value, EMPTY_BEFORE);
  assert.deepEqual(r.data.meta.sources, [EMPTY_BEFORE]);
  assert.deepEqual(r.data.categories.データ.requiredData[0].caseIds, ['TC-001']);
  assert.equal('ref' in r.data.categories.環境.facts[0], false);
  assert.ok(r.filled.includes('$.categories.ログイン.facts[0].value'));
  assert.deepEqual(fillEmpty(r.data), { data: r.data, filled: [], none: [] });
});
test('形にない欄と、型の違う値は、埋めずに残す', () => {
  const r = fillEmpty({ 前の欄: '', meta: { title: 1 }, categories: null });
  assert.deepEqual(r, { data: { 前の欄: '', meta: { title: 1 }, categories: null }, filled: [], none: [] });
});
test('部品の件の外れだけを出し、ほかの欄の外れは出さない。版「なし」は合う', () => {
  const item = { file: 'lib/orders.ts', template: 'なし', version: 'なし', wrote: '書いた', lastCheck: '未確認' };
  assert.deepEqual(partProblems({ meta: {}, プロジェクトが持つ部品: [item] }), []);
  const bad = partProblems({ meta: {}, プロジェクトが持つ部品: [{ ...item, lastCheck: 'たぶん合格' }] });
  assert.equal(bad.length, 1);
  assert.ok(bad[0].startsWith('/プロジェクトが持つ部品/0/lastCheck'));
});
