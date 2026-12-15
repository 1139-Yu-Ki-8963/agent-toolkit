#!/usr/bin/env node
// 目的: show-result.mjs が、spec で版が違うときだけ 1 行を出し、result で規則の件数と入れなかった決まりの件数を数えた 3 行を出すことと、値がないときに終了コード 2 と中止の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-result.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-result.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-result-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
const values = (name, v) => { const d = path.join(tmp, name); fs.mkdirSync(d); fs.writeFileSync(path.join(d, '進め役の値.json'), JSON.stringify(v)); return d; };

test('spec は、最新版が形の版と違うときだけ 1 行を出し、同じときは何も出さない', () => {
  let r = run('spec', values('new', { 仕様の版の確かめの結果: { latest: '0.5.0', formVersion: '0.4.0' } }));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'npm に @google/design.md の新しい版 0.5.0 がありますが、仕様は DESIGN.md の形を作った版 0.4.0 と同じです。0.4.0 のまま進めます。\n');
  r = run('spec', values('same', { 仕様の版の確かめの結果: { latest: '0.4.0', formVersion: '0.4.0' } }));
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('spec は、値がないときに終了コード 2 と中止の 2 行', () => {
  const r = run('spec', values('none', {}));
  assert.equal(r.status, 2);
  twoLines(r);
});

test('result は、消した規則を除いた規則の件数と、入れなかった決まりの件数で 3 行を出す', () => {
  const draft = path.join(tmp, 'draft.md');
  fs.writeFileSync(draft, '## Colors\n### Colors-01: 本文の色\n### Colors-02: (消した規則)\n## Components\n### Components-01: 塗りのボタン\n### Components-100: 角丸のボタン\n');
  const excluded = path.join(tmp, 'excluded.md');
  fs.writeFileSync(excluded, '# DESIGN.md に入れなかった決まり\n\n## 入れなかった決まり\n\n**1. S1 図**\n- 決まりの引用: 図\n');
  let r = run('result', '--status', '書く', '--design', 'DESIGN.md', '--draft', draft, '--excluded', excluded);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), ['DESIGN.md を書きました。規則は 3 件です。DESIGN.md: DESIGN.md', `DESIGN.md に入れなかった決まり: 1 件(${excluded})`, '次は、checking-ui-against-design-md で、この DESIGN.md と画面を照合できます。']);
  r = run('result', '--status', '変更なし', '--design', 'DESIGN.md', '--draft', draft, '--excluded', path.join(tmp, 'ない.md'));
  assert.deepEqual(r.stdout.trim().split('\n').slice(0, 2), ['DESIGN.md は、ルールの文書から変わる箇所がなく、書き換えませんでした。DESIGN.md: DESIGN.md', 'DESIGN.md に入れなかった決まり: 0 件(なし)']);
});

test('result は、--record を渡すと、案内の行の前に決定の記録の行を出す', () => {
  const draft = path.join(tmp, 'record-draft.md');
  fs.writeFileSync(draft, '## Colors\n');
  const r = run('result', '--status', '書く', '--design', 'DESIGN.md', '--draft', draft, '--excluded', 'x', '--record', 'DESIGN.mdの決定の記録.md');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim().split('\n')[2], '決定の記録: DESIGN.mdの決定の記録.md');
});

test('result は、引数が足りないときと下書きを読めないときに終了コード 2 と中止の 2 行', () => {
  let r = run('result', '--status', '書く');
  assert.equal(r.status, 2);
  twoLines(r);
  r = run('result', '--status', '書く', '--design', 'D', '--draft', path.join(tmp, 'ない.md'), '--excluded', 'x');
  assert.equal(r.status, 2);
  twoLines(r);
  r = run('other');
  assert.equal(r.status, 2);
});

test('spec は、最新版の仕様が形と違うときに、違うことと形のスキルの更新が要ることを 1 行で出す(step 3-6 が見つけたときも、前の実行の記録から知ったときも)', () => {
  const want = 'npm の @google/design.md の新しい版 0.6.0 は、仕様が DESIGN.md の形を作った版 0.5.0 と違います。0.5.0 の道具で検査して進めます。新しい版の仕様に合わせるには、スキルの更新が要ります。\n';
  let r = run('spec', values('differs-3-6', { 仕様の版の確かめの結果: { latest: '0.6.0', formVersion: '0.5.0' }, 最新版の仕様の確かめの結果: { match: false } }));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, want);
  r = run('spec', values('differs-record', { 仕様の版の確かめの結果: { latest: '0.6.0', formVersion: '0.5.0', latestSpecDiffers: true } }));
  assert.equal(r.stdout, want);
});
