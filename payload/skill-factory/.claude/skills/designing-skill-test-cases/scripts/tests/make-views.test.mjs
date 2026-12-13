#!/usr/bin/env node
// 目的: make-views.mjs が、見本のケースと求める件数の一覧とテストケースの表から、見本の計画の項目と同じテスト観点の一覧の行と、使ったかと使った技法の理由を作り、使わない技法の理由を null にすることと、表にないケースを作ったケースの番号から除くことと、読めないときに中止の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-views.mjs、scripts/tests/見本/ のケースと求める件数の一覧.json、テストケースの表.json、計画の項目.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-views.mjs');
const sample = path.join(here, '見本');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-views-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const read = (d, n) => JSON.parse(fs.readFileSync(path.join(d, n), 'utf8'));
let count = 0;
const copy = (changeTable) => {
  const d = path.join(tmp, `case-${++count}`);
  fs.mkdirSync(d);
  fs.copyFileSync(path.join(sample, 'ケースと求める件数の一覧.json'), path.join(d, 'ケースと求める件数の一覧.json'));
  const tb = read(sample, 'テストケースの表.json');
  fs.writeFileSync(path.join(d, 'テストケースの表.json'), JSON.stringify(changeTable ? changeTable(tb) : tb));
  return d;
};

test('見本から、見本の計画の項目と同じテスト観点の一覧の行と、使った技法の行を作る', () => {
  const d = copy();
  const r = spawnSync(process.execPath, [script, d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const out = read(d, 'テスト観点の一覧の元.json');
  const plan = read(sample, '計画の項目.json');
  const fromCases = plan['テスト観点の一覧'].filter((v) => out['テスト観点の一覧'].some((o) => o['観点の番号'] === v['観点の番号']));
  assert.deepEqual(out['テスト観点の一覧'], fromCases);
  assert.equal(out['使わなかった技法と理由'].length, 11);
  for (const t of out['使わなかった技法と理由']) {
    const p = plan['使わなかった技法と理由'].find((x) => x['技法'] === t['技法']);
    assert.equal(t['使ったか'], p['使ったか']);
    if (t['使ったか'] === '使った') assert.equal(t['理由'], p['理由']);
    else assert.equal(t['理由'], null);
  }
});

test('テストケースの表にないケース(実行環境で作れない状況に入れたケース)は、作ったケースの番号に入れない', () => {
  const d = copy((tb) => ({ ...tb, テストケース: tb['テストケース'].filter((c) => c['番号'] !== 5) }));
  assert.equal(spawnSync(process.execPath, [script, d]).status, 0);
  const v5 = read(d, 'テスト観点の一覧の元.json')['テスト観点の一覧'].find((v) => v['観点の番号'] === 'V-5');
  assert.deepEqual(v5['作ったケースの番号'], []);
  assert.equal(v5['この観点を当てない理由'], 'なし');
});

test('結果のファイルがないときは終了コード 1 と中止の 2 行。引数がないときは終了コード 2', () => {
  const r = spawnSync(process.execPath, [script, path.join(tmp, 'ない')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*を読めない。\nユーザーが次にすること: /);
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
