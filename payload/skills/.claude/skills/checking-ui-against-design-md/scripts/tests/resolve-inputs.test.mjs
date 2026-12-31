#!/usr/bin/env node
// 目的: resolve-inputs.mjs が、最初の突き合わせで既定の値と結果の置き場と結果のフォルダと DESIGN.md の版を決め、調べ直しで前の回の突き合わせの入力と回と前の回の一覧の json を読み、直さないと決めた箇所の一覧の行を読むことと、DESIGN.md がないとき、結果のフォルダが既にあるとき、前の回の一覧がないときに終了コード 1 と標準エラーの 2 行で止まることと、--request-file の依頼の文の語から、終わり方、直した画面のファイル、調べ直しか、入口のファイルかを決めることと、--cwd を作業のフォルダにすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の resolve-inputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCheckInputs, readNotFixEntries, readRequest, resultPlace, startedAt } from '../resolve-inputs.mjs';
import { fileQuote } from '../../../共通/scripts/fingerprint.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'resolve-inputs.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'resolve-inputs-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8', cwd });
const proj = path.join(tmp, 'my-app');
fs.mkdirSync(path.join(proj, 'ui-check-results'), { recursive: true });
fs.writeFileSync(path.join(proj, 'DESIGN.md'), '---\nname: t\n---\n');
const NOT_FIX = { 指摘の番号: 12, ファイル: 'sample.html', 行: 42, 引用: '<div class="btn-area">', 規則: 'Layout-30', 理由: '全画面に効く共通の CSS のため', 指紋: fileQuote('sample.html', '<div class="btn-area">'), 決めた日: '2026-12-01' };
const RECORDS = JSON.stringify({ 記録: [NOT_FIX], 場所の決まらない記録: [] });
fs.writeFileSync(path.join(proj, 'ui-check-results', '直さないと決めた箇所の一覧.json'), RECORDS);

test('部品の関数: 開始日時、結果の置き場、突き合わせの入力、直さないと決めた箇所の行', { skip: AJV_SKIP }, () => {
  assert.equal(startedAt(new Date(2026, 11, 4, 9, 5)), '2026-12-04-0905');
  assert.equal(resultPlace('/w/repo/app', '/w/repo'), path.join('/w', 'ui-check-results', 'repo', 'app'));
  assert.deepEqual(readCheckInputs(JSON.stringify({ runs: [{ properties: { プロジェクトのフォルダ: '/p', 'DESIGN.md のパス': 'DESIGN.md', 'DESIGN.md の版': 'aaa', 範囲: 'src', 入口のファイルか: true, 画面: [], 照合した画面のファイル: ['src/a.tsx'] } }] })), { プロジェクトのフォルダ: '/p', 'DESIGN.md': 'DESIGN.md', 'DESIGN.md の版': 'aaa', 範囲: 'src', 入口のファイルか: '入口のファイル', 画面: [], 照合した画面のファイル: ['src/a.tsx'] });
  assert.throws(() => readCheckInputs('[]'), (e) => e.code === 1);
  const at = (name, text) => { const f = path.join(tmp, name); fs.writeFileSync(f, text); return f; };
  assert.deepEqual(readNotFixEntries(at('n1.json', RECORDS)), [NOT_FIX]);
  assert.deepEqual(readNotFixEntries(at('n2.json', '')), []);
  assert.deepEqual(readNotFixEntries(at('n3.json', ' \n')), []);
  // 前の版の形(配列)と、必須の欄がない中身と、JSON でない中身は、形の確かめに合わず、終了コード 1 の中止になる
  for (const [name, text] of [['n4.json', '[]'], ['n5.json', '{"a":1}'], ['n6.json', '[1,']]) assert.throws(() => readNotFixEntries(at(name, text)), /合わない/);
});

