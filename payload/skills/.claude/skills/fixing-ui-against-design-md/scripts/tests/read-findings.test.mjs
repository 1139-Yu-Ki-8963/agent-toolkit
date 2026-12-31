#!/usr/bin/env node
// 目的: 決まり/e2eを動かす.json の行 read-findings が、回の数が最も大きい調べ直しのフォルダの 調べ直しの結果.json か 指摘の一覧.json を直す対象の json に決め、読む直前の共通の確かめ(形、規則の番号が DESIGN.md にあること)と SARIF の場所の引用の確かめに外れた一覧と読めないファイルを 1 で止め、直さないと決めた箇所の一覧を出し、呼び出しの誤りを 2 で止め、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/e2eを動かす.json の行 read-findings と、sarif-fixture.jsと、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { toSarif, makeProject, legacyItem } = require('../../../共通/scripts/tests/sarif-fixture.js');
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-findings-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const project = makeProject(tmp);
const sarif = (numbers, over = {}) => toSarif(numbers.map((n) => legacyItem(n, '直す')), { project, ...over });
const make = () => {
  const d = fs.mkdtempSync(path.join(tmp, 'results-'));
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify(sarif([1, 2])));
  return d;
};
const again = (d, n, json) => { const f = path.join(d, `調べ直し-${n}`); fs.mkdirSync(f); if (json) fs.writeFileSync(path.join(f, '調べ直しの結果.json'), JSON.stringify(json)); return f; };
const run = (...a) => spawnSync(process.execPath, [script, 'read-findings', ...a], { encoding: 'utf8' });
const out = (r) => JSON.parse(r.stdout);
// 止まるときの 2 行が、理由、次にすることの順に続くことを見る
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const none = path.join(tmp, 'none.json');

test('調べ直しのフォルダがないときは、指摘の一覧.json を直す対象の json にし、直さないと決めた箇所の一覧がなければ「なし」', { skip: AJV_SKIP }, () => {
  const d = make();
  const r = run(d, none, project);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(out(r), { '直す対象の json': path.join(d, '指摘の一覧.json'), 件数: 2, 直さないと決めた箇所の一覧: 'なし' });
});

test('回の数が最も大きいフォルダ(10 は 9 より大きい)の 調べ直しの結果.json を使う', { skip: AJV_SKIP }, () => {
  const d = make();
  again(d, 9, sarif([1]), true);
  const f = again(d, 10, sarif([3], { round: 3 }), true);
  const skip = path.join(d, '一覧.json');
  fs.writeFileSync(skip, JSON.stringify({ 記録: [], 場所の決まらない記録: [] }));
  const r = run(d, skip, project);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(out(r), { '直す対象の json': path.join(f, '調べ直しの結果.json'), 件数: 1, 直さないと決めた箇所の一覧: skip });
});

test('最も大きい回のフォルダに 調べ直しの結果.json がないときは、指摘の一覧.json を使う', { skip: AJV_SKIP }, () => {
  const d = make();
  again(d, 1, sarif([1]), false);
  again(d, 2, null, false);
  const r = run(d, none, project);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out(r)['直す対象の json'], path.join(d, '指摘の一覧.json'));
});

test('結果が 0 件の一覧は 0 件で続ける', { skip: AJV_SKIP }, () => {
  const d = make();
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify(sarif([])));
  const r = run(d, none, project);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out(r).件数, 0);
});

test('欄が欠けた結果(規則の番号、問題の文)は、形に外れて 1 になり、欄の場所と直し方を持つ外れの行と 2 行を出す', { skip: AJV_SKIP }, () => {
  const d = make();
  const s = sarif([1]);
  delete s.runs[0].results[0].ruleId;
  delete s.runs[0].results[0].properties.fix_reason;
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify(s));
  const r = run(d, none, project);
  assert.equal(r.status, 1);
  // 外れの行が、SARIF の中の場所から始まることを見る(次の行も同じ)
  assert.match(r.stderr, /^\/runs\/0\/results\/0\/ruleId: 必須の欄がない。直し方: /m);
  // properties の中の欄の場所を見る
  assert.match(r.stderr, /^\/runs\/0\/results\/0\/properties\/fix_reason: 必須の欄がない。直し方: /m);
  twoLines(r);
});

