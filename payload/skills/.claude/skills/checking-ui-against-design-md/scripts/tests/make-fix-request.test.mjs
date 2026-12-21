#!/usr/bin/env node
// 目的: make-fix-request.mjs が、直す対象の一覧を決め、承認の記録(直す指摘の選択.json)に追記だけで承認を残し、一覧の版が今の一覧と合う最後の承認だけを使い、合う承認がないときは止まり、承認がないときは選べる指摘の件数で、チャットで聞く(10 件以下)か HTML で選ばせる(11 件以上)ことと、チャットの答えを 1 字も変えずに受けて読むこと、番号ありで直しで書き換えた行の指摘だけを承認することを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-fix-request.mjs、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { listVersion } from '../list-sarif.mjs';
import { targetList } from '../make-fix-request.mjs';
import { world, round, finding, checkAndWrite, renderAll, run, readJson } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
const TWO_LINES = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;
// 最初の突き合わせを書いた世界(lines の行に Colors-01 の指摘。decide の行は決めてもらう指摘)
function made(lines = [3, 5], decide = [], urls = []) {
  const w = world('make-fix-request');
  worlds.push(w);
  const r = round(w, { urls });
  const all = [...lines.map((l) => finding(w, 'Colors-01', l)), ...decide.map((l) => finding(w, 'Colors-02', l, { decision_needed: true, fix_after: ['案 1', '案 2'] }))];
  assert.equal(checkAndWrite(w, r, all).status, 0);
  assert.equal(renderAll(w, r).status, 0);
  return { w, r, sel: path.join(w.results, '直す指摘の選択.json') };
}
const req = (c, ...a) => run('make-fix-request.mjs', c.w.results, ...a);

test('承認がなく、選べる指摘が 10 件以下なら終了コード 4 で、番号付きの質問をチャットに出し、11 件以上なら終了コード 3 で HTML の保存を頼む', { skip: AJV_SKIP }, () => {
  const c = made();
  const x = req(c);
  assert.equal(x.status, 4);
  assert.match(x.stdout, /^直す指摘の番号を、/);
  assert.match(x.stdout, /\n1\. 直す a\.css:3 Colors-01 問題 3\n2\. 直す a\.css:5 Colors-01 問題 5\n一覧の HTML: .*指摘の一覧\.html\n$/);
  const many = made([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const y = req(many);
  assert.equal(y.status, 3);
  assert.match(y.stdout, /同じフォルダに 直す指摘の選択\.json を保存してから/);
});

test('--answer は、答えの文を読んで承認を記録に追記し、依頼の文を出す。承認のあとの番号なしの呼び出しも、依頼の文を出す', { skip: AJV_SKIP }, () => {
  const c = made();
  const x = req(c, '--answer', '1 を直して。2 は直さない(あとで)');
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, `${c.w.results.split(path.sep).join('/')} の指摘を直して。\n`);
  const sel = readJson(c.sel);
  assert.equal(sel.承認.length, 1);
  assert.deepEqual([sel.承認[0].fix, sel.承認[0].skip, sel.承認[0].承認した日], [[{ number: 1 }], [{ number: 2, reason: 'あとで' }], '2026-12-04']);
  assert.equal(sel.承認[0].一覧の版, listVersion(fs.readFileSync(c.r.listFile)));
  assert.equal(req(c).status, 0);
});

test('承認は追記だけで残り、同じ版の承認が 2 件あるときは、最後の 1 件を使う。同じ中身の承認は追記しない', { skip: AJV_SKIP }, () => {
  const c = made();
  assert.equal(req(c, '--answer', '全部直して').status, 0);
  assert.equal(req(c, '--answer', '全部直して').status, 0);
  assert.equal(readJson(c.sel).承認.length, 1);
  assert.equal(req(c, '--answer', '2 を直して').status, 0);
  assert.equal(readJson(c.sel).承認.length, 2);
  assert.deepEqual(readJson(c.sel).承認[0].fix, [{ number: 1 }, { number: 2 }]);
});

test('読めない答えは、終了コード 5 で読めない文を出し、承認を書かない。決めてもらう指摘は、案の番号か勧める案でが要る', { skip: AJV_SKIP }, () => {
  const c = made([3], [7]);
  const x = req(c, '--answer', 'よろしく');
  assert.equal(x.status, 5);
  assert.match(x.stdout, /読み取れない返事: よろしく/);
  assert.equal(fs.existsSync(c.sel), false);
  const y = req(c, '--answer', '99 を直して');
  assert.equal(y.status, 5);
  assert.match(y.stdout, /一覧にない番号: 99/);
  assert.equal(req(c, '--answer', '全部直して').status, 5);
  const z = req(c, '--answer', '全部直して。決めてもらう指摘は、勧める案で');
  assert.equal(z.status, 0, z.stderr);
  assert.equal(readJson(c.sel).承認[0].勧める案で, true);
  assert.deepEqual(readJson(c.sel).承認[0].fix.at(-1).plan, 1);
});

test('HTML が保存した承認の記録(直す指摘の選択.json)は、そのまま読んで使い、書き換えない', { skip: AJV_SKIP }, () => {
  const c = made();
  const saved = { 承認: [{ 一覧: '指摘の一覧.json', 一覧の版: listVersion(fs.readFileSync(c.r.listFile)), 承認した日: '2026-12-03', fix: [{ number: 2 }], skip: [{ number: 1, reason: '外' }] }] };
  fs.writeFileSync(c.sel, JSON.stringify(saved));
  assert.equal(req(c).status, 0);
  assert.deepEqual(readJson(c.sel), saved);
});

test('記録に承認があるのに、一覧の版が今の一覧と合う承認がないときは、使わずに終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  const c = made();
  fs.writeFileSync(c.sel, JSON.stringify({ 承認: [{ 一覧: '指摘の一覧.json', 一覧の版: '0'.repeat(64), 承認した日: '2026-12-03', fix: [{ number: 1 }], skip: [] }] }));
  const x = req(c);
  assert.equal(x.status, 1);
  assert.match(x.stderr, /一覧の版が、すべて、直す対象の一覧/);
  assert.match(x.stderr, TWO_LINES);
});

