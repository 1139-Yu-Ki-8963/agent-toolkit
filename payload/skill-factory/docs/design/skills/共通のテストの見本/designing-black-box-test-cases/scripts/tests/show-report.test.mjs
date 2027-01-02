#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/チャットの報告.sql が、見本の JSON から、チャットの報告の文面を、決まった行の順と件数で出すかを確かめる
// 引数: なし
// 読むもの: ../決まり/まとめ.sql/チャットの報告.sql、見本の JSON/テストケース-単体.json、見本の JSON/テストケース-結果-単体.json、./scenario-fixtures.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { argv } from './呼び方.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const first = path.join(here, '見本の JSON', 'テストケース-単体.json');
const second = path.join(here, '見本の JSON', 'テストケース-結果-単体.json');
const run = (...a) => spawnSync(process.execPath, argv(path.join(here, '..'), 'show-report.mjs', a), { encoding: 'utf8' });

test('1 回目の報告は、13 行の見出しの行と、「なし(この工程の 1 回目)」の 3 行を持つ', () => {
  const r = run(first, 'a.html', '問題なし: 例');
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trimEnd().split('\n');
  assert.equal(lines[0], 'テストケースを作りました');
  assert.equal(lines.length, 14);
  assert.ok(lines[3].startsWith('- 網羅: 確かめている 3 件、確かめていない 1 件、全 4 件('));
  assert.ok(lines[4].startsWith('- 前の回との差: なし(この工程の 1 回目)。調べた候補: 依頼の文面で指定した'));
  assert.equal(lines[5], '- テストケースの前の回との差: なし(この工程の 1 回目)');
  assert.equal(lines[6], '- 前の回と分け方が変わった見出し: なし(この工程の 1 回目)');
  assert.ok(lines[7].includes('欠落 2 件、矛盾 0 件、曖昧 0 件'));
  assert.equal(lines[13], '- どの候補にも入らなかった見出し: なし');
});
test('--prev があるときは、前の回との差の件数を出し、変更なしと補足は引数のときだけ添える', () => {
  const r = run(second, 'a.html', '問題なし: 例', '--prev', first, '--json-unchanged', '--html-unchanged', '--note', '(補足の文)');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('増えた指摘 2 件(指摘-1、指摘-2)、残った指摘 0 件。仮に決めた点 4 件 → 4 件。調べた候補: 依頼の文面で指定した(補足の文)'));
  assert.ok(r.stdout.includes('- テストケースの前の回との差: 追加した 0 件(なし)、消した 0 件(なし)'));
  assert.ok(r.stdout.includes('テスト仕様書の HTML: a.html(変更なし)(問題なし: 例)'));
  assert.ok(r.stdout.includes('(変更なし)\n'));
});
test('引数の誤りと読めない JSON は、終了コード 2 と「理由:」「ユーザーが次にすること:」の 2 行になる', () => {
  for (const a of [[], [first, 'a.html'], ['ない.json', 'a.html', 'x']]) {
    const r = run(...a);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  }
});

const { scenarioJson, withCases } = createRequire(import.meta.url)('./scenario-fixtures.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-report-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// 結合のテストケースの JSON、シナリオの JSON、確定した置き場の資料を置いて、報告を出す
const report = (name, change, ...extra) => {
  const root = path.join(tmp, name);
  const dir = path.join(root, 'out', '受注');
  fs.mkdirSync(path.join(root, '設計'), { recursive: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, '設計', '受注の画面.md'), '# 受注の画面\n\n## 入力\n\n受注の数を入れる。\n\n## 一覧\n\n受注を並べる。\n');
  fs.writeFileSync(path.join(root, '設計', '出荷の画面.md'), '# 出荷の画面\n\n出荷の日を入れる。\n');
  const S = scenarioJson('結合');
  const place = (file, heading) => ({ 情報: '画面', 種類: '詳細設計', ファイル: file, 見出し: heading, 行の範囲: '1' });
  S.確定した置き場 = [place('設計/受注の画面.md', '入力'), place('設計/出荷の画面.md', '出荷の画面')];
  change(S);
  fs.writeFileSync(path.join(dir, 'シナリオ-結合.json'), JSON.stringify(S));
  const json = path.join(dir, 'テストケース-結合.json');
  fs.writeFileSync(json, JSON.stringify(withCases('結合')));
  const r = run(json, 'a.html', '問題なし', '--root', root, ...extra);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

test('読んだ範囲の行は、単体ではテストベースの、結合では確定した置き場の見出しの、ファイルと行の数を出す', () => {
  const unit = JSON.parse(fs.readFileSync(first, 'utf8'));
  const lines = unit.節.読んだ範囲.ファイル.reduce((n, f) => n + f.行の数, 0);
  assert.ok(run(first, 'a.html', '問題なし').stdout.includes(`- 読んだ範囲: 読んだファイル ${unit.節.読んだ範囲.ファイル.length} 件、${lines} 行。読むと決めた設計書 ${unit.テストベース.length} 件`));
  assert.ok(report('all', () => {}).includes('- 読んだ範囲: 読んだファイル 2 件、7 行。読むと決めた設計書 2 件'));
  assert.ok(report('skip', () => {}, '--skip', '設計/出荷の画面.md').includes('- 読んだ範囲: 読んだファイル 1 件、4 行。読むと決めた設計書 2 件'));
});

test('決めごと「テストの種類」が「シナリオテストだけ」のときは、0 件の種類にインターフェーステストを出さない', () => {
  const zero = (out) => out.split('\n').find((l) => l.startsWith('- テストケースが 0 件のテストの種類'));
  const only = (S) => { S.テストの決めごと = S.テストの決めごと.map((d) => (d.決めごと === 'テストの種類' ? { ...d, 値: 'シナリオテストだけ', 根拠: '定義' } : d)); };
  assert.ok(!zero(report('only', only)).includes('インターフェーステスト'));
});

test('読むと決めた設計書の数は、置き場の種類が「詳細設計」のファイルの数で、業務の資料は読んだファイルと行には数える', () => {
  const flow = (S) => { S.確定した置き場 = S.確定した置き場.map((p, i) => (i === 0 ? { ...p, 種類: '業務の資料' } : p)); };
  assert.ok(report('flow', flow).includes('- 読んだ範囲: 読んだファイル 2 件、7 行。読むと決めた設計書 1 件'));
});
