#!/usr/bin/env node
// 目的: make-fix-request.mjs が、直す対象の一覧を決め、承認の記録(直す指摘の選択.json)に追記だけで承認を残し、スクリプトが書き、一覧の版が今の一覧と合う最後の承認だけを使い、使える承認がないときは、使わない理由を 1 行目に出して、選べる指摘の件数で終了コード 7(4 件以下)か 8(5 件以上)と質問の文(10 件以下は番号付きの一覧、11 件以上は HTML で選ぶ答え方)を出すことと、答えの文のファイルを読むこと、番号ありで直しで書き換えた行の指摘だけを承認することを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-fix-request.mjs、list-sarif.mjs、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { listVersion } from '../list-sarif.mjs';
import { questionText, targetList } from '../make-fix-request.mjs';
import { fingerprintIn } from '../list-sarif.mjs';
import { SCRIPTS, world, round, finding, checkAndWrite, renderAll, run, readJson } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
// 標準エラーが、理由と次にすることの 2 行だけであることを確かめるため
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
// 答えの文をファイルに書いて渡す
const answer = (c, text) => { const f = path.join(c.w.base, '答え.txt'); fs.writeFileSync(f, text); return req(c, '--answer-file', f); };
const slash = (p) => p.split(path.sep).join('/');
// 承認の 1 件の番号に、一覧の指摘の指紋と規則を入れた形
const point = (listFile, number, rest = {}) => { const e = readJson(listFile).runs[0].results.find((x) => x.properties.number === number); return { number, fingerprint: fingerprintIn(e), ruleId: e.ruleId, ...rest }; };
// スクリプトが書いた形の承認(選んだもの を持つ)
const approvalOf = (c, over = {}) => ({ 一覧: '指摘の一覧.json', 一覧の版: listVersion(fs.readFileSync(c.r.listFile)), 承認した日: '2026-12-03', fix: [point(c.r.listFile, 1)], skip: [], 選んだもの: 'checking-ui-against-design-md のチャットの答え', ...over });
const put = (c, ...approvals) => fs.writeFileSync(c.sel, JSON.stringify({ 承認: approvals }));

test('使える承認がないときは、選べる指摘が 4 件以下なら終了コード 7、5 件以上なら 8 で、10 件以下は番号付きの一覧、11 件以上は一覧を出さずに HTML で選ぶ答え方と番号を書く答え方を出す', { skip: AJV_SKIP }, () => {
  for (const [count, code] of [[2, 7], [4, 7], [5, 8], [10, 8], [11, 8]]) {
    const c = made(Array.from({ length: count }, (_, i) => i + 1));
    const x = req(c);
    assert.equal(x.status, code, `${count} 件`);
    assert.equal(x.stderr, '');
    assert.ok(x.stdout.includes(`一覧の HTML: ${slash(path.join(c.w.results, '指摘の一覧.html'))}`));
    assert.ok(x.stdout.includes('「チャットに貼る文をコピー」') && x.stdout.includes('1、3 を直して。9 は案 2'));
    // 番号付きの一覧の行(「1. 直す a.css:1」の形)の数を数えるため
    assert.equal((x.stdout.match(/^\d+\. 直す a\.css:\d+ /gm) ?? []).length, count <= 10 ? count : 0);
    assert.equal(fs.existsSync(c.sel), false);
  }
});

test('選べる指摘が 0 件のときは、番号なしでも答えの文を渡しても、終了コード 6 で、承認を書かない', { skip: AJV_SKIP }, () => {
  const c = made([]);
  for (const x of [req(c), answer(c, '全部直して')]) {
    assert.equal(x.status, 6);
    // 6 の標準出力が、ユーザーに出せる 1 行であることを確かめるため
    assert.match(x.stdout, /^選べる指摘が 0 件なので、直しを頼みません。[^\n]+\n$/);
  }
  assert.equal(fs.existsSync(c.sel), false);
});

