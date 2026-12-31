#!/usr/bin/env node
// 目的: 決まり/部品の候補の確かめ.sql が、部品の候補の JSON の形の違いと、引用がそのファイルのその行にない候補を、終了コード 1 と直し方つきの標準エラーで止め、名前の根拠から名前を作り、集めた部品と重なる候補を外し、残った候補に番号を付けることと、「決まらない」があるとき、画面の見た目の現状調査結果.json が形に合わないとき、引数が足りないときに、終了コード 2 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/部品の候補の確かめ.sql、部品の候補の補助.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { collect } from '../collect-inventory.mjs';
import { candidateId, judge, run as rule } from './部品の候補の補助.mjs';
import { writeInventory } from '../../../共通/scripts/inventory-file.mjs';
import { CANDIDATES, writeFixture, writeMechanismFixture } from '../make-sample.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const project = writeMechanismFixture(writeFixture(path.join(tmp, 'p')));
// 集めた部品 ui_input[type=text] と同じ作りの名前になる、JS が組み立てる部品。
fs.writeFileSync(path.join(project, 'src', 'made.js'), "const b = document.createElement('ui_input');\nb.type = 'text';\n");
const results = path.join(tmp, 'results');
fs.mkdirSync(results);
// 書いた直後の形の確かめに Ajv が要るので、Ajv がない PC では書かない(この JSON を読むテストは、AJV_SKIP で飛ぶ)。
if (!AJV_SKIP) writeInventory(path.join(results, '画面の見た目の現状調査結果.json'), collect(project, '2026-01-15T09:00'));
const [good] = CANDIDATES.候補;
const goodEvidence = CANDIDATES.名前の根拠;
// 候補と、候補ごとの名前の根拠([行, 引用])の組から、部品の候補.json の中身を作る。
const listOf = (...pairs) => ({
  候補: pairs.map(([c]) => c),
  名前の根拠: pairs.flatMap(([c, evidence]) => (evidence ?? goodEvidence.map((e) => [e.行, e.引用])).map(([行, 引用]) => ({ ファイル: c.ファイル, 候補の行: c.行, 行, 引用 }))),
});
const check = (f, options) => rule('決まり/部品の候補の確かめ.sql', '候補', [`候補:=${f}`, `プロジェクト:=${project}`, `結果:=${results}`], options);
const run = (data) => {
  const f = path.join(tmp, '部品の候補.json');
  fs.writeFileSync(f, JSON.stringify(Array.isArray(data) ? data : { 名前の根拠: [], 決まらない: [], ...data }));
  fs.rmSync(path.join(tmp, '確かめた部品の候補.json'), { force: true });
  const r = check(f);
  return { r, out: r.status === 0 ? JSON.parse(fs.readFileSync(path.join(tmp, '確かめた部品の候補.json'), 'utf8')) : null };
};

test('合う候補は番号 1 から付けて残し、件数を標準出力に出す', { skip: AJV_SKIP }, () => {
  const { r, out } = run(listOf([good]));
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.deepEqual([o.確かめに合った候補の件数, o.外した候補の件数, o.聞く候補の件数, o.聞く候補の番号], [1, 0, 1, [1]]);
  assert.deepEqual(o.質問の文の一覧.map((q) => [q.組, q.答えの文のパス]), [[1, path.join(tmp, '候補への答え-1.txt')]]);
  // 識別と番号は中身から計算されるので、値でなく、形のファイルが決めた形だけを見る
  assert.match(out.候補[0].識別, /^c-[0-9a-f]{16}$/);
  assert.equal(out.候補[0].識別, candidateId(out.候補[0]), '識別は、ファイル、行、引用、名前だけから作る');
  assert.equal(out.候補[0].番号, 1);
  assert.equal(out.候補[0].名前, 'div.toast.toast-info');
});

// 引用の並びから、部品の作りの名前か、名前を作れない誤りを得る
const nameFrom = (quotes) => {
  // 引用のすべてが 1 行目にある、調べた範囲にないファイル
  fs.writeFileSync(path.join(project, 'a.js'), `x ${quotes.join(' ')}\n`);
  const f = path.join(tmp, '名前の候補.json');
  fs.writeFileSync(f, JSON.stringify({ 決まらない: [], ...listOf([{ ファイル: 'a.js', 行: 1, 引用: 'x', 部品と見た理由: 'x' }, quotes.map((q) => [1, q])]) }));
  const r = judge('決まり/部品の候補の確かめ.sql', { 動作: '候補', 候補: f, プロジェクト: project, 結果: results });
  return r.問題.length ? { 誤り: r.問題[0].理由 } : { 名前: r.出す物.書く[0].json.外した候補[0].名前 };
};
test('名前は、引用の決まった文字だけから作り、1 つに決まらない引用は誤りにする', { skip: AJV_SKIP }, () => {
  assert.equal(nameFrom(["document.createElement('button')", "b.type = 'submit'", "b.classList.add('btn', 'btn-main')"]).名前, 'button[type=submit].btn.btn-main');
  assert.equal(nameFrom(['<input type="text" class="field">']).名前, 'input[type=text].field');
  assert.equal(nameFrom(["document.createElement('hr')"]).名前, 'hr');
  for (const bad of [["el.className = 'a'"], ['document.createElement(tag)'], ["createElement('a')", "createElement('b')"], ["createElement('a')", "el.className = 'x ' + y"], ['<div class="a ${b}">']]) assert.ok(nameFrom(bad).誤り, bad.join());
});

