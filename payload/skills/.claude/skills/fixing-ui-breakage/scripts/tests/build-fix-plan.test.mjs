#!/usr/bin/env node
// 目的: DESIGN.md と両立しない直しを書かず、反する決まりと一緒に人が決める件に回すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../select-breaks.mjs から ../show-break-report.mjs までのスクリプト、sample-project.mjs、.tools/node_modules の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { NAME_FIX, ROLE_FIX, project, row } from './sample-project.mjs';

const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const report = (p) => ok(p.run('show-break-report.mjs', p.tmp, '--checks', '[]'));

test('DESIGN.md と両立しない直しは書かず、反する決まりと一緒に人が決める件に回す', { skip: AJV_SKIP }, () => {
  const rule = '一覧の役職の行の高さは、26px に固定する。';
  const p = project({ design: `# DESIGN.md\n\n${rule}\n`, reply: '1、2 を直して' });
  try {
    ok(p.select());
    p.form({ fixes: [row(1, '名前を折り返す', [NAME_FIX], '合う'), row(2, '高さを最小の高さにする', [ROLE_FIX], '合わない', rule)], human: [] });
    assert.match(ok(p.run('build-fix-plan.mjs', p.tmp)), /- 人が決める件: 2\. 役職が隣と重なる。理由: 直し方の案が DESIGN\.md の決まりと両立しない/);
    ok(p.run('write-break-fixes.mjs', p.tmp));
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
    assert.match(ok(p.run('build-fix-plan.mjs', p.tmp)), /src\/list\.html\(1、2\)/);
    ok(p.run('write-break-fixes.mjs', p.tmp));
    assert.ok(fs.readFileSync(p.page, 'utf8').includes(NAME_FIX.after));
  } finally { p.close(); }
});