test('答えの文が「直さずに終える」だけのときは、前後の空白と句点によらず、終了コード 6 で 1 行を出し、承認を書かない。質問の文は、件数によらず、この答え方を持つ', { skip: AJV_SKIP }, () => {
  const c = made();
  for (const text of ['直さずに終える', ' 直さずに終える。\n']) {
    const x = answer(c, text);
    assert.equal(x.status, 6, x.stderr);
    assert.equal(x.stdout, `直しを頼まずに終えます。一覧の HTML: ${slash(path.join(c.w.results, '指摘の一覧.html'))}\n`);
  }
  assert.equal(fs.existsSync(c.sel), false);
  for (const count of [10, 11]) assert.ok(questionText(Array.from({ length: count }, (_, i) => ({ number: i + 1 })), 'x.html').includes('直さないときは「直さずに終える」と答えてください。'), `${count} 件`);
});

test('--answer-file は、答えの文のファイルを読んで承認を記録に追記し、依頼の文を出す。承認のあとの番号なしの呼び出しも、依頼の文を出す', { skip: AJV_SKIP }, () => {
  const c = made();
  const x = answer(c, '1 を直して。2 は直さない(あとで)');
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, `${c.w.results.split(path.sep).join('/')} の指摘を直して。\n`);
  const sel = readJson(c.sel);
  assert.equal(sel.承認.length, 1);
  assert.equal(sel.承認[0].選んだもの, 'checking-ui-against-design-md のチャットの答え');
  assert.deepEqual([sel.承認[0].fix, sel.承認[0].skip, sel.承認[0].承認した日], [[point(c.r.listFile, 1)], [point(c.r.listFile, 2, { reason: 'あとで' })], '2026-12-04']);
  assert.equal(sel.承認[0].一覧の版, listVersion(fs.readFileSync(c.r.listFile)));
  assert.equal(req(c).status, 0);
});

test('承認は追記だけで残り、同じ版の承認が 2 件あるときは、最後の 1 件を使う。同じ中身の承認は追記しない', { skip: AJV_SKIP }, () => {
  const c = made();
  assert.equal(answer(c, '全部直して').status, 0);
  assert.equal(answer(c, '全部直して').status, 0);
  assert.equal(readJson(c.sel).承認.length, 1);
  assert.equal(answer(c, '2 を直して').status, 0);
  assert.equal(readJson(c.sel).承認.length, 2);
  assert.deepEqual(readJson(c.sel).承認[0].fix, [point(c.r.listFile, 1), point(c.r.listFile, 2)]);
  // 前と同じ答えに選び直したときも、最後の承認にするために追記する
  assert.equal(answer(c, '全部直して').status, 0);
  assert.deepEqual(readJson(c.sel).承認.map((a) => a.fix.length), [2, 1, 2]);
});

test('読めない答えは、終了コード 5 で読めない文を出し、承認を書かない。決めてもらう指摘は、案の番号か勧める案でが要る', { skip: AJV_SKIP }, () => {
  const c = made([3], [7]);
  const x = answer(c, 'よろしく');
  assert.equal(x.status, 5);
  // 読めない文が、そのまま出ることを確かめるため
  assert.match(x.stdout, /読み取れない返事: よろしく/);
  assert.equal(fs.existsSync(c.sel), false);
  const y = answer(c, '99 を直して');
  assert.equal(y.status, 5);
  // 一覧にない番号が出ることを確かめるため
  assert.match(y.stdout, /一覧にない番号: 99/);
  assert.equal(answer(c, '全部直して').status, 5);
  const z = answer(c, '全部直して。決めてもらう指摘は、勧める案で');
  assert.equal(z.status, 0, z.stderr);
  assert.equal(readJson(c.sel).承認[0].勧める案で, true);
  assert.deepEqual(readJson(c.sel).承認[0].fix.at(-1).plan, 1);
});

