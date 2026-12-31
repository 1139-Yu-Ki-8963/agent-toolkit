#!/usr/bin/env node
// 目的: build-design-md.mjs が、決定の記録から DESIGN.md の下書きを、既にある DESIGN.md の行を変えずに組み立てることを確かめる。DESIGN.md がないとき、front matter のトークンの形の DESIGN.md があるとき(値の決定の優先、食い違うトークン、同じ値で名前が違うトークン、版更新と消す規則と置き換える規則)、前の版の形の DESIGN.md があるとき、雛形を使うとき(実物の雛形の一覧の雛形での番号の振り直しと出典の振り直しと、架空の雛形の行での、入れないトークン、Overview の行、一覧に行がないときの中止)、記録のあとに DESIGN.md が変わったとき、同じ記録から作った DESIGN.md があるとき
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-design-md.mjs と decision-record.mjs と build-design-md.mjs、tests/sample/決定の記録.json、../共通/assets/雛形の一覧.json と、その 1 行目が指す references/ の雛形
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, sha256, Stop } from '../build-design-md.mjs';
import { partId } from '../../../共通/scripts/content-id.mjs';
import { writeFixture } from '../make-sample.mjs';
import { parseRecord, recordProblems, renderRecord, renderRule, PREFIXES } from '../decision-record.mjs';
import { readTemplates, templatePath } from '../build-design-md.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 実物の雛形の一覧の 1 行目の雛形。Ajv がないときは、一覧を読めないので null にし、使うテストを飛ばす。
const REAL = AJV_SKIP ? null : readTemplates()[0];
const SAMPLE = fs.readFileSync(path.join(HERE, 'sample', '決定の記録.json'), 'utf8');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-build-design-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