test('これまで手で確かめていた外れ(版が 12 桁、確かめの印の欄、一覧にない番号、一覧の名前が違う)は、形かつながりの確かめで終了コード 1 の外れになる', { skip: AJV_SKIP }, () => {
  const c = made();
  const version = listVersion(fs.readFileSync(c.r.listFile));
  const approval = { 一覧: '指摘の一覧.json', 一覧の版: version, 承認した日: '2026-12-03', fix: [{ number: 1 }], skip: [] };
  const attempt = (a) => { fs.writeFileSync(c.sel, JSON.stringify({ 承認: [a] })); return req(c); };
  assert.equal(attempt({ ...approval, 一覧の版: version.slice(0, 12) }).status, 1);
  assert.equal(attempt({ ...approval, 確かめの印: 'abcd1234' }).status, 1);
  assert.equal(attempt({ ...approval, fix: [{ number: 99 }] }).status, 1);
  assert.match(attempt({ ...approval, fix: [{ number: 99 }] }).stderr, /値 99 が 指摘の一覧\.json の \/runs\/0\/results\/\*\/properties\/number にない/);
  assert.equal(attempt({ ...approval, fix: [{ number: 1, plan: 3 }] }).status, 1);
  assert.equal(attempt({ ...approval, 一覧: '調べ直しの結果.json' }).status, 1);
  assert.equal(attempt(approval).status, 0);
});

test('番号ありは、直しで書き換えた行の新しい指摘の番号だけを承認できる', { skip: AJV_SKIP }, () => {
  const c = made([3]);
  fs.writeFileSync(path.join(c.w.results, '直した行.json'), JSON.stringify({ target: c.r.listFile, fixed_numbers: [1], files: [{ path: path.join(c.w.proj, 'a.css'), file: 'a.css', lines: [[12, 12]] }] }));
  const r2 = round(c.w, { recheck: true });
  assert.equal(checkAndWrite(c.w, r2, [finding(c.w, 'Colors-01', 12), finding(c.w, 'Colors-01', 15)]).status, 0);
  assert.equal(renderAll(c.w, r2).status, 0);
  const bad = run('make-fix-request.mjs', c.w.results, '3');
  assert.equal(bad.status, 1);
  const x = run('make-fix-request.mjs', c.w.results, '2');
  assert.equal(x.status, 0, x.stderr);
  const sel = readJson(path.join(c.w.results, '調べ直し-2', '直す指摘の選択.json'));
  assert.deepEqual([sel.承認[0].一覧, sel.承認[0].fix, sel.承認[0].勧める案で], ['調べ直しの結果.json', [{ number: 2 }], true]);
  assert.equal(run('make-fix-request.mjs', c.w.results, '2').status, 0);
  assert.equal(readJson(path.join(c.w.results, '調べ直し-2', '直す指摘の選択.json')).承認.length, 1);
});

test('直す対象の一覧は、調べ直しの回の数が最も大きいもので、10 回目を 2 回目より新しいとする', { skip: AJV_SKIP }, () => {
  const c = made();
  for (const n of [2, 10, 9]) { fs.mkdirSync(path.join(c.w.results, `調べ直し-${n}`)); fs.writeFileSync(path.join(c.w.results, `調べ直し-${n}`, '調べ直しの結果.json'), '{}'); }
  assert.equal(targetList(c.w.results).dir, path.join(c.w.results, '調べ直し-10'));
});

test('数字でない引数、--answer のあとの答えがない呼び出し、一覧がないフォルダは終了コード 2 で、標準エラーが 2 行', { skip: AJV_SKIP }, () => {
  const c = made();
  for (const args of [[c.w.results, 'abc'], [c.w.results, '--answer'], [c.w.results, '--answer', '全部直して', '2'], [path.join(c.w.base, 'ない')], []]) {
    const x = run('make-fix-request.mjs', ...args);
    assert.equal(x.status, 2, args.join(' '));
    assert.match(x.stderr, TWO_LINES);
  }
});

test('一覧が画面のパスを持つときは、依頼の文の 2 行目に「画面のパス: 」を足し、持たないときは足さない', { skip: AJV_SKIP }, () => {
  const c = made([3], [], ['/app/orders/search', '/admin/users']);
  const x = req(c, '--answer', '1 を直して');
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, `${c.w.results.split(path.sep).join('/')} の指摘を直して。\n画面のパス: /app/orders/search /admin/users\n`);
  const plain = made([3]);
  assert.equal(req(plain, '--answer', '1 を直して').stdout, `${plain.w.results.split(path.sep).join('/')} の指摘を直して。\n`);
});
