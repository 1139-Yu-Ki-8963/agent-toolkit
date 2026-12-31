#!/usr/bin/env node
// 目的: read-design-md.mjs が、DESIGN.md の規則とトークンと合わない点を JSON に書くことと、中止の 4 つの条件(front matter がない、規則が 0 件、見出しの形が違う、頭の語と節の見出しの最初の語が違う)で終了コード 1、読めないときと呼び出しの誤りで終了コード 2 と 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-design-md.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-design-md.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-design-md-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const run = (text) => {
  n++;
  const design = path.join(tmp, `DESIGN-${n}.md`);
  const out = path.join(tmp, `rules-${n}.json`);
  fs.writeFileSync(design, text);
  const r = spawnSync(process.execPath, [script, design, out], { encoding: 'utf8' });
  return { ...r, out, json: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null };
};
const lastLine = (s) => JSON.parse(s.trim().split('\n').at(-1));
const STOP_NEXT = 'ユーザーが次にすること: generating-design-decision-record で決めてから、generating-design-md-and-system-html で DESIGN.md を作り直して、もう一度依頼する。';

const FRONT = `---
version: alpha
name: example-shop
description: 例のお店の画面
colors:
  primary: "#0017C1"
  text: "#1A1A1C"
typography:
  body-md:
    fontFamily: Example Sans
    fontSize: 16px
rounded:
  sm: 4px
omitted:
  - section: spacing
    reason: ルールの文書に値がない
---
`;
const SECTIONS = (colors, extra = '') => `
# example-shop のデザインの決まり

## Overview
説明の文。
## Colors
${colors}
## Typography
規則なし
## Layout
規則なし
## Elevation & Depth
規則なし
## Shapes
規則なし
## Components
規則なし
## Motion
規則なし
## Accessibility
規則なし
${extra}## Sources
- S1: 色(場所: docs/color.md、version: abc)
`;
const RULE1 = `### Colors-01: 本文の文字の色は \`colors.text\` とする
- 出典: S1 「本文は墨の色」
- 重さ: できれば直す
- 確かめる場所: コード
- 合格の例: \`color: #1A1A1C;\`
- 違反の例: \`color: #333333;\``;

test('行「決まりの対象」は、あるときだけ持ち、ない規則を合わない点にしない', { skip: AJV_SKIP }, () => {
  const withScope = RULE1.replace('- 重さ:', '- 決まりの対象: どの画面でも、本文の文字の色\n- 重さ:');
  const r = run(FRONT + SECTIONS(`${withScope}\n### Colors-02: 見出しの色は \`colors.primary\` とする\n- 出典: S1 「x」\n- 重さ: 直す\n- 確かめる場所: コード\n- 合格の例: a\n- 違反の例: b`));
  assert.equal(r.status, 0, r.stderr);
  const [a, b] = r.json.rules;
  assert.equal(a.scope, 'どの画面でも、本文の文字の色');
  assert.equal(b.scope, 'なし');
  assert.equal(r.json.mismatches.length, 0, r.json.mismatches.join(' / '));
});

test('DESIGN.md から、消した規則を除く規則とトークンを書き、塊の行の抜けを合わない点に入れる', { skip: AJV_SKIP }, () => {
  const r = run(FRONT + SECTIONS(`${RULE1}\n### Colors-02: (消した規則)\n### Colors-03: 見出しの色は \`colors.primary\` とする`));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lastLine(r.stdout), { 規則の数: 2, 合わない点の数: 5 });
  const [a, b] = r.json.rules;
  assert.deepEqual(a, { id: 'Colors-01', section: 'Colors', section_title: 'Colors', line: 24, text: '本文の文字の色は `colors.text` とする', weight: 'できれば直す', where: 'コード', pass_example: '`color: #1A1A1C;`', fail_example: '`color: #333333;`', scope: 'なし' });
  // 重さと確かめる場所の行がない規則は、既定の値になり、塊の行の抜けを 1 行ずつ合わない点に入れる。
  assert.deepEqual(b, { id: 'Colors-03', section: 'Colors', section_title: 'Colors', line: 31, text: '見出しの色は `colors.primary` とする', weight: '直す', where: 'コードと画面', pass_example: 'なし', fail_example: 'なし', scope: 'なし' });
  assert.equal(r.json.mismatches.length, 5);
  assert.ok(r.json.mismatches.every((m) => m.startsWith('31 行目の規則 Colors-03 の塊が、')));
  assert.deepEqual(r.json.tokens.colors, { primary: '#0017C1', text: '#1A1A1C' });
  assert.deepEqual(r.json.tokens.typography, { 'body-md': { fontFamily: 'Example Sans', fontSize: '16px', fontWeight: 'なし', lineHeight: 'なし', letterSpacing: 'なし' } });
  assert.deepEqual(r.json.tokens.rounded, { sm: '4px' });
  assert.equal(r.json.tokens.spacing, 'なし');
  assert.equal(r.json.tokens.components, 'なし');
});

