#!/usr/bin/env node
// 目的: test-cases.mjs の、総合の手順の途中で開いてよい URL(middleUrlsOf)、保留にした行(heldMap、notRunRow)、呼び名を役割に引く関数(rolesForName、loadRoleMap)が、3 つのスキルで同じ決まりを守ることと、直接実行を見分けるスクリプトが、リンク越しのパスでも実行されることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の test-cases.mjs と、直接実行を見分ける行を持つスクリプト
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
import { 直接動くスクリプト, 自分で比べるスクリプト } from '../../../共通/scripts/tests/直接の実行.mjs';
import { writeJson, screenUrlMap, middleUrlsOf, middleUrlLine, heldMap, withHeldRow, notRunRow, loadRoleMap, rolesForName, roleMapLine } from '../../../共通/scripts/test-cases.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shared-parts-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// ── 総合の手順の途中で開いてよい URL ──
const info = { categories: { 画面: { caseScreens: [
  { name: '貸し出しの一覧', url: '/loans' }, { name: '返却の確認', url: '/returns/confirm' }, { name: '外部のお知らせ', url: 'なし' }, { name: '本の検索', url: '/books?q=a' },
] } } };
const screens = screenUrlMap(info);
const steps = ['「貸し出しの一覧」を開く。', '貸出ボタンを押す。', '「返却の確認」を開き、「外部のお知らせ」を見る。'];

test('screenUrlMap は、URL が「なし」の画面を入れない', () => {
  assert.deepEqual([...screens.keys()], ['貸し出しの一覧', '返却の確認', '本の検索']);
});

test('middleUrlsOf は、総合で、手順が「」で画面を名指しし、その URL が一覧にあるときだけ、手順の番号つきで URL を返す', () => {
  const m = middleUrlsOf('総合', steps, screens);
  assert.deepEqual(m.map((x) => [x.no, x.url, x.name]), [[1, '/loans', '貸し出しの一覧'], [3, '/returns/confirm', '返却の確認']]);
  assert.equal(middleUrlLine('BF-1', m[1]), 'BF-1 の手順 3 の中で開いてよい URL: /returns/confirm(「返却の確認」)');
});

test('middleUrlsOf は、3 つのうち 1 つが欠けるときと、結合と単体では、空を返す', () => {
  assert.deepEqual(middleUrlsOf('結合', steps, screens), []);
  assert.deepEqual(middleUrlsOf('単体', steps, screens), []);
  assert.deepEqual(middleUrlsOf('総合', ['貸し出しの一覧を開く。'], screens), []);
  assert.deepEqual(middleUrlsOf('総合', ['「存在しない画面」を開く。'], screens), []);
  assert.deepEqual(middleUrlsOf('総合', steps, new Map()), []);
});

test('middleUrlsOf は、公開パスの頭を URL に付ける', () => {
  assert.equal(middleUrlsOf('総合', ['「本の検索」を開く。'], screens, '/shop')[0].url, '/shop/books?q=a');
});

// ── 保留にした行 ──
test('heldMap と notRunRow は、欄「保留にした行」の行を、提案の根拠によらず実行しない行にする', () => {
  const plan = { 行: [], 保留にした行: [{ ID: 'BF-2', 理由: '呼び名の対応が無い' }, { ID: '', 理由: 'x' }] };
  assert.deepEqual([...heldMap(plan)], [['BF-2', '呼び名の対応が無い']]);
  assert.deepEqual(notRunRow('BF-2', plan, new Map()), { 実行しない: true, 理由: '呼び名の対応が無い' });
  assert.deepEqual(notRunRow('BF-3', plan, { 'BF-3': '手順を行えない' }), { 実行しない: true, 理由: '手順を行えない' });
  assert.deepEqual(notRunRow('BF-4', plan, null), { 実行しない: false, 理由: '' });
  assert.deepEqual(notRunRow('BF-4', { 行: [] }, null), { 実行しない: false, 理由: '' });
  assert.deepEqual(withHeldRow({ 行: [] }, 'BF-5', '理由 1').保留にした行, [{ ID: 'BF-5', 理由: '理由 1' }]);
});

// ── 呼び名を役割に引く ──
const users = [{ role: '司書' }, { role: '館長' }, { role: '会員' }];
test('rolesForName は、字が同じ役割、対応のファイルの役割、配列の役割、「A か B」、対応にもない呼び名の 5 つの形を引く', () => {
  const map = new Map([['図書係', ['司書']], ['管理者', ['館長', '司書']], ['利用者', ['存在しない役割']]]);
  assert.deepEqual(rolesForName('司書', users, map), { roles: [{ role: '司書', users: [users[0]] }], mapped: true });
  assert.deepEqual(rolesForName('図書係', users, map).roles.map((x) => x.role), ['司書']);
  assert.deepEqual(rolesForName('管理者', users, map).roles.map((x) => x.role), ['館長', '司書']);
  assert.deepEqual(rolesForName('司書か会員', users, map).roles.map((x) => x.role), ['司書', '会員']);
  assert.deepEqual(rolesForName('図書係か会員', users, map).roles.map((x) => x.role), ['司書', '会員']);
  assert.deepEqual(rolesForName('来館者', users, map), { roles: [{ role: '来館者', users: [] }], mapped: false });
  assert.equal(rolesForName('利用者', users, map).mapped, false);
});

test('rolesForName は、対応が空のときは、字が同じ役割と「A か B」だけを引く', () => {
  assert.equal(rolesForName('司書', users).mapped, true);
  assert.equal(rolesForName('図書係', users).mapped, false);
  assert.deepEqual(rolesForName('司書か館長', users).roles.map((x) => x.role), ['司書', '館長']);
});

test('loadRoleMap は、ファイルが無いときは空、あるときは役割の文字列と配列を配列にし、形の外れを返す', () => {
  const e2e = path.join(tmp, 'e2e-map');
  assert.deepEqual(loadRoleMap(e2e), { map: new Map(), errors: [] });
  writeJson(path.join(e2e, 'info', '利用者の呼び名.json'), { 持ち主: 'プロジェクトが持つ。スキルは上書きしない', 対応: [{ 呼び名: '図書係', 役割: '司書' }, { 呼び名: '管理者', 役割: ['館長', '司書'] }, { 呼び名: '', 役割: 'x' }] });
  const r = loadRoleMap(e2e);
  assert.deepEqual([...r.map], [['図書係', ['司書']], ['管理者', ['館長', '司書']]]);
  assert.equal(r.errors.length, 1);
  // 役割の対応の行に、呼び名「来館者」が入ることを確かめるため
  assert.match(roleMapLine('来館者'), /"呼び名": "来館者"/);
});

// ── リンク越しの実行 ──
test('直接実行を見分けるスクリプトは、リンクを通ったパスで実行しても、実体のパスで実行したときと同じ終了コードと出力を返し、何もせずに終わらない', () => {
  const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const link = path.join(tmp, 'link-to-scripts');
  fs.symlinkSync(scripts, link, 'junction');
  const names = 直接動くスクリプト(scripts);
  assert.ok(names.length > 0);
  assert.deepEqual(自分で比べるスクリプト(scripts), [], '部品 直接か を使わない前の書き方が残っている');
  for (const n of names) {
    const [real, linked] = [scripts, link].map((dir) => spawnSync(process.execPath, [path.join(dir, n)], { encoding: 'utf8', cwd: tmp }));
    assert.equal(linked.status, real.status, n);
    assert.notEqual(linked.stdout + linked.stderr, '', `${n} は、リンク越しに実行すると何も出さない`);
  }
});
