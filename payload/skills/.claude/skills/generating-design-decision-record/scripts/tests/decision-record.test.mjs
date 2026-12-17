#!/usr/bin/env node
// 目的: decision-record.mjs が、部品の規則の文を共通のクラスがあるときとないときと作りにクラスのないときと種類の属性を持つときの形で作り、データから組み立てた JSON の全文を読み直すと同じ構造になり、決めた形に合わない記録の食い違い(出典、番号、部品の規則、同じ文が 2 か所)を見つけることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の decision-record.mjs と read-decisions.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { componentRule, parseRecord, PREFIXES, recordProblems, renderRecord } from '../decision-record.mjs';

const part = (builds) => ({ id: 'D2', tag: 'th', group: 'G003', builds });

test('共通のクラスがあるときは、クラスをすべて持つ要素を対象にする文になる', () => {
  const r = componentRule(part([{ build: 'th.cell.head', kind: '基本' }, { build: 'th.cell.head.wide', kind: '変種' }, { build: 'th.cell.note', kind: '画面専用' }, { build: 'th.x', kind: '使わない' }]));
  assert.equal(r.text, 'th の部品 G003 のうち、クラス `cell` をすべて持つ要素は、`th.cell.head`(基本)、`th.cell.head.wide`(変種)、`th.cell.note`(画面専用) のどれかの作りにする');
  assert.equal(r.pass, '`<th class="cell head">`');
});

test('共通のクラスがないときは、作りを並べて対象にする文になる(クラスのない作りを含む)', () => {
  const r = componentRule(part([{ build: 'th', kind: '基本' }, { build: 'th.cell', kind: '変種' }, { build: 'th.moved', kind: '変種', moved: true }]));
  assert.equal(r.text, 'th の部品 G003 は、対象を `th`、`th.cell` に当たる要素だけとし、そのどれかの作りにする');
  assert.equal(r.pass, '`<th>`');
});

test('使う作りが 1 つのときは、その作りのクラスをすべて共通のクラスにする', () => {
  assert.equal(componentRule(part([{ build: 'th.cell.head', kind: '基本' }])).text, 'th の部品 G003 のうち、クラス `cell`、`head` をすべて持つ要素は、`th.cell.head`(基本) のどれかの作りにする');
});

test('種類の属性を持つ作りは、作りの名前に [type=値] を持ち、合格の例の開きタグに type 属性を持つ', () => {
  const d = { id: 'D2', tag: 'x-widget', group: 'G001', builds: [{ build: 'x-widget[type=text].wide', tag: 'x-widget', attr: 'text', classes: ['wide'], kind: '基本' }, { build: 'x-widget[type=checkbox].wide', tag: 'x-widget', attr: 'checkbox', classes: ['wide'], kind: '変種' }] };
  const r = componentRule(d);
  assert.equal(r.text, 'x-widget の部品 G001 のうち、クラス `wide` をすべて持つ要素は、`x-widget[type=text].wide`(基本)、`x-widget[type=checkbox].wide`(変種) のどれかの作りにする');
  assert.equal(r.pass, '`<x-widget type="text" class="wide">`');
  assert.equal(r.fail, '`<x-widget type="text" class="wide" style="color:red">`');
  assert.equal(componentRule({ ...d, builds: [{ build: 'x-widget[type=text]', kind: '基本' }] }).pass, '`<x-widget type="text">`');
});

// 決定の記録の元のデータ。逆引用符を持つトークンの値と、2 つのファイルを持つルールの文書(ファイルを持つ出典)を含む。
const data = () => ({
  values: [{ id: 'D1', role: '主の色', token: 'colors.primary', value: '#1A5FB4', valueId: 'V001', evidence: { file: 'a.css', line: 2, quote: '.a{}' }, count: 3, date: '2026-01-01' }],
  parts: [{ id: 'D2', tag: 'th', group: 'G003', builds: [{ build: 'th[type=text].cell', tag: 'th', attr: 'text', classes: ['cell'], kind: '基本', moved: false }, { build: 'th.old', tag: 'th', attr: null, classes: ['old'], kind: '使わない', moved: true }], evidence: null, date: '2026-01-01' }],
  project: { name: '見本の店', description: '見本の説明', overview: [{ source: 'S1', file: '', text: 'ボタンは、見つけやすくします。' }] },
  sources: [
    { id: 'S1', title: 'ボタン', location: 'docs/button.md', version: 'abc', state: '新規' },
    { id: 'S2', title: 'DESIGN.mdの決定の記録', location: 'DESIGN.mdの決定の記録.json', version: 'なし', state: '決定の記録' },
  ],
  existing: { form: 'なし', sources: [{ id: 'S9', title: '昔(版)', location: 'a.md', version: 'v' }], max: { Colors: 2 }, sha256: 'なし' },
  tokens: [{ name: 'colors.text', value: '#1A1A1C', source: 'S1', file: 'a/b.md', quote: 'Sumi-900 は #1A1A1C です。' }, { name: 'typography.body-md.fontFamily', value: 'Noto `Sans` JP', source: 'S1', file: '', quote: '書体は Noto Sans JP。' }],
  rules: [
    { prefix: 'Colors', number: 3, text: '本文の文字の色は `colors.text` とする', source: 'S1', file: 'a/b.md', line: 3, quote: '本文のテキストには、Sumi-900 を使用します。', weight: '直す', place: 'コード', pass: '`color: #1A1A1C;`', fail: '`color: #333333;`', tokens: ['colors.text'], origin: '新規', rejected: [{ source: 'S1', file: 'a/b.md', line: 4, quote: '本文は黒とする。', reason: '食い違う' }] },
    { prefix: 'Components', number: 1, text: 'th の部品 G003 のうち、クラス `cell` をすべて持つ要素は、`th[type=text].cell`(基本) のどれかの作りにする', source: 'S2', file: '', line: null, quote: 'D2: th の部品 G003', weight: '直す', place: 'コード', pass: '`<th type="text" class="cell">`', fail: '`<th type="text" class="cell" style="color:red">`', tokens: [], origin: '部品の決定 D2', rejected: [] },
  ],
  removed: ['Colors-01'],
  excluded: [{ source: 'S1', file: 'a/b.md', line: 5, quote: '文書は四半期ごとに更新する。', reason: '8 個の節のどれにも当たらない' }],
  template: { state: '使う', source: 'S1', location: 'https://example.com/x.zip', version: 'abc' },
  max: { Colors: 3, Components: 1 },
  extra: { メモ: '残す文' },
});
const text = (edit = (j) => j) => `${JSON.stringify(edit(JSON.parse(renderRecord(data()))), null, 2)}\n`;

