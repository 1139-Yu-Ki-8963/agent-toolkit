#!/usr/bin/env node
// 目的: read-existing-design.mjs が、DESIGN.md の形(なし、前の版の形、front matter のトークンの形、文章の形)、name と description、出典の一覧、規則の見出し(消した規則と部品のまとまりを含む)、頭の語ごとの最も大きい規則の番号を、一時フォルダの 既にある DESIGN.md.json に書くことと、前の版の形の頭の語を今の形に直して数えることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-existing-design.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formOf, read } from '../read-existing-design.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-existing-design.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-existing-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const project = (name, text) => { const p = path.join(D, name); fs.mkdirSync(p, { recursive: true }); if (text !== null) fs.writeFileSync(path.join(p, 'DESIGN.md'), text); return p; };

test('DESIGN.md がないときは、形をなしにして、最大の番号をすべて 0 にする', () => {
  const r = read(project('none', null));
  assert.equal(r.形, 'なし');
  assert.deepEqual(r.出典, []);
  assert.equal(r.最大.Colors, 0);
});

test('形を見分ける', () => {
  assert.equal(formOf('---\nversion: alpha\ncolors:\n  primary: "#000000"\n---\n\n# x\n'), 'front matter のトークンの形');
  assert.equal(formOf('# デザイン\n\n## 色\n\n文\n'), '前の版の形');
  assert.equal(formOf('---\nradii: [4, 8]\n---\n'), '前の版の形');
  assert.equal(formOf('---\nversion: alpha\nspacing:\n  - 4\n  - 8\n---\n'), '前の版の形');
  assert.equal(formOf('---\ncolors:\n  primary: "#000000"\n---\n\n### 色-01: x\n'), '前の版の形');
  // 名前が font-family のトークンの下に値が並ぶ形は、今の形。前の版の形は、font-family が値を直接持つ
  assert.equal(formOf('---\nversion: alpha\ntypography:\n  font-family:\n    fontFamily: Example Sans\n  body-md:\n    fontSize: 15px\n---\n'), 'front matter のトークンの形');
  assert.equal(formOf('---\ntypography:\n  font-family: Example Sans\n---\n'), '前の版の形');
  assert.equal(formOf('# デザインの決まり\n\n文だけ。\n'), '文章の形');
  assert.equal(formOf('---\n---\n\n文\n'), '文章の形');
});

const TOKEN_FORM = [
  '---', 'version: alpha', 'name: 見本の店', 'description: "見本の説明"', 'colors:', '  primary: "#1A5FB4"', '---', '', '# 見本の店 のデザインの決まり', '',
  '## Colors', '', '### Colors-01: 本文の文字の色は `colors.text` とする', '- 出典: S1 foundations/color.md 「本文のテキスト。」', '- 重さ: 直す', '', '### Colors-07: (消した規則)', '',
  '## Components', '', '### Components-02: button の部品 G004 は、`button.btn` のどれかの作りにする', '- 出典: S3 「D1: button の部品 G004」', '',
  '## Sources', '', '- S1: 色(場所: docs/color.md、version: v1)', '- S3: DESIGN.mdの決定の記録(場所: DESIGN.mdの決定の記録.json、version: v3)', '',
].join('\n');

test('front matter のトークンの形から、name、description、出典、規則、消した規則、部品のまとまり、最大の番号を読む', () => {
  const r = read(project('token', TOKEN_FORM));
  assert.equal(r.形, 'front matter のトークンの形');
  assert.equal(r.name, '見本の店');
  assert.equal(r.description, '見本の説明');
  assert.deepEqual(r.出典, [{ id: 'S1', title: '色', location: 'docs/color.md', version: 'v1' }, { id: 'S3', title: 'DESIGN.mdの決定の記録', location: 'DESIGN.mdの決定の記録.json', version: 'v3' }]);
  assert.deepEqual(r.規則.map((x) => [x.prefix, x.number, x.source, x.removed, x.group]), [['Colors', 1, 'S1', false, ''], ['Colors', 7, '', true, ''], ['Components', 2, 'S3', false, 'G004']]);
  assert.equal(r.規則[0].quote, '本文のテキスト。');
  assert.equal(r.最大.Colors, 7);
  assert.equal(r.最大.Components, 2);
  assert.equal(r.最大.Typography, 0);
});

test('前の版の形は、front matter の sources と、頭の語を今の形に直した規則の番号を読む', () => {
  const old = ['---', 'sources:', '  - id: S1', '    title: 昔の色', '    location: docs/color.md', '    version: "v9"', 'radii: [4]', '---', '', '## 色', '', '### 色-03: 文字は黒', '- 出典: S1 「黒にする。」', '', '### 部品-01: button の部品 G001 は、x', '- 出典: 既存の DESIGN.md', ''].join('\n');
  const r = read(project('old', old));
  assert.equal(r.形, '前の版の形');
  assert.deepEqual(r.出典, [{ id: 'S1', title: '昔の色', location: 'docs/color.md', version: 'v9' }]);
  assert.deepEqual(r.規則.map((x) => [x.prefix, x.number]), [['Colors', 3], ['Components', 1]]);
  assert.equal(r.最大.Colors, 3);
});

test('コマンドは、一時フォルダに 既にある DESIGN.md.json を書き、件数の 1 行を出す。引数の誤りは 2', () => {
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(tmp);
  const r = spawnSync(process.execPath, [script, project('cmd', TOKEN_FORM), tmp], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 形: 'front matter のトークンの形', 出典: 2, 規則: 3 });
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, '既にある DESIGN.md.json'), 'utf8')).最大.Colors, 7);
  const bad = spawnSync(process.execPath, [script, D], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});

test('行「決まりの対象:」を出典の次に持つ規則の塊も、持たない塊も、出典と引用を同じように読む', () => {
  const text = ['---', 'version: alpha', 'name: 見本の店', 'description: "見本の説明"', 'colors:', '  primary: "#1A5FB4"', '---', '', '## Colors', '',
    '### Colors-01: 本文の文字の色は `colors.text` とする', '- 出典: S1 「本文のテキスト。」', '- 決まりの対象: どの画面でも、本文の文字の色', '- 重さ: 直す', '',
    '### Colors-02: 見出しの色は `colors.primary` とする', '- 出典: S1 「見出しの色。」', '- 重さ: 直す', '', '## Sources', '', '- S1: 色(場所: a.md、version: v)', ''].join('\n');
  const r = read(project('scope', text));
  assert.deepEqual(r.規則.map((x) => [x.number, x.source, x.quote]), [[1, 'S1', '本文のテキスト。'], [2, 'S1', '見出しの色。']]);
  assert.equal(r.最大.Colors, 2);
});
