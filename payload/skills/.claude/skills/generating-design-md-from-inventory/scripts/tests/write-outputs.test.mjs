#!/usr/bin/env node
// 目的: write-outputs.mjs が、--compare で下書きと既にある DESIGN.md を比べ、引数なしで結果のフォルダに書いて上書きするかを出し、--yes で DESIGN.md を書くことと、入れなかった決まりが 0 件になったときに結果のフォルダの前のファイルを消すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-outputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-outputs.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-write-outputs-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const DRAFT = 'DESIGN.mdの下書き.md';
const EXCLUDED = 'DESIGN.mdに入れなかった決まり.md';

function setup(name, { existing = null, excluded = true } = {}) {
  const base = path.join(D, name);
  const tmp = path.join(base, 'tmp');
  const result = path.join(base, 'result');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(result, { recursive: true });
  fs.writeFileSync(path.join(result, '決定の候補.json'), JSON.stringify({ sentences: [], drop: [] }));
  fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify({ 文: {} }));
  fs.writeFileSync(path.join(tmp, DRAFT), '# 下書き\n');
  if (excluded) fs.writeFileSync(path.join(tmp, EXCLUDED), '# 入れなかった決まり\n');
  const design = path.join(base, 'DESIGN.md');
  if (existing !== null) fs.writeFileSync(design, existing);
  return { tmp, result, design };
}
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: 'utf8' });

test('--compare は、既にある DESIGN.md と違うときは何も書かずに 0、同じときは結果のフォルダに書いて 3', () => {
  const d1 = setup('c1');
  const r1 = run(['--from', d1.tmp, '--result', d1.result, '--design', d1.design, '--compare']);
  assert.equal(r1.status, 0);
  assert.deepEqual(JSON.parse(r1.stdout), { 書き換えの有無: '書く' });
  assert.equal(fs.existsSync(path.join(d1.result, DRAFT)), false);
  const d2 = setup('c2', { existing: '# 下書き\n' });
  const r2 = run(['--from', d2.tmp, '--result', d2.result, '--design', d2.design, '--compare']);
  assert.equal(r2.status, 3);
  assert.equal(fs.readFileSync(path.join(d2.result, DRAFT), 'utf8'), '# 下書き\n');
  assert.equal(fs.existsSync(path.join(d2.result, EXCLUDED)), true);
});

test('引数なしは、結果のフォルダに書き、既にある DESIGN.md を上書きするときは 3 とパスを出す', () => {
  const d = setup('w1', { existing: '# 前の DESIGN.md\n' });
  const r = run(['--from', d.tmp, '--result', d.result, '--design', d.design]);
  assert.equal(r.status, 3);
  assert.deepEqual(JSON.parse(r.stdout), { '上書きする DESIGN.md': d.design });
  assert.equal(fs.readFileSync(path.join(d.result, DRAFT), 'utf8'), '# 下書き\n');
  assert.equal(fs.readFileSync(d.design, 'utf8'), '# 前の DESIGN.md\n');
  const n = setup('w2');
  const r2 = run(['--from', n.tmp, '--result', n.result, '--design', n.design]);
  assert.equal(r2.status, 0);
  assert.deepEqual(JSON.parse(r2.stdout), { '上書きする DESIGN.md': null });
});

test('一時フォルダに入れなかった決まりがないときは、結果のフォルダの前のファイルを消す', () => {
  const d = setup('w3');
  run(['--from', d.tmp, '--result', d.result, '--design', d.design]);
  fs.rmSync(path.join(d.tmp, EXCLUDED));
  run(['--from', d.tmp, '--result', d.result, '--design', d.design]);
  assert.equal(fs.existsSync(path.join(d.result, EXCLUDED)), false);
});