test('直さないと決めた箇所の一覧.json は、読んだ配列を出し、ファイルが無いときと空のときは 0 件とし、壊れているときは終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  const p2 = path.join(tmp, 'p2');
  fs.mkdirSync(path.join(p2, 'ui-check-results'), { recursive: true });
  fs.writeFileSync(path.join(p2, 'DESIGN.md'), '---\nname: t\n---\n');
  const out = (...a) => run(p2, '--project', p2, ...a);
  assert.deepEqual(JSON.parse(out().stdout).直さないと決めた箇所の一覧, []);
  const file = path.join(p2, 'ui-check-results', '直さないと決めた箇所の一覧.json');
  fs.writeFileSync(file, '');
  assert.deepEqual(JSON.parse(out().stdout).直さないと決めた箇所の一覧, []);
  fs.writeFileSync(file, RECORDS);
  assert.deepEqual(JSON.parse(out().stdout).直さないと決めた箇所の一覧, [NOT_FIX]);
  fs.writeFileSync(file, '| 引用 | 規則 |');
  const bad = out();
  assert.equal(bad.status, 1);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(bad.stderr, /形に合わない/);
  fs.writeFileSync(file, JSON.stringify([NOT_FIX]));
  assert.equal(out().status, 1, '前の版の形(配列)は、形に合わない');
});

test('最初の突き合わせは、既定の値を入れ、結果のフォルダを置き場の下の開始日時にし、DESIGN.md の版を出す', { skip: AJV_SKIP }, () => {
  const r = run(proj, '--project', proj, '--screen', 'http://localhost:3000/login');
  assert.equal(r.status, 0, r.stderr);
  const x = JSON.parse(r.stdout);
  assert.equal(x.調べる範囲, 'プロジェクト全体');
  assert.equal(x.終わり方, '報告まで');
  assert.equal(x.調べ直しか, '最初の照合');
  assert.deepEqual(x['画面のパスの一覧'], ['http://localhost:3000/login']);
  // Windows の区切り(\)のパスも、/ の区切りにそろえて比べるため。
  assert.equal(x['DESIGN.md のパス'], path.join(proj, 'DESIGN.md').split(path.sep).join('/'));
  // 版が、SHA-256 の 16 進の 64 文字であることを確かめるため
  assert.match(x['DESIGN.md の版'], /^[0-9a-f]{64}$/);
  assert.ok(x.結果のフォルダ.startsWith(x.結果の置き場 + '/'));
  assert.equal(x.書く先のフォルダ, x.結果のフォルダ);
  assert.equal(x.直さないと決めた箇所の一覧.length, 1);
});

test('調べ直しは、前の回の突き合わせの入力を読み、回と前の回の一覧の json を決める', { skip: AJV_SKIP }, () => {
  const results = path.join(tmp, 'results', '2026-12-04-1030');
  fs.mkdirSync(path.join(results, '調べ直し-2'), { recursive: true });
  const list = (props) => JSON.stringify({ runs: [{ results: [], properties: props }] });
  fs.writeFileSync(path.join(results, '指摘の一覧.json'), list({ プロジェクトのフォルダ: proj, 'DESIGN.md のパス': 'DESIGN.md', 'DESIGN.md の版': 'a'.repeat(64), 範囲: 'src', 入口のファイルか: false, 画面: ['http://localhost:3000/'], 照合した画面のファイル: ['src/a.tsx', 'src/b.tsx'] }));
  fs.writeFileSync(path.join(results, '調べ直し-2', '調べ直しの結果.json'), list({ プロジェクトのフォルダ: proj, 'DESIGN.md のパス': 'DESIGN.md', 'DESIGN.md の版': 'b'.repeat(64), 範囲: 'src/pages', 入口のファイルか: false, 画面: [], 照合した画面のファイル: ['src/a.tsx'] }));
  const r = run(tmp, '--results', results, '--fixed', 'src/a.tsx');
  assert.equal(r.status, 0, r.stderr);
  const x = JSON.parse(r.stdout);
  // Windows の区切り(\)のパスも、/ の区切りにそろえて比べるため。
  assert.equal(x.プロジェクトのフォルダ, proj.split(path.sep).join('/'));
  assert.equal(x.調べ直しか, '調べ直し');
  assert.equal(x.調べ直しの回, 3);
  assert.ok(x.書く先のフォルダ.endsWith('/調べ直し-3'));
  assert.ok(x['前の回の一覧の json'].endsWith('/調べ直し-2/調べ直しの結果.json'));
  assert.equal(x['前の回の DESIGN.md の版'], 'b'.repeat(64));
  assert.equal(x.調べる範囲, 'src/pages');
  assert.deepEqual(x['画面のパスの一覧'], []);
  // Windows の区切り(\)のパスも、/ の区切りにそろえて比べるため。
  assert.deepEqual(x.前の回の照合した画面のファイルの一覧, [path.join(proj, 'src', 'a.tsx').split(path.sep).join('/')]);
});

