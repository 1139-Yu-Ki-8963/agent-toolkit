#!/usr/bin/env node
// 目的: build-fix-plan.mjs が、直しの記入から直しの案と承認する直しを作り、変えてはいけない指定、足りない番号、位置が決まらない変更を外れにし、DESIGN.md と両立しない直しを人が決める件に移し、共有の変数を使うほかのファイルを出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のフォルダの build-fix-plan.mjs と、同じフォルダの sample-project.mjs、ajv-skip.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { project, row, CHANGES } from './sample-project.mjs';
const skip = AJV_SKIP;
const plan = (options, form, body, before = () => {}) => { const p = project(options); try { before(p); assert.equal(p.select().status, 0); p.form(form(p)); body(p.run('build-fix-plan.mjs', p.tmp), p); } finally { p.close(); } };

test('直しの案を書き、画面のファイルは書き換えない', { skip }, () => plan({ reply: '1、2、3、4 を直して' }, () => ({ fixes: [1, 2, 3, 4].map((n) => row(n)), human: [] }), (r, p) => {
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /app\/public\/orders\.css: 1\(/);
  assert.match(r.stdout, /-   top: 5px;/);
  const draft = p.json('直しの案');
  assert.equal(draft.same_look, false);
  assert.equal(draft.files[0].status, '書く');
  assert.equal(p.json('承認する直し').length, 1);
  assert.match(fs.readFileSync(p.css, 'utf8'), /top: 5px/);
}));
test('行の高さや文字の大きさを変える直しを、外れにする', { skip }, () => plan({ reply: '1 を直して' }, () => ({ fixes: [{ ...row(1), changes: [{ ...CHANGES[1][1][0], before: 'font-size: 12px;', after: 'font-size: 14px;' }] }], human: [] }), (r) => {
  assert.equal(r.status, 1);
  assert.match(r.stderr, /font-size/);
}));
test('選んだ番号が抜けた記入と、位置が決まらない変更を、外れにする', { skip }, () => {
  plan({ reply: '1、3 を直して' }, () => ({ fixes: [row(1)], human: [] }), (r) => { assert.equal(r.status, 1); assert.match(r.stderr, /番号 3 が、fixes と human と undecided に合わせて 0 件/); });
  plan({ reply: '3 を直して' }, () => ({ fixes: [{ ...row(3), changes: [{ ...CHANGES[3][1][0], before: 'top: 99px;' }] }], human: [] }), (r) => { assert.equal(r.status, 1); assert.match(r.stderr, /番号 3 の before が/); });
  plan({ reply: '1 を直して' }, () => ({ fixes: [{ ...row(1), changes: [{ ...CHANGES[1][1][0], before: 'padding: 4px 99px;' }] }], human: [] }), (r) => { assert.equal(r.status, 1); assert.match(r.stderr, /位置が決まらない番号: 1/); });
});
test('DESIGN.md の決まりと両立しない直しは、書かずに人が決める件にする', { skip }, () => plan({ reply: '1、3 を直して', design: '# 決まり\n\n見出しの左の余白は 44px にする。\n' }, () => ({ fixes: [row(1, '合わない', '見出しの左の余白は 44px にする。'), row(3, '合う')], human: [] }), (r, p) => {
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(p.json('人が決める件').map((x) => x.number), [1]);
  assert.deepEqual(p.json('直しの案').files[0].fixes.map((x) => x.number), [3]);
}));
test('共有の変数の値を変えるときは、その変数を使うほかのファイルを出す', { skip }, () => plan({ reply: '5 は案 1' }, () => ({ fixes: [row(5)], human: [] }), (r) => {
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /値を変える共有の変数: --pad\(番号 5\)。この変数を使うほかのファイル: app\/public\/customers\.css/);
}, (p) => { p.put(`${p.app}/app/public/customers.css`, '.a { padding: 0 var(--pad); }'); p.put(`${p.app}/app/public/other.css`, '.a { padding: 0 var(--pad-lg); }'); }));
test('「決まらない」の件があるときは、画面のファイルを書く前に、終了コード 2 で止まる', { skip }, () => plan({ reply: '1、3 を直して' }, () => ({ fixes: [row(1)], human: [], undecided: [{ number: 3, reason: 'orders.css を読めない' }] }), (r) => {
  assert.equal(r.status, 2);
  assert.match(r.stderr, /3: orders\.css を読めない/);
}));
test('書き換えるファイルも、直さないずれもないときは、終了コード 6 で終わる', { skip }, () => plan({ reply: '1 を直して' }, () => ({ fixes: [], human: [{ number: 1, reason: '高さを変えないと直らない', candidates: '高さを変える、残す' }] }), (r) => assert.equal(r.status, 6)));
