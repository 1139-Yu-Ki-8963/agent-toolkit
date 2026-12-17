#!/usr/bin/env node
// 目的: list-report.mjs と write-list-md.mjs と write-list-files.mjs が、一時フォルダのファイルから、雛形の章が並ぶ一覧の Markdown(check-list-md.mjs の確かめに通る)と、画面「直す指摘を選ぶ」と保存のボタンを持ち、外のファイルを読まず、埋めた script が node --check を通る 1 ファイルの HTML を書くことと、勧める案の理由、複数行のコード、調べ直しの 2 つの章を確かめる(例の値は架空)
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の list-report.mjs、write-list-md.mjs、write-list-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildModel, renderMd, renderHtml, recommendReason, unverifiedRules, ListError } from '../list-report.mjs';
import { FIRST_CHAPTERS, RECHECK_CHAPTERS } from '../check-list-md.mjs';
import { listVersion, selectionKey, fnv } from '../reply-mark.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const run = (name, ...a) => spawnSync(process.execPath, [path.join(here, '..', name), ...a], { encoding: 'utf8' });
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'list-report-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
let n = 0;

const finding = (number, extra = {}) => ({ number, weight: '直す', single: false, rule_id: 'Colors-01', rule_line: 34, rule_viewpoint: 'Colors-01: 色の比は 4.5:1 以上とする', rule_quote: '色の比は 4.5:1 以上とする', file: 'src/a.css', line: number, line_end: number, quote: 'color: #999;', occurrence: 1, problem: '比が低い。', fix_before: 'color: #999;', fix_after: 'color: #111;', fix_reason: '理由', decision_needed: false, checked_by: ['code'], kind: 'replace', ...extra });
const RANK = { number: 2, recommended: 2, options: [{ option: 1, uses_known_values: false, changes_design_md: false, ratio: null, ratio_ok: null }, { option: 2, uses_known_values: true, changes_design_md: false, ratio: 7.1, ratio_ok: true }] };

// 一時フォルダ(確定した入力など)と結果のフォルダを作る
function make({ recheck = false, list, compared = null, input = {}, urls = [], measured = null } = {}) {
  const root = path.join(base, `c${++n}`);
  const tmp = path.join(root, 'tmp');
  const res = path.join(root, 'res');
  const out = recheck ? path.join(res, '調べ直し-2') : res;
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  const w = (dir, name, v) => fs.writeFileSync(path.join(dir, name), typeof v === 'string' ? v : JSON.stringify(v));
  w(tmp, '確定した入力.json', { 調べ直しか: recheck ? '調べ直し' : '最初の照合', 調べ直しの回: recheck ? 2 : null, 'DESIGN.md のパス': '/work/app/DESIGN.md', 'DESIGN.md の版': 'abc', '前の回の DESIGN.md の版': recheck ? 'old' : null, 調べる範囲: 'src/', 入口のファイルか: '入口のファイルでない', '画面の URL の一覧': urls, プロジェクトのフォルダ: '/work/app', 結果のフォルダ: res, 書く先のフォルダ: out, 直した画面のファイルの一覧: ['/work/app/src/a.css'], '前の回の一覧の json': `${res}/指摘の一覧.json`, ...input });
  w(tmp, '画面のファイルと当てる節の組.json', [{ file: '/work/app/src/a.css', sections: ['Colors'] }, { file: '/work/app/src/b.tsx', sections: ['Colors'] }]);
  w(tmp, 'DESIGN.mdの規則の一覧.json', { rules: [{ id: 'Colors-01', section: 'Colors', where: 'コード', text: '色の比', pass_example: 'a', fail_example: 'b' }, { id: 'Motion-01', section: 'Motion', where: '画面', text: 'ゆっくり動く', pass_example: 'a', fail_example: 'b' }, { id: 'Layout-01', section: 'Layout', where: 'コードと画面', text: '余白', pass_example: 'マウスを乗せたとき', fail_example: 'b' }], tokens: {}, mismatches: ['見出し「## Overview」がない。'] });
  w(tmp, '外した指摘.json', [{ rule_id: 'Colors-01', file: 'src/b.tsx', line: 3, problem: '文に <div> がある', undefined_vars: ['--x'] }]);
  w(tmp, '勧める案.json', [RANK]);
  if (compared) w(tmp, '突き合わせた結果.json', compared);
  if (measured) w(tmp, '測った値.json', measured);
  w(out, recheck ? '調べ直しの結果.json' : '指摘の一覧.json', list);
  return { tmp, out, res };
}
const FIRST_LIST = [finding(1, { related_rules: [{ rule_id: 'Colors-02', rule_line: 40, rule_viewpoint: 'Colors-02: x', rule_quote: 'q', weight: '直す', problem: '別の問題' }], same_place_numbers: [2] }), finding(2, { decision_needed: true, fix_before: '.a {\n  color: #999;\n}', fix_after: ['color: var(--a);', '.a {\n  color: #111;\n}'] })];
const chapters = (md) => md.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.slice(3));

