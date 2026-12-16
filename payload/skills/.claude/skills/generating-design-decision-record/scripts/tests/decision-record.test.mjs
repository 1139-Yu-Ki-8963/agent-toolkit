#!/usr/bin/env node
// 目的: decision-record.mjs が、部品の規則の文を共通のクラスがあるときとないときと作りにクラスのないときの形で作り、章の全文を組み立てて読み直すと同じ構造になり(逆引用符を持つ値を含む)、決めた形に合わない記録の食い違いを見つけることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の decision-record.mjs と read-decisions.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { componentRule, parseRecord, PREFIXES, recordProblems, renderChapters, renderRule } from '../decision-record.mjs';
import { parseDecisions } from '../read-decisions.mjs';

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

// 章の全文の元のデータ。逆引用符を持つトークンの値を含む。
const data = () => ({
  project: { name: '見本の店', description: '見本の説明', overview: [{ source: 'S1', file: '', text: 'ボタンは、見つけやすくします。' }] },
  sources: [
    { id: 'S1', title: 'ボタン', location: 'docs/button.md', version: 'abc', state: '新規' },
    { id: 'S2', title: 'DESIGN.mdの決定の記録', location: 'DESIGN.mdの決定の記録.md', version: 'なし', state: '決定の記録' },
  ],
  existing: { form: 'なし', sources: [{ id: 'S9', title: '昔(版)', location: 'a.md', version: 'v' }], max: { Colors: 2 } },
  tokens: [{ name: 'colors.text', value: '#1A1A1C', source: 'S1', file: 'a/b.md', quote: 'Sumi-900 は #1A1A1C です。' }, { name: 'typography.body-md.fontFamily', value: 'Noto `Sans` JP', source: 'S1', file: '', quote: '書体は Noto Sans JP。' }],
  rules: [
    { prefix: 'Colors', number: 3, text: '本文の文字の色は `colors.text` とする', source: 'S1', file: 'a/b.md', quote: '本文のテキストには、Sumi-900 を使用します。', weight: '直す', place: 'コード', pass: '`color: #1A1A1C;`', fail: '`color: #333333;`', tokens: ['colors.text'], origin: '新規', rejected: [{ source: 'S1', file: '', quote: '本文は黒とする。', reason: '食い違う' }] },
    { prefix: 'Components', number: 1, text: 'th の部品 G003 は、対象を `th` に当たる要素だけとし、そのどれかの作りにする', source: 'S2', file: '', quote: 'D2: th の部品 G003', weight: '直す', place: 'コード', pass: '`<th>`', fail: '`<th style="color:red">`', tokens: [], origin: '部品の決定 D2', rejected: [] },
  ],
  removed: ['Colors-01'],
  excluded: [{ source: 'S1', file: '', quote: '文書は四半期ごとに更新する。', reason: '8 個の節のどれにも当たらない' }],
  sentences: [{ kind: '規則', label: 'b.md:3', quote: '本文のテキストには、Sumi-900 を使用します。', where: 'Colors-03' }, { kind: '規則', label: 'b.md:4', quote: '本文は黒とする。', where: 'Colors-03' }, { kind: '入れなかった決まり', label: 'b.md:5', quote: '文書は四半期ごとに更新する。', where: '入れなかった決まり' }],
  template: { state: '使う', source: 'S1', location: 'https://example.com/x.zip', version: 'abc' },
  max: { Colors: 3, Components: 1 },
});
const record = () => `# DESIGN.mdの決定の記録\n\n## 値\n\n- D1: 主の色(colors.primary)は \`#1A5FB4\` とする。根拠: a.css:2 \`.a{}\`(使われた回数 3)。決めた日: 2026-01-01。\n\n## 部品\n\n- D2: th の部品 G003は、\`th\`(基本) のどれかの作りにしなければならない(画面専用: なし、使わない: なし)。根拠: a.html:1。決めた日: 2026-01-01。\n\n${renderChapters(data())}`;

test('章の全文を組み立てて読み直すと、同じ構造になる', () => {
  const rec = parseRecord(record());
  assert.deepEqual(rec.problems, []);
  const d = data();
  assert.deepEqual(rec.project, d.project);
  assert.deepEqual(rec.sources, d.sources);
  assert.deepEqual(rec.existing.sources, d.existing.sources);
  assert.equal(rec.existing.max.Colors, 2);
  assert.deepEqual(rec.tokens, d.tokens);
  assert.deepEqual(rec.rules, d.rules);
  assert.deepEqual(rec.removed, d.removed);
  assert.deepEqual(rec.excluded, d.excluded);
  assert.deepEqual(rec.sentences, d.sentences);
  assert.deepEqual(rec.template, { state: '使う', source: 'S1', location: 'https://example.com/x.zip', version: 'abc' });
  assert.deepEqual(rec.max, Object.fromEntries(PREFIXES.map((p) => [p, d.max[p] ?? 0])));
  assert.deepEqual(recordProblems(rec), []);
});

