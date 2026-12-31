#!/usr/bin/env node
// 目的: 決まり/権限の材料.sql の、文書の中の画面のパスを持つ行の取り出し(前後 2 行、上限)と、つながりの行(見出しと識別子をたどった行、上限)と、権限の材料.json の書き出し(権限のグループ、利用者、画面ごとの候補の行)を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/権限の材料.sql と、同じフォルダの sample-app/(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { accessSources } from './augmented-base.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.join(HERE, 'sample-app');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'collect-access-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

// 決まり/権限の材料.sql の、画面ごとの候補の行の上限と、候補の行 1 件のつながりの行の上限
const MAX_LINES_PER_SCREEN = 20;
const MAX_LINKS_PER_LINE = 30;
// 準備情報と利用者を置いて権限の材料を作り、画面ごとの候補の行を返す
let made = 0;
function findLines(root, screens, { 画面, groups = [] } = {}) {
  const put = (rel, text) => { const f = path.join(root, 'e2e', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  put('info/準備情報.json', JSON.stringify({ categories: { アカウント: { roles: groups.map((name) => ({ name })) }, 画面 } }));
  put('lib/users.mjs', 'export const users = [];\n');
  const t = path.join(tmp, `t${(made += 1)}`);
  fs.mkdirSync(t);
  const r = accessSources(root, path.join(root, 'e2e'), t, ...screens);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(fs.readFileSync(path.join(t, '権限の材料.json'), 'utf8')).画面ごとの候補の行;
}

test('画面のパスを持つ文書の行を、前後 2 行つきで集め、上限を超えない。node_modules の中は読まない', { skip: AJV_SKIP }, () => {
  const root = path.join(tmp, 'p');
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'node_modules', 'k'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'a.md'), ['# 認可', '', '- 店長は、ユーザーの管理(/admin/users)を開ける。', '- 店員は、/orders を開ける。', ...Array.from({ length: 30 }, () => '/many を開ける')].join('\n'));
  fs.writeFileSync(path.join(root, 'node_modules', 'k', 'b.md'), '/admin/users');
  const r = findLines(root, ['/admin/users', '/many', '/none']);
  assert.equal(r[0].候補.length, 1);
  assert.deepEqual([r[0].候補[0].ファイル, r[0].候補[0].行], ['docs/a.md', 3]);
  assert.equal(r[0].候補[0].前後の行.length, 5);
  assert.equal(r[1].候補.length, MAX_LINES_PER_SCREEN);
  assert.deepEqual(r[2].候補, []);
});

test('コマンドは、準備情報の権限のグループと利用者と候補の行を 権限の材料.json に書く', { skip: AJV_SKIP || (!fs.existsSync(SAMPLE) && '同じフォルダに sample-app/ がない') }, () => {
  const root = path.join(tmp, 'app');
  fs.cpSync(SAMPLE, root, { recursive: true });
  fs.mkdirSync(path.join(root, 'e2e', 'secrets'), { recursive: true });
  const pw = () => crypto.randomBytes(6).toString('hex');
  fs.writeFileSync(path.join(root, 'e2e', 'secrets', 'users.env'), `E2E_USER_STAFF_ID=s1\nE2E_USER_STAFF_ROLE=店員\nE2E_USER_STAFF_PASSWORD=${pw()}\n`);
  const t = path.join(tmp, 'temp');
  fs.mkdirSync(t);
  const r = accessSources(root, path.join(root, 'e2e'), t, '/admin/users', '/nobody/zone');
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(fs.readFileSync(path.join(t, '権限の材料.json'), 'utf8'));
  assert.deepEqual(m.権限のグループ.map((g) => g.名前), ['店員', '店長']);
  assert.deepEqual(m.利用者, [{ 名前: 'staff', 権限のグループ: '店員' }]);
  assert.equal(m.画面ごとの候補の行[0].候補[0].ファイル, 'docs/認可の設計.md');
  assert.deepEqual(m.画面ごとの候補の行[1].候補, []);
  assert.ok(!JSON.stringify(m).includes('PASSWORD'));
  assert.equal(accessSources(root).status, 2);
});