test('最初の照合の一覧の Markdown は、雛形の章が並び、複数行のコードと勧める案の理由と問題の文を持ち、check-list-md の確かめに通る', () => {
  const c = make({ list: FIRST_LIST });
  const r = run('write-list-md.mjs', c.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').at(-1)), { 指摘の数: 2, 決めてもらうことの数: 1 });
  const md = fs.readFileSync(path.join(c.tmp, '一覧の中身.md'), 'utf8');
  assert.deepEqual(chapters(md), FIRST_CHAPTERS);
  assert.ok(md.includes('- 同じ直しで合う規則: Colors-02(DESIGN.md の 40 行目)「q」。問題: 別の問題'));
  assert.ok(md.includes('**2. Colors-01 `src/a.css:2` の直し方を決める**'));
  assert.ok(md.includes('- 案 2: 次のコード 2\n  次のコード 2:\n  ```\n  .a {'));
  assert.ok(md.includes('- 勧める案と理由: 案 2。(a) 定義のある値だけを使う案は 案 2、使わない案は 案 1。(c) の比: 案 2 は 7.1:1'));
  assert.ok(!md.includes('頼る指摘'));
  assert.ok(md.includes('`<div>`'), '文の中の山かっこはコードにする');
  assert.ok(md.includes('- Motion-01: 画面の URL がない'));
});

test('write-list-files.mjs は、Markdown と HTML を書く先に書き、「書いた: <パス>」の行を Markdown、HTML の順に出す', () => {
  const c = make({ list: FIRST_LIST });
  assert.equal(run('write-list-md.mjs', c.tmp).status, 0);
  const r = run('write-list-files.mjs', c.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), [`書いた: ${c.res}/指摘の一覧.md`, `書いた: ${c.res}/指摘の一覧.html`]);
  assert.equal(fs.readFileSync(path.join(c.res, '指摘の一覧.md'), 'utf8'), fs.readFileSync(path.join(c.tmp, '一覧の中身.md'), 'utf8'));
});

