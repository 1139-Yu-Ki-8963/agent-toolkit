#!/usr/bin/env node
// 目的: build-preparation-info.mjs --write が、ないファイルを書いて 0、同じなら書かずに 0、この実行の前からあり中身が違うときは書かずに 4、--overwrite か --written のときは書き、引数の誤りで 2 になるかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-preparation-info.mjs --write と build-preparation-info.mjs、2 つ上の assets/準備情報.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/build-preparation-info.mjs');
const sample = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'assets', '準備情報.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-preparation-info-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, '--write', ...a], { encoding: 'utf8' });
const hasTools = fs.existsSync(path.join(here, '..', '..', '.tools', 'node_modules', 'minisearch'));

test('書く、同じなら書かない、違えば 4、--overwrite と --written で書く', { skip: AJV_SKIP || !hasTools }, () => {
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
  // 前の形(識別と番号がない)のファイルも、ほかの値が同じなら書き直さず、上書きも聞かない
  const PARTS = 'プロジェクトが持つ部品';
  const first = JSON.parse(fs.readFileSync(info, 'utf8'))[PARTS];
  assert.ok(first.every((x) => x.識別 && x.番号));
  fs.writeFileSync(info, JSON.stringify(sample));
  r = run(draft, e2e);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).results.map((x) => x.state), ['同じ', '同じ']);
  // 別のスキルが画面のアダプタの件を先頭に追加したあとに、番号のない下書きで書き直しても、番号が変わらない
  const added = JSON.parse(fs.readFileSync(info, 'utf8'));
  const adapter = { ...sample[PARTS][0], file: 'screens/orders/adapter.ts' };
  added[PARTS] = [{ ...adapter, 番号: 'B099' }, ...first];
  fs.writeFileSync(info, JSON.stringify(added));
  const withAdapter = structuredClone(sample);
  withAdapter[PARTS].push(adapter);
  withAdapter.meta.sources = ['docs/c.md'];
  fs.writeFileSync(draft, JSON.stringify(withAdapter));
  assert.equal(run('--overwrite', draft, e2e).status, 0);
  const kept = Object.fromEntries(JSON.parse(fs.readFileSync(info, 'utf8'))[PARTS].map((x) => [x.file, x.番号]));
  assert.deepEqual(kept, { ...Object.fromEntries(first.map((x) => [x.file, x.番号])), 'screens/orders/adapter.ts': 'B099' });
  fs.writeFileSync(draft, JSON.stringify(sample));
  assert.equal(run('--overwrite', draft, e2e).status, 0);
  const changed = structuredClone(sample);
  changed.meta.sources = ['README.md', 'docs/a.md'];
  fs.writeFileSync(draft, JSON.stringify(changed));
  r = run(draft, e2e);
  assert.equal(r.status, 4);
  // 「上書きするパス: 」の行が出ることを確かめるため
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
  // 「理由: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^理由: /m);
  // 「ユーザーが次にすること: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run('x').status, 2);
  assert.equal(run(draft, path.join(tmp, 'r2', 'e2e'), '結合').status, 2);
});

test('前の版が空の字で書いた値を持つ下書きでも止まらず、埋めて書き、空の字の欄を警告に出す', { skip: AJV_SKIP || !hasTools }, () => {
  const e2e = path.join(tmp, 'old', 'e2e');
  fs.mkdirSync(e2e, { recursive: true });
  const old = structuredClone(sample);
  old.categories.環境.shape.runningUrl.value = '';
  old.meta.resultsAt = '';
  const draft = path.join(tmp, 'old.json');
  fs.writeFileSync(draft, JSON.stringify(old));
  const cmp = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/build-preparation-info.mjs'), '--compare', '--from', draft, e2e], { encoding: 'utf8' });
  assert.equal(cmp.status, 0, cmp.stderr);
  assert.ok(cmp.stdout.includes('警告: 空の字の欄に「なし」を入れた: $.categories.環境.shape.runningUrl.value。理由: 起動済みの環境を使わない形なので、つなぐ URL がない'), cmp.stdout);
  const r = run(draft, e2e);
  assert.equal(r.status, 0, r.stderr);
  const now = JSON.parse(fs.readFileSync(path.join(e2e, 'info', '準備情報.json'), 'utf8'));
  assert.equal(now.categories.環境.shape.runningUrl.value, 'なし');
  assert.equal('resultsAt' in now.meta, false);
  // ログインの URL のように、値をそのまま使う欄が空のときは、文で埋めずに、欄の場所を出して止まり、書かない
  old.categories.ログイン.urls.loginUrl.value = '';
  fs.writeFileSync(draft, JSON.stringify(old));
  const stopped = run(draft, e2e);
  assert.equal(stopped.status, 2);
  assert.ok(stopped.stderr.includes('$.categories.ログイン.urls.loginUrl.value: 値がない(空の字)'), stopped.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(e2e, 'info', '準備情報.json'), 'utf8')), now);
});
