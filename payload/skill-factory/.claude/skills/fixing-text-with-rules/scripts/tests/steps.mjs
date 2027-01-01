#!/usr/bin/env node
// 目的: テストが使う架空の文書と、スクリプトを step の順に流して途中の状態を作る関数を持つ
// 引数: なし
// 読むもの: 1 つ上のスクリプトと、2 つ上の references/委任の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: なし(テストが読み込む)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const SUBJECT = 'rule.md 文には主語を書く';
export const HEAD = '| ファイル:行 | 根拠 | 引用 | 違反の内容 | 直し方の案 |\n|---|---|---|---|---|\n';
export const DOC = '# 手順\n\n内容を確かめる。\n\n表を | で区切る。\n\n結果を送る。\n';

export function place(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-text-test-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const files = { 'rule.md': '# 規約\n', 'docs/a.md': DOC, 'docs/b.html': '<p>b</p>\n', 'docs/.hidden/c.md': 'c\n', 'docs/rules/d.md': 'd\n', 'docs/テスト計画書.md': 'e\n', 'docs/skill/SKILL.md': 's\n', 'docs/skill/references/f.md': 'f\n' };
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), text);
  }
  const tmp = path.join(root, 'work');
  fs.mkdirSync(tmp);
  const doc = `${root}/docs/a.md`;
  const put = (name, text) => fs.writeFileSync(path.join(tmp, name), typeof text === 'string' ? text : JSON.stringify(text));
  const read = (name) => fs.readFileSync(path.join(tmp, name), 'utf8');
  const run = (name, ...args) => spawnSync(process.execPath, [path.join(import.meta.dirname, '..', name), ...args], { cwd: root, encoding: 'utf8' });
  const ok = (want, name, ...args) => { const r = run(name, ...args); assert.equal(r.status, want, `${name}: ${r.stderr}`); return r.stdout; };
  const no = (want, word, name, ...args) => { const r = run(name, ...args); assert.equal(r.status, want, r.stderr); assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /); assert.ok(r.stderr.includes(word), r.stderr); };
  const row = (line, quote, why = '誰がするのかが分からない') => `| docs/a.md:${line} | ${SUBJECT} | ${quote} | ${why} | 担当者は、行う。 |\n`;
  return { root, tmp, doc, put, read, run, ok, no, row };
}
export const judge = (rows) => `## 判定\n| 番号 | 判定 | 理由 |\n|---|---|---|\n${rows.map((r) => `| ${r.join(' | ')} |\n`).join('')}`;

// 3 つの直しを承認した所まで進める
export function fixed(t) {
  const p = place(t);
  p.put('受け取った指摘の一覧.md', HEAD + p.row(3, '内容を確かめる。') + p.row(3, '内容を確かめる。') + p.row(5, '表を \\| で区切る。') + p.row(7, '結果を送る。') + p.row(9, 'ない文') + p.row(1, '手順'));
  p.ok(0, 'make-judge-prompt.mjs', p.tmp, 'docs', 'rule.md', '| 引用 | 根拠 | 理由 |\n|---|---|---|\n| 申請 | すべての規則 | 決まった名前 |');
  for (const n of [1, 2, 3]) p.put(`判定者の返り値-${n}.md`, judge([['1', '違反', '主語がない'], ['2', n === 3 ? '違反でない' : '違反', '主語がない'], ['3', '違反', '主語がない'], ['5', n === 1 ? '違反' : '違反でない', '見出し']]));
  p.ok(0, 'decide-majority.mjs', p.tmp);
  p.put('仕分けの結果.json', { 仕分けの結果: [['1', '直す指摘'], ['2', '直す指摘'], ['3', '直す指摘'], ['4', '保留'], ['5', '保留']].map(([番号, 種類]) => ({ 番号, 種類, 理由: '理由' })) });
  p.ok(0, 'check-result.mjs', '3-6', p.tmp);
  const pair = (元, 前の文, 後の文) => ({ ファイル: p.doc, 前の文, 後の文, 元, 根拠: SUBJECT });
  p.pairs = [pair('1', '内容を確かめる。', '担当者は、内容を確かめる。'), pair('2', '表を | で区切る。', '担当者は、表を | で区切る。'), pair('3', '結果を送る。', '担当者は、結果を送る。')];
  p.put('直しの記録.json', { 直し: p.pairs, 保留に移した対: [] });
  p.ok(0, 'check-result.mjs', '3-7', p.tmp);
  return p;
}
export const copyOut = (out) => { for (const line of out.trim().split('\n')) { const [from, to] = line.replace('書くファイル: ', '').split(' → '); fs.copyFileSync(from, to); } };

// 直しを対象のファイルに書いた所まで進める
export function written(t) {
  const p = fixed(t);
  copyOut(p.ok(0, 'apply-fixes.mjs', p.tmp));
  p.meanings = (...values) => p.put('査読者の返り値.md', `## 意味の比較\n| 番号 | 意味 | 理由 |\n|---|---|---|\n${values.map((v, i) => `| ${i + 1} | ${v} | 理由${i + 1} |\n`).join('')}`);
  p.reviews = (first, second) => [first, second].forEach((rows, i) => p.put(`レビュアーの返り値-${i + 1}.md`, rows === '' ? '指摘なし\n' : `## 指摘\n${HEAD}${rows}`));
  return p;
}
