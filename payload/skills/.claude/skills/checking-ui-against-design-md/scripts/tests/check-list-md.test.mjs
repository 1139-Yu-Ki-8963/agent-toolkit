#!/usr/bin/env node
// 目的: check-list-md.mjs が、write-list-md.mjs が書いた一覧の中身.md(最初の照合と調べ直し)を合格とし、題、章の並び、DESIGN.md の版、指摘の塊の数と番号、決めてもらうことの番号と勧める案、直し方の案を出せなかった箇所の数、当たらなくなった直さない記録の数、山かっこの空欄の残りが、一覧の JSON(SARIF)と合わないときに終了コード 1 で止まることと、references/指摘の一覧の形.md の雛形と章の並びが同じことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-list-md.mjs、2 つ上の references/指摘の一覧の形.md、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIRST_TITLE, FIRST_CHAPTERS, RECHECK_CHAPTERS, CODE_PLACEHOLDERS, markFences, splitCode, parse } from '../check-list-md.mjs';
import { world, round, finding, checkAndWrite, run as runScript } from './helper.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const reference = path.join(here, '..', '..', 'references', '指摘の一覧の形.md');
const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
const TWO_LINES = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;

// 一覧の中身.md まで流した最初の照合(2 件。2 件目は決めてもらう指摘)
function firstRound() {
  const w = world('check-list-md');
  worlds.push(w);
  const r = round(w);
  const choice = finding(w, 'Colors-02', 5, { decision_needed: true, fix_after: ['案 1 の文', '案 2 の文'] });
  const out = checkAndWrite(w, r, [finding(w, 'Colors-01', 3), choice]);
  assert.equal(out.status, 0, out.stderr);
  for (const s of [['rank-options.js', '--findings', path.join(r.tmp, '一覧の指摘.json'), '--design', w.design, '--css-vars', path.join(r.tmp, 'CSSの変数.json'), '--out', path.join(r.tmp, '勧める案.json')], ['write-list-md.mjs', r.tmp]]) assert.equal(runScript(...s).status, 0);
  return { w, r, mdFile: path.join(r.tmp, '一覧の中身.md') };
}
const check = (tmp) => spawnSync(process.execPath, [path.join(here, '..', 'check-list-md.mjs'), tmp], { encoding: 'utf8' });
const mutate = (c, from, to) => { fs.writeFileSync(c.mdFile, fs.readFileSync(c.mdFile, 'utf8').replace(from, to)); return check(c.r.tmp); };
const fails = (res, word) => { assert.equal(res.status, 1, res.stderr); assert.match(res.stderr, TWO_LINES); assert.ok(res.stderr.includes(word), `${word} を含む: ${res.stderr}`); };

test('書いた一覧の中身.md は合格で、件数の JSON を最後の行に出す', () => {
  const c = firstRound();
  const res = check(c.r.tmp);
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(JSON.parse(res.stdout.trim().split('\n').at(-1)), { 指摘の数: 2, 決めてもらうことの数: 1 });
});

test('題が雛形と違うときは 1', () => fails(mutate(firstRound(), '# 指摘の一覧\n', '# 一覧\n'), '1 行目の題'));

test('章が足りないか、章の順が違うときは 1', () => {
  fails(mutate(firstRound(), '## 合格\n', '## 合否\n'), '章の見出しの並び');
});

test('DESIGN.md の版が確定した入力と違うときは 1', () => fails(mutate(firstRound(), /- DESIGN.md の版: .*/, '- DESIGN.md の版: 0000'), 'DESIGN.md の版'));

test('指摘の塊の番号が一覧の JSON と違うときは 1', () => fails(mutate(firstRound(), '**1. 直す**', '**9. 直す**'), '塊の番号'));

test('指摘の塊の重さが一覧の JSON と違うときは 1', () => fails(mutate(firstRound(), '**1. 直す**', '**1. できれば直す**'), '重さ'));

test('決めてもらうことの勧める案の番号が違うときは 1', () => fails(mutate(firstRound(), '- 勧める案と理由: 案 1。', '- 勧める案と理由: 案 2。'), '勧める案'));

test('直し方の案を出せなかった箇所の行の数が違うときは 1', () => fails(mutate(firstRound(), /## 直し方の案を出せなかった箇所\n\nなし/, '## 直し方の案を出せなかった箇所\n\n- Colors-01 `a.css:1` p'), '直し方の案を出せなかった箇所'));

test('当たらなくなった直さない記録の章が、一覧の件数と違うときは 1', () => fails(mutate(firstRound(), /## 当たらなくなった直さない記録\n\nなし/, '## 当たらなくなった直さない記録\n\n- 1. `a.css:1` `q` 規則: Colors-01(理由: r、決めた日: 2026-12-01)'), '当たらなくなった直さない記録'));

test('コードの外の空欄とバッククォートの中の雛形の空欄は 1、コードの中の <div> や <= は合格', () => {
  const c = firstRound();
  fails(mutate(c, '- 何が合わないか: 問題 3', '- 何が合わないか: <fix_after> が要る'), '山かっこの空欄');
  const d = firstRound();
  fails(mutate(d, '違反しているコードの引用: `x3: v3;`', '違反しているコードの引用: `<quote>`'), '雛形の空欄');
  const e = firstRound();
  assert.equal(mutate(e, '違反しているコードの引用: `x3: v3;`', '違反しているコードの引用: `<div> a <= b`').status, 0);
});

test('一覧の中身.md か一覧の JSON がないときと、一時フォルダのパスを渡さないときは 2', () => {
  const c = firstRound();
  fs.rmSync(c.mdFile);
  let res = check(c.r.tmp);
  assert.equal(res.status, 2);
  assert.match(res.stderr, TWO_LINES);
  res = spawnSync(process.execPath, [path.join(here, '..', 'check-list-md.mjs')], { encoding: 'utf8' });
  assert.equal(res.status, 2);
  assert.match(res.stderr, TWO_LINES);
});

test('フェンスの中の行は章にも塊にも数えず、コードの外の文とコードの中の文を分ける', () => {
  const md = '# t\n\n## 章 1\n\n````text\n## 偽の章\n````\n\n文 `<div>` 終わり\n';
  assert.deepEqual(markFences(md.split('\n')).filter(Boolean).length, 3);
  assert.deepEqual(parse(md).chapters.map((x) => x.name), ['章 1']);
  const { prose, code } = splitCode(md);
  assert.ok(!prose.includes('<div>') && code.includes('<div>'));
});

test('章の並びとバッククォートの中の空欄の名前が、references/指摘の一覧の形.md の 2 つの雛形と同じ', () => {
  const ref = fs.readFileSync(reference, 'utf8');
  const fences = [...ref.matchAll(/^````markdown\n([\s\S]*?)^````$/gm)].map((m) => m[1]);
  assert.equal(fences.length, 2);
  const heads = (t) => t.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.slice(3).trim());
  assert.equal(fences[0].split('\n')[0], FIRST_TITLE);
  assert.match(fences[1].split('\n')[0], /^# 調べ直しの結果\(<回> 回目\)$/);
  assert.deepEqual(heads(fences[0]), FIRST_CHAPTERS);
  assert.deepEqual(heads(fences[1]), RECHECK_CHAPTERS);
  const inCode = new Set(fences.join('\n').match(/`[^`\n]*`/g).flatMap((x) => x.match(/<[^<>]+>/g) ?? []));
  assert.deepEqual([...inCode].sort(), [...CODE_PLACEHOLDERS].sort());
});
