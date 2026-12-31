#!/usr/bin/env node
// 目的: select-screen.js が、崩れの指摘の一覧から、選ぶ画面の項目(番号、呼び名、候補、勧め、小さな絵、直さないと決めた理由)を作り、調べ直しの HTML を 1 ファイルで書き出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../recheck.js、../../assets/report.css、../../assets/report.html
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fixRequestOf, pageOf, screenOf } = require('../recheck.js');
const { breakListVersion, splitCandidates } = require('../../../共通/scripts/parse-reply.js');

const one = (number, more) => ({ message: { text: '名前が切れる' }, partialFingerprints: { 'uiBreakage/v1': 'print-' + number }, locations: [], properties: Object.assign({ number, 呼び名: '直すところ ' + number, 重さ: '高い', 要素: '名前の欄', 実際の表示: '末尾が切れる', after_look: '全部読める', 直し方: '折り返す', decision_needed: false, 候補: '', 勧め: '' }, more) });

test('候補の文は、かぎ括弧と丸括弧の中の読点を残して、読点で分ける', () => {
  assert.deepEqual(splitCandidates('省く、「—、なし」と出す(左、右)、隠す'), ['省く', '「—、なし」と出す(左、右)', '隠す']);
});

test('直さないと決めた崩れはチェック欄なしで理由を出し、決めてほしいことは候補と勧めを持つ', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'select-screen-'));
  try {
    fs.mkdirSync(path.join(tmp, 'ui-check-results'));
    fs.writeFileSync(path.join(tmp, 'ui-check-results', '直さないと決めた崩れの一覧.json'), JSON.stringify({ 記録: [{ 部品の名前: '一覧', 指紋: 'print-1', 理由: '仕様のとおり' }] }));
    const listFile = path.join(tmp, '崩れの指摘の一覧.json');
    fs.writeFileSync(listFile, JSON.stringify({ runs: [{ properties: { 部品の名前: '一覧' }, results: [one(1), one(2, { 呼び名: '決めてほしいこと 1', decision_needed: true, 候補: '省く、「—」', 勧め: '省く。目立たせないため。' })] }] }));
    const screen = screenOf(listFile, { listPlace: 'e2e/reports/一覧.崩れの指摘の一覧.json', project: tmp, fixCount: 1, pictures: {} });
    assert.equal(screen.total, 2);
    assert.equal(screen.open, 1);
    assert.match(screen.html, /直さないと決めた\(理由: 仕様のとおり\)/);
    assert.match(screen.html, /候補 1: 省く/);
    assert.ok(screen.js.includes(breakListVersion(fs.readFileSync(listFile)).slice(0, 12)), '貼る文に一覧の版が入る');
    assert.equal(fixRequestOf(listFile, 'e2e/一覧.json', []), '');
    assert.match(fixRequestOf(listFile, 'e2e/2026/一覧.json', [1, 3]), /^e2e\/2026\/一覧\.json の崩れを直して。\n一覧の版: [0-9a-f]{12}\n1、3 を直して。$/);
    const page = pageOf(screen, '一覧 の残った崩れを選ぶ');
    assert.match(page, /^<!doctype html>/);
    assert.match(page, /<h2>一覧 の残った崩れを選ぶ<\/h2>/);
    assert.doesNotMatch(page, /<link |src="http/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
