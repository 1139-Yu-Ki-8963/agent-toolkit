#!/usr/bin/env node
// 目的: 言葉の一覧が、シナリオのスキルの値と同じかを確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプトと assets のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, DEFAULT_SCENARIO } from '../build-vocabulary.mjs';
import { F } from '../field-names.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(p, 'utf8');
const voc = JSON.parse(read(path.join(SKILL, 'assets', '言葉の一覧.json')));

const hasScenario = fs.existsSync(path.join(DEFAULT_SCENARIO, 'references', 'シナリオに要る情報の項目.json'));
const scenarioDir = process.env.SCENARIO_SKILL ?? DEFAULT_SCENARIO;
const found = hasScenario || Boolean(process.env.SCENARIO_SKILL);

test('言葉の一覧が、シナリオのスキルの値と同じ', { skip: found ? false : 'シナリオのスキルが隣に無い' }, () => {
  const labels = JSON.parse(read(path.join(SKILL, 'assets', '表示の名前.json')));
  const { vocabulary, missing } = build(scenarioDir, labels);
  assert.deepEqual(missing, []);
  assert.deepEqual(vocabulary, voc);
});

test('表示の名前が無い項目は、名前を知らせる', { skip: found ? false : 'シナリオのスキルが隣に無い' }, () => {
  const labels = JSON.parse(read(path.join(SKILL, 'assets', '表示の名前.json')));
  delete labels['求める情報']['担い手'];
  assert.deepEqual(build(scenarioDir, labels).missing, ['担い手']);
});

// 条件 6 と、欄の名前の一致。シナリオのスキルに、欄の名前を持つ読む部品ができるまでは飛ばす
const scripts = found ? path.join(scenarioDir, 'scripts') : null;
const readers = scripts ? fs.readdirSync(scripts).filter((n) => /\.m?js$/.test(n) && read(path.join(scripts, n)).includes(F.mapping)) : [];
test('シナリオのスキルの読む部品が、欄の名前を同じ名前で持つ', { skip: readers.length ? false : 'シナリオのスキルに、入力の定義を読む部品がまだ無い(未確認)' }, () => {
  const source = readers.map((n) => read(path.join(scripts, n))).join('\n');
  for (const name of Object.values(F)) assert.ok(source.includes(name), name);
});
