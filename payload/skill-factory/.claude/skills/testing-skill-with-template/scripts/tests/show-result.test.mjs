#!/usr/bin/env node
// 目的: show-result.mjs が、判定の記録から、不合格があるときは fixing-skill への依頼を持ち、ないときは「- 依頼: なし」とした 2 つの塊を出し、流したシナリオを重複なく並べ、判定の記録がないときに中止の 2 行と 1 を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-result.mjs');
const record = (fail) => [
  '# 判定の記録: summarizing-logs', '', '## 対象', '', '- テスト計画書のパス: skills/summarizing-logs/tests/テスト計画書.md', '- テスト対象のスキルのフォルダ: skills/summarizing-logs', '- 実行日時: 2026-12-09-1030', '',
  '## ケースごとの判定', '', '| ケースの番号 | 判定の仕方 | 実施したか | 実行ごとの合否 | 1 回目 | 2 回目 | 3 回目 | 合否 | 根拠か未実施の理由 |', '|---|---|---|---|---|---|---|---|---|',
  '| 1 | 値を比べる | 実施した | スクリプト: 合格 |  |  |  | 合格 | 終了コード 0 |',
  `| 2 | 値を比べる | 実施した | S10-1: 合格、S2-1: ${fail ? '不合格' : '合格'} |  |  |  | ${fail ? '不合格' : '合格'} | x |`,
  '| 3 | AI が読んで判定する | 実施した | S2-1: 合格 | S2-1: 合格 | S2-1: 合格 |  | 合格 | y |', '',
  '## 合計', '', '| 合格 | 不合格 | 判定できない | 未実施 |', '|---|---|---|---|', `| ${fail ? 2 : 3} | ${fail ? 1 : 0} | 0 | 0 |`, '',
].join('\n');

test('判定の記録から 2 つの塊を出し、判定の記録がないときは中止する', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-result-'));
  try {
    const run = path.join(tmp, '2026-12-09-1030');
    fs.mkdirSync(run);
    fs.writeFileSync(path.join(run, '判定の記録.md'), record(true));
    let r = spawnSync(process.execPath, [script, run], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, [
      '**summarizing-logs のシナリオテストを実行しました**',
      '- 止まっていること: fixing-skill での仕分け待ち',
      '- 段階: スキル開発の流れの 8 番目(テスト実行)',
      `- 判定の記録: ${run}/判定の記録.md`,
      '- 結果: 3 件中、合格 2 件、不合格 1 件、判定できない 0 件',
      '- 流したシナリオ: S2、S10',
      '',
      '**承認のあとに AI が行う作業**',
      `- 依頼: AI は、fixing-skill に「skills/summarizing-logs を、判定の記録 ${run}/判定の記録.md に沿って直して」と依頼する`,
      '',
    ].join('\n'));
    fs.writeFileSync(path.join(run, '判定の記録.md'), record(false));
    r = spawnSync(process.execPath, [script, run], { encoding: 'utf8' });
    assert.match(r.stdout, /^- 止まっていること: なし$/m);
    assert.match(r.stdout, /^- 依頼: なし$/m, '不合格と判定できないが 0 件なら、依頼はなし');
    r = spawnSync(process.execPath, [script, path.join(tmp, 'ない')], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: .*判定の記録\.md を読めない。$/m);
    assert.equal(spawnSync(process.execPath, [script]).status, 2, '引数が足りないときは 2');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
