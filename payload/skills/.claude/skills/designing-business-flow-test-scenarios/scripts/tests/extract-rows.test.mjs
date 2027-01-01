#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/extract-rows.sql が、箇条書き、表のデータ行、後に続く業務へ渡すものを書いた文を漏れなく拾い、拾う行が 1 件もない束を終了コード 1 にすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/まとめ.sql/extract-rows.sql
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
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'extract-rows-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (name, text) => { fs.writeFileSync(path.join(tmp, name), typeof text === 'string' ? text : JSON.stringify(text)); };
const read = (name) => JSON.parse(fs.readFileSync(path.join(tmp, name), 'utf8'));
const node = (script, ...args) => spawnSync(process.execPath, [path.join(scripts, script), ...args], { encoding: 'utf8', cwd: tmp });

put('返品.md', [
  '# 返品の業務フロー', '', '## 1 返品の流れ', '', '説明の段落。', '- 締め日を過ぎた受注は、返金にする。[返金の条件](条件.md)',
  '1. 受注を取り消す。', '', '| 区分 | 結果 |', '|---|---|', '| 締め日の前 | 取消 |', '', '返品の内容を経理へ引き継ぐ。', '```', '- コードの中の行', '```',
].join('\n'));
put('条件.md', '# 返金の条件\n\n返金は翌月に請求する。\n');
put('束の一覧.json', [{ 部分の番号: 2, 見出し: [{ ファイル: '返品.md', 見出し: '1 返品の流れ', 行の範囲: '3-16', 行の数: 14 }] }]);

test('箇条書き、表のデータ行、渡す文だけを拾い、段落、表の見出し、区切り、コードの中は拾わない', () => {
  const r = node(path.join('../../共通/scripts/shared', '書き出す.mjs'), ...rowsArgs('決まり/まとめ.sql/extract-rows.sql', tmp, '2').slice(1));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(read('束-2-行の下書き.json')['行'].map((x) => x['行番号']), [6, 7, 11, 13]);
});

test('拾う行が 1 件もない束は、終了コード 1 で理由を出し、下書きを書かない', () => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rows-zero-'));
  const doc = path.join(d, '地の文.md');
  fs.writeFileSync(doc, '## 1 流れ\n\n受注担当者が受注を登録する。\n');
  fs.writeFileSync(path.join(d, '束の一覧.json'), JSON.stringify([{ 部分の番号: 2, 見出し: [{ ファイル: doc, 見出し: '1 流れ', 行の範囲: '1-3' }] }]));
  const r = spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), ...rowsArgs('決まり/まとめ.sql/extract-rows.sql', d, '2').slice(1)], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /拾える行が 1 件もない/);
  assert.ok(!fs.existsSync(path.join(d, '束-2-行の下書き.json')));
  fs.rmSync(d, { recursive: true, force: true });
});

test('図だけで流れを書いた束は、行が 0 件でも終了コード 0 で下書きを書く', () => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rows-fig-'));
  const doc = path.join(d, '図.md');
  fs.writeFileSync(doc, '## 1 流れ\n\n```mermaid\nflowchart LR\n  A --> B\n```\n');
  fs.writeFileSync(path.join(d, '束の一覧.json'), JSON.stringify([{ 部分の番号: 2, 見出し: [{ ファイル: doc, 見出し: '1 流れ', 行の範囲: '1-6' }] }]));
  const r = spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), ...rowsArgs('決まり/まとめ.sql/extract-rows.sql', d, '2').slice(1)], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(d, '束-2-行の下書き.json')));
  fs.rmSync(d, { recursive: true, force: true });
});

test('「受け渡す」を持つ行は、後に続く業務へ渡す文として拾う', () => {
  const d = path.join(tmp, 'handover');
  fs.mkdirSync(d);
  // 箇条書きの行は語がなくても拾うので、地の文の行で語を確かめる
  fs.writeFileSync(path.join(d, '受注.md'), '## 1 受注の流れ\n\n- 受注の内容を、倉庫へ受け渡す。\n\n出荷の内容を、返品の担当へ受け渡す。\n');
  fs.writeFileSync(path.join(d, '束の一覧.json'), JSON.stringify([{ 部分の番号: 2, 見出し: [{ ファイル: '受注.md', 見出し: '1 受注の流れ', 行の範囲: '1-5' }] }]));
  const r = spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), ...rowsArgs('決まり/まとめ.sql/extract-rows.sql', d, '2').slice(1)], { encoding: 'utf8', cwd: d });
  assert.equal(r.status, 0, r.stderr);
  const draft = JSON.parse(fs.readFileSync(path.join(d, '束-2-行の下書き.json'), 'utf8'));
  assert.deepEqual(draft['行'].map((x) => x['原文']), ['- 受注の内容を、倉庫へ受け渡す。', '出荷の内容を、返品の担当へ受け渡す。']);
});
