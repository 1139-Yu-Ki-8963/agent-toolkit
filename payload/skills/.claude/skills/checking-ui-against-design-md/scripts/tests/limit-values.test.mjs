#!/usr/bin/env node
// 目的: 共通の決まり 決まり/上限の差.sql と 決まり/上限の案.sql が、根拠のある上限の値を残し、根拠のない値を {値} にすることと、値の要る指摘を、統合、一覧の保存、返事の読み取り、依頼の文で扱えることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 共通/scripts の 決まり/上限の差.sql、決まり/上限の案.sql、parse-reply.js と、共通/scripts/tests/表/上限の読み取り.sql、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';
import parseReply from '../../../共通/scripts/parse-reply.js';
const { parseAnswer } = parseReply;
import { world, round, finding, checkAndWrite, renderAll, run, readJson, resultsOf } from './helper.mjs';

const RULES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '共通', 'scripts');
const ask = (rules, inputs) => judgeSync({ rules: path.join(RULES, rules), inputs }).出す物;
const addedLimits = (b, a) => ask('tests/表/上限の読み取り.sql', { 対: { 中身: [{ b, a }] } }).上限[0];
const limitsIn = (s) => addedLimits('', s);
const evidenceProblem = (e, v, p) => ask('tests/表/上限の読み取り.sql', { 証: { 中身: [{ e, v, p }] } }).理由[0];
const gate = (before, options, root, limit) => ask('決まり/上限の案.sql', { 件: { 中身: [{ before, options, limit }] }, project: { 値: root } }).結果[0];
const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
function project() {
  const w = world('limit-values');
  worlds.push(w);
  w.writeFile('db/schema.sql', 'CREATE TABLE u (\n  name VARCHAR(80),\n  nick VARCHAR(100)\n);\n');
  w.writeFile('web/form.html', '<input maxlength="80">\n');
  w.writeFile('tests/schema.sql', 'name VARCHAR(80)\n');
  return w;
}
const ev = (line, quote, file = 'db/schema.sql') => ({ file, line, quote });
const DB80 = ev(2, 'name VARCHAR(80)');
const option = (value, evidence) => ({ after: `<input maxlength="${value}">`, evidence });

test('上限の指定の書き方を読み、{値} も値として読む', () => {
  for (const [text, name, value] of [
    ['<input maxlength="80">', 'maxlength', '80'], ['<input maxLength={80} />', 'maxlength', '80'], ['<input [maxlength]="80">', 'maxlength', '80'],
    ['<input [attr.maxlength]="80">', 'maxlength', '80'], ['el.setAttribute("maxlength", 80)', 'maxlength', '80'], ['<input maxlength="{値}">', 'maxlength', '{値}'],
    ['<input maxLength={{値}} />', 'maxlength', '{値}'], ['<input maxLength={値} />', 'maxlength', '{値}'],
  ]) assert.deepEqual(limitsIn(text).map((x) => [x.name, x.value, text.slice(x.at, x.at + x.value.length)]), [[name, value, value]], text);
  assert.deepEqual(addedLimits('<input maxlength="8">', '<input maxlength="8" max="9">').map((x) => x.name), ['max']);
});

test('根拠のある値は残る。根拠のない値、画面や試験のファイルの根拠、値のない引用は {値} になる', () => {
  const w = project();
  assert.equal(evidenceProblem(DB80, '80', w.proj), null);
  const kept = gate('<input>', [option(80, [DB80])], w.proj, false);
  assert.deepEqual([kept.items[0].after, kept.needs, kept.basis], ['<input maxlength="80">', null, [DB80]]);
  for (const bad of [[], [ev(1, '<input maxlength="80">', 'web/form.html')], [ev(1, 'name VARCHAR(80)', 'tests/schema.sql')], [ev(1, 'CREATE TABLE u (')], [ev(3, 'name VARCHAR(80)')], [ev(1, 'name VARCHAR(80)', '../db/schema.sql')]]) {
    const r = gate('<input>', [option(80, bad)], w.proj, false);
    assert.deepEqual([r.items[0].after, r.needs, r.basis], ['<input maxlength="{値}">', '値', []], JSON.stringify(bad));
  }
});

