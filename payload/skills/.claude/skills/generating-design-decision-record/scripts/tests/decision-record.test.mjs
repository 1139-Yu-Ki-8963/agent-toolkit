#!/usr/bin/env node
// 目的: decision-record.mjs が、部品の規則の文を共通のクラスがあるときとないときと作りにクラスのないときと種類の属性を持つときの形で作り、データから組み立てた JSON の全文を読み直すと同じ構造になり、決めた形に合わない記録の食い違い(出典、番号、部品の規則、同じ文が 2 か所)を見つけることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の decision-record.mjs と read-decisions.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { componentRule, componentSource, PREFIXES, recordProblems, renderRecord } from '../decision-record.mjs';
import { parseRecord } from './記録を読み直す.mjs';
import { shapeLines } from '../read-decisions.mjs';

const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'decision-record-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const G3 = 'g-3333333333333333';
const V1 = 'v-1111111111111111';
const partNumber = (name) => `p-${Buffer.from(name).toString('hex').padEnd(16, '0').slice(0, 16)}`;

const part = (builds) => ({ id: 'D2', tag: 'th', groupNumber: G3, builds });

test('共通のクラスがあるときは、クラスをすべて持つ要素を対象にする文になる', () => {
  const r = componentRule(part([{ build: 'th.cell.head', kind: '基本' }, { build: 'th.cell.head.wide', kind: '変種' }, { build: 'th.cell.note', kind: '画面専用' }, { build: 'th.x', kind: '使わない' }]));
  assert.equal(r.text, 'th の部品のうち、クラス `cell` をすべて持つ要素は、`th.cell.head`(基本)、`th.cell.head.wide`(変種)、`th.cell.note`(画面専用) のどれかの作りにする');
  assert.equal(r.pass, '`<th class="cell head">`');
});

test('共通のクラスがないときは、作りを並べて対象にする文になる(クラスのない作りを含む)', () => {
  const r = componentRule(part([{ build: 'th', kind: '基本' }, { build: 'th.cell', kind: '変種' }, { build: 'th.moved', kind: '変種', moved: true }]));
  assert.equal(r.text, 'th の部品は、対象を `th`、`th.cell` に当たる要素だけとし、そのどれかの作りにする');
  assert.equal(r.pass, '`<th>`');
});

test('使う作りが 1 つのときは、その作りのクラスをすべて共通のクラスにする', () => {
  assert.equal(componentRule(part([{ build: 'th.cell.head', kind: '基本' }])).text, 'th の部品のうち、クラス `cell`、`head` をすべて持つ要素は、`th.cell.head`(基本) のどれかの作りにする');
});

test('種類の属性を持つ作りは、作りの名前に [type=値] を持ち、合格の例の開きタグに type 属性を持つ', () => {
  const d = { id: 'D2', tag: 'x-widget', groupNumber: G3, builds: [{ build: 'x-widget[type=text].wide', tag: 'x-widget', attr: 'text', classes: ['wide'], kind: '基本' }, { build: 'x-widget[type=checkbox].wide', tag: 'x-widget', attr: 'checkbox', classes: ['wide'], kind: '変種' }] };
  const r = componentRule(d);
  assert.equal(r.text, 'x-widget の部品のうち、クラス `wide` をすべて持つ要素は、`x-widget[type=text].wide`(基本)、`x-widget[type=checkbox].wide`(変種) のどれかの作りにする');
  assert.equal(r.pass, '`<x-widget type="text" class="wide">`');
  assert.equal(r.fail, '`<x-widget type="text" class="wide" style="color:red">`');
  assert.equal(componentRule({ ...d, builds: [{ build: 'x-widget[type=text]', kind: '基本' }] }).pass, '`<x-widget type="text">`');
});

