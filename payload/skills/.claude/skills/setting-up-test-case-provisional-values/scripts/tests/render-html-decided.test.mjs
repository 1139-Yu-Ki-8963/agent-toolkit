#!/usr/bin/env node
// 目的: render-html.js が、決めた仮が 1 件以上あるときだけ画面「仮に決めた点」を 2 つの表に分け、0 件のときは分ける前の版と同じ HTML を書き、check-html.js が通ることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、../check-html.js、./.before-decided/render-html.js(決めた仮の分けを入れる前の版の写し)、./make-sample-input/テストケース-単体.json、../../assets/skill-output.css、../../references/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格(Playwright がないときは、check-html.js を流すテストだけを飛ばす)。0 でないときは失敗
// 流し方: node --test scripts/tests/render-html-decided.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-decided-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const base = JSON.parse(fs.readFileSync(path.join(here, 'make-sample-input', 'テストケース-単体.json'), 'utf8'));
const put = (name, obj) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(obj, null, 2)); return p; };
const decide = (v, who, day) => '決めた: ' + v + '(決めた人: ' + who + '、決めた日: ' + day + '。テストのために決めた値)';
// 仮 1 と仮 2 を決めた仮にし、残りは未決のままにする(元の見本を書き換えず、写しを作る)
const withDecided = (n) => {
  const J = JSON.parse(JSON.stringify(base));
  const rows = J.節.仮に決めた点;
  if (n >= 1) rows[0].仮に決めた中身 = decide('/members/new', '鈴木', '2026-12-17');
  if (n >= 2) rows[1].仮に決めた中身 = decide('「登録」ボタンを押す', '名乗りなし', '2026-12-18');
  return J;
};
// 版の違う render-html.js を、assets と references を並べた一時の置き場で流す
const stage = (name, file) => {
  const d = path.join(tmp, name, 'scripts');
  fs.mkdirSync(d, { recursive: true });
  for (const n of fs.readdirSync(path.join(skill, 'scripts'))) if (/\.(js|mjs)$/.test(n)) fs.copyFileSync(path.join(skill, 'scripts', n), path.join(d, n));
  fs.copyFileSync(file, path.join(d, 'render-html.js'));
  for (const sub of ['assets', 'references']) {
    const src = path.join(skill, sub);
    if (fs.existsSync(src)) fs.cpSync(src, path.join(tmp, name, sub), { recursive: true });
  }
  return path.join(d, 'render-html.js');
};
const render = (script, json, out) => { const r = spawnSync(process.execPath, [script, json, out], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return fs.readFileSync(out, 'utf8'); };
const NOW = path.join(here, '..', 'render-html.js');
const view = (html) => (html.match(/<section class="view" id="tmp-[^"]*"[\s\S]*?<\/section>/) || [''])[0];
const tbodies = (v) => (v.match(/<tbody>[\s\S]*?<\/tbody>/g) || []);
const rowsOf = (b) => b.split('<tr').length - 1;

test('決めた仮 2 件と未決の仮があるとき、画面を「決めた仮」と「まだ決まっていない仮」の 2 つの表に分ける', () => {
  const J = withDecided(2);
  const total = J.節.仮に決めた点.length;
  assert.ok(total >= 3);
  const html = render(NOW, put('d2.json', J), path.join(tmp, 'd2.html'));
  const v = view(html);
  assert.ok(v.includes('<h2>決めた仮</h2>'), '見出し「決めた仮」');
  assert.ok(v.includes('<h2>まだ決まっていない仮</h2>'), '見出し「まだ決まっていない仮」');
  assert.ok(v.indexOf('<h2>決めた仮</h2>') < v.indexOf('<h2>まだ決まっていない仮</h2>'));
  const t = tbodies(v);
  assert.equal(t.length, 2, '表が 2 つ');
  assert.equal(rowsOf(t[0]), 2, '決めた仮の表は 2 行');
  assert.equal(rowsOf(t[1]), total - 2, '未決の表は残りの行');
  assert.equal(rowsOf(t[0]) + rowsOf(t[1]), total, '2 つの表の行の合計が節の行の数');
  const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const decidedText = text(t[0]);
  assert.ok(decidedText.includes('仮-1') && decidedText.includes('/members/new') && decidedText.includes('鈴木') && decidedText.includes('2026-12-17'));
  assert.ok(decidedText.includes('仮-2') && decidedText.includes('「登録」ボタンを押す') && decidedText.includes('名乗りなし') && decidedText.includes('2026-12-18'));
  assert.ok(!decidedText.includes('決めた人:'), '決めた値の欄に、括弧の中を残さない');
  const undecidedText = text(t[1]);
  assert.ok(!undecidedText.includes('/members/new') && !undecidedText.includes('仮-1 ') && undecidedText.includes('仮-3'));
});

test('決めた仮が 0 件のとき、分ける前の render-html.js と 1 字も違わない HTML になる', () => {
  const before = stage('before', path.join(here, '.before-decided', 'render-html.js'));
  const now = stage('now', NOW);
  const j = put('d0.json', withDecided(0));
  const a = render(before, j, path.join(tmp, 'd0-before.html'));
  const b = render(now, j, path.join(tmp, 'd0-now.html'));
  assert.equal(b, a);
  assert.ok(!view(b).includes('<h2>決めた仮</h2>'));
});

test('決めた仮があるとき、check-html.js が画面の表の行の合計を数えて通る(Playwright がなければ飛ばす)', (t) => {
  const j = put('chk.json', withDecided(2));
  const h = path.join(tmp, 'chk.html');
  render(NOW, j, h);
  const r = spawnSync(process.execPath, [path.join(here, '..', 'check-html.js'), j, h], { encoding: 'utf8' });
  if (r.status === 3 || r.status === 5) return t.skip('Playwright かブラウザがなく、check-html.js を流せない(終了コード ' + r.status + ')');
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