test('根拠のある値が案どうしで違えば、定義の食い違いとして {値} にする', () => {
  const w = project();
  const r = gate('<input>', [option(80, [DB80]), option(100, [ev(3, 'nick VARCHAR(100)')])], w.proj, false);
  assert.deepEqual([r.items.map((i) => i.after), r.needs, r.conflicts.map((c) => c.name)], [['<input maxlength="{値}">'], '値', ['maxlength']]);
});

test('{画面名} のような置き字が残る案は、手で直す', () => {
  const w = project();
  const r = gate('<input>', [{ after: '<input aria-label="{画面名}">' }], w.proj, false);
  assert.equal(r.needs, '手');
});

test('引用が 2 行以上の画面の指摘で一覧を書け、値の要る指摘は「全部直して」から除き、「7 は 80 で直して」で値を受ける', { skip: AJV_SKIP }, () => {
  const w = project();
  const r = round(w, { urls: ['http://localhost:3000/'] });
  const screen = { width: [375], photo: ['p.png'], selector: '.b', url: 'http://localhost:3000/', file_guessed: false, checked_by: ['measure'] };
  const out = checkAndWrite(w, r, [
    finding(w, 'Colors-01', 3, { ...screen, quote: 'x3: v3;\nx4: v4;', fix_before: 'x3: v3;' }),
    finding(w, 'Colors-01', 8, { fix_after: 'x8: v8; maxlength="20"' }),
  ]);
  assert.equal(out.status, 0, out.stderr);
  const results = resultsOf(r.listFile);
  const valued = results.find((x) => x.properties['値が要る'] === '値');
  assert.equal(valued.properties.fix_after, 'x8: v8; maxlength="{値}"');
  assert.equal(results.find((x) => x.properties.画面).locations[0].physicalLocation.region.endLine, 4);
  assert.equal(renderAll(w, r).status, 0);
  const n = valued.properties.number;
  const sel = path.join(w.results, '直す指摘の選択.json');
  // 答えの文は、ファイルに書いて渡す
  const answer = (text) => run('make-fix-request.mjs', w.results, '--answer-file', w.writeFile('答え.txt', text)).status;
  assert.equal(answer('全部直して'), 0);
  assert.equal(readJson(sel).承認.at(-1).fix.some((x) => x.number === n), false);
  assert.equal(answer(`${n} は 80 で直して`), 0);
  assert.deepEqual(readJson(sel).承認.at(-1).fix, [{ number: n, fingerprint: valued.partialFingerprints['fileQuote/v1'], ruleId: valued.ruleId, value: 80 }]);
});

test('理由の括弧の中の値の指定は読まず、値の指定の誤りは読めない返事にする', () => {
  const items = [{ number: 7, weight: '直す', needs_value: '値' }, { number: 8, weight: '直す' }, { number: 9, weight: '直す', needs_value: '手' }];
  const r = parseAnswer('8 は直さない(理由(8 は 90 で)。あとで)。7 は 80 文字で直して', items);
  assert.deepEqual([r.ok, r.fix, r.skip.map((s) => s.number)], [true, [{ number: 7, value: 80 }], [8]]);
  for (const bad of ['7 を直して', '8 は 90 で直して', '7 は 0 で直して', '9 を直して']) assert.equal(parseAnswer(bad, items).ok, false, bad);
  // 読めない理由に、値を添える頼み方が出ることを確かめるため
  assert.match(parseAnswer('全部直して', [items[0]]).bad.join(), /値を添える/);
});

test('{ value: 80 } と [80, "文"] の形は、中の値だけを読む', () => {
  const read = (s) => limitsIn(s).map((x) => [x.value, s.slice(x.at, x.at + x.value.length)]);
  for (const s of ['maxLength: { value: 80 }', 'maxLength: { message: "長い", value: 80 }', 'rules={{ maxLength={{ value: 80 }} }}', 'maxlength: [80, "長い"]']) assert.deepEqual(read(s), [['80', '80']], s);
  assert.deepEqual(read('maxLength: { value: {値} }'), [['{値}', '{値}']]);
  assert.deepEqual(read('maxlength: { message: "長い" }'), []);
});

test('上限のあとに「名前:」で始まる属性が続いても、上限を読み落とさない', () => {
  for (const [s, v] of [['<input maxlength="80" :disabled="x">', '80'], ['<input maxlength=80 :class="c">', '80'], ['<input pattern="abc" :value="v">', 'abc'], ['<input pattern=[0-9]+>', '[0-9]+']]) assert.deepEqual(limitsIn(s).map((x) => x.value), [v], s);
});
