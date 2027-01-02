#!/usr/bin/env node
// 目的: show-result.mjs が、突き合わせの指摘から直したときと、判定の記録から直したときの修正の結果を決めた並び(判定の記録のときは、5 つの種類の塊がどれも 12 行を持つ)で出し、回帰で流すテストケースの番号を 4 つの集まりと名指しの番号の和集合にし、直しが 0 件なら「なし」と回帰を流さない行を出すかを確かめる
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
import { regression } from '../show-result.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-result.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-result-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const dir = (files) => { const d = fs.mkdtempSync(path.join(tmp, 'w-')); for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(d, k), JSON.stringify(v)); return d; };
const run = (d) => spawnSync(process.execPath, [script, d, 'skills/memo'], { encoding: 'utf8' });

test('突き合わせの指摘から直したときの並び', () => {
  const d = dir({
    '出どころの内容.json': { 出どころの種類: 'ユーザーの依頼の一覧' },
    '探した指摘の一覧.json': { 指摘: [{ 番号: 1, 表: 'ユーザーの依頼の一覧', 値: { ファイルのパス: 'SKILL.md', 直す理由: '題名' } }, { 番号: 2, 表: 'ユーザーの依頼の一覧', 値: { ファイルのパス: 'SKILL.md', 直す理由: 'もうない' } }] },
    '仕分けの結果.json': { 指摘: [{ 番号: '1', 種類: 'ユーザーの依頼' }, { 番号: '2', 種類: '古い指摘' }] },
    '承認した直しの記録.json': { 直し: [{ 指摘の番号: '1', ファイル: 'SKILL.md', 前の文: '# メモ', 後の文: '# メモの要約' }] },
  });
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^\*\*修正の結果\*\*\n- 止まっていること: なし\n- 段階: スキル開発の流れの 6 番目\(静的検証\)\n- 仕分けの結果: 1\(ユーザーの依頼\)、2\(古い指摘\)\n- 直したもの: skills\/memo\/SKILL.md\(# メモ\)\n- 戻したもの: なし\n/);
  assert.match(r.stdout, /^- 古い指摘: 2\(SKILL.md: もうない\)$/m);
  assert.match(r.stdout, /^\*\*承認のあとに AI が行う作業\*\*\n- 依頼: AI は、checking-skill-with-template を、/m);
});

const record = (fixes, named, kinds) => dir({
  '出どころの内容.json': {
    出どころの種類: '判定の記録', 出どころの文書: 'skills/memo/tests/t2/判定の記録.md',
    判定の記録: { テスト計画書のパス: 'skills/memo/tests/テスト計画書.md', 判定の記録があるフォルダ: '/w/skills/memo/tests/t2', 合計: { 合格: '5', 不合格: '2', 判定できない: '1', 未実施: '0' } },
    テストの材料: { 最初に流すケース: '1', テストケースの一覧: [{ 番号: '1', phase: '2', 対象の番号: 'IN-1' }, { 番号: '4', phase: '5', 対象の番号: 'UC-3-2-1' }, { 番号: '6', phase: '3', 対象の番号: 'P3-1' }, { 番号: '8', phase: '9', 対象の番号: 'P9-1' }] },
  },
  '仕分けの結果.json': { 指摘: kinds, 種類ごとの起きたこと: { スキルの誤り: '止まらない', テストの期待の誤り: '読み方が割れた' } },
  '承認した直しの記録.json': { 直し: fixes },
  '回帰の名指し.json': { 名指しするケースの番号: named },
});

test('判定の記録から直したときの並びと、回帰の番号', () => {
  const fix = { 指摘の番号: '6', ファイル: 'SKILL.md', 前の文: 'a', 後の文: 'b', '直した step の番号': '3-2' };
  const d = record([fix], ['8'], [{ 番号: '6', 種類: 'スキルの誤り', 添える値: 'x' }, { 番号: '7', 種類: 'テストの期待の誤り', 添える値: '期待が割れる' }]);
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^- 止まっていること: fixing-test-plan でのテスト計画書の直しの承認待ち$/m);
  assert.match(r.stdout, /^- 合計: 合格 5、不合格 2、判定できない 1、未実施 0$/m);
  assert.match(r.stdout, /^\*\*スキルの誤り\*\*\n- 件数: 1 件\(ケース 6\)\n- 起きたこと: 止まらない\n- 原因の文: なし\n- 直す案: 前の文「a」を後の文「b」にする\n- 直したもの: skills\/memo\/SKILL.md\(ケース 6、step 3-2\)\n  前の文:\n  ```\n  a\n  ```\n  後の文:\n  ```\n  b\n  ```\n- 戻したもの: なし$/m);
  assert.match(r.stdout, /^\*\*テストの期待の誤り\*\*\n- 件数: 1 件\(ケース 7\)\n(- .*\n){6}- テスト計画書の直し先: ケース 7: 期待が割れる$/m);
  assert.equal(r.stdout.match(/^- 回帰で流すテストケースの番号: /gm).length, 5, '5 つの種類の塊が、どれも 12 行を持つ');
  assert.match(r.stdout, /^- 回帰で流すテストケースの番号: 1、4、6、8$/m);
  assert.match(r.stdout, /^- 依頼: AI は、fixing-test-plan に「skills\/memo\/tests\/t2\/判定の記録.md の、ケース 7 を、skills\/memo\/tests\/テスト計画書.md で直して」と依頼する$/m);
  assert.match(r.stdout, /^- 依頼: AI は、testing-skill-with-template に「skills\/memo\/tests\/テスト計画書.md を \/w\/skills\/memo\/tests にテストして」/m);
});

test('直しが 0 件のときは、回帰の番号を「なし」にし、回帰を流さない行を出す', () => {
  const r = run(record([], [], [{ 番号: '7', 種類: '実行者の揺れ', 添える値: 'なし' }]));
  assert.match(r.stdout, /^- 回帰で流すテストケースの番号: なし$/m);
  assert.match(r.stdout, /^直したケースがないので、回帰は流しません。$/m);
  assert.match(r.stdout, /^- もう一度実行して確かめるケース: 7$/m);
  assert.equal(regression({ テストの材料: {} }, [], ['3']), 'なし');
});