test('DESIGN.md がない、結果のフォルダが既にある、前の回の一覧がないときは、終了コード 1 と 2 行', () => {
  for (const args of [['--project', proj, '--design', 'ない.md'], ['--project', proj, '--results', proj], ['--project', proj, '--recheck', '--results', path.join(tmp, 'ない')]]) {
    const r = run(proj, ...args);
    assert.equal(r.status, 1, args.join(' '));
    // 標準エラーが、理由と次にすることの行を持つことを確かめるため
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  }
  const r = run(proj, '--end', 'x');
  assert.equal(r.status, 2);
});

test('--after-fix は、終わり方を「直した行の直しまで」にし、--fixed なしと --end との組み合わせは終了コード 2', { skip: AJV_SKIP }, () => {
  const results = path.join(tmp, 'results', '2026-12-04-1030');
  const ok = run(tmp, '--recheck', '--after-fix', '--results', results, '--fixed', 'src/a.tsx');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).終わり方, '直した行の直しまで');
  assert.equal(JSON.parse(run(tmp, '--recheck', '--results', results, '--fixed', 'src/a.tsx').stdout).終わり方, '報告まで');
  for (const args of [['--recheck', '--after-fix', '--results', results], ['--recheck', '--after-fix', '--results', results, '--fixed', 'src/a.tsx', '--end', '修正まで']]) {
    const r = run(tmp, ...args);
    assert.equal(r.status, 2, args.join(' '));
    // 標準エラーが、理由と次にすることの行を持つことを確かめるため
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  }
});

test('--temp は、名前の合う一時フォルダを空にして 確定した入力.json を書き、標準出力も同じ中身を出す', { skip: AJV_SKIP }, () => {
  const results = path.join(tmp, 'results', '2026-12-04-1030');
  const temp = path.join(tmp, 'checking-ui-against-design-md-ab12');
  fs.mkdirSync(path.join(temp, '照合'), { recursive: true });
  fs.writeFileSync(path.join(temp, '照合', '1-1.json'), '[]');
  fs.writeFileSync(path.join(temp, 'まとめた指摘.json'), '[]');
  const r = run(tmp, '--recheck', '--results', results, '--fixed', 'src/a.tsx', '--temp', temp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(temp), ['確定した入力.json']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(temp, '確定した入力.json'), 'utf8')), JSON.parse(r.stdout));
});

