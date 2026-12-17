#!/usr/bin/env node
// 目的: make-answer-html.mjs の HTML が、外のファイルを読まず、仮の件数分の入力欄と保存ボタンを持ち、幅 375px と 1280px で横にはみ出さない CSS を持つかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'make-answer-html.mjs');
const root = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'make-answer-html-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));

function setup(nums) {
  const tmp = join(root, `t${nums.length}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(tmp);
  writeFileSync(join(tmp, '仮ごとの材料の一覧.json'), JSON.stringify({
    '版': '1',
    '材料': nums.map((n) => ({ '仮の番号': n, 'テストベースのどこが読めなかったか': `節 ${n} は <b>名前</b> & 値を持たない`, '仮に決めた中身': `仮の中身 ${n}`, '確かめる相手': '画面定義書の作成者', '使うテストケースの ID': [`TC-00${n}`] })),
  }));
  return tmp;
}

test('5 件の仮: 入力欄と今は決めないの選択が 5 件ずつ、保存ボタンが 1 つ', () => {
  const tmp = setup([1, 2, 3, 4, 5]);
  const r = spawnSync('node', [script, tmp], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o['HTML のパス'], `${tmp}/答えを選ぶ.html`);
  const h = readFileSync(o['HTML のパス'], 'utf8');
  assert.equal((h.match(/class="val"/g) || []).length, 5);
  assert.equal((h.match(/class="sk"/g) || []).length, 5);
  assert.equal((h.match(/id="save"/g) || []).length, 1);
  assert.match(h, /id="who"/);
  assert.match(h, /決めた値の一覧\.json/);
  for (let n = 1; n <= 5; n++) assert.match(h, new RegExp(`<h2>仮-${n}</h2>`));
  // 材料の文は HTML として組まれず、文字として出る
  assert.ok(h.includes('&lt;b&gt;名前&lt;/b&gt; &amp; 値'));
  assert.ok(!h.includes('<b>名前</b>'));
});

test('外のファイルを読まない: 外の URL、link、src、import、fetch を持たない', () => {
  const tmp = setup([1, 2]);
  assert.equal(spawnSync('node', [script, tmp]).status, 0);
  const h = readFileSync(`${tmp}/答えを選ぶ.html`, 'utf8');
  assert.ok(!/https?:\/\//.test(h));
  assert.ok(!/<link\b/i.test(h));
  assert.ok(!/<script[^>]*\bsrc=/i.test(h));
  assert.ok(!/@import|fetch\(|XMLHttpRequest/.test(h));
});

test('幅 1280px と 375px: viewport と、はみ出さない CSS を持つ', () => {
  const tmp = setup([1]);
  assert.equal(spawnSync('node', [script, tmp]).status, 0);
  const h = readFileSync(`${tmp}/答えを選ぶ.html`, 'utf8');
  assert.match(h, /<meta name="viewport" content="width=device-width/);
  assert.match(h, /max-width:\s*960px/); // 1280px でも本文は 960px 以内
  assert.match(h, /box-sizing:\s*border-box/);
  assert.match(h, /overflow-wrap:\s*anywhere/);
  assert.match(h, /input\s*\{[^}]*width:100%/);
  assert.ok(!/min-width:\s*\d{3,}px/.test(h)); // 375px より広い固定の最小幅がない
  assert.ok(!/(?<!max-)width:\s*\d{4,}px/.test(h));
});

test('材料が 0 件、材料のファイルがない、引数なしは失敗する', () => {
  const tmp = setup([]);
  const r = spawnSync('node', [script, tmp], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
  assert.equal(spawnSync('node', [script, join(root, 'ない')], { encoding: 'utf8' }).status, 1);
  assert.equal(spawnSync('node', [script], { encoding: 'utf8' }).status, 2);
});

test('共通の CSS が style の先頭に入り、色と文字の大きさの直書きが残らない', () => {
  const tmp = setup([1, 2]);
  assert.equal(spawnSync('node', [script, tmp]).status, 0);
  const h = readFileSync(`${tmp}/答えを選ぶ.html`, 'utf8');
  const common = readFileSync(join(dirname(script), '..', 'assets', 'skill-output.css'), 'utf8').trimEnd();
  const style = h.match(/<style>\n([\s\S]*?)<\/style>/)[1];
  assert.ok(style.startsWith(common), '共通の CSS が style の先頭にある');
  const own = style.slice(common.length);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(own), '色の直書きがない');
  assert.ok(!/\b\d+px/.test(own.replace(/max-width:\s*\d+px/g, '').replace(/1px solid/g, '')), '文字の大きさと余白の px の直書きがない');
  assert.match(own, /var\(--so-accent\)/);
  assert.match(own, /var\(--so-space-/);
  assert.match(own, /var\(--so-text-/);
});
