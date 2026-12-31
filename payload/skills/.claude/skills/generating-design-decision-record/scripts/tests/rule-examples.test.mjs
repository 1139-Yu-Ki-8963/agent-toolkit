#!/usr/bin/env node
// 目的: 規則の「決まりの対象」(表の行、箇条書きの項目、段落の文、表の前に文がない表)の決め方と、元の文から機械的に作る合格の例と違反の例(引用を持つ規則)と、引用を持たない規則の実行者の例文の引き継ぎと、同じルールの文書を 2 回流しても同じ例文になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の rule-examples.mjs、read-rule-document.js、make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { carriedFrom, elementOf, makeExamples, resolveExamples } from '../rule-examples.mjs';
import { build } from '../build-choices.mjs';
import { composeRules, readRuleDocuments, saveProposed, writeFixture } from '../make-sample.mjs';
import ruleDocument from '../read-rule-document.js';
import { write } from '../write-decisions.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rule-examples-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

const candidatesOf = (md) => {
  const f = path.join(D, `c-${Math.random().toString(16).slice(2)}.md`);
  fs.writeFileSync(f, md);
  return ruleDocument.read([f], 'x').candidates;
};

test('表の行の決まりの対象は「<章の見出し>: <表の前の文>」になる', () => {
  const c = candidatesOf('# 色\n\n## 11. 文字寄せ\n\n一覧の表と入力のフォームでは、文字寄せのクラスは次を使用する。\n\n| 名前 | クラス |\n|---|---|\n| 中央寄せ | `x-center` |\n| 右寄せ | `x-right` |\n');
  const rows = c.filter((x) => x.表);
  assert.deepEqual(rows.map((x) => x.決まりの対象), ['11. 文字寄せ: 一覧の表と入力のフォームでは、文字寄せのクラスは次を使用する。', '11. 文字寄せ: 一覧の表と入力のフォームでは、文字寄せのクラスは次を使用する。']);
  assert.equal(rows[0].表の前の文, '一覧の表と入力のフォームでは、文字寄せのクラスは次を使用する。');
  assert.equal(rows[0].章の見出し, '11. 文字寄せ');
});

test('表の前に文がない表と、箇条書きの前に文がない箇条書きは、決まりの対象が空になる', () => {
  const c = candidatesOf('## 3. 配置\n\n| 名前 | クラス |\n|---|---|\n| 左寄せ | `x-left` |\n\n- 上に置く\n- 下に置く\n');
  assert.deepEqual(c.map((x) => x.決まりの対象), ['', '', '']);
});

test('箇条書きの項目の決まりの対象は「<章の見出し>: <箇条書きの前の文>」で、段落の文は章の見出しだけになる', () => {
  const c = candidatesOf('## 4. 余白\n\n余白は次にする。\n\n- 8px を使う\n- 16px を使う\n\n見出しの下の段落の文。\n');
  assert.deepEqual(c.map((x) => x.決まりの対象), ['4. 余白', '4. 余白: 余白は次にする。', '4. 余白: 余白は次にする。', '4. 余白']);
});

test('引用を持つ規則は、決まった形の合格の例と違反の例を作り、同じ入力で同じ文になる', { skip: AJV_SKIP }, () => {
  const target = '11. 文字寄せ: 一覧の表と入力のフォームでは、文字寄せのクラスは次を使用する。';
  assert.equal(elementOf(target), '一覧の表と入力のフォーム');
  const a = makeExamples('| 中央寄せ | `x-center` |', target);
  assert.deepEqual(a, { pass: '一覧の表と入力のフォームに `x-center` を使う', fail: '一覧の表と入力のフォームに `x-center` 以外の指定を使う' });
  assert.deepEqual(makeExamples('| 中央寄せ | `x-center` |', target), a);
  assert.deepEqual(makeExamples('`style="width:000px;"` を書いてはならない。', '3. 幅:ボタンには、幅を決める。'), { pass: 'ボタンに `style="width:000px;"` を使わない', fail: 'ボタンに `style="width:000px;"` を使う' });
});

