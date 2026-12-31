#!/usr/bin/env node
// 目的: decision-record.mjs が、データから組み立てた決定の記録の JSON の全文を読み直すと同じ構造になり、決めた形に合わない記録の食い違い(出典、番号、部品の規則、同じ文が 2 か所)を見つけ、規則 1 件を DESIGN.md の規則の塊の行にする(出典の行は、ファイルが null でないときだけパスを入れる)ことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の decision-record.mjs と read-decisions.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRecord, PREFIXES, recordProblems, renderRecord, renderRule } from '../decision-record.mjs';

// 決定の記録の元のデータ。逆引用符を持つトークンの値と、2 つのファイルを持つルールの文書(ファイルを持つ出典)を含む。
const data = () => ({
  values: [{ id: 'D1', role: '主の色', token: 'colors.primary', value: '#1A5FB4', contentId: 'v-0000000000000001', evidence: { file: 'a.css', line: 2, quote: '.a{}' }, count: 3, date: '2026-01-01' }],
  parts: [{ id: 'D2', tag: 'th', groupContentId: 'g-0000000000000003', group: 'g-0000000000000003', builds: [{ build: 'th[type=text].cell', tag: 'th', attr: 'text', classes: ['cell'], kind: '基本', moved: false, contentId: 'p-0000000000000001' }, { build: 'th.old', tag: 'th', attr: null, classes: ['old'], kind: '使わない', moved: true, contentId: 'p-0000000000000002' }], evidence: null, date: '2026-01-01' }],
  project: { name: '見本の店', description: '見本の説明', overview: [{ source: 'S1', file: '', line: 3, text: 'ボタンは、見つけやすくします。' }] },
  sources: [
    { id: 'S1', title: 'ボタン', location: 'docs/button.md', version: 'abc', state: '新規' },
    { id: 'S2', title: 'DESIGN.mdの決定の記録', location: 'DESIGN.mdの決定の記録.json', version: 'なし', state: '決定の記録' },
  ],
  existing: { form: 'なし', sources: [{ id: 'S9', title: '昔(版)', location: 'a.md', version: 'v' }], max: { Colors: 2 }, sha256: 'なし' },
  tokens: [{ name: 'colors.text', value: '#1A1A1C', source: 'S1', file: 'a/b.md', line: 7, quote: 'Ink-900 は #1A1A1C です。' }, { name: 'typography.body-md.fontFamily', value: 'Example `Sans`', source: 'S1', file: '', line: 8, quote: '書体は Example Sans。' }],
  rules: [
    { prefix: 'Colors', number: 3, text: '本文の文字の色は `colors.text` とする', source: 'S1', file: 'a/b.md', line: 3, quote: '本文のテキストには、Ink-900 を使用します。', weight: '直す', place: 'コード', scope: 'どの画面でも、本文の文字の色', textOrigin: '実行者が書いた', pass: '`color: #1A1A1C;`', fail: '`color: #333333;`', tokens: ['colors.text'], origin: '新規', rejected: [{ source: 'S1', file: 'a/b.md', line: 4, quote: '本文は黒とする。', reason: '食い違う' }] },
    { prefix: 'Components', number: 1, text: 'th の部品 G003 のうち、クラス `cell` をすべて持つ要素は、`th[type=text].cell`(基本) のどれかの作りにする', source: 'S2', file: '', line: null, quote: 'D2: th の部品 G003', weight: '直す', place: 'コード', scope: '', pass: '`<th type="text" class="cell">`', fail: '`<th type="text" class="cell" style="color:red">`', tokens: [], origin: '部品の決定 D2', rejected: [] },
  ],
  removed: ['Colors-01'],
  excluded: [{ source: 'S1', file: 'a/b.md', line: 5, quote: '文書は四半期ごとに更新する。', reason: '8 個の節のどれにも当たらない' }],
  template: { state: '使う', source: 'S1', location: 'https://example.com/x.zip', version: 'abc' },
  max: { Colors: 3, Components: 1 },
});
const text = (edit = (j) => j) => `${JSON.stringify(edit(JSON.parse(renderRecord(data()))), null, 2)}\n`;

test('データから組み立てた JSON の全文を読み直すと、同じ構造になり、書き方が決まった形になる', () => {
  const t = renderRecord(data());
  assert.equal(`${JSON.stringify(JSON.parse(t), null, 2)}\n`, t);
  const rec = parseRecord(t);
  assert.deepEqual(rec.problems, []);
  const d = data();
  assert.deepEqual(Object.keys(JSON.parse(t)), ['値', '部品', 'プロジェクト', '出典', '既にある DESIGN.md', 'ルールの文書のトークン', '規則', '消す規則', '入れなかった決まり', '雛形', '規則の番号の最大']);
  assert.deepEqual(rec.values, d.values);
  assert.deepEqual(rec.parts, d.parts);
  assert.deepEqual(rec.project, d.project);
  assert.deepEqual(rec.sources, d.sources);
  assert.deepEqual(rec.existing.sources, d.existing.sources);
  assert.equal(rec.existing.max.Colors, 2);
  assert.deepEqual(rec.tokens, d.tokens);
  assert.deepEqual(rec.rules, d.rules);
  assert.deepEqual(rec.removed, d.removed);
  assert.deepEqual(rec.excluded, d.excluded);
  assert.deepEqual(rec.template, d.template);
  assert.deepEqual(rec.max, Object.fromEntries(PREFIXES.map((p) => [p, d.max[p] ?? 0])));
  assert.deepEqual(recordProblems(t), []);
});