test('合わない点の 6 つを、中止せずに 1 点 1 文で入れ、rgba() と Do\'s and Don\'ts は数えない', { skip: AJV_SKIP }, () => {
  const front = FRONT.replace('  text: "#1A1A1C"\n', '  text: "#1A1A1C"\n  overlay: rgba(0, 0, 0, 0.5)\n  hero: "linear-gradient(#fff, #000)"\n').replace('---\n', '---\ntheme: dark\n');
  // Typography と Colors の順を入れ替え、Motion を消し、仕様にない見出しと Do's and Don'ts を追加する。
  const body = SECTIONS(RULE1, "## Do's and Don'ts\n- する\n## Notes\nメモ\n").replace('## Typography\n規則なし\n', '').replace('## Overview\n', '## Overview\n## Typography\n規則なし\n').replace('## Motion\n規則なし\n', '');
  const r = run(front + body);
  assert.equal(r.status, 0, r.stderr);
  const m = r.json.mismatches;
  assert.equal(m.length, 5, m.join('\n'));
  // 合わない点の文が、見出しの名前と理由を持つかを見る。
  assert.ok(m.some((x) => /「## Notes」が、DESIGN\.md の形の 10 個の見出し/.test(x)));
  assert.ok(m.includes('DESIGN.md の形の見出し「## Motion」がない。'));
  assert.ok(m.some((x) => x.startsWith('10 個の見出しの順が、DESIGN.md の形の順と違う(## Overview、## Typography、## Colors')));
  assert.ok(m.includes('front matter に、Google の仕様のキーにないキー「theme」がある。'));
  assert.ok(m.includes('front matter の colors.hero の値「linear-gradient(#fff, #000)」が、DESIGN.md の形が認める色の書き方でない。'));
  assert.ok(!m.some((x) => x.includes('overlay') || x.includes("見出し「## Do's")));
});

test('別名の見出しは 10 個の見出しとして数える', { skip: AJV_SKIP }, () => {
  const r = run(FRONT + SECTIONS(RULE1).replace('## Overview', '## Brand & Style').replace('## Elevation & Depth', '## Elevation'));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.json.mismatches, []);
});

test('front matter の折り返した値の続きの行と、行の末尾の注記を読む', { skip: AJV_SKIP }, () => {
  const front = FRONT.replace('description: 例のお店の画面\n', 'description: 例のお店の\n  画面の説明\n').replace('  primary: "#0017C1"\n', '  primary: "#0017C1" # 主の色\n');
  const r = run(front + SECTIONS(RULE1));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.json.tokens.colors.primary, '#0017C1');
  assert.deepEqual(r.json.mismatches, []);
});

const assertStop = (r, point) => {
  assert.equal(r.status, 1, r.stderr);
  const lines = r.stderr.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('理由: DESIGN.md の形と違う(') && lines[0].endsWith(')。'), lines[0]);
  assert.ok(lines[0].includes(point), lines[0]);
  assert.equal(lines[1], STOP_NEXT);
  assert.equal(r.json, null);
};

test('front matter がないときは中止する', { skip: AJV_SKIP }, () => {
  assertStop(run(SECTIONS(RULE1)), 'DESIGN.md が front matter を持たない');
  assertStop(run(FRONT.replace('---\n', '---\nname example\n') + SECTIONS(RULE1)), 'front matter の 2 行目「name example」を読めない');
});

test('「(消した規則)」でない規則が 0 件のときは中止する', { skip: AJV_SKIP }, () => {
  assertStop(run(FRONT + SECTIONS('### Colors-01: (消した規則)')), '「(消した規則)」でない規則が 0 件である');
});

test('規則の見出しの形が違うときは中止する', { skip: AJV_SKIP }, () => {
  assertStop(run(FRONT + SECTIONS(`${RULE1}\n### Color-1: 形の違う見出し`)), '規則の見出し「### Color-1: 形の違う見出し」が');
});

test('頭の語が節の見出しの最初の語と違うときと、Overview と Sources の節の規則は中止する', { skip: AJV_SKIP }, () => {
  assertStop(run(FRONT + SECTIONS(RULE1.replace('Colors-01', 'Typography-01'))), '規則 Typography-01 の頭の語が、節の見出しの最初の語「Colors」と違う');
  assertStop(run(FRONT + SECTIONS(RULE1).replace('説明の文。', '### Colors-05: 説明の規則')), '規則 Colors-05 の頭の語が、節の見出しの最初の語「Overview」と違う');
  assertStop(run(FRONT + SECTIONS(RULE1) + '### Colors-06: 出典の規則\n'), '規則 Colors-06 の頭の語が、節の見出しの最初の語「Sources」と違う');
});