test('--temp の誤りと、ほかの理由で止まるときは、フォルダの中身を残す', { skip: AJV_SKIP }, () => {
  const results = path.join(tmp, 'results', '2026-12-04-1030');
  const make = (name) => { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, '残す.json'), '[]'); return d; };
  const good = make('checking-ui-against-design-md-keep');
  const other = make('ほかのフォルダ');
  const link = path.join(tmp, 'checking-ui-against-design-md-link');
  fs.symlinkSync(other, link);
  const recheck = ['--recheck', '--results', results, '--fixed', 'src/a.tsx'];
  // 結果のフォルダを中に持つ一時フォルダ
  const holder = make('checking-ui-against-design-md-holder');
  fs.cpSync(results, path.join(holder, 'results'), { recursive: true });
  for (const [args, status, dir] of [
    [[...recheck, '--temp', other], 2, other],
    [[...recheck, '--temp', link], 2, other],
    [[...recheck, '--temp', path.join(tmp, 'checking-ui-against-design-md-none')], 2, good],
    [[...recheck, '--temp'], 2, good],
    [['--recheck', '--results', path.join(holder, 'results'), '--fixed', 'src/a.tsx', '--temp', holder], 2, holder],
    [[...recheck, '--temp', good, '--end', 'x'], 2, good],
    [['--recheck', '--results', path.join(tmp, 'ない'), '--temp', good], 1, good],
    [[...recheck, '--design', 'ない.md', '--temp', good], 1, good],
  ]) {
    const r = run(tmp, ...args);
    assert.equal(r.status, status, `${args.join(' ')}\n${r.stderr}`);
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/); // 標準エラーが 2 行だけかを見る
    assert.ok(fs.existsSync(path.join(dir, '残す.json')), args.join(' '));
  }
});

test('readRequest は、依頼の文の語の有無で、終わり方、直した画面のファイル、調べ直しか、語「入口」の有無を決める', () => {
  const base = { end: null, fixed: [], fixedNone: false, recheck: false, entryWord: false };
  for (const [text, over] of [
    ['DESIGN.md で画面を突き合わせて', {}],
    ['突き合わせて修正までやって', { end: '修正まで' }],
    ['直すまでやって', { end: '修正まで' }],
    ['報告までで止めて', { end: '報告まで' }],
    ['突き合わせて。修正まではしないで', {}],
    ['直すまではしなくてよい', {}],
    ['修正まで不要', {}],
    ['修正まではやらないで', {}],
    ['直すまではやらなくていい', {}],
    ['修正までは行わないで', {}],
    ['修正までは必要ない', {}],
    ['修正まではしません', {}],
    ['修正までは、しないで', {}],
    ['修正まではしないで、と前に言ったけれど、今回は修正まで', { end: '修正まで' }],
    ['修正までやって。ほかは変えないで', { end: '修正まで' }],
    ['修正までと書いたけれど、報告までにして', { end: '報告まで' }],
    ['/r を調べ直して。\nプロジェクトのフォルダ: /p\n直したファイル: /p/a b.tsx、 /p/c.css、/p/c.css\n続きの行', { fixed: ['/p/a b.tsx', '/p/c.css'], recheck: true }],
    ['/r を調べ直して。\r\n直したファイル: /p/a.tsx\r\n', { fixed: ['/p/a.tsx'], recheck: true }],
    ['/r を調べ直して。プロジェクトのフォルダ: /p 直したファイル: /p/a.tsx。', { fixed: ['/p/a.tsx'], recheck: true }],
    ['直したファイル: なし', { fixedNone: true, recheck: true }],
    ['前の回を調べ直して', { recheck: true }],
    ['入口の src/App.tsx を見て', { entryWord: true }],
  ]) assert.deepEqual(readRequest(text), { ...base, ...over }, text);
});

// 依頼の文のファイルを書く
const request = (name, text) => { const f = path.join(tmp, name); fs.writeFileSync(f, text); return f; };

