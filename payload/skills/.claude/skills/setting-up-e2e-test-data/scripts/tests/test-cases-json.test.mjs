#!/usr/bin/env node
// 目的: ../共通/scripts/shared/まとめ.sql/テストケース.sql が designing-black-box-test-cases の同じ名前のファイルと 1 字も違わないことと、テストケースの JSON を読んで準備(場所の JSON、突き合わせ、準備の検査)ができることと、元のテストケースの JSON を書き換えないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の test-cases-json.mjs、shared/まとめ.sql/テストケース.sql、test-data.mjs、準備の検査/、designing-black-box-test-cases の shared/まとめ.sql/テストケース.sql と samples/テストケース-単体.json、このスキルと designing-black-box-test-cases の ../共通/references/テストケースの JSON の形.schema.json と ../共通/references/テストケースの JSON の形.つながり.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import スキル from '../../../共通/scripts/スキル.js';
import { casesTable, preconditionText, rowHaystack, tablesOf, validateCases } from '../../../共通/scripts/test-cases-json.mjs';
import { validCases } from './fixtures-json.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.join(here, '..');
const skills = path.join(here, '..', '..', '..');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'test-cases-json-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const node = (script, ...a) => spawnSync(process.execPath, [path.join(scripts, script), ...a], { encoding: 'utf8' });
const sha = (p) => crypto.createHash('sha256').update(スキル.read(p)).digest('hex');
const put = (p, obj) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2)); return p; };

test('shared/まとめ.sql/テストケース.sql は、designing-black-box-test-cases の同じ名前のファイルと 1 字も違わない', () => {
  const theirs = path.join(skills, 'designing-black-box-test-cases', 'scripts', 'shared', 'まとめ.sql/テストケース.sql');
  // 本体は 共通/ にまとまった。どちらのスキルも、自分の写しがなければ 共通/ の同じ名前の物を引く
  const found = (p) => (スキル.exists(p) ? p : path.join(skills, '共通', 'scripts', 'shared', 'まとめ.sql/テストケース.sql'));
  const ours = found(path.join(scripts, 'shared', 'まとめ.sql/テストケース.sql'));
  assert.ok(スキル.exists(found(theirs)), `${theirs} がない`);
  assert.equal(スキル.read(ours, 'utf8'), スキル.read(found(theirs), 'utf8'));
});

test('前提条件の 1 文は、役割、画面の名前と URL か仮の番号、事前のデータの内容から作る', () => {
  const c = (who, screen, data) => ({ 前提条件: { 実施する利用者: who, 開始する画面: screen, 事前のデータ: data } });
  const base = { 役割: '店員', 仮の番号: [] };
  assert.equal(preconditionText(c(base, { 名前: '注文の一覧', URL: '/orders', 仮の番号: [] }, { 内容: '注文が 1 件ある', 仮の番号: [] })), 'だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。');
  assert.equal(preconditionText(c(base, { 名前: '決済', URL: '', 仮の番号: [2, 4] }, { 内容: 'なし。', 仮の番号: [] })), 'だれ: 店員。画面: 決済(仮-2、仮-4)。データ: なし。');
  assert.equal(preconditionText(c({ 役割: '利用者', 仮の番号: [7] }, { 名前: 'なし(外部: 確認メール)', URL: '', 仮の番号: [] }, { 内容: 'リンクが 1 つある', 仮の番号: [3] })), 'だれ: 利用者(仮-7)。画面: なし(外部: 確認メール)。データ: リンクが 1 つある(仮-3)。');
  // 字に仮-番号がすでにあるときは、仮の番号を重ねて添えない
  assert.equal(preconditionText(c({ 役割: '利用者(作り方は仮-7)', 仮の番号: [7] }, { 名前: '一覧', URL: '/', 仮の番号: [] }, { 内容: 'なし', 仮の番号: [] })), 'だれ: 利用者(作り方は仮-7)。画面: 一覧(/)。データ: なし。');
});

test('テストケースの表の形は、ID、前提条件、つながる前の行、準備、番号付きの手順と期待結果を持ち、元の文を探す字に JSON の欄の字を含む', () => {
  // 番号付きの手順を持つテストケースの表を、JSON にして検査の材料にするため
  const obj = validCases('| ID | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|---|\n| TC-001 | だれ: 店員。画面: 一覧(/list)。データ: なし。 | なし | なし | 1. 開く。 2. 押す。 | 2. 出る。 |\n| TC-002 | だれ: 店長。画面: 詳細(/d)。データ: なし。 | TC-001 | 値: 3 | 1. 押す。 | 1. 出る。 |\n');
  const t = casesTable(obj);
  const col = (n) => t.cols.indexOf(n);
  assert.deepEqual(t.rows.map((r) => r[col('ID')]), ['TC-001', 'TC-002']);
  assert.equal(t.rows[0][col('つながる前の行')], 'なし');
  assert.equal(t.rows[1][col('つながる前の行')], 'TC-001');
  assert.equal(t.rows[0][col('手順')], '1. 開く。<br>2. 押す。');
  assert.equal(t.rows[0][col('期待結果')], '2. 出る。');
  assert.ok(rowHaystack(t.rows[1]).includes('値: 3') && rowHaystack(t.rows[1]).includes('店長'));
  assert.deepEqual(tablesOf(obj).map((x) => x.head), ['']);
  assert.deepEqual(validateCases(obj), []);
});

