#!/usr/bin/env node
// 目的: findings-list.js のテスト。崩れの基準の文書の表が、点検のスクリプトが決める崩れの種類と重さと 1 対 1 で合うか、指摘の識別コードが種類と要素だけで決まるか、ログインの値と行の値が一覧に出ず、材料を戻すと元の記入と同じ値になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../findings-list.js、../measure-breaks.js、../../../共通/references/崩れの基準.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const F = require('../findings-list.js');
const { KINDS } = require('../measure-breaks.js');

test('崩れの基準の表は、点検のスクリプトが決める種類と重さを、同じ順で持つ', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', '..', '..', '共通', 'references', '崩れの基準.md'), 'utf8');
  const part = text.slice(text.indexOf('## 崩れの種類'), text.indexOf('## 重さ'));
  const rows = part.split('\n').filter((l) => l.startsWith('| ')).slice(1).map((l) => l.split('|').slice(1, 3).map((c) => c.trim()));
  assert.deepEqual(rows, KINDS);
});

test('指紋は種類と要素で決まり、同じ組が 2 つ以上あるときは出た順の番号で分かれる', () => {
  const a = F.fingerprints([{ kind: '切れる', key: 'p' }, { kind: '切れる', key: 'p' }, { kind: '重なる', key: 'p' }]);
  assert.equal(new Set(a).size, 3);
  assert.deepEqual(F.fingerprints([{ kind: '切れる', key: 'p', place: '別の名前' }]), [a[0]]);
});

test('ログインの値を引く記入は、値と根拠の行の文字を一覧に残さず、戻すと元の記入と同じ値になる', () => {
  const work = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'findings-list-test-')));
  try {
    const tmp = path.join(work, 'tmp'), back = path.join(work, 'back'), kit = path.join(work, 'e2e');
    for (const d of [tmp, back, kit]) fs.mkdirSync(d);
    const quote = "INSERT INTO staff VALUES (90417, 'jiro@" + "example.com')";
    fs.writeFileSync(path.join(kit, 'seed.sql'), '-- 見本\n' + quote + '\n');
    const db = { child: { table: 'members' }, login: { column: 'owner_id', lookup: { table: 'staff', column: 'id', where: { mail: 'jiro@' + 'example.com', code: 90417, user: 'ログインする利用者の ID' } }, valueEvidence: { file: 'seed.sql', line: 2, quote } } };
    const put = (n, v) => fs.writeFileSync(path.join(tmp, n), JSON.stringify(v));
    put('kit-db.json', db);
    put('confirmed-input.json', { 点検の道: 'DB', 部品の名前: '一覧', 準備の一式のフォルダ: 'e2e', レポートの置き場: 'e2e/reports' });
    put('report.json', { name: '一覧', fixes: [], decisions: [] });
    const list = F.build(tmp, work);
    for (const v of ['90417', 'jiro@', 'INSERT']) assert.ok(!JSON.stringify(list).includes(v), v);
    F.restore(list.runs[0].properties.点検の材料, back, work);
    assert.deepEqual(F.readJson(path.join(back, 'kit-db.json')), db);
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
});
