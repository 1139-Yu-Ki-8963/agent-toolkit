#!/usr/bin/env node
// 目的: check-scenarios.js の takeBusiness が、業務の名前が渡されたときはその名前を使うことと、make-rows.mjs が番号と分類から行の表を作り、下書きに無い行を足せないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-scenarios.js、../決まり/まとめ.sql/extract-rows.sql、../make-rows.mjs、../決まり/まとめ.sql/check-rows.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { rowsArgs } from './行の表の呼び方.mjs';

const require = createRequire(import.meta.url);
const { takeBusiness } = require('./シナリオの決まりの呼び方.js');
const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-rows-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (rel, text) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof text === 'string' ? text : JSON.stringify(text)); return f; };
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const node = (script, args, cwd = tmp) => spawnSync(process.execPath, [path.join(scripts, script), ...args], { encoding: 'utf8', cwd, env: { ...process.env, SKILL_ROW_CHECK_LOG: path.join(tmp, '記録.jsonl') } });

test('業務の名前が渡されたときは、出典が別の名前のページでもその名前になり、数字で始まるフォルダはドメインにしない', () => {
  const a = put('名/01-手順/販売/受注の業務フロー.md', '# 受注の業務フロー\n\n## 流れ\n本文\n');
  const b = put('名/02-決まり/共通.md', '# 共通\n');
  const r = takeBusiness(tmp, { ファイル: a, 見出し: '流れ', 行の範囲: '3-4' }, [a, b], ['返品']);
  assert.equal(r['業務'], '返品');
  assert.equal(r['ドメイン'], '販売');
  assert.equal(takeBusiness(tmp, { ファイル: b, 見出し: '共通', 行の範囲: '1' }, [a, b])['ドメイン'], '');
});

test('make-rows.mjs は、番号と分類から行の表を作り(原文は写す)、決まり/まとめ.sql/check-rows.sql に通る。分類のない行と、足す行は外れる', () => {
  put('行/返品.md', '## 流れ\n\n- 締め日を過ぎた返品は、返金にする。[返金](条件.md)\n- 受注を取り消す。\n');
  put('行/束の一覧.json', [{ 部分の番号: 2, 見出し: [{ ファイル: '返品.md', 見出し: '流れ', 行の範囲: '1-4', 行の数: 4 }] }]);
  const dir = path.join(tmp, '行');
  const run = (s) => { const [script, ...a] = rowsArgs(s, dir, '2'); return node(script, a, dir); };
  assert.equal(run('決まり/まとめ.sql/extract-rows.sql').status, 0);
  const row = (n) => ({ 番号: n, 分類: ['どれでもない'], どれでもない: { 理由: '見本' } });
  put('行/束-2-行の分類.json', { 行: [row(1), row(2)] });
  const rowsOf = () => node('../../共通/scripts/shared/書き出す.mjs', ['決まり/まとめ.sql/make-rows.sql', `フォルダ:=${dir}`, '番号:=2'], dir);
  const ok = rowsOf();
  assert.equal(ok.status, 0, ok.stderr);
  const rows = read(path.join(dir, '束-2-行の表.json'))['行'];
  assert.equal(rows.length, 2);
  assert.equal(rows[1]['原文'], '- 受注を取り消す。');
  const checked = run('決まり/まとめ.sql/check-rows.sql');
  assert.equal(checked.status, 0, checked.stderr);
  fs.rmSync(path.join(dir, '束-2-行の表.json'));
  put('行/束-2-行の分類.json', { 行: [row(1)], 足す行: [{ ファイル: '条件.md', 行番号: 1, 分類: ['結果'] }] });
  const bad = rowsOf();
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /番号 2\(返品\.md:4\): 分類がない/);
  assert.match(bad.stderr, /足す行/);
  assert.ok(!fs.existsSync(path.join(dir, '束-2-行の表.json')));
});
