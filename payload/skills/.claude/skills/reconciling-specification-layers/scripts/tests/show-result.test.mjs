#!/usr/bin/env node
// 目的: show-result.mjs が、検査の結果.json から成果物の表示を、見出しと 13 個の「- 名前: 値」の 14 行(件数の行は 6 つ)で、検査の報告のパスを作業のフォルダからの相対パスで出し、読めないときに 1、引数の誤りで 2 を返すかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp, runNode } from './ledger-fixture.mjs';

test('show-result.mjs は、14 行の表示を出す', () => {
  const tmp = mkTmp('show-result');
  try {
    const dir = path.join(tmp, '仕様のトレーサビリティの検査', '2026-12-18-110000');
    fs.mkdirSync(dir, { recursive: true });
    const f = (種類, 状態) => ({ 指紋: 'x', 種類, 工程: '基本設計', キー: 'B-01', 相手のキー: null, 文書: 'a.md', 行: 1, 引用: 'あ', 前の回と比べた状態: 状態 });
    fs.writeFileSync(path.join(dir, '検査の結果.json'), JSON.stringify({
      合否: '不合格', 件数: { 孤立: 1, 下流に無い: 0, 上流に無い: 0, ずれ: 1, 変わったかもしれない: 2, 変わったかもしれない見出し: 1 },
      指摘: [f('孤立', '新しく出た'), f('ずれ', '変わらない')],
      工程の間のつながりの表: [{ 届いた先: '詳細設計まで' }, { 届いた先: '届いていない' }],
      影響の範囲: [{ もとのキー: 'B-01', 工程: '基本設計', 下流のキー: ['P-01', 'P-02'] }],
      承認済みの下流なし: ['B-03'], 承認済みの上流なし: ['B-04', 'P-09'],
      前の回との違い: { 前の回の検査: null, なくなった指紋: ['y'] },
    }));
    const r = runNode('show-result.mjs', [dir, tmp]);
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.trimEnd().split('\n');
    assert.equal(lines.length, 14);
    assert.equal(lines[0], '**仕様のトレーサビリティの検査の結果**');
    assert.equal(lines[1], '- 合否: 不合格');
    assert.equal(lines[2], '- 孤立: 1 件');
    assert.equal(lines[6], '- 変わったかもしれない: 2 件');
    assert.equal(lines[7], '- 変わったかもしれない見出し: 1 件');
    assert.equal(lines[8], '- 影響の範囲: ずれた記載と、変わったかもしれない記載と見出しの古いキー 1 件から、下流の記載 2 件');
    assert.equal(lines[9], '- 承認済みの下流なし: 1 件');
    assert.equal(lines[10], '- 承認済みの上流なし: 2 件');
    assert.equal(lines[11], '- 要件の到達: 詳細設計まで 1 件、基本設計まで 0 件、届いていない 1 件');
    assert.equal(lines[12], '- 前の回との違い: 新しく出た 1 件、変わらない 1 件、変わった 0 件、なくなった 1 件');
    assert.equal(lines[13], '- 検査の報告: 仕様のトレーサビリティの検査/2026-12-18-110000/検査の報告.html');
    assert.equal(runNode('show-result.mjs', [path.join(tmp, 'ない'), tmp]).status, 1);
    assert.equal(runNode('show-result.mjs', [dir]).status, 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
