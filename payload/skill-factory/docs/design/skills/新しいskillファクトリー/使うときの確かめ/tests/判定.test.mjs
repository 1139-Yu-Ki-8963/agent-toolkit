// 目的: 判定.sql(AI の判定の形、行の対応、引用の確かめ)の終了コードを確かめる。 引数: なし。 読むもの: 上のフォルダの 確かめる.mjs と 判定.sql。 書くもの: 一時フォルダ(終わる前に消す)。 終了コード: 0 はすべて合格
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'hantei-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0; const w = (v) => { const p = path.join(tmp, `${++n}.json`); fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v)); return p; };
const cols = { line: { type: 'string', minLength: 1 }, memo: { type: 'string', minLength: 1, description: '引用' }, suspect: { type: 'string', enum: ['はい', 'いいえ'] } };
const one = { type: 'object', required: Object.keys(cols), additionalProperties: false, properties: cols };
const list = w({ type: 'array', items: one }); const obj = w(one);
const source = w([{ line: '1', memo: 'タクシー代  往復' }, { line: '2', memo: '弁当' }]);
const ok = [{ line: '1', memo: 'タクシー代 往復', suspect: 'はい' }, { line: '2', memo: '弁当', suspect: 'いいえ' }];
const run = (schema, data, ...rest) => spawnSync(process.execPath, [path.join(here, '確かめる.mjs'), path.join(here, '判定.sql'), '--終了', '形=2', '--終了', 'もと=2', `形=${schema}`, `結果=${w(data)}`, ...rest], { encoding: 'utf8' });
const many = (data) => run(list, data, `もと=${source}`, '鍵:=line');
test('合う結果は 0', () => { assert.equal(many(ok).status, 0); assert.equal(run(obj, ok[0]).status, 0); });
for (const [name, data, why] of [
  ['決まった値の外', [ok[0], { ...ok[1], suspect: '多分' }], 'のどれでもない'], ['行が欠ける', [ok[0]], 'line=2 の行がない'], ['鍵が重なる', [ok[0], ok[0], ok[1]], '2 回以上ある'],
  ['鍵がもとにない', [ok[0], { ...ok[1], line: '9' }], 'もとの一覧にない'], ['うその引用', [{ ...ok[0], memo: '電車代' }, ok[1]], 'もとの行にない'], ['ほかの行の引用', [{ ...ok[0], memo: '弁当' }, ok[1]], 'もとの行にない'],
  ['空の引用', [{ ...ok[0], memo: '' }, ok[1]], '引用が空'], ['欄がない', [{ line: '1', memo: '弁当' }, ok[1]], '必須の欄がない'], ['形にない欄', [{ ...ok[0], x: 'a' }, ok[1]], '形にない欄'],
  ['型が違う', [{ ...ok[0], line: 1 }, ok[1]], '型が string でない'], ['一覧でない', ok[0], 'array でない'], ['行が数', [1, 2], 'object でない'], ['壊れた JSON', '{', 'JSON として読めない'],
]) test(`${name}は 1`, () => { const r = many(data); assert.equal(r.status, 1); assert.match(r.stdout, new RegExp(why)); });
// 拠り所の引用: 別の文章のファイルにある文だけを通す
const grounded = { line: { type: 'string', minLength: 1 }, answer: { type: 'string', enum: ['はい', 'いいえ'] }, ground: { type: 'string', description: '拠り所の引用', 元: '方針', 要る答え: { 欄: 'answer', 値: ['はい'] } } };
const groundedList = w({ type: 'array', items: { type: 'object', required: Object.keys(grounded), additionalProperties: false, properties: grounded } });
const policy = path.join(tmp, 'policy.txt'); fs.writeFileSync(policy, '返品は  14 日以内とする。\n発送は国内だけとする。\n');
const inquiries = w([{ line: '1', body: '返品は 30 日以内ですか' }]);
for (const [name, answer, ground, status, why] of [
  ['本物の引用', 'はい', '返品は 14 日以内とする。', 0, ''], ['うその引用', 'はい', '返品は 30 日以内', 1, 'のファイルにない'], ['要る答えで空', 'はい', '', 1, '引用が空'],
  ['要らない答えで空', 'いいえ', '', 0, ''], ['要らない答えのうその引用', 'いいえ', '送料は無料', 1, 'のファイルにない'], ['もとの行にだけある文', 'はい', '返品は 30 日以内ですか', 1, 'のファイルにない'],
  ['1 文字', 'はい', 'は', 1, '全体と合わない'], ['句点だけ', 'いいえ', '。', 1, '全体と合わない'], ['文の一部', 'はい', '発送は国内', 1, '全体と合わない'], ['句点のない 1 文', 'はい', '発送は国内だけとする', 0, ''],
]) test(`拠り所の引用: ${name}は ${status}`, () => { const r = run(groundedList, [{ line: '1', answer, ground }], `もと=${inquiries}`, '鍵:=line', `元:方針:=${policy}`); assert.equal(r.status, status, r.stdout + r.stderr); assert.match(r.stdout, new RegExp(why)); });
test('拠り所の引用の元を渡さないと 2', () => assert.equal(run(groundedList, [{ line: '1', answer: 'はい', ground: '返品' }], `もと=${inquiries}`, '鍵:=line').status, 2));
test('判定できない呼び方と形は 2', () => {
  assert.equal(run(list, ok).status, 2);
  assert.equal(run(w({ ...one, patternProperties: {} }), ok[0]).status, 2);
  assert.equal(run(path.join(tmp, 'none.json'), ok[0]).status, 2);
});
