#!/usr/bin/env node
// 目的: read-definition.mjs を、記入例の定義の正しい入力と、壊れた入力で実際に動かして確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../read-definition.mjs、../../assets/入力の定義の記入例.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../read-definition.mjs', import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-definition-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (rel, text) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof text === 'string' ? text : JSON.stringify(text)); };
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: tmp });

put('資料/業務/受注の業務フロー.md', '# 1 受注の業務フロー\n\n## 流れ\n\n- 受注担当者が登録の画面で登録すると、上長の承認に回る。[承認の定義](../設計/承認/通常.md)\n- 上長が承認の画面で承認すると、受注の状態は「承認済み」になる。\n');
put('資料/業務/連携の一覧.md', '# 連携の一覧\n\n- 承認のメールを送る。\n');
put('資料/業務/受注の条件.md', '# 受注の条件\n\n| 条件 | 取る値 | その値で変わる業務の結果 | 根拠 |\n|---|---|---|---|\n| 支払の方法 | 前払い | 入金を確かめてから出荷する | 受注の決まり |\n');
put('資料/設計/承認/通常.md', '# 通常の承認\n\n## 経路\n\n- 上長が承認する。\n');
put('資料/設計/画面/受注.md', '# 受注の画面\n\n## 登録するデータ\n\n- 受注の内容\n');
put('定義.json', fs.readFileSync(new URL('../../assets/入力の定義の記入例.json', import.meta.url), 'utf8'));
put('壊れた定義.json', '{ 欄');
put('一時/値の選び.json', [{ 値: '{申請の種類}', 選び: [{ 中身: '通常', 使う: 'はい', 理由: '業務のページの行が承認を書いている', 根拠: [{ ファイル: '資料/業務/受注の業務フロー.md', 行: 5 }] }] }]);
put('一時/束の一覧.json', []);

test('正しい定義は、置き場.json を書いて終了コード 0 になる', () => {
  const r = run(path.join(tmp, '一時'), tmp, '定義.json', '受注', '結合');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(fs.existsSync(path.join(tmp, '一時', '置き場.json')));
});

test('JSON でない定義は、止まって置き場.json を書かない', () => {
  const dir = path.join(tmp, '別の一時');
  fs.mkdirSync(dir);
  const r = run(dir, tmp, '壊れた定義.json', '受注', '結合');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /理由: /);
  assert.ok(!fs.existsSync(path.join(dir, '置き場.json')));
});

test('引数が足りないと、終了コード 2 になる', () => {
  const r = run(path.join(tmp, '一時'));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /引数が/);
});
