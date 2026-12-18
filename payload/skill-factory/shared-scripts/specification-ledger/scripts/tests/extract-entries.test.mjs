#!/usr/bin/env node
// 目的: extract-entries.mjs が、表の 1 行、箇条書きの 1 項目、1 段落、コードの囲みを 1 件に切り、番号をキーにし、番号の無い記載に中身から決まるキーを付け、同じ文書から 2 回作ると同じ結果になり、文字のファイル以外を読めなかった資料に入れるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentFingerprint, extractEntries, splitEntries } from '../extract-entries.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'extract-entries.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'extract-entries-'));
try {
  const doc = ['# 要件', '', '## 貸出', '', '| 番号 | 内容 |', '|---|---|', '| R-01 | 貸出期間は 14 日 |', '| R-02 | 延長は 1 回まで |', '', '- 会員だけが借りられる', '  追記の行', '', '番号の無い段落の 1 行目', '2 行目', '', '```', 'code', '```'].join('\n');
  const parts = splitEntries(doc);
  assert.equal(parts.length, 5, '表 2 行、箇条書き 1、段落 1、コード 1 のうち、見出しと区切り行を除く件数');
  assert.equal(parts[0].中身, 'R-01 | 貸出期間は 14 日');
  assert.equal(parts[2].中身, '会員だけが借りられる 追記の行');
  assert.equal(parts[3].中身, '番号の無い段落の 1 行目 2 行目');
  assert.equal(parts[0].見出しの道筋, '要件 > 貸出');
  assert.equal(contentFingerprint('a  b'), contentFingerprint(' a b '), '空白をそろえて同じ指紋');
  fs.mkdirSync(path.join(tmp, 'docs'));
  fs.writeFileSync(path.join(tmp, 'docs', 'a.md'), doc);
  fs.writeFileSync(path.join(tmp, 'docs', 'b.xlsx'), 'x');
  const config = { 基準のフォルダ: tmp, 工程: [{ 名前: '要件', 文書: ['docs'], 番号の書き方: '^(R-\\d+)', 上流の番号の書き方: 'なし' }, { 名前: '基本設計', 文書: ['docs/a.md'], 番号の書き方: 'なし', 上流の番号の書き方: 'なし' }] };
  const r1 = extractEntries(config);
  const r2 = extractEntries(config);
  assert.deepEqual(r1, r2, '2 回作って同じ');
  assert.deepEqual(r1.記載.filter((e) => e.工程 === '要件' && e.文書の番号).map((e) => e.キー), ['R-01', 'R-02']);
  assert.ok(r1.記載.find((e) => e.工程 === '基本設計').キー.startsWith('K-'));
  assert.equal(r1.読めなかった資料.length, 1, '.xlsx は読めなかった資料');
  assert.deepEqual(r1.記載.slice(0, 2).map((e) => e.番号), ['E001', 'E002'], '通し番号は E001 から');
  assert.ok(r1.記載.every((e) => /^[0-9a-f]{16}$/.test(e.識別)), '識別は 16 桁');
  // 仕様でない章の見出し: 見出しの道筋のどれかが一致する記載(下の見出しの記載を含む)にだけ、印が付く。「決まらない」と欄なしは、1 件も除かない
  assert.ok(r1.記載.every((e) => e.仕様でない === false), '見出しの指定がないときは、どの記載にも印がない');
  const withHead = extractEntries({ ...config, 工程: [{ ...config.工程[0], 仕様でない章の見出し: ['貸出'] }, config.工程[1]] });
  assert.ok(withHead.記載.filter((e) => e.工程 === '要件').every((e) => e.仕様でない === true), '見出し「貸出」の下の記載に印');
  assert.ok(withHead.記載.filter((e) => e.工程 === '基本設計').every((e) => e.仕様でない === false), '別の工程には印が付かない');
  const unsure = extractEntries({ ...config, 工程: [{ ...config.工程[0], 仕様でない章の見出し: '決まらない' }, config.工程[1]] });
  assert.ok(unsure.記載.every((e) => e.仕様でない === false), '決まらないときは除かない');
  assert.deepEqual(withHead.記載.map((e) => e.キー), r1.記載.map((e) => e.キー), '印はキーと指紋を変えない');
  const out = path.join(tmp, 'out.json');
  const cfg = path.join(tmp, 'cfg.json');
  fs.writeFileSync(cfg, JSON.stringify(config));
  assert.equal(spawnSync(process.execPath, [script, cfg, out]).status, 0);
  assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).記載.length, r1.記載.length);
  assert.equal(spawnSync(process.execPath, [script]).status, 2, '引数の誤りは 2');
  config.工程[0].文書 = ['docs/none.md'];
  fs.writeFileSync(cfg, JSON.stringify(config));
  assert.equal(spawnSync(process.execPath, [script, cfg, out]).status, 1, '文書がないときは 1');
  console.log('extract-entries.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
