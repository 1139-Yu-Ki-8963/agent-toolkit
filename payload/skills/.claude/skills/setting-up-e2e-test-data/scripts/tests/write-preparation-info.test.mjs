#!/usr/bin/env node
// 目的: write-preparation-info.mjs が、ないファイルを書いて 0、同じなら書かずに 0、この実行の前からあり中身が違うときは書かずに 4、--overwrite か --written のときは書き、引数の誤りで 2 になるかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-preparation-info.mjs と build-preparation-info.mjs、2 つ上の assets/準備情報.json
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
const script = path.join(here, '..', 'write-preparation-info.mjs');
const sample = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'assets', '準備情報.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-preparation-info-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const hasTools = fs.existsSync(path.join(here, '..', '..', '.tools', 'node_modules', 'minisearch'));

test('書く、同じなら書かない、違えば 4、--overwrite と --written で書く', { skip: !hasTools }, () => {
  const e2e = path.join(tmp, 'repo', 'e2e');
  fs.mkdirSync(e2e, { recursive: true });
  const draft = path.join(tmp, 'd.json');
  fs.writeFileSync(draft, JSON.stringify(sample));
  const info = path.join(e2e, 'info', '準備情報.json');
  let r = run(draft, e2e);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).results.map((x) => x.state), ['この実行で書いた', 'この実行で書いた']);
  assert.ok(fs.existsSync(path.join(e2e, 'reports', '準備情報.html')));
  r = run(draft, e2e);
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout).results.map((x) => x.state), ['同じ', '同じ']);
  const changed = structuredClone(sample);
  changed.meta.sources = ['README.md', 'docs/a.md'];
  fs.writeFileSync(draft, JSON.stringify(changed));
  r = run(draft, e2e);
  assert.equal(r.status, 4);
  assert.match(r.stdout, /^上書きするパス: /m);
  assert.deepEqual(JSON.parse(fs.readFileSync(info, "utf8")).meta.sources, sample.meta.sources, '4 のときは書かない');
  assert.equal(run('--written', info, '--written', path.join(e2e, 'reports', '準備情報.html'), draft, e2e).status, 0);
  changed.meta.sources = ['docs/b.md'];
  fs.writeFileSync(draft, JSON.stringify(changed));
  assert.equal(run('--overwrite', draft, e2e).status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(info, "utf8")).meta.sources, ["docs/b.md"]);
});

test('下書きが形に合わないときと引数の誤りは 2 で、理由を出す', () => {
  const draft = path.join(tmp, 'bad.json');
  fs.writeFileSync(draft, '{}');
  fs.mkdirSync(path.join(tmp, 'r2', 'e2e'), { recursive: true });
  const r = run(draft, path.join(tmp, 'r2', 'e2e'));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: /m);
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run('x').status, 2);
  assert.equal(run(draft, path.join(tmp, 'r2', 'e2e'), '結合').status, 2);
});