test('前の HTML が保存した形の承認(欄「選んだもの」がない)と、一覧の版が合わない承認と、指紋と規則を持たない承認と、番号と指紋が食い違う承認は、使わずに、標準出力の 1 行目に理由を出して聞く。記録は変えない', { skip: AJV_SKIP }, () => {
  const c = made();
  const old = approvalOf(c);
  delete old.選んだもの;
  for (const [a, why] of [[old, '欄「選んだもの」がない'], [approvalOf(c, { 一覧の版: '0'.repeat(64) }), '一覧の名前か一覧の版が、今の一覧'], [approvalOf(c, { 一覧: '調べ直しの結果.json' }), '一覧の名前か一覧の版が、今の一覧'],
    [approvalOf(c, { fix: [{ number: 1 }] }), '指紋と規則の番号を持たない'], [approvalOf(c, { fix: [{ ...point(c.r.listFile, 1), number: 2 }] }), '同じ指摘を指さない'], [approvalOf(c, { fix: [{ ...point(c.r.listFile, 1), number: 99 }] }), '同じ指摘を指さない']]) {
    put(c, a);
    const x = req(c);
    assert.equal(x.status, 7, x.stderr);
    const first = x.stdout.split('\n')[0];
    assert.ok(first.startsWith('前の承認は使わない: ') && first.includes(why), first);
    assert.ok(x.stdout.split('\n')[1].startsWith('直す指摘の番号を、'));
    assert.deepEqual(readJson(c.sel), { 承認: [a] });
  }
  // 使わない承認があとにあっても、使える承認を使い、標準出力は依頼の文だけにする
  put(c, approvalOf(c), old);
  const x = req(c);
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, `${slash(c.w.results)} の指摘を直して。\n`);
  // 使わない承認だけの記録にも、消さずに追記する
  put(c, old);
  assert.equal(answer(c, '1 を直して').status, 0);
  assert.deepEqual(readJson(c.sel).承認[0], old);
  assert.equal(readJson(c.sel).承認.length, 2);
});

test('「一覧の版: 」の行が今の一覧の版と合わない文は、使わずに終了コード 5 で理由を出し、合う文は承認にする', { skip: AJV_SKIP }, () => {
  const c = made();
  const version = listVersion(fs.readFileSync(c.r.listFile)).slice(0, 12);
  const text = (v) => `${slash(c.w.results)} の指摘を直して。\n一覧の版: ${v}\n1 を直して。\n2 は直さない(あとで 3 件(仮)。見る)。\n`;
  for (const v of ['0'.repeat(12), version.slice(0, 5), '']) {
    const x = answer(c, text(v));
    assert.equal(x.status, 5, v);
    assert.ok(x.stdout.includes('今の一覧の版') && x.stdout.includes('指摘の一覧.html'));
    assert.equal(fs.existsSync(c.sel), false);
  }
  const x = answer(c, text(version));
  assert.equal(x.status, 0, x.stdout + x.stderr);
  assert.deepEqual([readJson(c.sel).承認[0].fix, readJson(c.sel).承認[0].skip], [[point(c.r.listFile, 1)], [point(c.r.listFile, 2, { reason: 'あとで 3 件(仮)。見る' })]]);
});

test('形に合わない記録は、番号なしでも答えの文でも、書き換えずに終了コード 1 で、記録を移す手順を出す', { skip: AJV_SKIP }, () => {
  const c = made();
  fs.writeFileSync(c.sel, '{"承認": 1}');
  for (const x of [req(c), answer(c, '1 を直して')]) {
    assert.equal(x.status, 1);
    assert.match(x.stderr, TWO_LINES);
    assert.ok(x.stderr.includes('別のフォルダに移してから'));
  }
  assert.equal(fs.readFileSync(c.sel, 'utf8'), '{"承認": 1}');
});

test('これまで手で確かめていた外れ(版が 12 桁、確かめの印の欄、ない案)は、終了コード 1 の外れになる', { skip: AJV_SKIP }, () => {
  const c = made();
  const approval = approvalOf(c);
  const version = approval.一覧の版;
  const attempt = (a) => { fs.writeFileSync(c.sel, JSON.stringify({ 承認: [a] })); return req(c); };
  assert.equal(attempt({ ...approval, 一覧の版: version.slice(0, 12) }).status, 1);
  assert.equal(attempt({ ...approval, 確かめの印: 'abcd1234' }).status, 1);
  assert.equal(attempt({ ...approval, fix: [point(c.r.listFile, 1, { plan: 3 })] }).status, 1);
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
  assert.deepEqual([sel.承認[0].一覧, sel.承認[0].fix, sel.承認[0].勧める案で, sel.承認[0].選んだもの], ['調べ直しの結果.json', [point(path.join(c.w.results, '調べ直し-2', '調べ直しの結果.json'), 2)], true, 'checking-ui-against-design-md の step 9-7']);
  assert.equal(run('make-fix-request.mjs', c.w.results, '2').status, 0);
  assert.equal(readJson(path.join(c.w.results, '調べ直し-2', '直す指摘の選択.json')).承認.length, 1);
});

