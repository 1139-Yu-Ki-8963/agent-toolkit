#!/usr/bin/env node
// 目的: read-decisions.mjs が、決定の記録の JSON の項目「値」と項目「部品」を読み、作りの名前と作りの文字の読み書きが往復し、呼び出しの誤りを終了コード 2 にすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-decisions.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildName, parseBuildName, parseDecisions } from '../read-decisions.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-decisions.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-decisions-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

const build = (name, kind) => { const s = parseBuildName(name); return { 作りの名前: name, タグ: s.tag, 種類の属性: s.attr, クラス: s.classes, 区分: kind, 別のまとまりに移った: false }; };

test('値の決定と部品の決定を読む', () => {
  const file = path.join(D, 'r.json');
  fs.writeFileSync(file, JSON.stringify({
    値: [{ 決定の番号: 'D1', 役割: '主の色', トークンの名前: 'colors.primary', 値: '#111111', '値の id': 'V004', 根拠: { ファイル: 'a.css', 行: 1, 引用: 'x' }, 使われた回数: 3, 決めた日: '2026-01-01' }],
    部品: [{ 決定の番号: 'D2', タグ: 'button', まとまりの番号: 'G001', 作り: [build('button.btn', '基本')], 根拠: null, 決めた日: '2026-01-01' }],
  }));
  const r = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.problems, []);
  assert.equal(j.values[0].count, 3);
  assert.equal(j.values[0].valueId, 'V004');
  assert.deepEqual(j.values[0].evidence, { file: 'a.css', line: 1, quote: 'x' });
  assert.deepEqual(j.parts[0].builds, [{ build: 'button.btn', tag: 'button', attr: null, classes: ['btn'], kind: '基本', moved: false }]);
  assert.equal(j.parts[0].evidence, null);
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(D, 'ない.json')]).status, 2);
});

test('作りの名前は、種類の属性とクラスを持つ作りも、閉じ括弧や逆引用符を含むクラスも、組み立てと読み取りで往復できる', () => {
  for (const b of ['button.btn', 'button', 'button.w-[calc(1px)]', 'a`b', 'x-widget[type=text].wide', 'input[type=checkbox]', 'x-widget[type=text]']) {
    const s = parseBuildName(b);
    assert.equal(buildName({ tag: s.tag, attr: s.attr, classes: s.classes }), b, b);
  }
  assert.deepEqual(parseBuildName('x-widget[type=text].wide'), { tag: 'x-widget', attr: 'text', classes: ['wide'] });
  assert.deepEqual(parseBuildName('button.btn.btn-small'), { tag: 'button', attr: null, classes: ['btn', 'btn-small'] });
});

test('読めない項目と JSON でない文字列は、problems に挙げる', () => {
  assert.ok(parseDecisions('{ 値: [').problems[0].startsWith('JSON として読めない'));
  assert.ok(parseDecisions('[]').problems.length > 0);
  const p = parseDecisions(JSON.stringify({ 値: [{ 決定の番号: 'D1' }], 部品: [{ 決定の番号: 'D2', タグ: 'a', まとまりの番号: 'G001', 作り: [{ ...build('a.x', '基本'), 区分: '大事' }], 根拠: null, 決めた日: '2026-01-01' }] })).problems;
  assert.equal(p.length, 2);
});
