#!/usr/bin/env node
// 目的: 選んだ崩れだけを、承認のあとに書き、写真で確かめていないことと調べ直しの頼み方を報告に出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../select-breaks.mjs から ../show-break-report.mjs までのスクリプト、sample-project.mjs、.tools/node_modules の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { HTML, NAME_FIX, project, row } from './sample-project.mjs';

const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const report = (p) => ok(p.run('show-break-report.mjs', p.tmp, '--checks', '[]'));

test('選んだ指摘だけを書き、写真で確かめていないことと、調べ直しの頼み方を報告に出す', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '1 を直して' });
  try {
    ok(p.select());
    p.form({ fixes: [row(1, '名前を折り返す', [NAME_FIX])], human: [] });
    const shown = ok(p.run('build-fix-plan.mjs', p.tmp));
    assert.match(shown, /- src\/list\.html: 1\(名前を折り返す\)/);
    assert.match(shown, /\+ \.name \{ width: 120px; overflow-wrap: anywhere; \}/);
    assert.equal(fs.readFileSync(p.page, 'utf8'), HTML, '承認の前は書かない');
    assert.equal(p.run('link-screen-record.mjs', '前の依頼', p.tmp).status, 5);
    ok(p.run('write-break-fixes.mjs', p.tmp));
    assert.equal(fs.readFileSync(p.page, 'utf8'), HTML.replace(NAME_FIX.before, NAME_FIX.after));
    const text = report(p);
    assert.match(text, /^1 を直しました\(写真で確かめていない\)。\n1\. src\/list\.html:2 名前を折り返す\n/);
    assert.ok(text.endsWith(`調べ直すときは、次の文で頼んでください。\n${p.listPath} の崩れが、直ったかを調べ直して。\n`));
  } finally { p.close(); }
});