test('--yes は、結果のフォルダの下書きを DESIGN.md に書き、同じときは変更なしとする', () => {
  const d = setup('y1', { existing: '# 前の DESIGN.md\n' });
  run(['--from', d.tmp, '--result', d.result, '--design', d.design]);
  const r = run(['--from', d.tmp, '--result', d.result, '--design', d.design, '--yes']);
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), { 'DESIGN.md': '書いた' });
  assert.equal(fs.readFileSync(d.design, 'utf8'), '# 下書き\n');
  const r2 = run(['--from', d.tmp, '--result', d.result, '--design', d.design, '--yes']);
  assert.deepEqual(JSON.parse(r2.stdout), { 'DESIGN.md': '変更なし' });
});

test('決定の記録の下書きがあるときは、DESIGN.md と一緒に比べて書く', () => {
  const d = setup('r1', { existing: '# 下書き\n' });
  const record = 'DESIGN.mdの決定の記録.md';
  fs.writeFileSync(path.join(d.result, record), 'r\n');
  const args = ['--from', d.tmp, '--result', d.result, '--design', d.design];
  assert.equal(run([...args, '--compare']).status, 0);
  assert.equal(run(args).status, 0);
  assert.deepEqual(JSON.parse(run([...args, '--yes']).stdout), { 'DESIGN.md': '変更なし', 決定の記録: '書いた' });
  assert.equal(fs.readFileSync(path.join(path.dirname(d.design), record), 'utf8'), 'r\n');
  assert.equal(run([...args, '--compare']).status, 3);
});

test('--compare の変更なしは、規則に振り分けた文がないときと、候補か選択がないときに中止する', () => {
  const d = setup('p1', { existing: '# 下書き\n' });
  const args = ['--from', d.tmp, '--result', d.result, '--design', d.design, '--compare'];
  fs.writeFileSync(path.join(d.result, '決定の候補.json'), JSON.stringify({ sentences: [{ key: '1:1', file: 'a.md', line: 2, text: '影は使わない。' }], drop: [] }));
  fs.writeFileSync(path.join(d.result, '決定の選択.json'), JSON.stringify({ 文: { '1:1': '規則' } }));
  const r = run(args);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*a\.md:2 影は使わない。\(0 回\)/);
  fs.rmSync(path.join(d.result, '決定の選択.json'));
  assert.equal(run(args).status, 2);
});

test('--compare は、作りが 1 つになったまとまりの部品の規則を下書きで (消した規則) にしてから比べる', () => {
  const rule = '## Components\n### Components-01: a の部品 G001 は、`a.link`、`a.old` のどれかの作りにする\n- 出典: S1 「D1: a の部品 G001」\n\n## Sources\n';
  const d = setup('p2', { existing: rule });
  fs.writeFileSync(path.join(d.tmp, DRAFT), rule);
  fs.writeFileSync(path.join(d.result, '決定の候補.json'), JSON.stringify({ sentences: [], drop: [{ id: 'D1', group: 'G001', builds: ['a.link'] }] }));
  assert.equal(run(['--from', d.tmp, '--result', d.result, '--design', d.design, '--compare']).status, 0);
  assert.equal(fs.readFileSync(path.join(d.tmp, DRAFT), 'utf8'), '## Components\n### Components-01: (消した規則)\n\n## Sources\n');
});

test('呼び出しの誤りと、下書きがないときは終了コード 2 と中止の 2 行', () => {
  const r = run(['--from', path.join(D, 'none'), '--result', path.join(D, 'none'), '--design', path.join(D, 'none', 'DESIGN.md'), '--compare']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  assert.equal(run(['--compare', '--yes']).status, 2);
});

test('一時フォルダの入れなかった決まりが空のファイルのときは、ないものとして結果のフォルダのファイルを消す', () => {
  const d = setup('w4');
  run(['--from', d.tmp, '--result', d.result, '--design', d.design]);
  fs.writeFileSync(path.join(d.tmp, EXCLUDED), '');
  run(['--from', d.tmp, '--result', d.result, '--design', d.design]);
  assert.equal(fs.existsSync(path.join(d.result, EXCLUDED)), false);
});
