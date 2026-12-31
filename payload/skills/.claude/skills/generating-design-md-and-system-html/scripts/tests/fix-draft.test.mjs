#!/usr/bin/env node
// 目的: fix-draft.mjs が、検査の結果のうち決まった直し方がある指摘(解決しない参照の行を消す、色の比が足りない文字の色を替える、既にあるトークンの値を戻す、同じ値の新しい名前を消す)を直し、直し方が決まらない指摘を残りとして出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の fix-draft.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fix } from '../fix-draft.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-fix-draft-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const doc = (front) => `---\n${front}\n---\n\n## Overview\n\n文\n`;
const BASE = 'version: alpha\nname: x\ncolors:\n  primary: "#1A5FB4"\n  white: "#FFFFFF"\n  text: "#222222"\n  black: "#000000"\ncomponents:\n  card:\n    backgroundColor: "{colors.primary}"\n    textColor: "{colors.text}"\n';

test('比が 4.5:1 より小さい部品の文字の色を、比が 4.5:1 以上の色のトークンに替える', () => {
  const r = fix(doc(BASE), null, { contrast: { items: [{ category: 'new', path: 'components.card', message: 'x' }] } });
  assert.match(r.text, /textColor: "\{colors.white\}"/);
  assert.equal(r.fixed[0].rule, 'contrast-ratio');
  assert.deepEqual(r.remaining, []);
});

test('比が 4.5:1 以上になる色がないときは、背景と文字の色の行を消す', () => {
  const only = 'version: alpha\nname: x\ncolors:\n  primary: "#777777"\n  text: "#888888"\ncomponents:\n  card:\n    backgroundColor: "{colors.primary}"\n    textColor: "{colors.text}"\n    rounded: 4px\n';
  const r = fix(doc(only), null, { contrast: { items: [{ category: 'new', path: 'components.card', message: 'x' }] } });
  assert.doesNotMatch(r.text, /backgroundColor|textColor/);
  assert.match(r.text, /rounded: 4px/);
});

test('追加した部品の解決しない参照の行を消し、既にある部品の参照は直さずに残りにする', () => {
  const text = doc(`${BASE}  panel:\n    backgroundColor: "{colors.nope}"\n    rounded: 4px\n`);
  const err = { rule: 'broken-ref', path: 'components.panel', message: 'Reference {colors.nope} does not resolve to any defined token.' };
  const a = fix(text, null, { errorFindings: [err] });
  assert.doesNotMatch(a.text, /colors.nope/);
  assert.deepEqual(a.remaining, []);
  const b = fix(text, doc(`${BASE}  panel:\n    backgroundColor: "{colors.nope}"\n`), { errorFindings: [err] });
  assert.equal(b.remaining.length, 1);
  assert.match(b.text, /colors.nope/);
});

test('既にあるトークンの値の変わりを戻し、同じ値の新しい名前を消して参照を既にある名前に直す(決めた値は戻さない)', () => {
  const existing = doc('version: alpha\ncolors:\n  primary: "#111111"\n  text: "#222222"\n');
  const draft = doc('version: alpha\ncolors:\n  primary: "#999999"\n  text: "#222222"\n  ink: "#222222"\ncomponents:\n  a:\n    textColor: "{colors.ink}"\n');
  const r = fix(draft, existing, { violations: [{ kind: '既にあるトークンの値が変わった', path: 'colors.primary' }, { kind: '既にあるトークンと同じ値の新しい名前', path: 'colors.ink', existing: 'colors.text' }] });
  assert.match(r.text, /primary: "#111111"/);
  assert.doesNotMatch(r.text, /ink:/);
  assert.match(r.text, /textColor: "\{colors.text\}"/);
  const kept = fix(draft, existing, { violations: [{ kind: '既にあるトークンの値が変わった', path: 'colors.primary' }] }, new Set(['colors.primary']));
  assert.match(kept.text, /primary: "#999999"/);
  assert.equal(kept.remaining.length, 1);
});

test('直し方が決まらない指摘(色の値が CSS の色でない、missing、unreflected)は、残りとして出す', () => {
  const r = fix(doc(BASE), null, { errorFindings: [{ rule: undefined, path: 'colors.bad', message: "'x' is not a valid color." }], missing: [{ line: 3, text: 'a' }], unreflected: ['足りない'] });
  assert.equal(r.fixed.length, 0);
  assert.equal(r.remaining.length, 3);
});

test('コマンドは、直したときに下書きと直した箇所を書き、残りがあるときは終了コード 5 を返す', { skip: AJV_SKIP }, () => {
  const S = path.join(HERE, '..', 'fix-draft.mjs');
  const tmp = path.join(D, 'tmp');
  const project = path.join(D, 'project');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(path.join(tmp, 'DESIGN.mdの下書き.md'), doc(BASE));
  fs.writeFileSync(path.join(tmp, '検査の結果.json'), JSON.stringify({ errors: 0, warnings: 1, errorFindings: [], contrast: { errors: 0, counts: { translucent: 0, existing: 0, 'rule-document': 0, new: 1 }, items: [{ category: 'new', path: 'components.card', message: 'x', compositeRatio: null }], pass: false }, decidedContrast: [], otherWarnings: [], missing: [], violations: [], unreflected: ['足りない'], pass: false }));
  const r = spawnSync(process.execPath, [S, '--tools', 'x', '--tmp', tmp, '--project', project], { encoding: 'utf8' });
  assert.equal(r.status, 5, r.stderr);
  assert.match(fs.readFileSync(path.join(tmp, 'DESIGN.mdの下書き.md'), 'utf8'), /\{colors.white\}/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, '直した箇所.json'), 'utf8')).length, 1);
  assert.equal(spawnSync(process.execPath, [S], { encoding: 'utf8' }).status, 2);
  fs.writeFileSync(path.join(tmp, '検査の結果.json'), '{}');
  const broken = spawnSync(process.execPath, [S, '--tools', 'x', '--tmp', tmp, '--project', project], { encoding: 'utf8' });
  assert.equal(broken.status, 2);
  assert.match(broken.stderr, /^理由: 検査の結果\.json が形のファイル 検査の結果\.schema\.json に合わない/);
});

test('既にある部品は、色の比が足りなくても行を変えず、決めた値を指す分は残りにせず、それ以外は残りにする', () => {
  const draft = doc(BASE);
  const existing = doc(BASE);
  const item = { category: 'new', path: 'components.card', message: 'x' };
  const a = fix(draft, existing, { contrast: { items: [item] }, decidedContrast: ['components.card'] });
  assert.equal(a.text, draft);
  assert.deepEqual([a.fixed.length, a.remaining.length], [0, 0]);
  const b = fix(draft, existing, { contrast: { items: [item] }, decidedContrast: [] });
  assert.equal(b.text, draft);
  assert.equal(b.remaining.length, 1);
});

test('文字の色を選ぶ比の境目は 4.5:1(白の背景で、比 4.48 の #777777 は選ばず、比 4.54 の #767676 を選ぶ)', () => {
  const front = 'version: alpha\nname: x\ncolors:\n  primary: "#FFFFFF"\n  on-primary: "#777777"\n  text: "#767676"\ncomponents:\n  card:\n    backgroundColor: "{colors.primary}"\n    textColor: "{colors.on-primary}"';
  const r = fix(doc(front), null, { contrast: { items: [{ category: 'new', path: 'components.card', message: 'x' }] } });
  assert.match(r.text, /textColor: "\{colors\.text\}"/);
});
