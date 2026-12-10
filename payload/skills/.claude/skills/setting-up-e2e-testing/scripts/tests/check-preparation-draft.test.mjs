#!/usr/bin/env node
// 目的: check-preparation-draft.mjs が、警告がないときに 0、警告を初めて出したときに 3、直したあとも同じ警告が残るときに 4、一部が消えたときに 0、形に合わないときに 1、引数の誤りで 2 になるかと、環境.shape.shape が「許す文がない」ときに、形と警告を確かめずに 0 で shape を出すかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-preparation-draft.mjs と build-preparation-info.mjs、2 つ上の assets/準備情報.json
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
const script = path.join(here, '..', 'check-preparation-draft.mjs');
const sample = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'assets', '準備情報.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-preparation-draft-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const hasTools = fs.existsSync(path.join(here, '..', '..', '.tools', 'node_modules', 'minisearch'));

function setup(name, withReadme) {
  const repo = path.join(tmp, name);
  fs.mkdirSync(path.join(repo, 'e2e'), { recursive: true });
  if (withReadme) fs.writeFileSync(path.join(repo, 'README.md'), Array.from({ length: 50 }, (_, i) => `行 ${i}`).join('\n'));
  const draft = path.join(repo, '下書き.json');
  fs.writeFileSync(draft, JSON.stringify(sample));
  return { e2e: path.join(repo, 'e2e'), draft, warned: path.join(repo, '警告.txt') };
}

test('警告がないときは 0 で、比べた結果を JSON で出す', { skip: !hasTools }, () => {
  const s = setup('ok', true);
  const r = run(s.draft, s.e2e, s.warned);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.warnings, []);
  assert.deepEqual(j.compared.map((c) => c.state), ['ない', 'ない']);
  assert.equal(j.shape, '実行のたびに立てて止める');
});

test('警告を初めて出すと 3、同じ警告が残ると 4、一部が消えると 0', { skip: !hasTools }, () => {
  const s = setup('warn', false);
  assert.equal(run(s.draft, s.e2e, s.warned).status, 3);
  assert.ok(fs.readFileSync(s.warned, 'utf8').includes('警告:'));
  assert.equal(run(s.draft, s.e2e, s.warned).status, 4);
  fs.appendFileSync(s.warned, '警告: 根拠のファイルがない: 消えた.md\n');
  const r = run(s.draft, s.e2e, s.warned);
  assert.equal(r.status, 0);
  assert.ok(JSON.parse(r.stdout).warnings.length > 0);
});

test('形に合わない下書きは 1 で、理由とユーザーが次にすることを出す', () => {
  const s = setup('bad', true);
  fs.writeFileSync(s.draft, JSON.stringify({ meta: {} }));
  const r = run(s.draft, s.e2e, s.warned);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: /m);
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});

test('環境.shape.shape が「許す文がない」の下書きは、形と警告を確かめずに 0 で、shape と起動済みの環境の URL を JSON で出す', () => {
  const s = setup('not-allowed', false);
  const d = structuredClone(sample);
  d.categories.環境.shape.shape.value = '許す文がない';
  d.categories.環境.shape.runningUrl.value = 'http://127.0.0.1:4100/health';
  fs.writeFileSync(s.draft, JSON.stringify(d));
  const r = run(s.draft, s.e2e, s.warned);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.shape, '許す文がない');
  assert.equal(j.runningUrl, 'http://127.0.0.1:4100/health');
  assert.deepEqual(j.warnings, []);
  assert.equal(fs.existsSync(s.warned), false);
});

test('引数が足りないときは 2', () => {
  assert.equal(run('a').status, 2);
});
