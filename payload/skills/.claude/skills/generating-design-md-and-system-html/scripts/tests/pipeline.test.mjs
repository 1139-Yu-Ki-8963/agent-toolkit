#!/usr/bin/env node
// 目的: 既にある DESIGN.md があるプロジェクト(雛形なしと雛形あり)で、組み立て、検査、決まった直し方、検査し直し、DESIGN.md の書き出し、デザインシステムの HTML の作成と確かめを順に流し、終了コードと合否が SKILL.md の流れのとおりになることを確かめる。決めた値を指す既にある部品の色の比の warning は、既にある行を変えずに承認の材料へ回ることも確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のスクリプトの全部と、スキルの .tools/、../共通/assets/雛形の一覧.json、tests/sample/決定の記録.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { sha256 } from '../build-design-md.mjs';
import { PREFIXES, renderRecord } from '../decision-record.mjs';
import { fixtureNumbers, writeFixture } from '../make-sample.mjs';
import { partId } from '../../../共通/scripts/content-id.mjs';
import { checkHtml } from './html-points.mjs';
import { readTemplates } from '../build-design-md.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SK = path.join(HERE, '..');
// 雛形ありの流れは、実物の雛形の一覧の 1 行目の雛形を使う。 Ajv がないときは、一覧を読めないので null にし、使うテストを飛ばす
const REAL = AJV_SKIP ? null : readTemplates()[0];
const TOOLS = path.join(SK, '..', '.tools');
const HAS_TOOLS = fs.existsSync(path.join(TOOLS, 'node_modules', '@google', 'design.md', 'dist', 'linter', 'index.js'));
const SKIP = AJV_SKIP || (HAS_TOOLS ? false : '道具(.tools/)がない');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-pipeline-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const node = (script, ...args) => spawnSync(process.execPath, [path.join(SK, script), ...args], { encoding: 'utf8' });

const EXISTING = `---
version: alpha
name: shop-app
description: ショップの画面
colors:
  primary: "#0017C1"
  text: "#222222"
rounded:
  sm: 4px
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

## Sources

- S1: 色(場所: docs/color.md、version: aaaa)
`;

function recordFor(template, nums) {
  const zero = Object.fromEntries(PREFIXES.map((p) => [p, 0]));
  const rule = (o) => ({ prefix: 'Colors', number: 1, text: 'x', source: 'S1', file: '', quote: 'q', weight: '直す', place: 'コード', pass: '`a`', fail: '`b`', tokens: [], origin: '新規', rejected: [], ...o });
  const sources = [
    { id: 'S1', title: '色', location: 'docs/color.md', version: 'aaaa', state: '作り直さない' },
    { id: 'S2', title: 'DESIGN.mdの決定の記録', location: 'DESIGN.mdの決定の記録.json', version: 'なし', state: '決定の記録' },
    ...(template ? [{ id: 'S3', title: REAL.題名, location: REAL['ZIP の場所'], version: REAL.sha256, state: '雛形を使う' }] : []),
  ];
  const data = {
    project: { name: 'shop-app', description: 'ショップの画面', overview: [] },
    sources,
    existing: { form: 'front matter のトークンの形', sources: [{ id: 'S1', title: '色', location: 'docs/color.md', version: 'aaaa' }], max: { ...zero, Colors: 1 }, sha256: sha256(EXISTING) },
    tokens: [{ name: 'colors.surface', value: '#FFFFFF', source: 'S1', file: '', quote: '背景は白' }],
    rules: [rule({ prefix: 'Components', number: 1, text: 'button の部品 G001 のうち、クラス `btn` をすべて持つ要素は、`button.btn`(基本)、`button.btn.btn-small`(変種) のどれかの作りにする', source: 'S2', quote: 'D2: button の部品 G001', pass: '`<button class="btn">`', fail: '`<button style="color:red">`', origin: '部品の決定 D2' })],
    removed: [],
    excluded: [],
    template: template ? { state: '使う', source: 'S3', location: sources[2].location, version: sources[2].version } : null,
    max: { ...zero, Colors: 1, Components: 1 },
  };
  const b = (name, kind) => { const classes = name.split('.').slice(1); return { build: name, tag: 'button', attr: null, classes, kind, moved: false, contentId: partId({ タグ: 'button', 種類の属性: null, クラス: classes }) }; };
  return renderRecord({
    ...data,
    values: [{ id: 'D1', role: '主の色', token: 'colors.primary', value: '#1A5FB4', contentId: nums.value.V001, evidence: { file: 'css/main.css', line: 2, quote: '.btn{background:#1A5FB4;color:#FFFFFF;padding:8px}' }, count: 3, date: '2026-12-04' }],
    parts: [{ id: 'D2', tag: 'button', groupContentId: nums.group.G001, group: nums.group.G001, builds: [b('button.btn', '基本'), b('button.btn.btn-small', '変種')], evidence: { file: 'src/order.html', line: 1, quote: '<button class="btn">' }, date: '2026-12-04' }],
  });
}