test('ルールの文書の文は、規則の出典の文書の id、ファイル、行、文と、採らなかった決まりと入れなかった決まりに、文そのものを持つ', () => {
  const j = JSON.parse(renderRecord(data()));
  assert.deepEqual(j.規則[0].出典, { '文書の id': 'S1', ファイル: 'a/b.md', 行: 3, 文: '本文のテキストには、Ink-900 を使用します。' });
  assert.deepEqual(j.規則[0].採らなかった決まり, [{ 識別: j.規則[0].採らなかった決まり[0].識別, 番号: 'R001', '文書の id': 'S1', ファイル: 'a/b.md', 行: 4, 文: '本文は黒とする。', 採らなかった理由: '食い違う' }]);
  assert.deepEqual(j.入れなかった決まり, [{ 識別: j.入れなかった決まり[0].識別, 番号: 'E001', '文書の id': 'S1', ファイル: 'a/b.md', 行: 5, 文: '文書は四半期ごとに更新する。', 入れなかった理由: '8 個の節のどれにも当たらない' }]);
  assert.deepEqual(j.規則[1].出典, { '文書の id': 'S2', ファイル: null, 行: null, 文: 'D2: th の部品 G003' });
  assert.equal(j.規則[0].見出し, 'Colors-03');
  assert.equal(j.部品[0].作り[0].種類の属性, 'text');
  assert.equal(j.部品[0].作り[1].種類の属性, null);
  assert.equal(j.値[0].値の内容の番号, 'v-0000000000000001');
  assert.equal(j.部品[0].まとまりの内容の番号, 'g-0000000000000003');
  assert.equal(j.部品[0].作り[0].部品の内容の番号, 'p-0000000000000001');
});

test('旧い形の Markdown や JSON でない文字列は、読めない食い違いに挙げる', () => {
  assert.ok(parseRecord('# DESIGN.mdの決定の記録\n\n## 値\n').problems[0].startsWith('JSON として読めない'));
  assert.ok(parseRecord('[]').problems.length > 0);
});

test('食い違いを見つける: 出典がない、番号が最大より大きい、部品の規則がない、同じ文が 2 か所、見出しが違う', () => {
  const problems = (edit) => recordProblems(text(edit));
  assert.ok(problems((j) => { j.規則[0].出典['文書の id'] = 'S7'; return j; }).some((p) => p.includes('出典 S7 が、項目「出典」にない')));
  assert.ok(problems((j) => { j.規則の番号の最大.Colors = 2; return j; }).some((p) => p.includes('最大 2 より大きい')));
  assert.ok(problems((j) => { j.規則.splice(1, 1); return j; }).some((p) => p.includes('部品の決定 D2 に対応する規則が、0 件')));
  // 同じ行で同じ文(先頭の箇条書きの印と空白の違いは同じ文とする)なら 2 か所にある。同じ行の別の文は 2 か所にならない。
  assert.ok(problems((j) => { Object.assign(j.入れなかった決まり[0], { 行: 3, 文: '本文のテキストには、Ink-900 を使用します。' }); return j; }).some((p) => p.includes('2 か所にある')));
  assert.ok(problems((j) => { Object.assign(j.入れなかった決まり[0], { 行: 3, 文: '- 本文の テキストには、Ink-900 を\n使用します。' }); return j; }).some((p) => p.includes('2 か所にある')));
  assert.ok(!problems((j) => { j.入れなかった決まり[0].行 = 3; return j; }).some((p) => p.includes('2 か所にある')));
  assert.ok(problems((j) => { j.規則[0].見出し = 'Colors-04'; return j; }).some((p) => p.includes('見出し「Colors-04」')));
  assert.ok(problems((j) => { j.部品[0].作り[0].作りの名前 = 'th.cell'; return j; }).some((p) => p.includes('作りの名前「th.cell」が')));
  assert.deepEqual(problems((j) => j), []);
});

test('規則 1 件の塊は、出典の行を、ファイルが null のときは「S1 「文」」、ファイルがあるときは「S1 パス 「文」」の形で持つ', () => {
  const rec = parseRecord(renderRecord(data()));
  const lines = renderRule(rec.rules[0]).split('\n');
  assert.equal(lines[0], '### Colors-03: 本文の文字の色は `colors.text` とする');
  assert.equal(lines[1], '- 出典: S1 a/b.md 「本文のテキストには、Ink-900 を使用します。」');
  assert.ok(lines.includes('- 採らなかった決まり: S1 a/b.md 「本文は黒とする。」(採らなかった理由: 食い違う)'));
  assert.equal(renderRule(rec.rules[1]).split('\n')[1], '- 出典: S2 「D2: th の部品 G003」');
  assert.ok(renderRule(rec.rules[1]).split('\n').includes('- 番号の由来: 部品の決定 D2'));
});

test('規則の塊の行は、決まりの対象があるときだけ、出典の次に「- 決まりの対象:」の行を持つ。欄がない記録は、空として読む', () => {
  const rec = parseRecord(renderRecord(data()));
  const lines = renderRule(rec.rules[0]).split('\n');
  assert.equal(lines[2], '- 決まりの対象: どの画面でも、本文の文字の色');
  assert.ok(!renderRule(rec.rules[1]).includes('決まりの対象'));
  const j = JSON.parse(renderRecord(data()));
  delete j.規則[0].決まりの対象;
  delete j.規則[0].例文の出どころ;
  const old = parseRecord(JSON.stringify(j));
  assert.equal(old.rules[0].scope, '');
  assert.ok(!renderRule(old.rules[0]).includes('決まりの対象'));
});
