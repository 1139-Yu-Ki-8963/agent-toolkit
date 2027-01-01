#!/usr/bin/env node
// 目的: lib-state.mjs が、雛形からキーの並びと 1 件 1 行にする配列のキー(artifacts)を読み取り、値の欄を雛形の欄の並びに並べ替え、雛形にない欄を後ろに置いた state.json の中身を作ることと、キーが雛形と合わないときに例外を投げることと、assets/state.json の雛形.json がリファレンス「画面の状態のファイルの形」の章「state.json の雛形」のコードブロックと同じ中身であることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の lib-state.mjs、../assets/state.json の雛形.json、../references/画面の状態のファイルの形.md
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TEMPLATE_PATH, SHAPE_REF_PATH, templateLayout, templateShape, buildStateText } from '../lib-state.mjs';

const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');

test('assets の雛形は、リファレンスの章「state.json の雛形」のコードブロックと同じ中身', () => {
  // make-sample.test.mjs と ui/tests/test-static.mjs と同じ取り出し方で、リファレンスのコードブロックを取る
  const block = (fs.readFileSync(SHAPE_REF_PATH, 'utf8').match(/^````json\n([\s\S]*?)\n````$/m) || ['', ''])[1];
  assert.ok(block.length > 0);
  assert.equal(template.replace(/\n$/, ''), block);
});

test('雛形からキーの並びと、1 件 1 行にする配列のキーを読み取る', () => {
  const { keys, multiline } = templateLayout(template);
  assert.equal(keys[0], 'workName');
  assert.equal(keys.length, 34);
  assert.deepEqual([...multiline], ['artifacts']);
  const shape = templateShape(template);
  assert.deepEqual(Object.keys(shape.rounds[0].items[0]), [...Object.keys(shape.questions.items[0]), 'replaced']);
});

test('値の欄を雛形の欄の並びにし、雛形にない欄を後ろに置き、artifacts だけを 1 件 1 行にする', () => {
  const values = Object.fromEntries(templateLayout(template).keys.map((k) => [k, null]));
  Object.assign(values, {
    workName: 'ログの要約',
    artifacts: [{ status: '下書き', name: '要件定義書', stage: 1 }],
    decision: { askBack: true, replies: [], choices: [], question: 'もう一度教えてください' },
  });
  const text = buildStateText(values, template);
  assert.match(text, /^\{\n {2}"workName": "ログの要約",\n/);
  assert.match(text, /\n {2}"artifacts": \[\n {4}\{"stage": 1, "name": "要件定義書", "status": "下書き"\}\n {2}\],\n/);
  assert.match(text, /\n {2}"decision": \{"question": "もう一度教えてください", "choices": \[\], "replies": \[\], "askBack": true\},\n/);
  assert.ok(text.endsWith('\n}\n'));
  assert.deepEqual(Object.keys(JSON.parse(text)), templateLayout(template).keys);
});

test('値にないキーか雛形にないキーがあるときは、例外を投げる', () => {
  assert.throws(() => buildStateText({ workName: 'x' }, template), /値にないキー: currentSkill/);
  const values = Object.fromEntries(templateLayout(template).keys.map((k) => [k, null]));
  assert.throws(() => buildStateText({ ...values, extraKey: 1 }, template), /雛形にないキー: extraKey/);
});