test('読めないときと呼び出しの誤りは、終了コード 2 と 2 行', { skip: AJV_SKIP }, () => {
  let r = spawnSync(process.execPath, [script, path.join(tmp, 'ない.md'), path.join(tmp, 'x.json')], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  // 止まった理由の文に、外れたファイルと原因が出ることを確かめるため
  assert.match(r.stderr, /^理由: DESIGN\.md .+ を読めない\(ENOENT\)。\nユーザーが次にすること: .+\n$/);
  r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  // 標準エラーが、理由と次にすることの行を持つことを確かめるため
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
});

test('コードブロックの中の見出しを読まず、重さの行の値はそのまま読み、節の見出しの全文を section_title に書く', { skip: AJV_SKIP }, () => {
  const rule = RULE1.replace('- 重さ: できれば直す', '- 重さ: 直す(読みやすさのため)') + '\n- 例:\n```markdown\n## Notes\n### Colors-99: 例の中の見出し\n```\n~~~\n### Typography-01: 例\n~~~';
  const r = run(FRONT + SECTIONS(rule));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.json.rules.length, 1);
  assert.equal(r.json.rules[0].weight, '直す(読みやすさのため)');
  assert.equal(r.json.rules[0].section_title, 'Colors');
  assert.ok(r.json.mismatches.every((m) => !m.includes('Notes')));
});

test('行の頭から始まり「: 」を持つ見出しだけを規則とし、行がある確かめる場所は空でも値のまま読み、トークンは front matter にないキーと omitted のキーだけを「なし」にする', { skip: AJV_SKIP }, () => {
  const rule = RULE1.replace('- 確かめる場所: コード', '- 確かめる場所:') + '\n  ### Colors-05: 字下げした行\n### Colors-06:空白のない行';
  const front = FRONT.replace('rounded:\n  sm: 4px\n', 'rounded: {}\n').replace('  - section: spacing\n', '  - section: spacing\n  - section: typography.body-md\n');
  const r = run(front + SECTIONS(rule));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.json.rules.map((x) => x.id), ['Colors-01']);
  assert.equal(r.json.rules[0].where, '');
  assert.deepEqual(r.json.tokens.rounded, {});
  assert.equal(r.json.tokens.spacing, 'なし');
  assert.equal(r.json.tokens.typography['body-md'].fontSize, '16px');
});

test('0.4.0 の見出しの順(Components が Motion の前)と、0.5.0 の見出しの順(Motion が Components の前)の、どちらも合わない点にしない', { skip: AJV_SKIP }, () => {
  const v040 = run(FRONT + SECTIONS(RULE1));
  assert.deepEqual(v040.json.mismatches, []);
  const v050 = run(FRONT + SECTIONS(RULE1).replace('## Components\n規則なし\n## Motion\n規則なし\n', '## Motion\n規則なし\n## Components\n規則なし\n'));
  assert.equal(v050.status, 0, v050.stderr);
  assert.deepEqual(v050.json.mismatches, []);
});

test('別名の「Motion & Micro-interaction」と、Google の仕様の節「Voice & Content Strategy」を合わない点にしない', { skip: AJV_SKIP }, () => {
  const r = run(FRONT + SECTIONS(RULE1).replace('## Motion\n', '## Motion & Micro-interaction\n').replace('## Accessibility\n', '## Voice & Content Strategy\n文の書き方。\n## Accessibility\n'));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.json.mismatches, []);
});

test('front matter の motion のキーと、colors の入れ子の組を読み、入れ子の組の中の色でない値だけを合わない点にする', { skip: AJV_SKIP }, () => {
  const front = FRONT.replace('  text: "#1A1A1C"\n', '  text: "#1A1A1C"\n  light:\n    surface: "#FFFFFF"\n    bad: "white"\n').replace('omitted:', 'motion:\n  state-change:\n    duration: 100ms\n    timingFunction: ease-out\nomitted:');
  const r = run(front + SECTIONS(RULE1));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.json.mismatches, ['front matter の colors.light.bad の値「white」が、DESIGN.md の形が認める色の書き方でない。']);
});

test('行「決まりの対象:」を持つ塊と持たない塊の両方を、規則の値を変えずに読み、合わない点を増やさない', { skip: AJV_SKIP }, () => {
  const withScope = RULE1.replace('- 重さ:', '- 決まりの対象: どの画面でも、本文の文字の色\n- 重さ:');
  const a = run(FRONT + SECTIONS(withScope));
  const b = run(FRONT + SECTIONS(RULE1));
  assert.equal(a.status, 0, a.stderr);
  assert.equal(b.status, 0, b.stderr);
  assert.deepEqual(lastLine(a.stdout), { 規則の数: 1, 合わない点の数: 0 });
  assert.deepEqual(a.json.rules.map(({ line, scope, ...r }) => r), b.json.rules.map(({ line, scope, ...r }) => r));
  assert.deepEqual([a.json.rules[0].scope, b.json.rules[0].scope], ['どの画面でも、本文の文字の色', 'なし']);
  assert.deepEqual(a.json.mismatches, []);
});
