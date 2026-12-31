#!/usr/bin/env node
// 目的: 定義の skills のすべてのスキルの assets/e2e-layout.json が 1 字も違わないか、scripts/e2e-layout.mjs を持つスキルの間でスクリプトとテストが 1 字も違わないか、このスキルの SKILL.md の置き場の表が定義と合うか、定義の形が正しいかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 定義の skills のすべてのスキルの assets/e2e-layout.json、scripts/e2e-layout.mjs、このスキルの SKILL.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { layout, e2ePath, withPublicPrefix, tryFileOwner } from '../../../共通/scripts/e2e-layout.mjs';
import スキル from '../../../共通/scripts/スキル.js';

const skillDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const skillName = path.basename(skillDir);
const skillsDir = path.dirname(skillDir);
const SHARED = ['../共通/scripts/e2e-layout.mjs', 'scripts/tests/e2e-layout.test.mjs', 'scripts/tests/表/置き場の表.sql'];
// 置き場の表を作るか、文書の表と比べる(tests/表/置き場の表.sql)
const table = (skill, doc) => spawnSync(process.execPath, [path.join(skillDir, 'scripts', '../../共通/scripts/shared', '書き出す.mjs'), 'tests/表/置き場の表.sql', `定義=${スキル.part(path.join(skillDir, 'assets', 'e2e-layout.json'))}`, ...(skill ? [`スキル:=${skill}`] : []), ...(doc ? [`文書:=${doc}`] : [])], { encoding: 'utf8' });

function assertSame(rel, others) {
  const mine = fs.readFileSync(スキル.part(path.join(skillDir, rel)));
  for (const other of others) {
    const p = スキル.part(path.join(skillsDir, other, rel));
    assert.ok(fs.existsSync(p), `${other}/${rel} がない`);
    assert.ok(mine.equals(fs.readFileSync(p)), `${skillName} と ${other} の ${rel} の中身が違う`);
  }
}

test('定義の skills のすべてのスキルの定義が 1 字も違わない', () => {
  assertSame('assets/e2e-layout.json', Object.keys(layout.skills));
});


test('定義を読むスクリプトを持つスキルの間で、スクリプトとテストが 1 字も違わない', () => {
  // このテストが 共通/ にまとまったあとは、使うスキルを まとめた物.json から読む。自分の写しを持つスキルも比べる
  const shared = JSON.parse(fs.readFileSync(path.join(skillsDir, '共通', 'scripts', 'tests', 'まとめた物.json'), 'utf8')).filter((e) => e.to === 'e2e-layout.test.mjs').flatMap((e) => e.skills);
  const users = Object.keys(layout.skills).filter((s) => shared.includes(s) || ['e2e-layout.test.mjs', '表/置き場の表.sql'].some((n) => fs.existsSync(path.join(skillsDir, s, 'scripts', 'tests', n))));
  assert.ok(users.length > 1, '比べる相手がない');
  for (const rel of SHARED) assertSame(rel, users);
});

test('SKILL.md の置き場の表が、定義のこのスキルの行と合う', () => {
  const r = table(skillName, path.join(skillDir, 'SKILL.md'));
  assert.equal(r.status, 0, r.stderr);
});

test('定義の形: 持ち主と扱いのスキルが決まった値で、プロジェクトの部品が置き場にあり、直下のファイルが 4 つ', () => {
  const owners = layout.owners.map((o) => o.name);
  const skills = Object.keys(layout.skills);
  assert.deepEqual(layout.rootFiles, ['package.json', 'package-lock.json', '.npmrc', 'e2e.config.ts']);
  for (const p of layout.places) {
    assert.ok(owners.includes(p.owner), `${p.path} の持ち主 ${p.owner} が owners にない`);
    for (const k of ['create', 'read', 'rewrite', 'delete']) for (const s of p[k]) assert.ok(skills.includes(s), `${p.path} の ${k} の ${s} が skills にない`);
    if (!p.path.includes('/')) assert.ok(layout.rootFiles.includes(p.path), `${p.path} は直下に置けない`);
  }
  for (const part of layout.projectParts) {
    const hit = layout.places.find((p) => p.path === part.path || p.path === part.path + '**');
    assert.ok(hit, `プロジェクトの部品 ${part.path} が places にない`);
    assert.equal(hit.owner, 'プロジェクト', `${part.path} の持ち主がプロジェクトでない`);
  }
  assert.equal(new Set(layout.places.map((p) => p.path)).size, layout.places.length, 'places に同じ path が 2 つある');
});

test('renamed は、from と to を持つ組の配列で、to が places にあり、from が places にない', () => {
  assert.ok(Array.isArray(layout.renamed) && layout.renamed.length > 0, 'renamed が空でない配列でない');
  const paths = layout.places.map((p) => p.path);
  for (const r of layout.renamed) {
    // 欄の並びの違いを、外れにしないため
    assert.deepEqual(Object.keys(r).sort(), ['from', 'to'], `renamed の ${JSON.stringify(r)} が from と to だけを持たない`);
    assert.ok(paths.includes(r.to), `renamed の to ${r.to} が places にない`);
    assert.ok(!paths.includes(r.from), `renamed の from ${r.from} が places にある`);
  }
});

