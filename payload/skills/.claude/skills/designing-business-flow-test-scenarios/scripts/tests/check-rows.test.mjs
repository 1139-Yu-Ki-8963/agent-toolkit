#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/check-rows.sql が、行の欠け、原文の書き換え、分類と欄の抜けを終了コード 1 にして、実行のたびに記録を追記することを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/まとめ.sql/extract-rows.sql、../決まり/まとめ.sql/check-rows.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { rowsArgs } from './行の表の呼び方.mjs';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-rows-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (name, text) => { fs.writeFileSync(path.join(tmp, name), typeof text === 'string' ? text : JSON.stringify(text)); };
const read = (name) => JSON.parse(fs.readFileSync(path.join(tmp, name), 'utf8'));
const log = path.join(tmp, '記録.jsonl');
const node = (script, ...args) => spawnSync(process.execPath, [path.join(scripts, script), ...args], { encoding: 'utf8', cwd: tmp, env: { ...process.env, SKILL_ROW_CHECK_LOG: log } });

put('返品.md', [
  '# 返品の業務フロー', '', '## 1 返品の流れ', '', '説明の段落。', '- 締め日を過ぎた受注は、返金にする。[返金の条件](条件.md)',
  '1. 受注を取り消す。', '', '| 区分 | 結果 |', '|---|---|', '| 締め日の前 | 取消 |', '', '返品の内容を経理へ引き継ぐ。', '```', '- コードの中の行', '```',
].join('\n'));
put('条件.md', '# 返金の条件\n\n返金は翌月に請求する。\n');
put('束の一覧.json', [{ 部分の番号: 2, 見出し: [{ ファイル: '返品.md', 見出し: '1 返品の流れ', 行の範囲: '3-16', 行の数: 14 }] }]);

const classify = (r) => ({ ...r, 分類: ['どれでもない'], どれでもない: { 理由: '見本' } });

test('行の表は、欠け、原文の書き換え、分類と欄の抜けで終了コード 1 になり、実行のたびに記録が増える', () => {
  const made = node(...rowsArgs('決まり/まとめ.sql/extract-rows.sql', tmp, '2'));
  assert.equal(made.status, 0, made.stderr);
  const draft = read('束-2-行の下書き.json')['行'];
  const run = (rows) => { put('束-2-行の表.json', { 行: rows }); return node(...rowsArgs('決まり/まとめ.sql/check-rows.sql', tmp, '2')); };
  const good = draft.map(classify);
  good[0] = { ...draft[0], 分類: ['条件'], 条件: { 名前: '締め日', 結果の名前: '返金', 値: ['前', '後'], 関係: '書いていない' } };
  const added = { ファイル: '条件.md', 行番号: 3, 原文: '返金は翌月に請求する。', 分類: ['結果'], 結果: { 名前: '請求' }, 足した: true };
  const ok = run(good);
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(run(good.slice(1)).stderr.includes('消えている'));
  assert.ok(run([{ ...good[0], 原文: '- 書き換え' }, ...good.slice(1)]).stderr.includes('原文が下書きと違う'));
  assert.ok(run([{ ...good[0], 分類: [] }, ...good.slice(1)]).stderr.includes('分類がない'));
  assert.ok(run([{ ...good[0], 条件: { 名前: '締め日' } }, ...good.slice(1)]).stderr.includes('結果の名前'));
  assert.ok(run([...good, { ...added, ファイル: 'ほか.md' }]).stderr.includes('下書きにない行がある'));
  assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 6);
});
