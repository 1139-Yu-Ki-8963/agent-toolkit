#!/usr/bin/env node
// 目的: check-result.mjs が、見本の結果の JSON で 0 で終わり、形に合わないときと「決まらない」を持つときに 1、依頼が規約の一式を書き換える形でないときに 3 と中止の 2 行、位置の引用が置き場のファイルの行と違うときに 1、引数の誤りで 2 で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-result.mjs と find-rule-set.mjs、見本/入力/ と見本/結果/ の下のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-result.mjs');
const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-result-')));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const sample = (name) => JSON.parse(fs.readFileSync(path.join(here, '見本', '結果', `${name}.json`), 'utf8'));
let n = 0;
const setup = () => {
  const work = path.join(root, `case-${++n}`);
  fs.cpSync(path.join(here, '見本', '入力'), work, { recursive: true });
  const tmp = path.join(work, 'tmp'); fs.mkdirSync(tmp);
  spawnSync(process.execPath, [path.join(here, '..', 'find-rule-set.mjs'), tmp, '規約の一式', 'スキル'], { cwd: work });
  for (const f of ['仕分けの結果', '変更の位置']) fs.writeFileSync(path.join(tmp, `${f}.json`), JSON.stringify(sample(f)));
  fs.writeFileSync(path.join(tmp, '規則の文の案.json'), JSON.stringify(sample('書き直し後の規則の文')));
  fs.writeFileSync(path.join(tmp, '書き直し後の規則の文.json'), JSON.stringify(sample('書き直し後の規則の文')));
  return { work, tmp };
};
const put = (c, name, v) => fs.writeFileSync(path.join(c.tmp, `${name}.json`), JSON.stringify(v));
const run = (c, step, name) => spawnSync(process.execPath, [script, step, path.join(c.tmp, `${name}.json`)], { cwd: c.work, encoding: 'utf8' });

test('見本の結果の JSON は、4 つの step のどれでも 0 で終わる', () => {
  const c = setup();
  assert.equal(run(c, '3-2', '仕分けの結果').status, 0);
  const r = run(c, '3-3', '変更の位置');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /参照の修正の要否: 要る/);
  assert.equal(run(c, '3-4', '規則の文の案').status, 0);
  assert.equal(run(c, '3-6', '書き直し後の規則の文').status, 0);
});

test('3-2 で書き換える形でないときは 3 で、依頼が書き換える形でない理由と次にすることを出す', () => {
  const c = setup();
  put(c, '仕分けの結果', { ...sample('仕分けの結果'), 書き換える形か: '既にある規則が依頼の内容をすべて持つ', 既にある規則の観点: 'SKILL.md の目的の行', 中止の決まりの文: 'SKILL.md は目的の行を持つ', 扱う決まり: 'なし' });
  const r = run(c, '3-2', '仕分けの結果');
  assert.equal(r.status, 3);
  assert.match(r.stderr, /^理由: 依頼が規約の一式を書き換える形でない\(既にある規則「SKILL\.md の目的の行」が依頼の内容をすべて持つ。SKILL\.md は目的の行を持つ\)。$/m);
  assert.match(r.stderr, /^ユーザーが次にすること: 1 回だけの作業はその場で依頼し、/m);
});

test('「決まらない」を持つときと、確かめた結果が 6 件でないときは 1 で終わる', () => {
  const c = setup();
  put(c, '仕分けの結果', { ...sample('仕分けの結果'), 扱う決まり: { ...sample('仕分けの結果').扱う決まり, 置き場のファイル: '決まらない' } });
  const r = run(c, '3-2', '仕分けの結果');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /「決まらない」がある\(扱う決まり\.置き場のファイル\)/);
  put(c, '仕分けの結果', { ...sample('仕分けの結果'), 確かめた結果: sample('仕分けの結果').確かめた結果.slice(0, 5) });
  assert.equal(run(c, '3-2', '仕分けの結果').status, 1);
});