test('直す対象の一覧は、調べ直しの回の数が最も大きいもので、10 回目を 2 回目より新しいとする', { skip: AJV_SKIP }, () => {
  const c = made();
  // 回の数を、文字の順でなく数の大きさで比べることを確かめるため、10 を途中に置く
  for (const n of [2, 10, 9]) { fs.mkdirSync(path.join(c.w.results, `調べ直し-${n}`)); fs.writeFileSync(path.join(c.w.results, `調べ直し-${n}`, '調べ直しの結果.json'), '{}'); }
  assert.equal(targetList(c.w.results).dir, path.join(c.w.results, '調べ直し-10'));
});

test('数字でない引数、--answer-file のあとのパスがない呼び出し、番号と一緒の呼び出し、ない答えの文のファイル、前の --answer、一覧がないフォルダは終了コード 2 で、標準エラーが 2 行', { skip: AJV_SKIP }, () => {
  const c = made();
  for (const args of [[c.w.results, 'abc'], [c.w.results, '--answer-file'], [c.w.results, '--answer-file', c.w.design, '2'], [c.w.results, '--answer-file', path.join(c.w.base, 'ない.txt')], [c.w.results, '--answer', '全部直して'], [path.join(c.w.base, 'ない')], []]) {
    const x = run('make-fix-request.mjs', ...args);
    assert.equal(x.status, 2, args.join(' '));
    assert.match(x.stderr, TWO_LINES);
  }
});

test('一覧が画面のパスを持つときは、依頼の文の 2 行目に「画面のパス: 」を足し、持たないときは足さない', { skip: AJV_SKIP }, () => {
  const c = made([3], [], ['/app/orders/search', '/admin/users']);
  const x = answer(c, '1 を直して');
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, `${c.w.results.split(path.sep).join('/')} の指摘を直して。\n画面のパス: /app/orders/search /admin/users\n`);
  const plain = made([3]);
  assert.equal(answer(plain, '1 を直して').stdout, `${plain.w.results.split(path.sep).join('/')} の指摘を直して。\n`);
});

test('番号を渡して、残りが値の要る指摘だけのときは、終了コード 6 で値を添える頼み方を出し、承認を書かない', { skip: AJV_SKIP }, () => {
  const c = made([3]);
  fs.writeFileSync(path.join(c.w.results, '直した行.json'), JSON.stringify({ target: c.r.listFile, fixed_numbers: [1], files: [{ path: path.join(c.w.proj, 'a.css'), file: 'a.css', lines: [[12, 12]] }] }));
  const r2 = round(c.w, { recheck: true });
  assert.equal(checkAndWrite(c.w, r2, [finding(c.w, 'Colors-01', 12, { fix_after: 'x12: v12; maxlength="20"' })]).status, 0);
  assert.equal(renderAll(c.w, r2).status, 0);
  const x = req(c, '2');
  assert.equal(x.status, 6, x.stdout + x.stderr);
  assert.ok(x.stdout.includes('「2 は (値) で直して」'), x.stdout);
  assert.equal(fs.existsSync(path.join(r2.target, '直す指摘の選択.json')), false);
});

test('想定外の誤りは、終了コード 2 と標準エラーの 2 行で終わる', { skip: AJV_SKIP }, () => {
  const c = made();
  // 一覧の版を計算する処理が誤りを投げるようにして、想定外の誤りを起こす
  const breaker = path.join(c.w.base, '誤りを起こす.cjs');
  fs.writeFileSync(breaker, "require('node:crypto').createHash = () => { throw new Error('壊した'); };");
  const x = spawnSync(process.execPath, ['--require', breaker, path.join(SCRIPTS, 'make-fix-request.mjs'), c.w.results], { encoding: 'utf8' });
  assert.equal(x.status, 2, x.stderr);
  assert.match(x.stderr, TWO_LINES);
  assert.ok(x.stderr.includes('想定外の誤り'));
});

test('シンボリックリンク越しに実行しても、同じ質問の文を出す', { skip: AJV_SKIP }, () => {
  const c = made();
  const link = path.join(c.w.base, 'リンク');
  fs.symlinkSync(SCRIPTS, link, 'dir');
  const x = spawnSync(process.execPath, [path.join(link, 'make-fix-request.mjs'), c.w.results], { encoding: 'utf8' });
  assert.equal(x.status, 7, x.stderr);
  assert.equal(x.stdout, req(c).stdout);
});