// 決定の記録の元のデータ。逆引用符を持つトークンの値と、2 つのファイルを持つルールの文書(ファイルを持つ出典)を含む。
const data = () => ({
  values: [{ id: 'D1', role: '主の色', token: 'colors.primary', value: '#1A5FB4', valueNumber: V1, evidence: { file: 'a.css', line: 2, quote: '.a{}' }, count: 3, date: '2026-01-01' }],
  parts: [{ id: 'D2', tag: 'th', groupNumber: G3, builds: [{ build: 'th[type=text].cell', tag: 'th', attr: 'text', classes: ['cell'], kind: '基本', moved: false, number: partNumber('a') }, { build: 'th.old', tag: 'th', attr: null, classes: ['old'], kind: '使わない', moved: true, number: partNumber('b') }], evidence: null, date: '2026-01-01' }],
  project: { name: '見本の店', description: '見本の説明', overview: [{ source: 'S1', file: '', line: 3, text: 'ボタンは、見つけやすくします。' }] },
  sources: [
    { id: 'S1', title: 'ボタン', location: 'docs/button.md', version: 'abc', state: '新規' },
    { id: 'S2', title: 'DESIGN.mdの決定の記録', location: 'DESIGN.mdの決定の記録.json', version: 'なし', state: '決定の記録' },
  ],
  existing: { form: 'なし', sources: [{ id: 'S9', title: '昔(版)', location: 'a.md', version: 'v' }], max: { Colors: 2 }, sha256: 'なし' },
  tokens: [{ name: 'colors.text', value: '#1A1A1C', source: 'S1', file: 'a/b.md', line: 7, quote: 'Ink-900 は #1A1A1C です。' }, { name: 'typography.body-md.fontFamily', value: 'Example `Sans`', source: 'S1', file: '', line: 8, quote: '書体は Example Sans。' }],
  rules: [
    { prefix: 'Colors', number: 3, text: '本文の文字の色は `colors.text` とする', source: 'S1', file: 'a/b.md', line: 3, quote: '本文のテキストには、Ink-900 を使用します。', weight: '直す', place: 'コード', pass: '`color: #1A1A1C;`', fail: '`color: #333333;`', tokens: ['colors.text'], origin: '新規', rejected: [{ source: 'S1', file: 'a/b.md', line: 4, quote: '本文は黒とする。', reason: '食い違う' }] },
    { prefix: 'Components', number: 1, text: 'th の部品のうち、クラス `cell` をすべて持つ要素は、`th[type=text].cell`(基本) のどれかの作りにする', source: 'S2', file: '', line: null, quote: componentSource({ id: 'D2', tag: 'th' }), weight: '直す', place: 'コード', pass: '`<th type="text" class="cell">`', fail: '`<th type="text" class="cell" style="color:red">`', tokens: [], origin: '部品の決定 D2', rejected: [] },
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
  assert.deepEqual(recordProblems(t), []);
  const d = data();
  assert.deepEqual(Object.keys(JSON.parse(t)), ['値', '部品', 'プロジェクト', '出典', '既にある DESIGN.md', 'ルールの文書のトークン', '規則', '消す規則', '入れなかった決まり', '雛形', '規則の番号の最大']);
  assert.deepEqual(rec.values, d.values);
  assert.deepEqual(rec.parts, d.parts);
  assert.deepEqual(rec.project, d.project);
  assert.deepEqual(rec.sources, d.sources);
  assert.deepEqual(rec.existing.sources, d.existing.sources);
  assert.equal(rec.existing.max.Colors, 2);
  assert.deepEqual(rec.tokens, d.tokens);
  assert.deepEqual(rec.rules.map(({ heading, target, exampleOrigin, ...r }) => r), d.rules);
  assert.deepEqual(rec.rules.map((r) => [r.target, r.exampleOrigin]), [['', '実行者が書いた'], ['', '実行者が書いた']]);
  assert.deepEqual(rec.rules.map((r) => r.heading), ['Colors-03', 'Components-01']);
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
  assert.deepEqual(j.規則[1].出典, { '文書の id': 'S2', ファイル: null, 行: null, 文: 'D2: th の部品' });
  assert.equal(j.規則[0].見出し, 'Colors-03');
  assert.equal(j.部品[0].作り[0].種類の属性, 'text');
  assert.equal(j.部品[0].作り[1].種類の属性, null);
  assert.equal(j.値[0].値の内容の番号, V1);
  assert.equal(j.部品[0].まとまりの内容の番号, G3);
  assert.equal(j.部品[0].作り[0].部品の内容の番号, partNumber('a'));
  assert.equal(j.値[0]['値の id'], undefined, '人が読む通し番号は持たない');
});

test('旧い形の Markdown や JSON でない文字列は、読めない食い違いに挙げる', () => {
  assert.ok(recordProblems('# DESIGN.mdの決定の記録\n\n## 値\n')[0].startsWith('JSON として読めない'));
  assert.ok(recordProblems('[]').length > 0);
  assert.ok(recordProblems('{}').some((p) => p.includes('項目の並びが決めた順')));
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
  assert.ok(problems((j) => { j.規則[0].見出し = 'Colors-04'; return j; }).some((p) => p.includes('規則 Colors-03 の見出しが')));
  assert.ok(problems((j) => { j.部品[0].作り[0].作りの名前 = 'th.cell'; return j; }).some((p) => p.includes('作りの名前「th.cell」が')));
  assert.deepEqual(problems((j) => j), []);
});

test('食い違いの文と順: 番号、出典、最大の番号、決定の番号、見た目の決定、雛形', () => {
  assert.deepEqual(recordProblems(text((j) => {
    j.値[0].識別 = 'dv-0000000000000000';
    j.入れなかった決まり[0].番号 = 'E009';
    j.出典.push({ ...j.出典[0] });
    j.規則[0].採らなかった決まり[0]['文書の id'] = 'S7';
    j.規則[0].番号の由来 = '新規';
    j['既にある DESIGN.md'].規則の最大の番号.Colors = 3;
    j.部品[0].決定の番号 = 'D1';
    j.雛形['文書の id'] = 'S8';
    j.画面に出た部品の見た目 = [1, 2].map(() => ({ 決定の番号: 'D5', 使いみち: '主なボタン' }));
    return j;
  })).filter((x) => !/識別、|出典 の 3 件目|採らなかった決まり の/.test(x)), [
    `値 の 1 件目の識別が、中身から作った識別 ${JSON.parse(renderRecord(data())).値[0].識別} と違う`,
    '入れなかった決まり の 1 件目の番号が、並びの順の番号 E001 と違う',
    '出典の番号が重なっている',
    '規則 Colors-03 の採らなかった決まりの出典 S7 が、項目「出典」にない',
    '規則 Colors-03 の番号が、既にある DESIGN.md の最大 3 以下なのに、由来が「既にある規則」でない',
    '雛形の出典 S8 が、項目「出典」にない',
    '決定の番号 D1 が重なっている',
    '決定の番号 D5 が重なっている',
    '部品の決定 D1 に対応する規則が、0 件ある(1 件にする)',
    '画面に出た見た目の決定の使いみち「主なボタン」が重なっている',
    '画面に出た見た目の決定 D5 に対応する規則が、0 件ある(1 件にする)',
    '画面に出た見た目の決定 D5 に対応する規則が、0 件ある(1 件にする)',
  ]);
});

test('並びの違う項目を見つける', () => {
  const swapped = text((j) => ({ 規則: j.規則, ...j }));
  assert.ok(recordProblems(swapped).some((x) => x.includes('項目の並びが決めた順')));
});

// 形のファイルは、選択肢にない値、足りない項目、型の違い、書いていない項目(人が書いたメモ)を、外れにする。
test('形のファイルが、選択肢の外の値と、足りない項目と、型の違いと、決まった 11 個の項目のほかの項目を外れにする', { skip: AJV_SKIP }, () => {
  const shape = (edit) => { const file = path.join(D, 'r.json'); fs.writeFileSync(file, text(edit)); return shapeLines('DESIGN.mdの決定の記録', file); };
  assert.deepEqual(shape((j) => j), []);
  const p = shape((j) => { j.規則[0].重さ = '大切'; j.規則[0].確かめる場所 = '紙'; return j; }).join('\n');
  assert.match(p, /\/規則\/0\/重さ: 値が \["直す","できれば直す"\] のどれでもない/);
  assert.match(p, /\/規則\/0\/確かめる場所/);
  assert.match(shape((j) => { delete j.雛形; return j; }).join('\n'), /\/雛形: 必須の欄がない/);
  assert.match(shape((j) => { j.値 = 'x'; return j; }).join('\n'), /\/値: 値の型が array でない/);
  assert.match(shape((j) => ({ ...j, メモ: '残す文' })).join('\n'), /\/メモ: 形にない欄がある/);
  assert.match(shape((j) => { j.値[0].値の内容の番号 = 'V001'; return j; }).join('\n'), /値の内容の番号: 値が正規表現/);
  assert.match(shape((j) => { j.部品[0].作り[0].区分 = '大事'; return j; }).join('\n'), /区分/);
});