test('機能 ID だけで書いた認可の設計書の行が、公開のパスの頭を除いたパスと、道筋の定義の名前と、そろえた最後の語で候補に入る。関係のない機能 ID は入らない', { skip: AJV_SKIP }, () => {
  const root = path.join(tmp, 'keys');
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', '認可の設計.md'), ['# 認可(架空)', '', '- 店員は、ORD_S001 を開ける。', '- 店長は、ORD_S010 を開ける。', '- 店長は、sales/web/ords001 の取消を開ける。', '- 店員は、/sales/ords001 の一覧を開ける。'].join('\n'));
  fs.writeFileSync(path.join(root, 'src', 'routes.tsx'), ["{ path: '/sales/ords001', lazy: () => import('./pages/sales/web/ords001.tsx') },", "{ path: '/sales/ords010', lazy: () => import('./pages/sales/web/ords010.tsx') },"].join('\n'));
  const 画面 = { facts: [{ name: '公開パスの頭', value: '/app', evidence: [] }, { name: '画面の道筋の定義', value: 'src/routes.tsx', evidence: [{ source: { file: 'src/routes.tsx', line: 1 } }] }] };
  // すべての鍵を持つ 1 行の、当たった鍵
  fs.writeFileSync(path.join(root, 'docs', '鍵.md'), '/app/sales/ords001 と pages/sales/web/ords001');
  const keys = findLines(root, ['/app/sales/ords001'], { 画面 })[0].候補.find((c) => c.ファイル === 'docs/鍵.md').当たった鍵;
  fs.rmSync(path.join(root, 'docs', '鍵.md'));
  assert.deepEqual(keys.map((k) => k.種類), ['画面のパス', '公開のパスの頭を除いたパス', '道筋の定義の名前', '道筋の定義の名前', '最後の語をそろえた鍵']);
  assert.ok(keys.some((k) => k.値 === 'ords001' && k.種類 === '道筋の定義の名前') && keys.some((k) => k.値 === 'pages/sales/web/ords001'));
  const cand = findLines(root, ['/app/sales/ords001'], { 画面 })[0].候補;
  assert.deepEqual(cand.map((c) => c.行), [3, 5, 6]);
  assert.ok(cand[0].当たった鍵.some((k) => k.種類 === '最後の語をそろえた鍵' && k.値 === 'ords001'));
  assert.ok(cand[2].当たった鍵.some((k) => k.種類 === '公開のパスの頭を除いたパス'));
  assert.ok(!cand.some((c) => c.引用.includes('ORD_S010')));
});

// 文書を一時フォルダに書き、画面 /a/list の最初の候補の行のつながりの行を「ファイル:行」で返す
function links(name, docs, groups = ['店員', '店長']) {
  const root = path.join(tmp, name);
  fs.mkdirSync(root, { recursive: true });
  for (const [file, lines] of Object.entries(docs)) fs.writeFileSync(path.join(root, file), lines.join('\n'));
  const cand = findLines(root, ['/a/list'], { groups })[0].候補[0];
  // 集まった行の組だけを比べるので、順を除く
  return cand.つながりの行.map((l) => `${l.ファイル}:${l.行}`).sort();
}

test('画面の行に権限のグループがないとき、見出しと識別子をたどった行が、つながりの行に集まる', { skip: AJV_SKIP }, () => {
  assert.deepEqual(links('follow', {
    'a.md': ['## SCR_LIST 一覧', '', '- パスは /a/list。', '- 別の話。'],
    'b.md': ['| 画面 | 権限 |', '|---|---|', '| SCR_LIST | perm:list |', '| SCR_OTHER | perm:other |'],
    'c.md': ['| `perm:list` | 店長 |', '| `perm:other` | 店員 |'],
  }), ['a.md:1', 'b.md:3', 'c.md:1']);
});

test('上限を超えても定義の行が残り、識別子のない小見出しは親の見出しをたどる', { skip: AJV_SKIP }, () => {
  const r = links('cap', {
    'a.md': ['## SCR_LIST 一覧', '### 概要', '- パスは /a/list。'],
    'b.md': Array.from({ length: 50 }, () => 'SCR_LIST は perm:list を使う。'),
    'c.md': ['| `perm:list` | 店長 |'],
  });
  assert.equal(r.length, MAX_LINKS_PER_LINE);
  assert.ok(r.includes('a.md:1') && r.includes('c.md:1'));
});

test('識別子が候補の行に直接あるときの定義の行、箇条書きの定義の行、権限のグループの名前を持つ直前の行が集まる', { skip: AJV_SKIP }, () => {
  assert.deepEqual(links('direct', {
    'a.md': ['店長が使う画面。', '| /a/list | perm:list |'],
    'b.md': ['- `perm:list`: 一覧を見る', '- perm:other: 別の画面'],
  }), ['a.md:1', 'b.md:1']);
});

test('識別子が小文字と - の形でも、コード表記の 1 語でも、たどる', { skip: AJV_SKIP }, () => {
  assert.deepEqual(links('hyphen', {
    'a.md': ['### scr-list(一覧)', '- パスは /a/list。'],
    'b.md': ['| scr-list | `listview` |'],
    'c.md': ['- `listview`: 店員が開ける'],
  }), ['a.md:1', 'b.md:1', 'c.md:1']);
});
