#!/usr/bin/env node
// 目的: show-scenarios.mjs が、assets/手順の進め方/シナリオの表示.md の型のとおりに、シナリオごとの塊(9 つの値)、実施する範囲ごとの件数の塊、書いた表の知らせの 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-scenarios.mjs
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
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-scenarios-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('シナリオの塊、件数の塊、知らせの 2 行を出す', () => {
  fs.writeFileSync(path.join(tmp, '読んだテスト計画書.json'), JSON.stringify({ テスト計画書のパス: 'skills/x/tests/テスト計画書.md' }));
  fs.writeFileSync(path.join(tmp, 'シナリオの流すか.json'), JSON.stringify({ 案の実施する範囲: '全件' }));
  fs.writeFileSync(path.join(tmp, 'シナリオの表の値.json'), JSON.stringify({
    シナリオ: [{ シナリオの番号: 'S1', 流す順: 1, 実施する範囲: '正常系だけ', 含むケース: ['3', '6'], '通す phase': '1、2', 終わり方: '最終出力まで', 前提の状況: 'なし', 依頼の文: 'x を要約して。', 回答: 'なし', 実行の回数: '1' }],
    実施する範囲ごとの件数: [{ 範囲: '正常系だけ', シナリオ数: 1, 実行の回数の和: 1 }, { 範囲: '実施するケースの番号 6 で実施する', シナリオ数: 1, 実行の回数の和: 1 }],
  }));
  const r = spawnSync(process.execPath, [path.join(here, '..', 'show-scenarios.mjs'), tmp], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, [
    '**S1**', '- 流す順: 1', '- 実施する範囲: 正常系だけ', '- 含むケース: 3、6', '- 通す phase: 1、2', '- 終わり方: 最終出力まで',
    '- 前提の状況: なし', '- 依頼の文: x を要約して。', '- 回答: なし', '- 実行の回数: 1', '',
    '**正常系だけ**', '- シナリオ数: 1', '- 実行の回数の和: 1', '',
    '**実施するケースの番号 6 で実施する**', '- シナリオ数: 1', '- 実行の回数の和: 1', '',
    'このスキルは、実施する範囲を「全件」として「流すか」を決めた表を、skills/x/tests/テスト計画書.md の章「シナリオテストの表」に書きました。',
    '実施するケースの番号が依頼にあるときは、その番号で流すシナリオを決めました。', '',
  ].join('\n'));
});

test('引数がないときは 2', () => assert.equal(spawnSync(process.execPath, [path.join(here, '..', 'show-scenarios.mjs')]).status, 2));