test('HTML は、画面「直す指摘を選ぶ」と保存のボタンを持ち、外を読む要素を持たず、script が node --check を通る', () => {
  const c = make({ list: FIRST_LIST });
  run('write-list-md.mjs', c.tmp);
  run('write-list-files.mjs', c.tmp);
  const html = fs.readFileSync(path.join(c.res, '指摘の一覧.html'), 'utf8');
  assert.match(html, /id="select"[^>]*><h2>直す指摘を選ぶ<\/h2>/);
  assert.match(html, /<button class="so-btn-primary" id="save" type="button">選んだ結果を保存<\/button>/);
  assert.equal((html.match(/<link\b/gi) ?? []).length, 0);
  assert.equal((html.match(/<script\b[^>]*\bsrc\s*=/gi) ?? []).length, 0);
  assert.ok(html.includes('この HTML と同じフォルダに'));
  // 左のメニューに、画面「直す指摘を選ぶ」と、章と、指摘の 1 件ずつがある
  assert.ok(html.includes('<a href="#select">直す指摘を選ぶ</a>'));
  assert.ok(html.includes('<a href="#ch3-1"') && html.includes('<a href="#ch3-2"'));
  // 埋めた script
  const scripts = [...html.matchAll(/<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 1);
  const file = path.join(c.res, 'app.js');
  fs.writeFileSync(file, scripts[0]);
  const check = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
  // 一覧の版と一覧の名前を埋めている
  const data = JSON.parse(html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.listName, '指摘の一覧.json');
  assert.equal(data.listVersion, listVersion(fs.readFileSync(path.join(c.res, '指摘の一覧.json'))));
  assert.equal(data.findings.length, 2);
  assert.equal(data.findings[1].recommended, 2);
});

test('HTML の script は、選択のファイルを作り、確かめの印が reply-mark.mjs の計算と同じになる(DOM の小さな偽物で動かす)', () => {
  const c = make({ list: FIRST_LIST });
  run('write-list-md.mjs', c.tmp);
  run('write-list-files.mjs', c.tmp);
  const html = fs.readFileSync(path.join(c.res, '指摘の一覧.html'), 'utf8');
  const code = [...html.matchAll(/<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)][0][1];
  const data = html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1];
  const els = {};
  const radios = {};
  const mk = () => ({ attrs: {}, children: [], value: '', checked: false, className: '', textContent: '', setAttribute(k, v) { this.attrs[k] = v; if (k === 'id') els[v] = this; if (k === 'value') this.value = v; if (this.attrs.type === 'radio' && this.attrs.name && this.attrs.value) (radios[this.attrs.name] ??= []).push(this); }, getAttribute(k) { return this.attrs[k]; }, appendChild(x) { this.children.push(x); return x; }, addEventListener(e, f) { this.on = f; }, click() { this.clicked = true; }, removeChild() {} });
  for (const id of ['form', 'msg', 'save']) els[id] = mk();
  els.data = { textContent: data };
  const doc = {
    getElementById: (id) => els[id],
    createElement: () => mk(),
    createTextNode: (t) => ({ t }),
    querySelectorAll: (sel) => (sel === 'main section' ? [{ id: 'select', className: '' }] : []),
    querySelector: (sel) => (radios[sel.match(/name="(d\d+)"/)[1]] ?? []).find((r) => r.checked) ?? null,
    body: mk(),
  };
  const win = { addEventListener() {}, selectionText: undefined };
  const modFile = path.join(c.res, 'app-module.cjs');
  fs.writeFileSync(modFile, `module.exports = function (document, window, location, URL, Blob) {\n${code}\n};\n`);
  createRequire(import.meta.url)(modFile)(doc, win, { hash: '' }, { createObjectURL: () => 'blob:x' }, class {});
  const choose = (name, value) => radios[name].forEach((r) => { r.checked = r.attrs.value === value; });
  // 直さないのに理由が空のときは、誤りを出して止まる
  choose('d2', 'skip');
  els.save.on();
  assert.match(els.msg.textContent, /直さない指摘 2 の理由が空です/);
  assert.equal(win.selectionText, undefined);
  // 理由の丸括弧は、かぎ括弧に替わる
  els.r2.value = '(あとで) 直す';
  els.save.on();
  let sel = JSON.parse(win.selectionText);
  assert.deepEqual([sel.fix, sel.skip, sel.plans], [[1], [{ number: 2, reason: '「あとで」 直す' }], {}]);
  assert.equal(sel.一覧, '指摘の一覧.json');
  assert.equal(sel.一覧の版, listVersion(fs.readFileSync(path.join(c.res, '指摘の一覧.json'))));
  assert.equal(sel.確かめの印, fnv(selectionKey([1], [2], {})));
  // 案を選んで直す
  choose('d2', 'fix');
  els.p2.value = '1';
  els.save.on();
  sel = JSON.parse(win.selectionText);
  assert.deepEqual([sel.fix, sel.skip, sel.plans], [[1, 2], [], { 2: 1 }]);
  assert.equal(sel.確かめの印, fnv(selectionKey([1, 2], [], { 2: 1 })));
  assert.equal(els.p2.children.filter((o) => o.selected).length, 1);
});