test('3-3 で位置の引用が行と違うとき、直す規則の見出しでないとき、参照の修正の要否が合わないときは 1 で終わる', () => {
  const c = setup();
  put(c, '変更の位置', { ...sample('変更の位置'), 位置: { 行の番号: 34, 引用: '### 規則2-2:SKILL.md の語と行の繰り返し' } });
  assert.match(run(c, '3-3', '変更の位置').stderr, /34 行目が、規約の一式\/skill-writing-rule\/skill-writing-rule\.md の行と一致しない/);
  put(c, '変更の位置', { ...sample('変更の位置'), 位置: { 行の番号: 31, 引用: '### 規則2-1:SKILL.md の目的の行' } });
  assert.equal(run(c, '3-3', '変更の位置').status, 1);
  put(c, '変更の位置', { ...sample('変更の位置'), 参照の修正の要否: '要らない' });
  assert.match(run(c, '3-3', '変更の位置').stderr, /「要る」と違う/);
});

test('3-4 で規則の文の見出しの観点が違うとき、消すのに規則の文があるとき、新しい語の位置が違うときは 1 で終わる', () => {
  const c = setup();
  const rule = sample('書き直し後の規則の文');
  put(c, '規則の文の案', { ...rule, 規則の文: ['### 規則2-2:SKILL.md の語と行の繰り返し', '- 判定の仕方: 機械的'] });
  assert.match(run(c, '3-4', '規則の文の案').stderr, /SKILL\.md の使わない語」でない/);
  put(c, '変更の位置', { ...sample('変更の位置'), 変更の種類: '消す', 直したあとの観点: 'なし' });
  put(c, '規則の文の案', rule);
  assert.equal(run(c, '3-4', '規則の文の案').status, 1);
  put(c, '変更の位置', sample('変更の位置'));
  put(c, '規則の文の案', { ...rule, 新しい語: { 語: '実行者', 意味: '手順を行う AI', 行: '| 実行者 | 手順を行う AI |', 位置: { 行の番号: 3, 引用: '| スキル | 1 つの依頼を受け取り、最終出力を返す指示の全体 |' } } });
  assert.match(run(c, '3-4', '規則の文の案').stderr, /新しい語」の位置の 3 行目/);
  put(c, '規則の文の案', { ...rule, 新しい語: { 語: '実行者', 意味: '手順を行う AI', 行: '| 実行者 | 手順を行う AI |', 位置: { 行の番号: 24, 引用: '| スキル | 1 つの依頼を受け取り、最終出力を返す指示の全体 |' } } });
  assert.equal(run(c, '3-4', '規則の文の案').status, 0);
});

test('3-3 で規則を追加する位置の次の行が空行か見出しでないときは 1 で、次の行が空行なら 0 で終わる', () => {
  const c = setup();
  const add = { ...sample('変更の位置'), 変更の種類: '追加する', 直したあとの観点: 'なし', 参照の修正の要否: '要らない', 観点: 'SKILL.md の題名の行', 規則の番号: '2-2' };
  put(c, '変更の位置', { ...add, 位置: { 行の番号: 31, 引用: '### 規則2-1:SKILL.md の目的の行' } });
  assert.match(run(c, '3-3', '変更の位置').stderr, /31 行目の次の行が、空行か見出しでない/);
  put(c, '変更の位置', { ...add, 位置: { 行の番号: 33, 引用: '- `SKILL.md` は、「目的:」で始まる行を持つ。' } });
  assert.equal(run(c, '3-3', '変更の位置').status, 0);
});

test('3-6 で決定の記録の行の形が違うときは 1 で、引数の誤りは 2 で終わる', () => {
  const c = setup();
  put(c, '書き直し後の規則の文', { ...sample('書き直し後の規則の文'), 決定の記録の行: '2026-12-09 直した' });
  assert.equal(run(c, '3-6', '書き直し後の規則の文').status, 1);
  assert.equal(spawnSync(process.execPath, [script, '9-9', 'x.json']).status, 2);
});