test('要素は、区切りの語の前、最初の読点まで、文全体の順に取り出し、要素の語で終わらない名詞句は取り出せないものとする', { skip: AJV_SKIP }, () => {
  assert.equal(elementOf('章: ボタンには、色を付ける。'), 'ボタン');
  assert.equal(elementOf('章: 一覧の表と入力のフォームでは、次を使う。'), '一覧の表と入力のフォーム');
  assert.equal(elementOf('章: 一覧の表のセルに、色を付ける。'), '一覧の表のセル');
  assert.equal(elementOf('章: 見出し、本文は細くする。'), '見出し');
  assert.equal(elementOf('見出し'), '見出し');
  assert.equal(elementOf(''), '');
  // 要素の語で終わらない名詞句と、文全体は、要素にしない。
  assert.equal(elementOf('章: 見出しを太くする、本文は細くする。'), '');
  assert.equal(elementOf('7. 寄せ方: クラスは次を使用する。'), '');
  // 2 つの文は、表に近い直前の文を先に、章の最初の文をあとに見る。
  assert.equal(elementOf('7. 寄せ方: 寄せ方は、一覧の表と入力のフォームで分けて定義する。 / 入力欄には、クラスを付ける。'), '入力欄');
  assert.equal(elementOf('7. 寄せ方: 一覧の表では、寄せ方を分けて定義する。 / 入力のフォームでは次を使用する。'), '入力のフォーム');
  assert.equal(elementOf('7. 寄せ方: 一覧の表では、寄せ方を分けて定義する。 / クラスは次を使用する。'), '一覧の表');
});

test('引用がない規則と、決まりの対象が空の規則は、スクリプトが作らない', { skip: AJV_SKIP }, () => {
  assert.equal(makeExamples('主ボタンは、原則として 1 画面に 1 つとします。', '色'), null);
  assert.equal(makeExamples('| 中央寄せ | `x-center` |', ''), null);
});

test('前の記録で実行者が書いた例文は、同じ出典の場所と同じ文の規則に引き継ぐ', { skip: AJV_SKIP }, () => {
  const record = JSON.stringify({
    出典: [{ '文書の id': 'S1', 場所: 'docs/button.md' }],
    規則: [
      { 番号の由来: '新規', 出典: { '文書の id': 'S1', 文: '主ボタンは、原則として 1 画面に 1 つとします。' }, 合格の例: '合 1', 違反の例: '違 1', 例文の出どころ: '実行者が書いた' },
      { 番号の由来: '新規', 出典: { '文書の id': 'S1', 文: '| 中央寄せ | `x-center` |' }, 合格の例: '合 2', 違反の例: '違 2', 例文の出どころ: '元の文から作った' },
      { 番号の由来: '新規', 出典: { '文書の id': 'S1', 文: '前の版の欄がない文。' }, 合格の例: '合 3', 違反の例: '違 3' },
    ],
  });
  const carried = carriedFrom(record);
  assert.deepEqual(carried.map((c) => c.文), ['主ボタンは、原則として 1 画面に 1 つとします。', '前の版の欄がない文。']);
  const hit = resolveExamples({ text: '主ボタンは、原則として 1 画面に 1 つとします。', target: '色', location: 'docs/button.md', carried });
  assert.deepEqual(hit, { kind: 'carried', pass: '合 1', fail: '違 1' });
  assert.equal(resolveExamples({ text: '主ボタンは、原則として 1 画面に 1 つとします。', target: '色', location: 'docs/other.md', carried }).kind, 'write');
  assert.equal(resolveExamples({ text: '| 中央寄せ | `x-center` |', target: '章:ボタンでは、使う。', location: 'docs/button.md', carried }).kind, 'made');
});

// 見本のルールの文書で、選択から決定の記録まで流す。previous があるときは、その記録を前の決定の記録として置く。
function flow(name, previous = null, overrides = {}) {
  const dir = path.join(D, name, 'project');
  writeFixture(dir);
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  for (const f of ['button', 'color']) fs.copyFileSync(path.join(here, 'sample', `${f}.md`), path.join(dir, 'docs', `${f}.md`));
  if (previous) fs.writeFileSync(path.join(dir, 'DESIGN.mdの決定の記録.json'), previous);
  const tmp = path.join(D, name, 'tmp');
  const result = path.join(D, name, 'result');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(result, { recursive: true });
  assert.equal(readRuleDocuments(dir, tmp, ['button', 'color'], overrides), null);
  build(dir, tmp, result);
  saveProposed(tmp, result, '2026-12-04');
  const why = composeRules(tmp, result);
  if (why) return { why };
  write(dir, result, tmp, '2026-12-04', { apply: true });
  return { text: fs.readFileSync(path.join(dir, 'DESIGN.mdの決定の記録.json'), 'utf8'), tmp };
}