test('データから組み立てた JSON の全文を読み直すと、同じ構造になり、書き方が決まった形になる', () => {
  const t = renderRecord(data());
  assert.equal(`${JSON.stringify(JSON.parse(t), null, 2)}\n`, t);
  const rec = parseRecord(t);
  assert.deepEqual(rec.problems, []);
  const d = data();
  assert.deepEqual(Object.keys(JSON.parse(t)), ['値', '部品', 'プロジェクト', '出典', '既にある DESIGN.md', 'ルールの文書のトークン', '規則', '消す規則', '入れなかった決まり', '雛形', '規則の番号の最大', 'メモ']);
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
  assert.deepEqual(rec.extra, { メモ: '残す文' });
  assert.deepEqual(recordProblems(rec), []);
});

test('ルールの文書の文は、規則の出典の文書の id、ファイル、行、文と、採らなかった決まりと入れなかった決まりに、文そのものを持つ', () => {
  const j = JSON.parse(renderRecord(data()));
  assert.deepEqual(j.規則[0].出典, { '文書の id': 'S1', ファイル: 'a/b.md', 行: 3, 文: '本文のテキストには、Sumi-900 を使用します。' });
  assert.deepEqual(j.規則[0].採らなかった決まり, [{ '文書の id': 'S1', ファイル: 'a/b.md', 行: 4, 文: '本文は黒とする。', 採らなかった理由: '食い違う' }]);
  assert.deepEqual(j.入れなかった決まり, [{ '文書の id': 'S1', ファイル: 'a/b.md', 行: 5, 文: '文書は四半期ごとに更新する。', 入れなかった理由: '8 個の節のどれにも当たらない' }]);
  assert.deepEqual(j.規則[1].出典, { '文書の id': 'S2', ファイル: null, 行: null, 文: 'D2: th の部品 G003' });
  assert.equal(j.規則[0].見出し, 'Colors-03');
  assert.equal(j.部品[0].作り[0].種類の属性, 'text');
  assert.equal(j.部品[0].作り[1].種類の属性, null);
  assert.equal(j.値[0]['値の id'], 'V001');
});

test('旧い形の Markdown や JSON でない文字列は、読めない食い違いに挙げる', () => {
  assert.ok(parseRecord('# DESIGN.mdの決定の記録\n\n## 値\n').problems[0].startsWith('JSON として読めない'));
  assert.ok(parseRecord('[]').problems.length > 0);
  assert.ok(parseRecord('{}').problems.some((p) => p.includes('項目「プロジェクト」がない')));
});

test('食い違いを見つける: 出典がない、番号が最大より大きい、部品の規則がない、同じ文が 2 か所、見出しが違う', () => {
  const problems = (edit) => recordProblems(parseRecord(text(edit)));
  assert.ok(problems((j) => { j.規則[0].出典['文書の id'] = 'S7'; return j; }).some((p) => p.includes('出典 S7 が、項目「出典」にない')));
  assert.ok(problems((j) => { j.規則の番号の最大.Colors = 2; return j; }).some((p) => p.includes('最大 2 より大きい')));
  assert.ok(problems((j) => { j.規則.splice(1, 1); return j; }).some((p) => p.includes('部品の決定 D2 に対応する規則が、0 件')));
  assert.ok(problems((j) => { j.入れなかった決まり[0].行 = 3; return j; }).some((p) => p.includes('2 か所にある')));
  assert.ok(problems((j) => { j.規則[0].見出し = 'Colors-04'; return j; }).some((p) => p.includes('見出し「Colors-04」')));
  assert.ok(problems((j) => { j.部品[0].作り[0].作りの名前 = 'th.cell'; return j; }).some((p) => p.includes('作りの名前「th.cell」が')));
  assert.deepEqual(problems((j) => j), []);
});

test('重さと確かめる場所の選択肢にない値と、並びの違う項目と、足りない項目を見つける', () => {
  const p = recordProblems(parseRecord(text((j) => { j.規則[0].重さ = '大切'; j.規則[0].確かめる場所 = '紙'; return j; })));
  assert.ok(p.some((x) => x.includes('重さ「大切」')));
  assert.ok(p.some((x) => x.includes('確かめる場所「紙」')));
  const swapped = text((j) => ({ 規則: j.規則, ...j }));
  assert.ok(recordProblems(parseRecord(swapped)).some((x) => x.includes('項目の並びが決めた順')));
  assert.ok(recordProblems(parseRecord(text((j) => { delete j.雛形; return j; }))).some((x) => x.includes('項目「雛形」がない')));
  assert.ok(recordProblems(parseRecord(text((j) => { j.値 = 'x'; return j; }))).some((x) => x.includes('項目「値」が配列でない')));
});
