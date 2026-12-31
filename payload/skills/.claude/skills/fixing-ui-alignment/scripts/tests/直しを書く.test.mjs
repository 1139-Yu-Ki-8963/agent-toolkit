#!/usr/bin/env node
// 目的: 直しを書く.mjs の動作(案、書く、確かめる)と、その中の関数を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のフォルダのスクリプトと、同じフォルダの sample-project.mjs、ajv-skip.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { project, row, CHANGES } from './sample-project.mjs';
import { appendApproval, approvalFile, forbiddenIn, usersOf, variablesIn } from '../../../共通/scripts/直しを書く.mjs';
import os from 'node:os';
import path from 'node:path';

// ---- 元の build-fix-plan.test.mjs
{
const skip = AJV_SKIP;
const plan = (options, form, body, before = () => {}) => { const p = project(options); try { before(p); assert.equal(p.select().status, 0); p.form(form(p)); body(p.run('../../共通/scripts/直しを書く.mjs', '整列', '案', p.tmp), p); } finally { p.close(); } };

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
}

// ---- 元の write-fixes.test.mjs
{
const skip = AJV_SKIP;
const ready = (reply, numbers, body) => { const p = project({ reply }); try { assert.equal(p.select().status, 0); p.form({ fixes: numbers.map((n) => row(n)), human: [] }); const r = p.run('../../共通/scripts/直しを書く.mjs', '整列', '案', p.tmp); assert.equal(r.status, 0, r.stderr); body(p); } finally { p.close(); } };

test('選ばれたずれの行だけが変わり、ほかの行は直す前と同じ', { skip }, () => ready('1、3 を直して。4 は直さない(理由)', [1, 3], (p) => {
  const before = fs.readFileSync(p.css, 'utf8');
  const r = p.run('../../共通/scripts/直しを書く.mjs', '整列', '書く', p.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([r.stdout.match(/^書いた: .*$/gm), JSON.parse(fs.readFileSync(p.skipFile, 'utf8')).記録.map((x) => x.理由)], [[`書いた: ${p.css}`], ['理由']]);
  assert.equal(fs.readFileSync(p.css, 'utf8'), before.replace('4px 44px', '4px 16px').replace('  top: 5px;\n', ''));
}));
test('承認のあとに変わったファイルは、書かずに止まる', { skip }, () => ready('1 を直して', [1], (p) => {
  fs.appendFileSync(p.css, '/* 変えた */\n');
  const now = fs.readFileSync(p.css, 'utf8');
  assert.notEqual(p.run('../../共通/scripts/直しを書く.mjs', '整列', '書く', p.tmp).status, 0);
  assert.deepEqual([fs.readFileSync(p.css, 'utf8'), fs.existsSync(p.skipFile)], [now, false]);
}));
test('直さない理由を追加し、同じずれは理由だけを替え、ないときは書かない', { skip }, () => {
  ready('1 を直して。4 は直さない(理由 A)', [1], (p) => {
    assert.equal(p.run('../../共通/scripts/直しを書く.mjs', '整列', '直さない', p.tmp).status, 0);
    const first = JSON.parse(fs.readFileSync(p.skipFile, 'utf8')).記録;
    p.put(`${p.tmp}/返事.txt`, '4 は直さない(理由 B)。2 は直さない(理由 C)');
    assert.equal(p.select().status, 0);
    assert.equal(p.run('../../共通/scripts/直しを書く.mjs', '整列', '直さない', p.tmp).status, 0);
    const rows = JSON.parse(fs.readFileSync(p.skipFile, 'utf8')).記録;
    assert.deepEqual(rows.map((x) => [x.番号, x.理由]), [['A001', '理由 B'], ['A002', '理由 C']]);
    assert.equal(rows[0].識別, first[0].識別);
  });
  ready('1 を直して', [1], (p) => { assert.match(p.run('../../共通/scripts/直しを書く.mjs', '整列', '直さない', p.tmp).stdout, /書かなかった/); assert.equal(fs.existsSync(p.skipFile), false); });
});
test('報告は、写真で確かめていないことと、選んだ線と、調べ直しの頼み方を出す', { skip }, () => ready('1 を直して。5 は案 1', [1, 5], (p) => {
  assert.equal(p.run('../../共通/scripts/直しを書く.mjs', '整列', '書く', p.tmp).status, 0);
  const r = p.run('../../共通/scripts/直しを書く.mjs', '整列', '報告', p.tmp, '--checks', '[]');
  assert.equal(r.status, 0, r.stderr);
  for (const x of [/^1、5 を直しました\(写真で確かめていない\)。/, /DESIGN\.md に入れる線の案/, /^直した番号: 1、5$/m, /^選んだ線: 5 は案 1$/m, /直ったかを調べ直して。選んだ線: 5 は案 1/]) assert.match(r.stdout, x);
}));
test('承認の記録は、前の件を残して追記し、承認した中身のハッシュを持つ', { skip }, () => ready('1 を直して。4 は直さない(理由)', [1], (p) => {
  const file = `${p.app}/ui-check-results/整列の直しの承認の記録.json`, approved = p.json('承認する直し');
  assert.equal(p.run('../../共通/scripts/直しを書く.mjs', '整列', '書く', p.tmp).status, 0);
  const first = JSON.parse(fs.readFileSync(file, 'utf8')).記録;
  assert.deepEqual([first[0].番号, first[0].直す番号, first[0].直さない番号, first[0].ファイル], ['B001', [1], [4], [{ ファイル: 'app/public/orders.css', 直す前のハッシュ: approved[0].before, 直しの組のハッシュ: approved[0].edits }]]);
  p.put(`${p.tmp}/返事.txt`, '2 を直して');
  assert.equal(p.select().status, 0);
  p.form({ fixes: [row(2)], human: [] });
  assert.equal(p.run('../../共通/scripts/直しを書く.mjs', '整列', '案', p.tmp).status, 0);
  assert.equal(p.run('../../共通/scripts/直しを書く.mjs', '整列', '書く', p.tmp).status, 0);
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')).記録;
  assert.deepEqual([rows.length, rows[0], rows[1].番号], [2, first[0], 'B002']);
}));
}

// ---- 元の check-written.test.mjs
{
const wrote = (body) => { const p = project({ reply: '1 を直して。4 は直さない(理由)' }); try { assert.equal(p.select().status, 0); p.form({ fixes: [row(1)], human: [] }); assert.equal(p.run('../../共通/scripts/直しを書く.mjs', '整列', '案', p.tmp).status, 0); assert.equal(p.run('../../共通/scripts/直しを書く.mjs', '整列', '書く', p.tmp).status, 0); body(p, () => p.run('../../共通/scripts/直しを書く.mjs', '整列', '確かめる', p.tmp)); } finally { p.close(); } };

test('書いたとおりなら 0', { skip: AJV_SKIP }, () => wrote((p, check) => { const r = check(); assert.equal(r.status, 0, r.stderr); }));
test('画面のファイルが変わったか消えたら 1', { skip: AJV_SKIP }, () => wrote((p, check) => {
  fs.appendFileSync(p.css, ' ');
  assert.match(check().stderr, /この回に書いた中身と違う/);
  fs.rmSync(p.css);
  assert.equal(check().status, 1);
}));
test('直さないと決めたずれか、承認の件がなければ 1', { skip: AJV_SKIP }, () => wrote((p, check) => {
  const file = `${p.app}/ui-check-results/整列の直しの承認の記録.json`, record = JSON.parse(fs.readFileSync(file, 'utf8'));
  record.記録[0].ファイル = [];
  p.put(file, record);
  assert.equal(check().status, 1);
  p.put(p.skipFile, { 記録: [] });
  assert.match(check().stderr, /直さないと決めたずれ 4 がない/);
}));
}

// ---- 元の approval-record.test.mjs
{
test('同じ承認は同じ識別を持ち、形に外れた記録には追記しない', { skip: AJV_SKIP }, () => {
  const p = project({ reply: '4 は直さない(理由)' });
  try {
    assert.equal(p.select().status, 0);
    const file = appendApproval(p.tmp, { files: [] }, []);
    assert.equal(file, approvalFile(p.app));
    appendApproval(p.tmp, { files: [] }, []);
    const rows = JSON.parse(fs.readFileSync(file, 'utf8')).記録;
    assert.deepEqual([rows.map((x) => x.番号), rows[0].識別 === rows[1].識別], [['B001', 'B002'], true]);
    p.put(file, { 記録: 'x' });
    assert.throws(() => appendApproval(p.tmp, { files: [] }, []));
  } finally { p.close(); }
});
}

// ---- 元の check-changed-values.test.mjs
{
test('余白と位置の変更は通し、高さ、文字の大きさ、色の変更は、指定の名前を返す', () => {
  assert.deepEqual(forbiddenIn('padding: 4px 44px;', 'padding: 4px 16px;'), []);
  assert.deepEqual(forbiddenIn('top: 5px;', ''), []);
  assert.deepEqual(forbiddenIn('font-size: 18px; color: red;', 'font-size: 14px; color: red;'), ['font-size']);
  assert.deepEqual(forbiddenIn('{ lineHeight: 20 }', '{ lineHeight: 24 }'), ['line-height']);
  assert.deepEqual(forbiddenIn('class="pl-4 h-8 text-left"', 'class="pl-2 h-9 text-right"'), ['h-8', 'h-9']);
});
test('値を変えた変数を、名前の続く別の変数と分けて、使うファイルを返す', () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-changed-values-'));
  try {
    const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); };
    put('a.css', ':root { --pad: 16px; }'); put('b.css', 'x { padding: var(--pad); }'); put('c.css', 'x { padding: var(--pad-lg); }'); put('node_modules/d.css', 'x { padding: var(--pad); }');
    assert.deepEqual(variablesIn('--pad: 16px;', '--pad: 12px;'), ['--pad']);
    assert.deepEqual(usersOf(root, '--pad', path.join(root, 'a.css')), ['b.css']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
}
