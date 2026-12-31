#!/usr/bin/env node
// 目的: 直しの報告が、写真で確かめたか、元に戻したか、選んだ線、呼び出し元に返す 3 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 決まり/e2eを動かす.json の行 select-misalignments から ../直しを書く.mjs(報告) までのスクリプト、sample-project.mjs、.tools/node_modules の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { project, row } from './sample-project.mjs';
const RULES = fileURLToPath(new URL('../shared/写真の判定.sql', import.meta.url));

const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const report = (p) => ok(p.run('../../共通/scripts/直しを書く.mjs', '整列', '報告', p.tmp, '--checks', '[]'));
const write = (p, ...numbers) => { ok(p.select()); p.form({ fixes: numbers.map((n) => row(n)), human: [] }); ok(p.run('../../共通/scripts/直しを書く.mjs', '整列', '案', p.tmp)); };

test('写真で確かめていない直しは、完了ではないことと、調べ直しの頼み方を出す', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '1、3 を直して' });
  try {
    write(p, 1, 3);
    assert.equal(p.run('../../共通/scripts/shared/書き出す.mjs', '決まり/写真の記録.sql', '--事実', '../../共通/scripts/sarif-findings.js', '動作:=前の依頼', `一時:=${p.tmp}`, '画面1:=/orders').status, 5);
    ok(p.run('../../共通/scripts/直しを書く.mjs', '整列', '書く', p.tmp));
    const text = report(p);
    assert.match(text, /^1、3 を直しました\(写真で確かめていない\)。/);
    assert.match(text, /完了ではない/);
    assert.match(text, /\n直したファイル: app\/public\/orders\.css\n直した番号: 1、3\n選んだ線: なし\n/);
    assert.match(text, /^e2e\/reports\/orders\.整列の指摘の一覧\.json のずれが、直ったかを調べ直して。/m);
  } finally { p.close(); }
});
test('意図しない変化があった直しは、書く前の中身に戻し、直した番号に入れない', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '1 を直して' });
  try {
    const before = fs.readFileSync(p.css, 'utf8');
    write(p, 1);
    for (const f of ['lib/run-e2e.mjs', 'e2e.config.ts']) p.put(path.join(p.app, 'e2e', f), 'x');
    ok(p.run('../../共通/scripts/shared/書き出す.mjs', '決まり/写真の記録.sql', '--事実', '../../共通/scripts/sarif-findings.js', '動作:=前の依頼', `一時:=${p.tmp}`, '画面1:=/orders'));
    ok(p.run('../../共通/scripts/直しを書く.mjs', '整列', '書く', p.tmp));
    assert.notEqual(fs.readFileSync(p.css, 'utf8'), before);
    p.put(path.join(p.tmp, '写真の一覧.json'), { ...p.json('写真の一覧'), 証跡のフォルダ: '/ev', 画面: [{ 画面のパス: '/orders', 幅: 1440, 利用者: 'staff', 前の写真: '/ev/a.png', 後の写真: '/ev/b.png', 画面の結果: '変わった', 幅の結果: '変わった', 比べられない理由: null }] });
    p.put(path.join(p.tmp, '写真の判定.json'), { 判定: [{ 画面のパス: '/orders', 幅: 1440, 比べた所: '見出し', 判定: '崩れている', 理由: '見出しがボタンに重なった', 指摘の番号: [1] }] });
    ok(p.run('../../共通/scripts/shared/確かめる.mjs', RULES, ...['判定=写真の判定', '一覧=写真の一覧', '案=直しの案'].map((x) => `${x.split('=')[0]}=${path.join(p.tmp, x.split('=')[1])}.json`), '--出す', `判定=${path.join(p.tmp, '写真の判定.json')}`));
    assert.equal(p.run('../../共通/scripts/settle-photo-check.mjs', p.tmp).status, 5);
    assert.equal(fs.readFileSync(p.css, 'utf8'), before);
    const text = report(p);
    assert.match(text, /^直したずれは 0 件です。/);
    assert.match(text, /元に戻したずれ: 1。/);
    assert.match(text, /\n直したファイル: なし\n直した番号: なし\n/);
  } finally { p.close(); }
});
test('案を選んだずれは、DESIGN.md に入れる線の案と、選んだ線の行を出す', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '5 は案 1' });
  try {
    write(p, 5);
    const text = report(p);
    assert.match(text, /DESIGN\.md に入れる線の案/);
    assert.match(text, /\n選んだ線: 5 は案 1\n/);
  } finally { p.close(); }
});
