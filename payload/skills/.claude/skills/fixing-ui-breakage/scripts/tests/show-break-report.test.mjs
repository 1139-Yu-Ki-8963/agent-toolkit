#!/usr/bin/env node
// 目的: ふだんの画面が崩れた直しを元に戻し、元に戻したことを報告に出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 決まり/e2eを動かす.json の行 select-breaks から ../直しを書く.mjs(報告) までのスクリプト、sample-project.mjs、.tools/node_modules の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { HTML, NAME_FIX, project, row } from './sample-project.mjs';
const RULES = fileURLToPath(new URL('../shared/写真の判定.sql', import.meta.url));

const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const report = (p) => ok(p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '報告', p.tmp, '--checks', '[]'));

test('ふだんの画面が崩れた写真の判定のときは、書く前の中身に戻し、元に戻したことを報告に出す', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '1 を直して' });
  try {
    ok(p.select('--screen', '/members'));
    p.form({ fixes: [row(1, '名前を折り返す', [NAME_FIX])], human: [] });
    ok(p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '案', p.tmp));
    for (const f of ['lib/run-e2e.mjs', 'e2e.config.ts']) p.put(path.join(p.app, 'e2e', f), 'x');
    ok(p.run('../../共通/scripts/shared/書き出す.mjs', '決まり/写真の記録.sql', '--事実', '../../共通/scripts/sarif-findings.js', '動作:=前の依頼', `一時:=${p.tmp}`, '画面1:=/members'));
    ok(p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '書く', p.tmp));
    const list = p.json('写真の一覧');
    Object.assign(list, { 証跡のフォルダ: '/ev', 画面: [{ 画面のパス: '/members', 幅: 1280, 利用者: 'staff', 前の写真: '/ev/a.png', 後の写真: '/ev/b.png', 画面の結果: '変わった', 幅の結果: '変わった', 比べられない理由: null }] });
    p.put(path.join(p.tmp, '写真の一覧.json'), list);
    p.put(path.join(p.tmp, '写真の判定.json'), { 判定: [{ 画面のパス: '/members', 幅: 1280, 比べた所: '一覧の行', 判定: '崩れている', 理由: '行の高さが 2 倍になった', 指摘の番号: [1] }] });
    ok(p.run('../../共通/scripts/shared/確かめる.mjs', RULES, ...['判定=写真の判定', '一覧=写真の一覧', '案=直しの案'].map((x) => `${x.split('=')[0]}=${path.join(p.tmp, x.split('=')[1])}.json`), '--出す', `判定=${path.join(p.tmp, '写真の判定.json')}`));
    assert.equal(p.run('../../共通/scripts/settle-photo-check.mjs', p.tmp).status, 5);
    assert.equal(fs.readFileSync(p.page, 'utf8'), HTML);
    const text = report(p);
    assert.match(text, /^直した指摘は 0 件です。/);
    assert.ok(text.includes('ふだんの画面が崩れたため、元に戻した指摘: 1'));
  } finally { p.close(); }
});