test('e2ePath は定義の置き場だけを埋め、ないものは投げる', () => {
  assert.equal(e2ePath('/x/e2e', 'cases/<工程>/記録.json', { 工程: '結合' }), path.join('/x/e2e', 'cases/結合/記録.json'));
  assert.throws(() => e2ePath('/x/e2e', 'cases/<工程>/無い.json', { 工程: '結合' }));
  assert.throws(() => e2ePath('/x/e2e', 'cases/<工程>/記録.json'));
});

test('表/置き場の表.sql が表を出し、表が違えば 1、引数の誤りは 2 で終わる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'e2e-layout-'));
  try {
    const t = table(skillName);
    assert.equal(t.status, 0, t.stderr);
    // 1 行ごとの字も、定義から直に作った行と比べる
    const words = [['create', '作る'], ['read', '読む'], ['rewrite', '書き換える'], ['delete', '消す']];
    const rows = layout.places.map((p) => [p, words.filter(([k]) => p[k].includes(skillName)).map(([, w]) => w)]).filter(([, v]) => v.length).map(([p, v]) => `| \`e2e/${p.path}\` | ${p.what} | ${p.owner} | ${v.join('、')} |`);
    assert.equal(t.stdout.trimEnd(), ['| 置き場 | 中身 | 持ち主 | このスキルの扱い |', '|---|---|---|---|', ...rows].join('\n'));
    const dir = path.join(tmp, skillName);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'SKILL.md'), `# x\n\ne2e フォルダの置き場:\n\n${t.stdout.trimEnd()}\n| \`e2e/余分\` | x | x | 読む |\n`);
    assert.equal(table(skillName, path.join(dir, 'SKILL.md')).status, 1);
    assert.equal(table().status, 2);
    assert.equal(table('no-such-skill').status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('withPublicPrefix は、頭で始まらない / 始まりの URL にだけ頭を付ける', () => {
  assert.equal(withPublicPrefix('/orders?page=2', '/shop'), '/shop/orders?page=2');
  assert.equal(withPublicPrefix('/shop/orders?page=2', '/shop'), '/shop/orders?page=2');
  assert.equal(withPublicPrefix('/shop', '/shop'), '/shop');
  assert.equal(withPublicPrefix('/shop?x=1', '/shop'), '/shop?x=1');
  assert.equal(withPublicPrefix('/shopping', '/shop'), '/shop/shopping');
  assert.equal(withPublicPrefix('http://localhost:3000/orders', '/shop'), 'http://localhost:3000/orders');
  assert.equal(withPublicPrefix('/orders', 'なし'), '/orders');
  assert.equal(withPublicPrefix('orders', '/shop'), 'orders');
});

test('withPublicPrefix は、頭のあとが # の URL、// で始まる URL、origin 付きの URL をそのまま返す', () => {
  assert.equal(withPublicPrefix('/shop#top', '/shop'), '/shop#top');
  assert.equal(withPublicPrefix('//cdn.example.com/x', '/shop'), '//cdn.example.com/x');
  assert.equal(withPublicPrefix('https://app.example.com/orders', '/shop'), 'https://app.example.com/orders');
  assert.equal(withPublicPrefix('/orders', '/shop'), '/shop/orders');
});

test('withPublicPrefix は、形が崩れた頭(/shop/、shop、空白を持つ値、/、空)を直さずに頭なしとして扱う', () => {
  for (const broken of ['/shop/', 'shop', '/sh op', ' /shop', '/shop ', '/', '', '/shop?x=1', '/shop#a']) {
    assert.equal(withPublicPrefix('/orders', broken), '/orders', `頭「${broken}」`);
  }
  assert.equal(withPublicPrefix('/shop/orders', '/shop/'), '/shop/orders');
  assert.equal(withPublicPrefix('/orders', undefined), '/orders');
});

test('tryFileOwner は、新しい名前は名前から、旧い名前は中のテスト名から工程を決め、決まらないときは null を返す', () => {
  assert.deepEqual(tryFileOwner('試し-単体-TC-001.e2e.ts', "test('試し 結合-TC-001 一覧')"), { stage: '単体', id: 'TC-001' });
  assert.deepEqual(tryFileOwner('試し-TC-001.e2e.ts', "test('試し 結合-TC-001 注文を取り消す(店員)');\ntest('試し 結合-TC-001 注文を取り消す(店長)')"), { stage: '結合', id: 'TC-001' });
  assert.equal(tryFileOwner('試し-TC-001.e2e.ts', "// 試し-TC-001: 一覧\ntest('一覧を開く')"), null);
  assert.equal(tryFileOwner('試し-TC-001.e2e.ts', "test('試し 結合-TC-0012 一覧')"), null);
  assert.equal(tryFileOwner('試し-TC-001.e2e.ts', "test('試し 単体-TC-001 一覧'); test('試し 結合-TC-001 一覧')"), null);
  assert.equal(tryFileOwner('結合-TC-001.e2e.ts', "test('試し 結合-TC-001 一覧')"), null);
});