test('調べ直しの一覧は、新しく出た指摘を 2 つの章に分け、残っている行に not_found_again の文を追加し、件数のまとめを 2 行にする', () => {
  const list = [
    finding(2, { status: '残っている', not_found_again: true, previous_numbers: [4] }),
    finding(5, { status: '新しく出た', fixed_line: true }),
    finding(6, { status: '新しく出た', fixed_line: false }),
  ];
  const compared = { fixed: [finding(1)], out_of_range: [], not_fix: [], rule_removed: [], remaining: [list[0]], new: [list[1], list[2]] };
  const c = make({ recheck: true, list, compared });
  const r = run('write-list-md.mjs', c.tmp);
  assert.equal(r.status, 0, r.stderr);
  const md = fs.readFileSync(path.join(c.tmp, '一覧の中身.md'), 'utf8');
  assert.deepEqual(chapters(md), RECHECK_CHAPTERS);
  assert.ok(md.includes('- 新しく出た(直しで書き換えた行): 1 件\n- 新しく出た(書き換えていない行): 1 件\n- 残り: 3 件'));
  assert.ok(md.includes('、前の回の番号 4 をまとめた、直していないが、今回の照合では見つからなかった'));
  assert.ok(md.includes('(前の回の版: old)'));
  assert.ok(md.includes('- 直した画面のファイル: src/a.css'));
  assert.ok(!md.includes('頼る指摘'));
  assert.equal(run('write-list-files.mjs', c.tmp).status, 0);
  assert.ok(fs.existsSync(path.join(c.out, '調べ直しの結果.html')));
});

test('調べ直しの一覧は、直さないと決めた箇所への別の決まりの指摘を、章と件数の行に出し、直す指摘を選ぶ画面には出さない', () => {
  const OTHER = '直さないと決めた箇所への、別の決まりの指摘';
  const list = [
    finding(2, { status: '残っている' }),
    finding(7, { status: OTHER, rule_id: 'Components-12', quote: '<div class="btn-area">', not_fix_rule: 'Layout-30', not_fix_reason: '全画面に効く共通の CSS のため' }),
  ];
  const compared = { fixed: [], out_of_range: [], not_fix: [], not_fix_other_rule: [list[1]], rule_removed: [], remaining: [list[0]], new: [] };
  const c = make({ recheck: true, list, compared });
  const r = run('write-list-md.mjs', c.tmp);
  assert.equal(r.status, 0, r.stderr);
  const md = fs.readFileSync(path.join(c.tmp, '一覧の中身.md'), 'utf8');
  assert.ok(md.includes(`- ${OTHER}: 1 件`));
  assert.ok(md.includes('今回: Components-12 / 前に直さないと決めた規則: Layout-30(理由: 全画面に効く共通の CSS のため)'), md);
  assert.equal(run('write-list-files.mjs', c.tmp).status, 0);
  const html = fs.readFileSync(path.join(c.out, '調べ直しの結果.html'), 'utf8');
  const data = JSON.parse(html.match(/<script type="application\/json" id="data">(.*?)<\/script>/s)[1]);
  assert.deepEqual(data.findings.map((f) => f.number), [2]);
  assert.ok(html.includes(`<h2>${OTHER}</h2>`));
});

