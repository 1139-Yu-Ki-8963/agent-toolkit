#!/usr/bin/env node
// 目的: read-request.mjs が、依頼の文面と回答の文から、業務の資料のパス、工程の選択、出力先のフォルダ、テストケースまでの依頼を読み取り、出力先の既定の値とパスを決めることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../read-request.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-request.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-request-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...args) => { const r = spawnSync(process.execPath, [script, tmp, ...args], { encoding: 'utf8' }); return { status: r.status, json: r.status === 0 ? JSON.parse(r.stdout) : null, stderr: r.stderr }; };

test('パス、工程、出力先、テストケースまでの依頼を読み取り、JSON と HTML のパスを決める', () => {
  const r = run('docs/業務フロー/ から総合のシナリオを作って。出力先は docs/テスト/。');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.json['業務の資料のパス'], ['docs/業務フロー/']);
  assert.equal(r.json['工程の選択'], '総合');
  assert.equal(r.json['確定した出力先のフォルダ'], 'docs/テスト');
  assert.equal(r.json['シナリオの JSON のパス'], 'docs/テスト/シナリオ-総合.json');
  assert.equal(r.json['シナリオの HTML のパス'], 'docs/テスト/シナリオ-総合.html');
  assert.equal(r.json['テストケースまでの依頼'], '頼まれていない');
});

test('拡張子の直後に続く文字をパスに入れず、語「テストケースまで」を頼まれたと読む。出力先の既定の値は 1 件目のファイルがあるフォルダ', () => {
  const r = run('a/b.mdから結合のシナリオからテストケースまで作って。');
  assert.deepEqual(r.json['業務の資料のパス'], ['a/b.md']);
  assert.equal(r.json['工程の選択'], '結合');
  assert.equal(r.json['確定した出力先のフォルダ'], 'a');
  assert.equal(r.json['テストケースまでの依頼'], '頼まれた');
});

test('工程の語が 0 個か 2 個のとき、パスがないとき、足りない項目に挙げる。回答の文で補える', () => {
  assert.deepEqual(run('シナリオを作って').json['足りない項目'], ['業務の資料のパス', '工程の選択']);
  assert.deepEqual(run('docs/x.md から結合と総合のシナリオを作って').json['足りない項目'], ['工程の選択']);
  const r = run('シナリオを作って', '--answer', 'docs/x.md、docs/y.md です。結合');
  assert.deepEqual(r.json['業務の資料のパス'], ['docs/x.md', 'docs/y.md']);
  assert.equal(r.json['工程の選択'], '結合');
  assert.deepEqual(r.json['足りない項目'], []);
});

test('引数が足りないとき、終了コード 2 と理由を返す', () => {
  const r = spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.ok(r.stderr.startsWith('理由:'));
});
