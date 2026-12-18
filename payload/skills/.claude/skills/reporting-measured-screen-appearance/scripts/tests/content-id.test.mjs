#!/usr/bin/env node
// 目的: content-id.mjs が、番号とつながりの決まりの例と同じ内容の番号を作り、並びと重複とクラスの順に左右されず、何度付けても同じ結果になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の content-id.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addContentIds, groupId, partId, valueId } from '../content-id.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('決まりの文書の例(架空)と同じ番号を作る', () => {
  assert.equal(partId({ タグ: 'button', 種類の属性: null, クラス: ['btn-small', 'btn'] }), 'p-65c61d77ec7a436d');
  assert.equal(partId({ タグ: 'input', 種類の属性: 'checkbox', クラス: ['agree'] }), 'p-5c96c61053e4550f');
  assert.equal(groupId(['p-65c61d77ec7a436d', 'p-5c96c61053e4550f']), 'g-11aec519909906d5');
  assert.equal(valueId('色', '#1a5fb4'), 'v-ad423486ec66a976');
});

test('クラスの並びと重複、前後の空白、並びの順に左右されない', () => {
  const a = partId({ タグ: 'div', 種類の属性: null, クラス: ['b', 'a'] });
  assert.equal(partId({ タグ: ' div ', 種類の属性: null, クラス: ['a', 'b', 'a'] }), a);
  assert.equal(groupId(['p-2', 'p-1']), groupId(['p-1', 'p-2']));
  assert.notEqual(partId({ タグ: 'div', 種類の属性: 'x', クラス: ['a', 'b'] }), a);
  assert.equal(partId({ タグ: 'div', 種類の属性: undefined, クラス: [] }), partId({ タグ: 'div', 種類の属性: null, クラス: [] }));
});

test('NFC に正規化してから作る', () => {
  assert.equal(valueId('色', 'が'), valueId('色', 'が'));
});

const sample = () => ({
  調べた範囲: { プロジェクトのフォルダ: '/p', 開始日時: '2026-01-15T09:00', ファイル: [] },
  値: { 色: [{ id: 'V001', 値: '#1a5fb4', 書き方: 'hex', 回数: 1, 出現: [] }] },
  部品: [{ id: 'C001', タグ: 'button', 種類の属性: null, クラス: ['btn'], 回数: 1, 出現: [], 出どころ: 'スクリプトが集めた' }, { id: 'C002', タグ: 'button', 種類の属性: null, クラス: ['btn', 'btn-small'], 回数: 1, 出現: [], 出どころ: 'スクリプトが集めた' }],
  部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 2, 変種: ['C001', 'C002'] }],
});

test('内容の番号を付け、何度付けても同じ結果になり、欄の順は id の次に内容の番号', () => {
  const once = addContentIds(sample());
  const twice = addContentIds(addContentIds(sample()));
  assert.deepEqual(twice, once);
  assert.deepEqual(Object.keys(once.部品[0]).slice(0, 2), ['id', '内容の番号']);
  assert.equal(once.調べた範囲.内容の番号の作り方, 'inventoryContent/v1');
  assert.equal(once.値.色[0].内容の番号, valueId('色', '#1a5fb4'));
  assert.equal(once.部品のまとまり[0].内容の番号, groupId(once.部品.map((p) => p.内容の番号)));
});

test('コマンドは、内容の番号を付けた JSON を標準出力に出し、引数がないと終了コード 2', () => {
  const f = path.join(tmp, 'a.json');
  fs.writeFileSync(f, JSON.stringify(sample()));
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'content-id.mjs'), f], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(JSON.parse(r.stdout).部品[0].内容の番号, /^p-[0-9a-f]{16}$/);
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'content-id.mjs')]).status, 2);
});