test('勧める案の理由は、勧める案とほかの案の値が違う最初の観点を書き、どれも同じときは番号の小さい案が先になったと書く', () => {
  assert.equal(recommendReason(RANK), '(a) 定義のある値だけを使う案は 案 2、使わない案は 案 1。(c) の比: 案 2 は 7.1:1');
  const same = { recommended: 1, options: [{ option: 1, uses_known_values: true, changes_design_md: false, ratio: null, ratio_ok: null }, { option: 2, uses_known_values: true, changes_design_md: false, ratio: null, ratio_ok: null }] };
  assert.equal(recommendReason(same), '(a)、(b)、(c) で案の差がないので、案の番号の小さい案が先になった');
  const b = { recommended: 2, options: [{ option: 1, uses_known_values: true, changes_design_md: true, ratio: null, ratio_ok: null }, { option: 2, uses_known_values: true, changes_design_md: false, ratio: null, ratio_ok: null }] };
  assert.match(recommendReason(b), /^\(b\) DESIGN\.md を書き換えない案は 案 2、書き換える案は 案 1$/);
  const cc = { recommended: 1, options: [{ option: 1, uses_known_values: true, changes_design_md: false, ratio: 5, ratio_ok: true }, { option: 2, uses_known_values: true, changes_design_md: false, ratio: 3, ratio_ok: false }] };
  assert.equal(recommendReason(cc), '(c) 色の比が 4.5:1 以上の案は 案 1、4.5:1 より低い案は 案 2。(c) の比: 案 1 は 5:1、案 2 は 3:1');
});

test('画面で確かめていない規則は、URL がないとき、開いたあとに出る部品、動き、色の比が決まらないときの理由を書く', () => {
  const model = (urls, measured = []) => ({ input: { '画面の URL の一覧': urls }, measured, design: { rules: [{ id: 'Layout-01', section: 'Layout', where: 'コードと画面', text: '余白', pass_example: 'マウスを乗せたとき', fail_example: 'b' }, { id: 'Motion-01', section: 'Motion', where: '画面', text: 'ゆっくり', pass_example: 'a', fail_example: 'b' }, { id: 'Colors-05', section: 'Colors', where: '画面', text: '文字と背景の色の比は 4.5:1 以上', pass_example: 'a', fail_example: 'b' }, { id: 'Colors-06', section: 'Colors', where: 'コード', text: 'x', pass_example: 'a', fail_example: 'b' }] } });
  assert.deepEqual(unverifiedRules(model([])).map((t) => t.split(':')[0]), ['Layout-01', 'Motion-01', 'Colors-05']);
  const withUrl = unverifiedRules(model(['http://localhost/'], [{ contrast: [{ ratio: null }] }]));
  assert.deepEqual(withUrl.map((t) => t.split(':')[0]), ['Layout-01', 'Motion-01', 'Colors-05']);
  assert.match(withUrl[0], /開いたあとに出る部品/);
  assert.match(withUrl[1], /動き/);
  assert.match(withUrl[2], /色の比が決まらない/);
  assert.equal(unverifiedRules(model(['http://localhost/'], [{ contrast: [{ ratio: 5 }] }])).length, 2);
});

test('読めないファイルがあるときは ListError で、write-list-md.mjs は終了コード 2 と標準エラーの 2 行', () => {
  const c = make({ list: [] });
  fs.rmSync(path.join(c.tmp, '勧める案.json'));
  assert.throws(() => buildModel(c.tmp), ListError);
  const r = run('write-list-md.mjs', c.tmp);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  assert.equal(run('write-list-md.mjs').status, 2);
});

test('指摘が 0 件の一覧は、章「指摘」と章「決めてもらうこと」が「なし」で、HTML は 0 件と書く', () => {
  const c = make({ list: [] });
  assert.equal(run('write-list-md.mjs', c.tmp).status, 0);
  const model = buildModel(c.tmp);
  const md = renderMd(model);
  assert.ok(md.includes('## 指摘\n\nなし'));
  assert.ok(md.includes('## 合格\n\n- src/a.css\n- src/b.tsx'));
  assert.ok(renderHtml(model).includes('指摘は 0 件です。'));
});
