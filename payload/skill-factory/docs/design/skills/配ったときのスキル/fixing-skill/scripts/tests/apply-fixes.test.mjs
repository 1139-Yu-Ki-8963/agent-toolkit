#!/usr/bin/env node
// 目的: apply-fixes.mjs が、承認がないときは書かずに上書きするファイルを出して終了コード 4 で終わり、「すべて」で前の文を後の文に置き換えた全文を一時フォルダの書く中身に作り、「動きを変えない直しだけ」で動きを変える指摘を断った指摘の一覧に入れ、前の文が 1 か所だけにないときは何も作らずに中止し、どの場合も対象のスキルのファイルを書かないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の apply-fixes.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'apply-fixes-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, ...a) => spawnSync(process.execPath, [path.join(here, '..', name), ...a], { encoding: 'utf8' });
// スキルのフォルダの下のすべてのファイルの相対パスと中身(スクリプトがスキルのファイルを書かないことを、前と後で比べて確かめる)
const snapshot = (dir) => {
  const out = {};
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else out[path.relative(dir, f)] = [fs.readFileSync(f, 'utf8'), fs.statSync(f).mtimeMs]; } };
  walk(dir);
  return out;
};
const ORIGINAL = '# メモ\n\n読めなかったときは、空のメモとして扱う。\n';
let n = 0;
const setup = (pairs) => {
  const root = path.join(tmp, `c${++n}`);
  const skill = path.join(root, 'skill');
  fs.mkdirSync(path.join(skill, 'references'), { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), ORIGINAL);
  fs.writeFileSync(path.join(skill, 'references', '決まり.md'), '数える。\n数える。\n');
  const w = path.join(root, 'w');
  fs.mkdirSync(w);
  fs.writeFileSync(path.join(w, '仕分けの結果.json'), JSON.stringify({ 指摘: [{ 番号: '1', 変わる動き: 'なし' }, { 番号: '2', 変わる動き: '2 中止の条件' }, { 番号: '3', 変わる動き: 'なし' }] }));
  fs.writeFileSync(path.join(w, '直しの記録.json'), JSON.stringify({ 直し: pairs }));
  return { skill, w, before: snapshot(skill) };
};
const p1 = { 指摘の番号: '1', ファイル: 'SKILL.md', 前の文: '# メモ', 後の文: '# メモの要約', 'step の変更': 'なし' };
const p2 = { 指摘の番号: '2', ファイル: 'SKILL.md', 前の文: '空のメモとして扱う。', 後の文: '中止する。', 'step の変更': 'なし' };
const content = (c, f) => fs.readFileSync(path.join(c.w, '書く中身', f), 'utf8');

test('承認がないときは、書かずに上書きするファイルを出して終了コード 4', () => {
  const c = setup([p1]);
  const r = run('apply-fixes.mjs', c.w, c.skill);
  assert.equal(r.status, 4);
  assert.match(r.stdout, /^上書きするファイル: .*skill\/SKILL.md$/m);
  assert.doesNotMatch(r.stdout, /^書くファイル: /m);
  assert.deepEqual(snapshot(c.skill), c.before);
  assert.equal(fs.existsSync(path.join(c.w, '書く中身')), false);
});

test('「すべて」は前の文を後の文に置き換えた全文を書く中身に作り、スキルのファイルは書かずに、書く中身と書く先の組を出す', () => {
  const a = setup([p2, p1]);
  const r = run('apply-fixes.mjs', a.w, a.skill, '--承認', 'すべて');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(content(a, 'SKILL.md'), '# メモの要約\n\n読めなかったときは、中止する。\n');
  assert.deepEqual(snapshot(a.skill), a.before);
  const lines = r.stdout.split('\n').filter((l) => l.startsWith('書くファイル: '));
  assert.deepEqual(lines, [`書くファイル: ${path.join(a.w, '書く中身', 'SKILL.md')} → ${path.join(a.skill, 'SKILL.md')}`]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(a.w, '承認した直しの記録.json'), 'utf8')).書いたファイル, [`${a.skill}/SKILL.md`]);
});

test('「動きを変えない直しだけ」は動きを変える指摘を断り、中身が変わらないファイルは書く中身に入れない', () => {
  const b = setup([p2, p1]);
  assert.equal(run('apply-fixes.mjs', b.w, b.skill, '--承認', '動きを変えない直しだけ').status, 0);
  assert.equal(content(b, 'SKILL.md'), '# メモの要約\n\n読めなかったときは、空のメモとして扱う。\n');
  assert.deepEqual(snapshot(b.skill), b.before);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(b.w, '断った指摘の一覧.json'), 'utf8')).断った指摘の一覧, ['2']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(b.w, '承認した直しの記録.json'), 'utf8')).直し.length, 1);
  const c = setup([{ ...p1, 後の文: '# メモ' }]);
  const r = run('apply-fixes.mjs', c.w, c.skill, '--承認', 'すべて');
  assert.equal(r.status, 0);
  assert.doesNotMatch(r.stdout, /^書くファイル: /m);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(c.w, '承認した直しの記録.json'), 'utf8')).変更なし, [`${c.skill}/SKILL.md`]);
});

test('前の文が 1 か所だけにないときと、ファイルのパスがスキルのフォルダの外を指すときは、何も作らずに中止する', () => {
  const c = setup([p1, { 指摘の番号: '3', ファイル: 'references/決まり.md', 前の文: '数える。', 後の文: '数えない。', 'step の変更': 'なし' }]);
  const r = run('apply-fixes.mjs', c.w, c.skill, '--承認', 'すべて');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*references\/決まり.md の中に、指摘 3 の前の文が 1 か所だけにない。\nユーザーが次にすること: /);
  assert.deepEqual(snapshot(c.skill), c.before);
  assert.equal(fs.existsSync(path.join(c.w, '書く中身')), false);
  const d = setup([p1]);
  fs.writeFileSync(path.join(d.w, '..', 'outside.md'), '# メモ\n');
  fs.writeFileSync(path.join(d.w, '直しの記録.json'), JSON.stringify({ 直し: [{ ...p1, ファイル: '../outside.md' }] }));
  const r2 = run('apply-fixes.mjs', d.w, d.skill, '--承認', 'すべて');
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /対象のスキルのフォルダの外を指す/);
  assert.equal(fs.readFileSync(path.join(d.w, '..', 'outside.md'), 'utf8'), '# メモ\n');
});