test('--request-file と --cwd と --temp は、最初の実行で、一時フォルダの中の依頼の文を読んでから空にし、作業のフォルダを --cwd から決める', { skip: AJV_SKIP }, () => {
  const temp = path.join(tmp, 'checking-ui-against-design-md-first');
  fs.mkdirSync(temp);
  const file = path.join(temp, '依頼の文.txt');
  fs.writeFileSync(file, '突き合わせて修正までやって');
  // 止まるときは、依頼の文のファイルを残す
  assert.equal(run(tmp, '--request-file', file, '--cwd', proj, '--temp', temp, '--design', 'ない.md').status, 1);
  assert.deepEqual(fs.readdirSync(temp), ['依頼の文.txt']);
  const r = run(tmp, '--request-file', file, '--cwd', proj, '--temp', temp);
  assert.equal(r.status, 0, r.stderr);
  const x = JSON.parse(r.stdout);
  assert.deepEqual([x.終わり方, x.調べ直しか, x.直した画面のファイルの一覧, x.入口のファイルか], ['修正まで', '最初の照合', [], '入口のファイルでない']);
  // Windows の区切り(\)のパスも、/ の区切りにそろえて比べるため。
  assert.equal(x['DESIGN.md のパス'], path.join(proj, 'DESIGN.md').split(path.sep).join('/'));
  assert.deepEqual(fs.readdirSync(temp), ['確定した入力.json']);
  assert.equal(JSON.parse(run(tmp, '--request-file', request('既定.txt', '突き合わせて'), '--cwd', proj).stdout).終わり方, '報告まで');
});

test('--request-file の語「入口」は、調べる範囲がファイルのパスのときだけ使い、調べ直しで範囲がないときは前の回の値を使う', { skip: AJV_SKIP }, () => {
  fs.mkdirSync(path.join(proj, 'src'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'src', 'App.tsx'), 'x');
  const entry = (text, ...a) => { const r = run(tmp, '--request-file', request('入口.txt', text), '--cwd', proj, ...a); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout).入口のファイルか; };
  assert.equal(entry('入口の src/App.tsx を見て', '--range', 'src/App.tsx'), '入口のファイル');
  assert.equal(entry('src/App.tsx を見て', '--range', 'src/App.tsx'), '入口のファイルでない');
  assert.equal(entry('入口の src を見て', '--range', 'src'), '入口のファイルでない');
  assert.equal(entry('入口を見て'), '入口のファイルでない');
  const results = path.join(tmp, 'results', '入口の回');
  fs.mkdirSync(results, { recursive: true });
  fs.writeFileSync(path.join(results, '指摘の一覧.json'), JSON.stringify({ runs: [{ results: [], properties: { プロジェクトのフォルダ: proj, 'DESIGN.md のパス': 'DESIGN.md', 'DESIGN.md の版': 'a'.repeat(64), 範囲: 'src/App.tsx', 入口のファイルか: true, 画面: [], 照合した画面のファイル: ['src/App.tsx'] } }] }));
  assert.equal(entry('調べ直して', '--results', results), '入口のファイル');
  assert.equal(entry('src を調べ直して', '--results', results, '--range', 'src'), '入口のファイルでない');
});

test('--request-file の「直したファイル: 」は、調べ直しの直した画面のファイルになる', { skip: AJV_SKIP }, () => {
  const results = path.join(tmp, 'results', '2026-12-04-1030');
  for (const [text, fixed] of [['直したファイル: /p/a.tsx、/p/b.css', ['/p/a.tsx', '/p/b.css']], ['直したファイル: なし', []]]) {
    const r = run(tmp, '--request-file', request('調べ直し.txt', text), '--cwd', proj, '--results', results);
    assert.equal(r.status, 0, r.stderr);
    const x = JSON.parse(r.stdout);
    assert.deepEqual([x.調べ直しか, x.直した画面のファイルの一覧, x.終わり方], ['調べ直し', fixed, '報告まで']);
  }
});

test('--request-file と一緒に使えない引数、読めないか空の依頼の文、ない --cwd は、終了コード 2 と 2 行', () => {
  const ok = request('誤り.txt', '突き合わせて');
  for (const args of [
    ...[['--end', '修正まで'], ['--fixed', 'a.tsx'], ['--fixed-none'], ['--recheck'], ['--entry'], ['--after-fix']].map((a) => ['--request-file', ok, ...a]),
    ['--request-file'], ['--request-file', path.join(tmp, 'ない.txt')], ['--request-file', request('空.txt', ' \n')], ['--cwd', path.join(tmp, 'ないフォルダ')], ['--cwd', ok],
  ]) {
    const r = run(proj, ...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/); // 標準エラーが 2 行だけかを見る
  }
});
