#!/usr/bin/env node
// 目的: write-report.js のテスト。書く先に崩れのレポートがないときは書いて終了コード 0、中身が同じときは書かずに 0、中身が違うときは書かずに終了コード 4 と上書きするファイルの行、--answer overwrite で上書きして 0、レポートを作れないときと引数の誤りで標準エラーの「理由: 」「ユーザーが次にすること: 」の 2 行と終了コード 2 になることと、report-line.txt と compare.json を書くことを、架空の見本で確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/write-report.js、scripts/tests/.fixtures/render-report-sample/ の架空の見本、../共通/scripts/shared/HTMLを作る.mjs と assets/崩れのレポート.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const test = require('node:test');

const SCRIPT = path.join(__dirname, '..', 'write-report.js');
const SAMPLE = path.join(__dirname, '.fixtures', 'render-report-sample');

// 一時フォルダ(崩れのレポートの一時フォルダの代わり)と作業フォルダを作り、見本の report.json と photos.json と写真を写す。
function setup() {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-report-test-'));
  const tmp = path.join(root, 'tmp');
  const work = path.join(root, 'work');
  fs.mkdirSync(tmp); fs.mkdirSync(work);
  for (const f of ['report.json', 's.png', 'sf.png', 'w.png', 'wf.png']) fs.copyFileSync(path.join(SAMPLE, f), path.join(tmp, f));
  // 写真の一覧のパスを、一時フォルダの写真の絶対パスにするため(take-photos.js が書く photos.json と同じく、作業フォルダによらずに読める形)。
  const photos = fs.readFileSync(path.join(SAMPLE, 'photos.json'), 'utf8').replace(/"(s|sf|w|wf)\.png"/g, (m, n) => JSON.stringify(path.join(tmp, n + '.png')));
  fs.writeFileSync(path.join(tmp, 'photos.json'), photos);
  // 直す場所の行の文字を、画面のファイルから読むため。
  fs.writeFileSync(path.join(work, '一覧.html'), '<p>見本</p>\n'.repeat(40));
  fs.writeFileSync(path.join(tmp, 'confirmed-input.json'), JSON.stringify({ 'レポートの置き場': 'e2e/reports', '部品の名前': '会員の一覧', '作る範囲': 'すべての流れ' }));
  return { root, tmp, work, dest: path.join(work, 'e2e', 'reports', '会員の一覧.崩れのレポート.html'), list: path.join(work, 'e2e', 'reports', '会員の一覧.崩れの指摘の一覧.json') };
}
const run = (s, ...extra) => spawnSync(process.execPath, [SCRIPT, '--tmp', s.tmp, ...extra], { cwd: s.work, encoding: 'utf8' });

test('書く先にないときは、レポートの置き場を作って書き、同じ中身のときは書かず、違う中身のときは書かずに 4 と上書きするファイルを出す', () => {
  const s = setup();
  try {
    const first = run(s);
    assert.equal(first.status, 0, first.stderr);
    assert.equal(first.stdout, '書いた: e2e/reports/会員の一覧.崩れのレポート.html\n書いた: e2e/reports/会員の一覧.崩れの指摘の一覧.json\n');
    assert.ok(fs.readFileSync(s.dest).equals(fs.readFileSync(path.join(s.tmp, 'report.html'))), '一時フォルダに作った崩れのレポートを書く');
    assert.match(fs.readFileSync(path.join(s.tmp, 'report-line.txt'), 'utf8'), /^書いた: .*直すところ \d+ 件、決めてほしいこと \d+ 件、問題がなかった値 \d+ 件.\n$/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(s.tmp, 'compare.json'), 'utf8'))['崩れのレポート'][0].result, 'なし');

    const list = JSON.parse(fs.readFileSync(s.list, 'utf8'));
    assert.equal(list.version, '2.1.0');
    const report = JSON.parse(fs.readFileSync(path.join(SAMPLE, 'report.json'), 'utf8'));
    assert.deepEqual(list.runs[0].results.map((r) => [r.properties.number, r.ruleId, r.properties.decision_needed]), [...report.fixes.map((x) => [x.no, x.kind, false]), ...report.decisions.map((x) => [report.fixes.length + x.no, x.kind, true])]);
    assert.equal(list.runs[0].results[0].locations[0].physicalLocation.region.snippet.text, '<p>見本</p>');

    const same = run(s);
    assert.equal(same.status, 0, same.stderr);
    assert.equal(same.stdout, '変更なし: e2e/reports/会員の一覧.崩れのレポート.html\n変更なし: e2e/reports/会員の一覧.崩れの指摘の一覧.json\n');
    assert.equal(JSON.parse(fs.readFileSync(path.join(s.tmp, 'compare.json'), 'utf8'))['崩れのレポート'][0].result, '同じ');

    fs.writeFileSync(s.dest, '前の実行の崩れのレポート\n');
    const diff = run(s);
    assert.equal(diff.status, 4, diff.stderr);
    assert.equal(diff.stdout, '上書きするファイル: e2e/reports/会員の一覧.崩れのレポート.html\n');
    assert.equal(fs.readFileSync(s.dest, 'utf8'), '前の実行の崩れのレポート\n', '違うときは書かない');

    const over = run(s, '--answer', 'overwrite');
    assert.equal(over.status, 0, over.stderr);
    assert.equal(over.stdout, '上書きした: e2e/reports/会員の一覧.崩れのレポート.html\n上書きした: e2e/reports/会員の一覧.崩れの指摘の一覧.json\n');
    assert.ok(fs.readFileSync(s.dest).equals(fs.readFileSync(path.join(s.tmp, 'report.html'))), '--answer overwrite で上書きする');
  } finally {
    fs.rmSync(s.root, { recursive: true, force: true });
  }
});

test('崩れのレポートを作れないときと、引数の誤りは、標準エラーの「理由: 」「ユーザーが次にすること: 」の 2 行と終了コード 2 になる', () => {
  const s = setup();
  try {
    fs.rmSync(path.join(s.tmp, 'report.json'));
    const r = run(s);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^理由: 崩れの指摘の一覧を作れない\(.*\)。\nユーザーが次にすること: 標準エラーの理由を確かめてから、もう一度実行する。\n$/);
    assert.ok(!fs.existsSync(s.dest), '作れないときは書かない');
    const bad = run(s, '--answer', 'keep');
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /^理由: .*\nユーザーが次にすること: /);
    const none = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
    assert.equal(none.status, 2);
    assert.match(none.stderr, /^理由: 引数 --tmp/);
  } finally {
    fs.rmSync(s.root, { recursive: true, force: true });
  }
});