test('JSON のテストケースを読んで、形の確かめ、場所の JSON、突き合わせ、準備の検査が通り、元の JSON を書き換えない', () => {
  const app = path.join(tmp, 'app');
  fs.mkdirSync(app, { recursive: true });
  spawnSync('git', ['init', '-q', app]);
  const e2e = path.join(app, 'e2e');
  fs.mkdirSync(path.join(e2e, 'secrets'), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'secrets', 'users.env'), 'E2E_USER_CLERK_ID=clerk.k7q2\nE2E_USER_CLERK_ROLE=店員\nE2E_USER_CLERK_PASSWORD=Zq9-clerk-Xw7\n');
  // /orders/:id の形の画面を持つテストケースの表を、JSON にして材料にするため
  const src = validCases('| ID | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|---|\n| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | なし | 1. 開く。 2. 見る。 | 2. 注文が出る。 |\n| TC-002 | だれ: 店員。画面: 注文の詳細(/orders/:id)。データ: 注文が 1 件ある。 | TC-001 | なし | 1. 開く。 2. 見る。 | 2. 状態が出る。 |\n', '結合');
  const srcPath = put(path.join(tmp, 'docs', 'テストケース-結合.json'), src);
  const before = sha(srcPath);
  // 形の確かめ(2-5)
  let r = node('test-data.mjs', 'inspect', srcPath, app);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout)['行の ID'], ['TC-001', 'TC-002']);
  // 場所の JSON(4-4)
  r = node('test-data.mjs', 'place', srcPath, e2e);
  assert.equal(r.status, 0, r.stderr);
  const place = path.join(e2e, 'cases', '結合', 'テストケースの場所.json');
  assert.equal(JSON.parse(スキル.read(place, 'utf8'))['テストケースの JSON'], srcPath);
  assert.equal(spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '確かめる.mjs'), path.join(scripts, '..', 'references', 'まとめ.sql/準備の3つのJSON.sql'), '--形', path.join(scripts, '..', 'references', 'テストケースの場所.schema.json'), '中身=' + place], { encoding: 'utf8' }).status, 0);
  // 突き合わせ(8-14)。前の写しは、行と提案が 0 件の JSON
  const prev = path.join(e2e, 'work', '.e2e', '突き合わせ-結合.前.json');
  put(prev, { 工程: '結合', 行: [], テストケースの修正の提案: [] });
  const decision = put(path.join(tmp, '突き合わせの決定.json'), {
    行: [
      { ID: 'TC-001', 種類: '一致', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: 'src/orders.ts:1' },
      { ID: 'TC-002', 種類: '一致', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: '合う', 根拠: 'src/detail.ts:2' },
    ],
    提案: [{ ID: 'TC-002', 元の文: '状態が出る。', 直す案: '「受付済み」と出る。', 根拠: 'docs/設計/注文.md:30' }],
  });
  r = node('test-data.mjs', 'matching', e2e, '結合', decision, srcPath);
  assert.equal(r.status, 0, r.stderr);
  const match = path.join(e2e, 'cases', '結合', '突き合わせ.json');
  assert.equal(spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '確かめる.mjs'), path.join(scripts, '..', 'references', 'まとめ.sql/準備の3つのJSON.sql'), '--形', path.join(scripts, '..', 'references', '突き合わせ.schema.json'), '中身=' + match], { encoding: 'utf8' }).status, 0);
  assert.equal(JSON.parse(スキル.read(match, 'utf8')).テストケースの修正の提案[0].承認, '未承認');
  // 準備の検査 6 の proposals と link と undecided は、JSON のテストケースを読んで通る
  const check = (...a) => spawnSync(process.execPath, [...[path.join(scripts, '../../共通/scripts/shared/e2eを動かす.mjs'), path.join(scripts, '決まり/e2eを動かす.json'), 'check'], e2e, ...a], { encoding: 'utf8' });
  r = check('proposals', 'cases/結合/突き合わせ.json', 'work/.e2e/突き合わせ-結合.前.json', srcPath);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = check('link', srcPath, 'cases/結合/突き合わせ.json');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = check('undecided', srcPath, 'cases/結合/突き合わせ.json');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = check('table', 'cases/結合/突き合わせ.json', '-', '--keys', 'ID', srcPath, '-', 'ID');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // 元の JSON は、どの手順でも書き換わらない
  assert.equal(sha(srcPath), before);
});

test('designing-black-box-test-cases の見本のテストケースの JSON(単体)も、形の確かめを通る', (t) => {
  const sample = path.join(skills, 'designing-black-box-test-cases', 'scripts', 'tests', '見本の JSON', 'テストケース-単体.json');
  if (!スキル.exists(sample)) { t.skip('飛ばした理由: designing-black-box-test-cases の scripts/tests/見本の JSON/テストケース-単体.json がない'); return; }
  const app = path.join(tmp, 'app-sample');
  fs.mkdirSync(path.join(app, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(app, 'docs', '会員登録の仕様.md'), 'docs/会員登録の仕様.md の節 1 画面定義書(1〜2 行)\n');
  spawnSync('git', ['init', '-q', app]);
  const r = spawnSync(process.execPath, [path.join(scripts, 'test-data.mjs'), 'inspect', sample, app], { encoding: 'utf8', cwd: app });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).工程, '単体');
});

// 規約集 skill-writing-rule の規則「形のファイルと、確かめのスクリプト」: 同じ JSON を読み書きするスキルは、同じ中身の形のファイルとつながりの一覧を持つ
for (const rel of ['references/テストケースの JSON の形.schema.json', 'references/テストケースの JSON の形.つながり.json']) {
  test(`${rel} は、designing-black-box-test-cases の ${rel} と 1 字も違わない`, () => {
    const theirs = スキル.part(path.join(skills, 'designing-black-box-test-cases', rel));
    assert.ok(スキル.exists(theirs), `${theirs} がない`);
    assert.ok(スキル.read(スキル.part(path.join(scripts, '..', rel))).equals(スキル.read(theirs)), `${rel} の中身が違う`);
  });
}