test('表の行の規則に決まりの対象と元の文から作った例文が入り、同じルールの文書を 2 回流しても例文が同じ', { skip: AJV_SKIP }, () => {
  const a = flow('a');
  const b = flow('b');
  assert.equal(a.text, b.text);
  const rules = JSON.parse(a.text).規則;
  const center = rules.find((r) => r.出典.文 === '| 中央寄せ | `x-center` |');
  assert.equal(center.決まりの対象, '2. 文字寄せ: 一覧の表と入力のフォームでは、文字寄せのクラスは次を使用する。');
  assert.equal(center.例文の出どころ, '元の文から作った');
  assert.equal(center.合格の例, '一覧の表と入力のフォームに `x-center` を使う');
  assert.equal(center.違反の例, '一覧の表と入力のフォームに `x-center` 以外の指定を使う');
  const plain = rules.find((r) => r.出典.文 === '主ボタンは、原則として 1 画面に 1 つとします。');
  assert.equal(plain.例文の出どころ, '実行者が書いた');
  assert.equal(plain.決まりの対象, 'ボタン');
  for (const r of rules) assert.ok('決まりの対象' in r && ['元の文から作った', '実行者が書いた'].includes(r.例文の出どころ));
});

test('引用がない規則は、実行者が書いた例文を次の回に引き継ぎ、values に例文がなくても同じ記録になる', { skip: AJV_SKIP }, () => {
  const first = flow('first');
  const values = (n) => JSON.parse(fs.readFileSync(path.join(here, 'sample', `values-${n}.json`), 'utf8'));
  const strip = (v) => ({ ...v, 規則: v.規則.map(({ 合格の例, 違反の例, ...r }) => r) });
  const second = flow('second', first.text, { button: strip(values(1)), color: strip(values(2)) });
  assert.equal(second.why, undefined);
  assert.equal(second.text, first.text);
  // 引き継ぐ前の記録がないときは、例文のない values は外れになる。
  const none = flow('none', null, { button: strip(values(1)), color: strip(values(2)) });
  assert.match(none.why, /合格の例と違反の例が、values-\d\.json にない/);
});

test('決まりの対象が分からない文は、決定の選択の HTML に「決まりの対象が分からない」と入力欄を出し、書き入れた値が決定の記録に入る', { skip: AJV_SKIP }, () => {
  const dir = path.join(D, 'blank', 'project');
  writeFixture(dir);
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.copyFileSync(path.join(here, 'sample', 'color.md'), path.join(dir, 'docs', 'color.md'));
  fs.writeFileSync(path.join(dir, 'docs', 'table.md'), '| 名前 | クラス |\n|---|---|\n| 中央寄せ | `x-center` |\n');
  const tmp = path.join(D, 'blank', 'tmp');
  const result = path.join(D, 'blank', 'result');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(result, { recursive: true });
  const value = { 規則: [{ 番号: 1, 規則の文: '中央寄せのクラスは `x-center` とする', 確かめる場所: 'コード', トークン: [] }], トークンの定義: [], 'Overview の文': [] };
  assert.equal(readRuleDocuments(dir, tmp, ['table', 'color'], { table: value, color: JSON.parse(fs.readFileSync(path.join(here, 'sample', 'values-2.json'), 'utf8')) }), null);
  build(dir, tmp, result);
  const html = fs.readFileSync(path.join(result, '決定の選択.html'), 'utf8');
  assert.match(html, /決まりの対象が分からない<\/b> <input type="text"/);
  const sel = saveProposed(tmp, result, '2026-12-04');
  assert.deepEqual(sel.決まりの対象, {});
  // 決まりの対象を空のまま進めると、引用があっても例文を作れず、実行者の例文がないので外れになる。
  assert.match(composeRules(tmp, result), /合格の例と違反の例が、values-1.json にない/);
});