const zero = () => Object.fromEntries(PREFIXES.map((p) => [p, 0]));
// 決定の記録の JSON の全文を、データから作る。
function record({ values = [], parts = [], project, sources, existing, tokens = [], rules = [], removed = [], excluded = [], template = null, max }) {
  return renderRecord({ values, parts, project, sources, existing, tokens, rules, removed, excluded, template, max: { ...zero(), ...max } });
}
// 作りの名前から、タグとクラスを分ける。
const build1 = (name, kind) => { const tag = name.match(/^[^.[]+/)[0]; const classes = name.split('.').slice(1); return { build: name, tag, attr: null, classes, kind, moved: false, contentId: partId({ タグ: tag, 種類の属性: null, クラス: classes }) }; };
const rule = (o) => ({ prefix: 'Colors', number: 1, text: 'x', source: 'S1', file: '', quote: 'q', weight: '直す', place: 'コード', pass: '`a`', fail: '`b`', tokens: [], origin: '新規', rejected: [], ...o });

test('DESIGN.md がないときは、記録のサンプルから、10 個の節と出典と値を持つ下書きになる', () => {
  const r = build({ recordText: SAMPLE, existingText: null, templateText: null });
  assert.equal(r.report.書き換えの有無, '書く');
  assert.match(r.text, /^---\nversion: alpha\nname: sample-project\n/);
  assert.match(r.text, /\ncolors:\n  primary: "#1A5FB4"\n  on-primary: "#FFFFFF"\n  text: "#1A1A1C"\n/);
  const heads = r.text.split('\n').filter((l) => l.startsWith('## '));
  assert.deepEqual(heads, ['## Overview', '## Colors', '## Typography', '## Layout', '## Elevation & Depth', '## Shapes', '## Motion', '## Components', '## Accessibility', '## Sources']);
  assert.match(r.text, /- S3: DESIGN.mdの決定の記録\(場所: DESIGN.mdの決定の記録.json、version: [0-9a-f]{64}\)/);
  assert.equal(r.report.規則の件数, 5);
  assert.match(r.text, /### Components-02: button の部品は、対象を/);
  // 種類の属性を持つ部品の規則は、作りの名前に [type=値] を持つ。出典の行は、ファイルが null のときパスを持たない。
  assert.match(r.text, /### Components-04: x-widget の部品のうち、クラス `wide` をすべて持つ要素は、`x-widget\[type=text\].wide`\(基本\) のどれかの作りにする\n- 出典: S3 「D5: x-widget の部品」\n/);
  assert.match(r.text, /### Colors-01: 本文の文字の色は `colors.text` とする\n- 出典: S2 「本文のテキストには、Ink-900 を使用します。」\n/);
});

test('同じ記録から作った DESIGN.md があるときは、書き換えない', () => {
  const first = build({ recordText: SAMPLE, existingText: null, templateText: null });
  const again = build({ recordText: SAMPLE, existingText: first.text, templateText: null });
  assert.equal(again.report.書き換えの有無, '変更なし');
  assert.equal(again.text, first.text);
});

const EXISTING = `---
version: alpha
name: shop-app
description: ショップの画面
colors:
  primary: "#0017C1"
  text: "#222222"
rounded:
  sm: 4px
  md: 8px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.text}"
---

# shop-app のデザインの決まり

## Overview

既にある説明の文。

## Colors

### Colors-01: 本文の文字の色は \`colors.text\` とする
- 出典: S1 「本文は墨色にする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: \`color: #222222;\`
- 違反の例: \`color: #999999;\`

### Colors-02: 古い文から作った規則
- 出典: S1 「古い文。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: \`a\`
- 違反の例: \`b\`

## Sources

- S1: 色(場所: docs/color.md、version: aaaa)
- S2: DESIGN.mdの決定の記録(場所: DESIGN.mdの決定の記録.json、version: oldrecord)
`;

function existingRecord(extra = {}) {
  const sources = [
    { id: 'S1', title: '色', location: 'docs/color.md', version: 'bbbb', state: '版更新' },
    { id: 'S2', title: 'DESIGN.mdの決定の記録', location: 'DESIGN.mdの決定の記録.json', version: 'なし', state: '決定の記録' },
    ...(extra.template ? [{ id: 'S3', title: extra.title ?? REAL.題名, location: extra.template.location, version: extra.template.version, state: '雛形を使う' }] : []),
  ];
  return record({
    values: [{ id: 'D1', role: '主の色', token: 'colors.primary', value: '#1A5FB4', contentId: 'v-0000000000000001', evidence: { file: 'css/a.css', line: 1, quote: '.a{color:#1A5FB4}' }, count: 2, date: '2026-12-04' }],
    parts: [{ id: 'D2', tag: 'button', groupContentId: 'g-0000000000000001', group: 'g-0000000000000001', builds: [build1('button.btn', '基本'), build1('button.btn.btn-small', '変種')], evidence: { file: 'a.html', line: 1, quote: '<button class="btn">' }, date: '2026-12-04' }],
    project: { name: 'shop-app', description: 'ショップの画面', overview: [] },
    sources,
    existing: { form: 'front matter のトークンの形', sources: [{ id: 'S1', title: '色', location: 'docs/color.md', version: 'aaaa' }, { id: 'S2', title: 'DESIGN.mdの決定の記録', location: 'DESIGN.mdの決定の記録.json', version: 'oldrecord' }], max: { ...zero(), Colors: 2 }, sha256: sha256(EXISTING) },
    tokens: [
      { name: 'colors.text', value: '#222222', source: 'S1', file: '', quote: '本文は墨色' },
      { name: 'colors.surface', value: '#FFFFFF', source: 'S1', file: '', quote: '背景は白' },
      { name: 'colors.paper', value: '#0017C1', source: 'S1', file: '', quote: '紙の色' },
      { name: 'rounded.sm', value: '6px', source: 'S1', file: '', quote: '角は 6px' },
      { name: 'rounded.xs', value: '8px', source: 'S1', file: '', quote: '角は 8px' },
      { name: 'components.button-primary.rounded', value: '{rounded.sm}', source: 'S1', file: '', quote: 'ボタンの角' },
      { name: 'components.card.backgroundColor', value: '{colors.surface}', source: 'S1', file: '', quote: 'カードの背景' },
    ],
    rules: [
      rule({ number: 1, text: '本文の文字の色は `colors.text` とする', quote: '本文は墨色にする。', pass: '`color: #222222;`', fail: '`color: #999999;`', tokens: ['colors.text'], origin: '既にある規則 Colors-01' }),
      rule({ number: 3, text: '背景は白とする', quote: '背景は白にする。', tokens: ['colors.surface'] }),
      rule({ prefix: 'Components', number: 1, text: 'button の部品 G001 のうち、クラス `btn` をすべて持つ要素は、`button.btn`(基本)、`button.btn.btn-small`(変種) のどれかの作りにする', source: 'S2', quote: 'D2: button の部品 G001', pass: '`<button class="btn">`', fail: '`<button style="color:red">`', origin: '部品の決定 D2' }),
    ],
    removed: ['Colors-02'],
    max: { Colors: 3, Components: 1 },
    ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== 'title')),
  });
}

test('front matter のトークンの形の DESIGN.md には、既にある行を残して、決定と規則を追加する', () => {
  const r = build({ recordText: existingRecord(), existingText: EXISTING, templateText: null });
  const t = r.text;
  // 値の決定は既にある値より優先する
  assert.match(t, /colors:\n  primary: "#1A5FB4"\n  text: "#222222"\n  surface: "#FFFFFF"\n/);
  // 同じ値で名前が違うトークンは追加しない(colors.paper は、置き換わった primary と違う値なので追加する)
  assert.match(t, /\n  paper: "#0017C1"\n/);
  // rounded.sm は既にある 4px と違う: 既にある値を残して、-s1 で追加する。rounded.xs は md と同じ値なので追加しない
  assert.match(t, /rounded:\n  sm: 4px\n  md: 8px\n  sm-s1: 6px\n/);
  assert.doesNotMatch(t, /xs: 8px/);
  assert.ok(r.report.食い違ったトークン.some((x) => x.startsWith('rounded.sm')));
  assert.ok(r.report.同じ値で名前が違うトークン.some((x) => x === 'rounded.xs → rounded.md'));
  // 既にある部品にはキーを追加せず、新しい部品は参照を直して追加する
  assert.doesNotMatch(t.split('\n---\n')[0], /button-primary:[\s\S]*rounded: "\{rounded.sm-s1\}"/);
  assert.match(t, /  card:\n    backgroundColor: "\{colors.surface\}"\n/);
  // 規則: 置き換える、消す、追加する
  assert.match(t, /### Colors-02: \(消した規則\)/);
  assert.doesNotMatch(t, /古い文から作った規則/);
  assert.match(t, /### Colors-03: 背景は白とする/);
  assert.match(t, /### Components-01: button の部品 G001 のうち/);
  assert.deepEqual(r.report.消した規則, ['Colors-02']);
  // 既にある説明の文は残り、出典は版更新と記録の version になる
  assert.match(t, /\n既にある説明の文。\n/);
  assert.match(t, /- S1: 色\(場所: docs\/color.md、version: bbbb\)/);
  assert.match(t, new RegExp(`- S2: DESIGN.mdの決定の記録\\(場所: DESIGN.mdの決定の記録.json、version: ${sha256(existingRecord())}\\)`));
});

test('既にある行は、置き換えと消しの指示の行を除いて、1 字も変わらず順に残る', () => {
  const r = build({ recordText: existingRecord(), existingText: EXISTING, templateText: null });
  // 置き換えと消しの指示に当たる行を除き、残るはずの行だけにする。
  const kept = EXISTING.split('\n').filter((l) => !/primary: "#0017C1"|^- S[12]: |^### Colors-02|^- (出典|重さ|確かめる場所|合格の例|違反の例): .*(古い文|^`a`|^`b`)|^- 合格の例: `a`|^- 違反の例: `b`/.test(l));
  let at = 0;
  for (const line of r.text.split('\n')) if (at < kept.length && line === kept[at]) at++;
  assert.equal(at, kept.length, `残らなかった行: ${kept[at]}`);
});

test('記録のあとに DESIGN.md が変わっていたときは、止まる', () => {
  assert.throws(() => build({ recordText: existingRecord(), existingText: `${EXISTING}\n追記\n`, templateText: null }), (e) => e instanceof Stop && /変わっている/.test(e.reason));
});

test('記録の形が違うときは、止まる', () => {
  assert.throws(() => build({ recordText: SAMPLE.replace('"見出し": "Colors-01"', '"見出し": "Colors-1"'), existingText: null, templateText: null }), (e) => e instanceof Stop && /決めた形と合わない/.test(e.reason));
});

test('実物の雛形の一覧の雛形を使うときは、雛形の規則の番号を記録の最大の次から振り、出典の番号を振り直す', { skip: AJV_SKIP }, () => {
  const tpl = fs.readFileSync(templatePath(REAL), 'utf8');
  const text = existingRecord({ template: { state: '使う', source: 'S3', location: REAL['ZIP の場所'], version: REAL.sha256 } });
  const r = build({ recordText: text, existingText: EXISTING, templateText: tpl, templateExcludedText: '**1. S1 a**\n**2. S1 b**\n' });
  assert.match(r.text, /### Colors-04: プライマリーカラーは/);
  assert.match(r.text, /- 出典: S3 foundations\/color\/index.md 「プライマリーカラーには/);
  assert.ok(r.text.includes(`- S3: ${REAL.題名}`) && r.text.includes(`(場所: ${REAL['ZIP の場所']}、version: ${REAL.sha256})`));
  assert.doesNotMatch(r.text, /出典: S1 foundations/);
  assert.match(r.text, /\n出典：/);
  assert.ok(!r.text.split('\n').some((l) => new RegExp(REAL['Overview から外す行の形']).test(l)));
  assert.match(r.text, /  dsp-64b-140:\n/);
  assert.doesNotMatch(r.text.split('\n---\n')[0], /primary: "#000000"/);
  assert.equal(r.report.入れなかった決まりの件数, 2);
  assert.ok(r.report.規則の件数 > 100);
});

// 架空の雛形の行と、その雛形の全文。一覧の行の値だけで雛形を扱うことを確かめる。
const FAKE_ROW = {
  題名: '見本のデザインシステム',
  'ZIP の場所': 'https://example.com/ds/sample-ds-20260101.zip',
  sha256: 'aaaa',
  雛形のファイル: '見本のデザインシステムの雛形.md',
  入れなかった決まりのファイル: '見本のデザインシステムに入れなかった決まり.md',
  雛形から入れないトークン: ['colors.placeholder'],
  'Overview から外す行の形': '^見本のデザインシステムは、',
  '既にある Overview に足す行の形': '^(?:出典：|この DESIGN\\.md は、)',
};
const FAKE_TPL = `---
version: alpha
name: 見本
colors:
  placeholder: "#000000"
  accent: "#123456"
---

## Overview

見本のデザインシステムは、仮の色を置いている。

出典：見本のデザインシステム(https://example.com/ds/)

この DESIGN.md は、見本のデザインシステムを加工して作成したものです。

## Colors

### Colors-01: 強調の色は \`colors.accent\` とする
- 出典: S1 color.md 「強調の色は accent にする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: \`color: #123456;\`
- 違反の例: \`color: #654321;\`

## Sources

- S1: 見本のデザインシステム ドキュメント(場所: https://example.com/ds/sample-ds-20260101.zip、version: aaaa)
`;
const fakeRecord = (existingText) => existingRecord({ title: FAKE_ROW.題名, template: { state: '使う', source: 'S3', location: FAKE_ROW['ZIP の場所'], version: FAKE_ROW.sha256 }, existing: { form: 'front matter のトークンの形', sources: [{ id: 'S1', title: '色', location: 'docs/color.md', version: 'aaaa' }, { id: 'S2', title: 'DESIGN.mdの決定の記録', location: 'DESIGN.mdの決定の記録.json', version: 'oldrecord' }], max: { ...zero(), Colors: 2 }, sha256: sha256(existingText) } });

test('架空の雛形の行では、行の値で、入れないトークン、Overview から外す行、出典の行を決める', () => {
  const empty = EXISTING.replace('既にある説明の文。\n', '');
  const r = build({ recordText: fakeRecord(empty), existingText: empty, templateText: FAKE_TPL, templateExcludedText: '**1. S1 a**\n', templateRow: FAKE_ROW });
  const front = r.text.split('\n---\n')[0];
  assert.match(front, /  accent: "#123456"/);
  assert.doesNotMatch(front, /placeholder/);
  assert.match(r.text, /### Colors-04: 強調の色は `colors.accent` とする\n- 出典: S3 color.md /);
  assert.match(r.text, /- S3: 見本のデザインシステム ドキュメント\(場所: https:\/\/example.com\/ds\/sample-ds-20260101.zip、version: aaaa\)/);
  assert.match(r.text, /\n出典：見本のデザインシステム/);
  assert.doesNotMatch(r.text, /見本のデザインシステムは、仮の色/);
  assert.equal(r.report.入れなかった決まりの件数, 1);
});

test('架空の雛形の行で、既にある Overview には、足す行の形に合う行だけを足し、形がない行では足さない', () => {
  const r = build({ recordText: fakeRecord(EXISTING), existingText: EXISTING, templateText: FAKE_TPL, templateExcludedText: '', templateRow: FAKE_ROW });
  assert.match(r.text, /既にある説明の文。\n\n出典：見本のデザインシステム[^\n]*\n\nこの DESIGN\.md は、/);
  const { ['既にある Overview に足す行の形']: _, ...noAdd } = FAKE_ROW;
  const n = build({ recordText: fakeRecord(EXISTING), existingText: EXISTING, templateText: FAKE_TPL, templateExcludedText: '', templateRow: noAdd });
  assert.doesNotMatch(n.text, /出典：見本/);
});

test('雛形の一覧に、決定の記録の雛形の場所と version の行がないときは、終了コード 2 で止まる', { skip: AJV_SKIP }, () => {
  assert.throws(() => build({ recordText: fakeRecord(EXISTING), existingText: EXISTING, templateText: FAKE_TPL, templateExcludedText: '' }), (e) => e instanceof Stop && e.code === 2 && /雛形の一覧/.test(e.reason));
});

test('前の版の形の DESIGN.md は、今の形に移して、移した組を出す', () => {
  const old = `---
sources:
  - id: S1
    title: 色
    location: docs/color.md
    version: aaaa
radii: [4, 8]
spacing: [4, 8, 16]
colors:
  primary: "#0017C1"
---

# 古い決まり

## 色

### 色-01: 本文の文字の色は墨色とする
- 出典: S1 「本文は墨色にする。」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: \`a\`
- 違反の例: \`b\`
`;
  const text = record({
    project: { name: 'old-app', description: '古い画面', overview: [] },
    sources: [{ id: 'S1', title: '色', location: 'docs/color.md', version: 'aaaa', state: '作り直さない' }, { id: 'S2', title: 'DESIGN.mdの決定の記録', location: 'DESIGN.mdの決定の記録.json', version: 'なし', state: '決定の記録' }],
    existing: { form: '前の版の形', sources: [{ id: 'S1', title: '色', location: 'docs/color.md', version: 'aaaa' }], max: { ...zero(), Colors: 1 }, sha256: sha256(old) },
    max: { Colors: 1 },
  });
  const r = build({ recordText: text, existingText: old, templateText: null });
  assert.match(r.text, /\nrounded:\n  sm: 4px\n  md: 8px\n/);
  assert.match(r.text, /\nspacing:\n  sm: 4px\n  md: 8px\n  lg: 16px\n/);
  assert.match(r.text, /\n## Colors\n/);
  assert.match(r.text, /\n### Colors-01: 本文の文字の色は墨色とする\n/);
  assert.match(r.text, /- S1: 色\(場所: docs\/color.md、version: aaaa\)/);
  assert.doesNotMatch(r.text, /^sources:|^radii:/m);
  assert.ok(r.report.前の版の形から移した組.includes('radii → rounded'));
});

test('コマンドは、下書きと組み立ての記録を一時フォルダに書き、終了コード 0 と 3 を返す', { skip: AJV_SKIP }, () => {
  const project = path.join(D, 'p');
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(project, { recursive: true });
  fs.mkdirSync(tmp, { recursive: true });
  writeFixture(project);
  fs.writeFileSync(path.join(project, 'DESIGN.mdの決定の記録.json'), SAMPLE);
  const S = path.join(HERE, '..', 'build-design-md.mjs');
  const a = spawnSync(process.execPath, [S, project, tmp], { encoding: 'utf8' });
  assert.equal(a.status, 0, a.stderr);
  assert.ok(fs.existsSync(path.join(tmp, 'DESIGN.mdの下書き.md')));
  assert.ok(fs.existsSync(path.join(tmp, '組み立ての記録.json')));
  assert.ok(fs.existsSync(path.join(tmp, '入れなかった決まりの一覧.md')));
  fs.copyFileSync(path.join(tmp, 'DESIGN.mdの下書き.md'), path.join(project, 'DESIGN.md'));
  const b = spawnSync(process.execPath, [S, project, tmp], { encoding: 'utf8' });
  assert.equal(b.status, 3, b.stderr);
  fs.rmSync(path.join(project, 'DESIGN.mdの決定の記録.json'));
  const c = spawnSync(process.execPath, [S, project, tmp], { encoding: 'utf8' });
  assert.equal(c.status, 1);
  assert.match(c.stderr, /^理由: /);
  assert.equal(spawnSync(process.execPath, [S], { encoding: 'utf8' }).status, 2);
});

test('組み立てた下書きの規則の塊が、記録の塊と同じ行を持つ', () => {
  const rec = parseRecord(existingRecord());
  assert.deepEqual(recordProblems(existingRecord()), []);
  assert.match(renderRule(rec.rules[0]), /番号の由来: 既にある規則 Colors-01/);
});