test('名前の根拠が、行にないか、前後 10 行の外か、名前を決められないときは、終了コード 1', { skip: AJV_SKIP }, () => {
  for (const [line, quote] of [[2, "createElement('p')"], [30, "createElement('div')"], [3, "el.className = 'toast toast-info'"]]) {
    const { r } = run(listOf([good, [[line, quote]]]));
    assert.equal(r.status, 1, quote);
    // 理由の文を直してもテストが落ちないように、2 行の形だけを見る
    assert.match(r.stderr, /名前の根拠.+直し方.+\nユーザーが次にすること: .+/);
  }
});

test('候補がない行を指す根拠と、候補と違うファイルの根拠は、終了コード 1', { skip: AJV_SKIP }, () => {
  const base = listOf([good]);
  const more = (e) => ({ ...base, 名前の根拠: [...base.名前の根拠, e] });
  for (const [data, at] of [
    [more({ ...goodEvidence[0], 候補の行: 9 }), '/名前の根拠/2/候補の行'],
    [more({ ファイル: 'src/made.js', 候補の行: 3, 行: 1, 引用: 'createElement' }), '/名前の根拠/2/候補の行'],
  ]) {
    const { r } = run(data);
    assert.equal(r.status, 1, at);
    assert.ok(r.stderr.includes(at), r.stderr);
  }
});

test('「決まらない」が 1 件以上あるときは、その箇所を出して終了コード 2 で止まる', { skip: AJV_SKIP }, () => {
  const { r, out } = run({ ...listOf([good]), 決まらない: [{ ファイル: 'src/toast.js', 行: 4, 引用: 'el.textContent = text;', 理由: '問い 1 が決まらない' }] });
  assert.equal(r.status, 2);
  assert.equal(out, null);
  // 決まらない箇所の場所と、依頼の文に書く例が、2 行のそれぞれにあることを見る
  assert.match(r.stderr, /^理由: 部品かが決まらない箇所がある\(src\/toast\.js:4 問い 1 が決まらない\)。\nユーザーが次にすること: .*「src\/toast\.js:4 は部品とする」.*依頼の文に書いて、もう一度依頼する。/);
});

test('候補が 0 件でも、終了コード 0 で、件数は 0', { skip: AJV_SKIP }, () => {
  const { r } = run({ 候補: [] });
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).確かめに合った候補の件数, 0);
});

test('引用がその行にない候補は、終了コード 1 で止め、標準エラーに場所と直し方を出す(確かめた部品の候補.json は書かない)', { skip: AJV_SKIP }, () => {
  const { r, out } = run(listOf([{ ...good, 引用: 'ない文' }], [good]));
  assert.equal(r.status, 1);
  assert.equal(out, null);
  // 理由の行が、外れた欄の場所を挙げることを見る
  assert.match(r.stderr, /^理由: .+\/候補\/0\/引用.+\nユーザーが次にすること: .+/);
  assert.equal(fs.existsSync(path.join(tmp, '確かめた部品の候補.json')), false);
});

test('集めた部品と同じ場所の候補、同じ作りの名前の候補、調べた範囲にないファイルの候補を外す', { skip: AJV_SKIP }, () => {
  const { r, out } = run(listOf(
    [{ ...good, ファイル: 'src/order.html', 行: 8, 引用: '<button class="btn">' }, [[8, '<button class="btn">']]],
    [{ ...good, ファイル: 'src/made.js', 行: 1, 引用: "document.createElement('ui_input')" }, [[1, "document.createElement('ui_input')"], [2, "b.type = 'text'"]]],
    [{ ...good, ファイル: 'docs/mock.html', 行: 1, 引用: '<button class="mock">モック</button>' }, [[1, '<button class="mock">']]],
    [good],
  ));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out.候補.length, 1);
  assert.deepEqual(out.外した候補.map((x) => x.理由), ['collect-inventory.mjs が集めた部品と同じ場所', 'collect-inventory.mjs が集めた部品と同じ作りの名前', 'ファイルが調べた範囲にない']);
});

test('形が違う JSON は、終了コード 1 と標準エラーの 2 行(欄の場所と直し方を持つ)', { skip: AJV_SKIP }, () => {
  for (const bad of [{ 候補: [{ 名前: 'div' }] }, { 候補: [{ ...good, 名前: 'div.toast' }] }, { 候補: [{ ...good, 行: 0 }] }, { 余り: 1, 候補: [] }, { 候補: [{ ...good, 引用: '' }] }]) {
    const { r } = run(bad);
    assert.equal(r.status, 1, JSON.stringify(bad));
    // 理由の文を直してもテストが落ちないように、2 行の形だけを見る
    assert.match(r.stderr, /^理由: .+直し方.+\nユーザーが次にすること: .+/);
  }
  const { r } = run([]);
  assert.equal(r.status, 1);
});

test('画面の見た目の現状調査結果.json が形のファイルに合わないときは、使わずに終了コード 2 で止まる', { skip: AJV_SKIP }, () => {
  const file = path.join(results, '画面の見た目の現状調査結果.json');
  const text = fs.readFileSync(file, 'utf8');
  const inv = JSON.parse(text);
  delete inv.保留;
  fs.writeFileSync(file, JSON.stringify(inv));
  const { r } = run({ 候補: [good] });
  fs.writeFileSync(file, text);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /画面の見た目の現状調査結果\.json が形のファイルに合わない/);
});

test('Ajv 一式を読めないときは、入れてよいかを聞く step へ進む終了コード 8 になる', { skip: AJV_SKIP }, () => {
  const f = path.join(tmp, '部品の候補.json');
  fs.writeFileSync(f, JSON.stringify({ 決まらない: [], ...listOf([good]) }));
  const r = check(f, { env: { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(tmp, 'ない') } });
  assert.equal(r.status, 8);
  assert.match(r.stderr, /ユーザーが次にすること: 前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける/);
});

test('引数が足りないときは、終了コード 2', () => {
  assert.equal(rule('決まり/部品の候補の確かめ.sql', '候補', []).status, 2);
});
