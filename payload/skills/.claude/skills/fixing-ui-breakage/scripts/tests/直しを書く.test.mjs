#!/usr/bin/env node
// 目的: 直しを書く.mjs の動作(案、書く)と、その中の関数を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のフォルダのスクリプトと、同じフォルダの sample-project.mjs、ajv-skip.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { NAME_FIX, ROLE_FIX, project, row, HTML } from './sample-project.mjs';
import path from 'node:path';

// ---- 元の build-fix-plan.test.mjs
{
const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const report = (p) => ok(p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '報告', p.tmp, '--checks', '[]'));

test('DESIGN.md と両立しない直しは書かず、反する決まりと一緒に人が決める件に回す', { skip: AJV_SKIP }, () => {
  const rule = '一覧の役職の行の高さは、26px に固定する。';
  const p = project({ design: `# DESIGN.md\n\n${rule}\n`, reply: '1、2 を直して' });
  try {
    ok(p.select());
    p.form({ fixes: [row(1, '名前を折り返す', [NAME_FIX], '合う'), row(2, '高さを最小の高さにする', [ROLE_FIX], '合わない', rule)], human: [] });
    assert.match(ok(p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '案', p.tmp)), /- 人が決める件: 2\. 役職が隣と重なる。理由: 直し方の案が DESIGN\.md の決まりと両立しない/);
    ok(p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '書く', p.tmp));
    const now = fs.readFileSync(p.page, 'utf8');
    assert.ok(now.includes(NAME_FIX.after) && now.includes('.role { height: 26px; }'));
    const text = report(p);
    assert.match(text, /^1 を直しました/);
    assert.ok(text.includes('人が決める件があります。直していません。') && text.includes(rule));
  } finally { p.close(); }
});

test('2 件の崩れに同じ変更を書くと、1 つの変更にまとめて書き込む', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '1、2 を直して' });
  try {
    ok(p.select());
    p.form({ fixes: [row(1, '名前を折り返す', [NAME_FIX]), row(2, '名前を折り返す', [NAME_FIX])], human: [] });
    assert.match(ok(p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '案', p.tmp)), /src\/list\.html\(1、2\)/);
    ok(p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '書く', p.tmp));
    assert.ok(fs.readFileSync(p.page, 'utf8').includes(NAME_FIX.after));
  } finally { p.close(); }
});
}

// ---- 元の write-break-fixes.test.mjs
{
const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const report = (p) => ok(p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '報告', p.tmp, '--checks', '[]'));

test('選んだ指摘だけを書き、写真で確かめていないことと、調べ直しの頼み方を報告に出す', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '1 を直して' });
  try {
    ok(p.select());
    p.form({ fixes: [row(1, '名前を折り返す', [NAME_FIX])], human: [] });
    const shown = ok(p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '案', p.tmp));
    assert.match(shown, /- src\/list\.html: 1\(名前を折り返す\)/);
    assert.match(shown, /\+ \.name \{ width: 120px; overflow-wrap: anywhere; \}/);
    assert.equal(fs.readFileSync(p.page, 'utf8'), HTML, '承認の前は書かない');
    assert.equal(p.run('../../共通/scripts/shared/書き出す.mjs', '決まり/写真の記録.sql', '--事実', '../../共通/scripts/sarif-findings.js', '動作:=前の依頼', `一時:=${p.tmp}`).status, 5);
    ok(p.run('../../共通/scripts/直しを書く.mjs', '崩れ', '書く', p.tmp));
    assert.equal(fs.readFileSync(p.page, 'utf8'), HTML.replace(NAME_FIX.before, NAME_FIX.after));
    const text = report(p);
    assert.match(text, /^1 を直しました\(写真で確かめていない\)。\n1\. src\/list\.html:2 名前を折り返す\n/);
    assert.ok(text.endsWith(`調べ直すときは、次の文で頼んでください。\n${p.listPath} の崩れが、直ったかを調べ直して。\n`));
  } finally { p.close(); }
});
}