test('規則の塊は、DESIGN.md の塊の 5 行(出典、重さ、確かめる場所、合格の例、違反の例)を同じ順に持つ', () => {
  const lines = renderRule(data().rules[0]).split('\n');
  assert.deepEqual(lines.slice(1, 6).map((l) => l.split(': ')[0]), ['- 出典', '- 重さ', '- 確かめる場所', '- 合格の例', '- 違反の例']);
  assert.match(lines[0], /^### Colors-03: /);
});

test('旧い形の記録(値と部品の章だけ)は、値と部品の行を読めて、足りない章を食い違いに挙げる', () => {
  const old = '# DESIGN.mdの決定の記録\n\n## 値\n\n- D1: 主の色(colors.primary)は `#1A5FB4` とする。根拠: a.css:2 `.a{}`(使われた回数 3)。決めた日: 2026-01-01。\n\n## 部品\n\n- D2: th の部品 G003は、`th`(基本) のどれかの作りにしなければならない(画面専用: なし、使わない: なし)。根拠: a.html:1。決めた日: 2026-01-01。\n';
  const rec = parseRecord(old);
  assert.deepEqual(rec.values.map((v) => v.id), ['D1']);
  assert.deepEqual(rec.parts.map((v) => v.id), ['D2']);
  assert.ok(rec.problems.some((p) => p.includes('章「プロジェクト」がない')));
});

test('新しい文の形の部品の行も、旧い文の形の部品の行も読める', () => {
  const line = (head) => `## 部品\n\n- D2: th の部品 G003は、${head}。根拠: a.html:1。決めた日: 2026-01-01。\n`;
  for (const head of ['`th`(基本) のどれかの作りにしなければならない(画面専用: なし、使わない: なし)', '`th`(基本) のどれかの作りにする(画面専用: なし、使わない: なし)']) {
    assert.deepEqual(parseDecisions(line(head)).parts[0].builds, [{ build: 'th', kind: '基本' }]);
  }
});

test('食い違いを見つける: 出典がない、番号が最大より大きい、部品の規則がない、振り分けた文が 0 回か 2 回', () => {
  const text = (edit) => parseRecord(edit(record()));
  assert.ok(recordProblems(text((t) => t.replace('- 出典: S1 a/b.md 「本文のテキスト', '- 出典: S7 a/b.md 「本文のテキスト'))).some((p) => p.includes('出典 S7 が、章「出典」にない')));
  assert.ok(recordProblems(text((t) => t.replace('- Colors: 3', '- Colors: 2'))).some((p) => p.includes('最大 2 より大きい')));
  assert.ok(recordProblems(text((t) => t.replace('### Components-01:', '### Components-01x:').replace(/^### Components-01x:.*$/m, '### Shapes-01: x'))).some((p) => p.includes('部品の決定 D2 に対応する規則が、0 件')));
  assert.deepEqual(recordProblems(text((t) => t.replace('- 規則: b.md:4 「本文は黒とする。」(行き先: Colors-03)\n', ''))), []);
  assert.ok(recordProblems(text((t) => t.replace('「文書は四半期ごとに更新する。」(行き先', '「ない文。」(行き先'))).some((p) => p.includes('0 回ある')));
});

test('重さと確かめる場所の選択肢にない値と、並びの違う章を見つける', () => {
  const p = recordProblems(parseRecord(record().replace('- 重さ: 直す\n- 確かめる場所: コード\n- 合格の例: `color', '- 重さ: 大切\n- 確かめる場所: 紙\n- 合格の例: `color')));
  assert.ok(p.some((x) => x.includes('重さ「大切」')));
  assert.ok(p.some((x) => x.includes('確かめる場所「紙」')));
  const swapped = record().replace('## 消す規則', '## 入れなかった決まり@').replace('## 入れなかった決まり\n', '## 消す規則\n').replace('## 入れなかった決まり@', '## 入れなかった決まり');
  assert.ok(recordProblems(parseRecord(swapped)).some((x) => x.includes('章の並びが決めた順')));
});