test('人が書き入れた決まりの対象から、元の文から作った例文を作る', { skip: AJV_SKIP }, async () => {
  const { canonical, fnv } = await import('../choices.mjs');
  const dir = path.join(D, 'blank', 'project');
  const tmp = path.join(D, 'blank', 'tmp');
  const result = path.join(D, 'blank', 'result');
  const file = path.join(result, '決定の選択.json');
  const sel = JSON.parse(fs.readFileSync(file, 'utf8'));
  sel.決まりの対象 = { '1:1': '配置: 一覧の表では、寄せ方を決める。' };
  sel.確かめの印 = fnv(canonical(sel));
  fs.writeFileSync(file, JSON.stringify(sel));
  assert.equal(composeRules(tmp, result), null);
  const r = JSON.parse(fs.readFileSync(path.join(tmp, 'rules-1.json'), 'utf8')).規則[0];
  assert.deepEqual([r.決まりの対象, r.合格の例, r.例文の出どころ], ['配置: 一覧の表では、寄せ方を決める。', '一覧の表に `x-center` を使う', '元の文から作った']);
  assert.ok(dir);
});

test('表の行と箇条書きの決まりの対象は、章の最初の文と直前の文を「 / 」でつなぎ、同じときは 1 回だけ書き、章の最初の文がないときは直前の文だけにする', () => {
  const chapter = '## 7. 寄せ方\n\n寄せ方は、一覧の表と入力のフォームで分けて定義する。\n\n| 名前 | クラス |\n|---|---|\n| 一覧の表 | `x-list` |\n\n| 名前 | クラス |\n|---|---|\n| 入力のフォーム | `x-form` |\n\nクラスは次を使用する。\n\n| 名前 | クラス |\n|---|---|\n| 中央 | `x-center` |\n';
  const rows = candidatesOf(chapter).filter((x) => x.表);
  const last = rows.filter((x) => x.text.includes('x-center'));
  assert.equal(last[0].決まりの対象, '7. 寄せ方: 寄せ方は、一覧の表と入力のフォームで分けて定義する。 / クラスは次を使用する。');
  // 章の最初の文と直前の文が同じ表は、1 回だけ書き、違う箇条書きは「 / 」でつなぐ。
  const same = candidatesOf('## 3. 色\n\n色は次を使用する。\n\n| 名前 | クラス |\n|---|---|\n| 主 | `x-main` |\n\n色は次にする。\n\n- 青を使う\n').filter((x) => x.表 || x.text.includes('青を使う'));
  assert.deepEqual(same.map((x) => x.決まりの対象), ['3. 色: 色は次を使用する。', '3. 色: 色は次を使用する。 / 色は次にする。']);
  // 章の見出しの直後が表の章は、章の最初の文がなく、直前の文もないので空になる。直前の文だけがある章は、直前の文だけを持つ。
  const none = candidatesOf('## 5. 幅\n\n| 名前 | クラス |\n|---|---|\n| 狭 | `x-narrow` |\n\n幅は次にする。\n\n- 100px を使う\n');
  assert.deepEqual(none.map((x) => x.決まりの対象), ['', '5. 幅', '5. 幅: 幅は次にする。']);
});

test('決まりの対象から要素を取り出せない規則は、例文の出どころが「実行者が書いた」になり、機械の例文を持たない', { skip: AJV_SKIP }, () => {
  const target = '7. 寄せ方: 寄せ方は、一覧の表と入力のフォームで分けて定義する。 / クラスは次を使用する。';
  assert.equal(makeExamples('| 中央 | `x-center` |', target), null);
  assert.deepEqual(resolveExamples({ text: '| 中央 | `x-center` |', target, location: 'docs/a.md', carried: [] }), { kind: 'write' });
  const carried = [{ 場所: 'docs/a.md', 文: '| 中央 | `x-center` |', 合格の例: '合', 違反の例: '違' }];
  assert.deepEqual(resolveExamples({ text: '| 中央 | `x-center` |', target, location: 'docs/a.md', carried }), { kind: 'carried', pass: '合', fail: '違' });
});

test('要素を取り出せる規則の例文は、要素と引用が自然につながる文になる', { skip: AJV_SKIP }, () => {
  const target = '2. 配置: 一覧の表のセルでは、寄せ方を決める。';
  assert.deepEqual(makeExamples('| 中央 | `x-center` |', target), { pass: '一覧の表のセルに `x-center` を使う', fail: '一覧の表のセルに `x-center` 以外の指定を使う' });
});