test('旧い形(要素が number、weight を持つ配列)の一覧は、形に外れて 1 になる', () => {
  const d = make();
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify([legacyItem(1, '直す')]));
  const r = run(d, none, project);
  assert.equal(r.status, 1);
  twoLines(r);
});

test('規則の番号が DESIGN.md にないと、つながりの確かめに外れて 1 になる', { skip: AJV_SKIP }, () => {
  const d = make();
  const s = sarif([1]);
  s.runs[0].results[0].ruleId = 'Layout-99';
  s.runs[0].tool.driver.rules[0].id = 'Layout-99';
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify(s));
  const r = run(d, none, project);
  assert.equal(r.status, 1);
  // 外れの行が、ない規則の番号を持つことを見る
  assert.match(r.stderr, /^\/runs\/0\/results\/0\/ruleId: 値 Layout-99 が DESIGN\.md に語としてない/m);
  twoLines(r);
});

test('場所の引用が、画面のファイルのその行にないと、SARIF の場所の確かめに外れて 1 になる。複数行の範囲の引用は、範囲の中にあれば合う', { skip: AJV_SKIP }, () => {
  const d = make();
  const s = sarif([1]);
  s.runs[0].results[0].locations[0].physicalLocation.region.snippet.text = 'color: blue;';
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify(s));
  const r = run(d, none, project);
  assert.equal(r.status, 1);
  // 外れの行が、引用の場所と、画面のファイルの行を持つことを見る
  assert.match(r.stderr, /^\/runs\/0\/results\/0\/locations\/0\/physicalLocation\/region\/snippet\/text: src\/a\.css の 3 行から 3 行に引用がない/m);
  twoLines(r);
  const multi = sarif([1]);
  const region = multi.runs[0].results[0].locations[0].physicalLocation.region;
  region.startLine = 2; region.endLine = 3; region.snippet.text = 'display: block;\n  color: red;';
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify(multi));
  assert.equal(run(d, none, project).status, 0, '複数行の引用');
});

test('推し量ったファイルの指摘と、前の回の写しのなくなった指摘の引用は、確かめない', { skip: AJV_SKIP }, () => {
  const d = make();
  const s = sarif([1, 2]);
  s.runs[0].results[0].locations[0].physicalLocation.region.snippet.text = 'ない文;';
  s.runs[0].results[0].properties['画面'] = { url: 'http://localhost:3000/', width: [375], photo: ['写真/1.png'], file_guessed: true };
  s.runs[0].results[1].locations[0].physicalLocation.region.snippet.text = 'ない文;';
  s.runs[0].results[1].properties['前の回との比較'] = 'なくなった';
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify(s));
  assert.equal(run(d, none, project).status, 0);
});

test('プロジェクトにない画面のファイルを指す指摘は 1 になる', { skip: AJV_SKIP }, () => {
  const d = make();
  const s = sarif([1]);
  s.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri = 'src/none.css';
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify(s));
  const r = run(d, none, project);
  assert.equal(r.status, 1);
  // 外れの行が、ないファイルの名前を持つことを見る
  assert.match(r.stderr, /ファイル src\/none\.css がない/);
});

test('DESIGN.md がないときは 1 になる', () => {
  const d = make();
  const s = sarif([1], { design: 'ない.md' });
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify(s));
  const r = run(d, none, project);
  assert.equal(r.status, 1);
  twoLines(r);
});

test('JSON として読めない json とないフォルダは 1', () => {
  const a = make(); fs.writeFileSync(path.join(a, '指摘の一覧.json'), '{');
  for (const d of [a, path.join(tmp, 'none')]) {
    const r = run(d, none, project);
    assert.equal(r.status, 1, d);
    twoLines(r);
  }
});

test('引数が 3 つでないときは 2', () => {
  for (const a of [[tmp], [tmp, none]]) {
    const r = run(...a);
    assert.equal(r.status, 2);
    twoLines(r);
  }
});

test('直さないと決めた箇所の一覧が、形に合わないとき(旧い配列の形、欄の抜け)は 1', () => {
  const d = make();
  for (const text of ['[{"指摘の番号":4}]', '{"a":1}', '{"記録":[]}', '| 引用 | 規則の観点 | 理由 |\n']) {
    const skip = path.join(d, '一覧.json');
    fs.writeFileSync(skip, text);
    const r = run(d, skip, project);
    assert.equal(r.status, 1, text);
    twoLines(r);
  }
});