for (const template of [false, true]) {
  test(`既にある DESIGN.md ${template ? 'と雛形' : ''}の流れが、組み立てから HTML の確かめまで通る`, { skip: SKIP }, () => {
    const project = path.join(D, `p${template}`);
    const tmp = path.join(D, `t${template}`);
    fs.mkdirSync(tmp, { recursive: true });
    fs.mkdirSync(project, { recursive: true });
    writeFixture(project);
    fs.writeFileSync(path.join(project, 'DESIGN.md'), EXISTING);
    fs.writeFileSync(path.join(project, 'DESIGN.mdの決定の記録.json'), recordFor(template, fixtureNumbers(project)));
    const args = ['--tools', TOOLS, '--tmp', tmp, '--project', project];
    const b0 = node('build-design-md.mjs', project, tmp);
    assert.equal(b0.status, 0, b0.stderr);
    const check = (...more) => node('../../共通/scripts/shared/書き出す.mjs', '決まり/check-design-md-draft.sql', '--事実', 'tool-facts.mjs', `tools:=${TOOLS}`, `tmp:=${tmp}`, `project:=${project}`, ...more);
    const first = check();
    assert.ok(first.status === 0 || first.status === 3, first.stderr);
    if (first.status === 3) { const f = node('fix-draft.mjs', ...args); assert.equal(f.status, 0, f.stdout + f.stderr); }
    const last = check('last:=1');
    assert.equal(last.status, 0, last.stderr + last.stdout);
    const j = JSON.parse(last.stdout);
    assert.equal(j.pass, true);
    // 決めた値(#1A5FB4)を指す既にある部品の色の比の warning は、既にある行を変えずに承認の材料へ回る
    assert.deepEqual(j.decidedContrast, ['components.button-primary']);
    assert.match(fs.readFileSync(path.join(tmp, 'DESIGN.mdの下書き.md'), 'utf8'), /  button-primary:\n    backgroundColor: "\{colors.primary\}"\n    textColor: "\{colors.text\}"\n/);
    assert.equal(node('../../共通/scripts/shared/書き出す.mjs', '決まり/write-outputs.sql', `from:=${tmp}`, `design:=${path.join(project, 'DESIGN.md')}`, 'compare:=1').status, 0);
    assert.equal(node('../../共通/scripts/shared/書き出す.mjs', '決まり/write-outputs.sql', `from:=${tmp}`, `design:=${path.join(project, 'DESIGN.md')}`, 'yes:=1').status, 0);
    // 書いた DESIGN.md から、もう一度組み立てても、同じ決定の記録なので書き換えない
    assert.equal(node('build-design-md.mjs', project, tmp).status, 3);
    const out = path.join(project, 'design-system-results', 'r');
    assert.equal(node('../../共通/scripts/shared/書き出す.mjs', '決まり/make-result-folder.sql', `フォルダ:=${out}`).status, 0);
    const built = node('build-html.mjs', project, out, '2026-12-04 10:30');
    assert.equal(built.status, 0, built.stderr);
    const html = fs.readFileSync(path.join(out, 'デザインシステム.html'), 'utf8');
    assert.deepEqual(checkHtml(html, project), []);
    assert.deepEqual(fs.readdirSync(out).sort(), ['.gitignore', 'デザインシステム.html']);
  });
}
