#!/usr/bin/env node
// 目的: show-final-report.mjs が、直した指摘、残った指摘、人が決める件、写真で確かめていない画面、調べていない基準、レポートを、1 つの報告にまとめるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../show-final-report.mjs、../../references/最終報告の記入.schema.json、.tools/node_modules の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-final-report.mjs');
test('欄ごとの件数と行を決まった順に出し、件がない欄は「なし」と出す', { skip: AJV_SKIP }, () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-final-report-test-'));
  try {
    const file = path.join(dir, '最終報告の記入.json');
    fs.writeFileSync(file, JSON.stringify({ 調べた基準: '崩れの基準', 直した指摘: [{ 番号: 1, 題: '会社名が切れる', 調べ直しの結果: 'なくなった' }], 残った指摘: [], 新しく出た指摘: [], 人が決める件: [{ 番号: 2, 題: '役職が重なる', 理由: 'DESIGN.md の決まりと両立しない' }], 写真で確かめていない画面: [], 調べていない基準: [{ 基準: 'DESIGN.md', 頼み方: 'DESIGN.md で画面を突き合わせて' }], レポート: [{ 名前: '崩れのレポート', パス: 'e2e/reports/a.html' }] }));
    const r = spawnSync(process.execPath, [SCRIPT, file], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, ['**修正の最終報告**', '調べた基準: 崩れの基準', '直した指摘: 1 件', '- 1. 会社名が切れる(調べ直しの結果: なくなった)', '残った指摘: なし', '調べ直しで新しく出た指摘: なし', '人が決める件: 1 件', '- 2. 役職が重なる。理由: DESIGN.md の決まりと両立しない', '写真で確かめていない画面: なし', '調べていない基準: 1 件', '- DESIGN.md。続けて調べるときの頼み方: DESIGN.md で画面を突き合わせて', 'レポート: 1 件', '- 崩れのレポート: e2e/reports/a.html', ''].join('\n'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
