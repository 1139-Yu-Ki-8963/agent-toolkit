#!/usr/bin/env node
// 目的: read-findings.mjs が、回の数が最も大きい調べ直しのフォルダの 調べ直しの結果.json か 指摘の一覧.json を直す対象の json に決め、項目が欠けた要素と読めないファイルを 1 で止め、勧める案を読む md と直さないと決めた箇所の一覧を出し、呼び出しの誤りを 2 で止め、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の read-findings.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-findings.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-findings-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const item = (number) => ({ number, weight: '直す', file: 'src/a.css', line: 3, quote: 'color: red;', occurrence: 1, rule_id: 'Colors-01', rule_viewpoint: 'Colors-01: 本文の文字の色は colors.text とする', fix_before: 'color: red;', fix_after: 'color: #1A1A1C;', fix_reason: 'colors.text に合わせる', decision_needed: false });
const make = () => {
  const d = fs.mkdtempSync(path.join(tmp, 'results-'));
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify([item(1), item(2)]));
  fs.writeFileSync(path.join(d, '指摘の一覧.md'), '# 指摘の一覧\n');
  return d;
};
const again = (d, n, json, md) => { const f = path.join(d, `調べ直し-${n}`); fs.mkdirSync(f); if (json) fs.writeFileSync(path.join(f, '調べ直しの結果.json'), JSON.stringify(json)); if (md) fs.writeFileSync(path.join(f, '調べ直しの結果.md'), '# 調べ直しの結果\n'); return f; };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const out = (r) => JSON.parse(r.stdout);
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('調べ直しのフォルダがないときは、指摘の一覧.json を直す対象の json にし、直さないと決めた箇所の一覧がなければ「なし」', () => {
  const d = make();
  const r = run(d, path.join(d, 'none.md'));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(out(r), { '直す対象の json': path.join(d, '指摘の一覧.json'), 件数: 2, '勧める案を読む md': [path.join(d, '指摘の一覧.md')], 直さないと決めた箇所の一覧: 'なし' });
});

test('回の数が最も大きいフォルダ(10 は 9 より大きい)の 調べ直しの結果.json と、隣の 調べ直しの結果.md を使う', () => {
  const d = make();
  again(d, 9, [item(1)], true);
  const f = again(d, 10, [item(3)], true);
  const skip = path.join(d, '一覧.json');
  fs.writeFileSync(skip, '[]');
  const r = run(d, skip);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(out(r), { '直す対象の json': path.join(f, '調べ直しの結果.json'), 件数: 1, '勧める案を読む md': [path.join(d, '指摘の一覧.md'), path.join(f, '調べ直しの結果.md')], 直さないと決めた箇所の一覧: skip });
});

test('最も大きい回のフォルダに 調べ直しの結果.json がないときは、指摘の一覧.json を使う', () => {
  const d = make();
  again(d, 1, [item(1)], false);
  again(d, 2, null, false);
  const r = run(d, path.join(d, 'none.md'));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out(r)['直す対象の json'], path.join(d, '指摘の一覧.json'));
});

test('空の配列は 0 件で続ける', () => {
  const d = make();
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), '[]');
  const r = run(d, path.join(d, 'none.md'));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out(r).件数, 0);
});

test('項目が欠けた要素は 1 で、欠けた項目の名前と 2 行を出す', () => {
  const d = make();
  const x = item(1); delete x.rule_id; delete x.fix_reason;
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify([x]));
  const r = run(d, path.join(d, 'none.md'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /1 件目に項目 rule_id、fix_reason がない/);
  twoLines(r);
});

test('JSON として読めない json、配列でない json、ない 指摘の一覧.md、ないフォルダは 1', () => {
  const a = make(); fs.writeFileSync(path.join(a, '指摘の一覧.json'), '{');
  const b = make(); fs.writeFileSync(path.join(b, '指摘の一覧.json'), '{}');
  const c = make(); fs.rmSync(path.join(c, '指摘の一覧.md'));
  for (const d of [a, b, c, path.join(tmp, 'none')]) {
    const r = run(d, path.join(tmp, 'none.md'));
    assert.equal(r.status, 1, d);
    twoLines(r);
  }
});

test('引数が 2 つでないときは 2', () => {
  const r = run(tmp);
  assert.equal(r.status, 2);
  twoLines(r);
});

test('直さないと決めた箇所の一覧が、JSON の配列として読めないときは 1', () => {
  const d = make();
  for (const text of ['{"a":1}', '| 引用 | 規則の観点 | 理由 |\n']) {
    const skip = path.join(d, '一覧.json');
    fs.writeFileSync(skip, text);
    const r = run(d, skip);
    assert.equal(r.status, 1);
    twoLines(r);
  }
});
