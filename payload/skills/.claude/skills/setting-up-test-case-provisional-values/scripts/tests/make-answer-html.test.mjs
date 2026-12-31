#!/usr/bin/env node
// 目的: 仮の材料を見る画面(assets/仮の材料.json)の HTML が、見るだけの 1 ファイルで、入力欄と保存のボタンを持たず、仮の件数分の材料と値が入る文を持ち、テストケースの ID を 1 つずつ折り返さない形で出し、幅 375px と 1280px で横にはみ出さない CSS を持つかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある

import '../../../共通/scripts/tests/テストの準備.js';
import スキル from '../../../共通/scripts/スキル.js';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'HTMLを作る.mjs');
const args = (tmp) => [script, join(join(dirname(fileURLToPath(import.meta.url)), '..', 'shared'), '..', '..', 'assets', '仮の材料.json'), `${tmp}/仮ごとの材料の一覧.json`, `${tmp}/答えを見る.html`, '--yes'];
const root = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'make-answer-html-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));

function setup(nums) {
  const tmp = join(root, `t${nums.length}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(tmp);
  writeFileSync(join(tmp, '仮ごとの材料の一覧.json'), JSON.stringify({
    '版': '1',
    '材料': nums.map((n) => ({ '仮の番号': n, 'テストベースのどこが読めなかったか': `節 ${n} は <b>名前</b> & 値を持たない`, '仮に決めた中身': `仮の中身 ${n}`, '確かめる相手': '画面定義書の作成者', '指摘': '', '使うテストケースの ID': [`TC-00${n}`, `TC-01${n}`], '値が入る文': `TC-00${n} の 期待結果「文言は仮-${n}。」` })),
  }));
  return tmp;
}

test('5 件の仮: 材料と値が入る文が 5 件ずつ。入力欄、今は決めないの選択、決めた人の欄、保存ボタン、切り替えの JS のほかの script を持たない', { skip: AJV_SKIP }, () => {
  const tmp = setup([1, 2, 3, 4, 5]);
  const r = spawnSync('node', args(tmp), { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o['HTML のパス'], `${tmp}/答えを見る.html`);
  const h = readFileSync(o['HTML のパス'], 'utf8');
  assert.equal((h.match(/<section /g) || []).length, 5);
  // 明るい表示と暗い表示の切り替えの JS は、head の中に 1 つだけ入る
  const themeJs = readFileSync(スキル.part(join(join(dirname(fileURLToPath(import.meta.url)), '..', 'shared'), '..', '..', 'assets', 'skill-output-theme.js')), 'utf8').trimEnd();
  const themeTag = `<script>\n${themeJs}\n</script>\n</head>`;
  assert.ok(h.includes(themeTag), '切り替えの JS が head の中にある');
  const rest = h.replace(themeTag, '</head>');
  assert.ok(!/<input\b|<button\b|<textarea\b|<select\b|<script\b/i.test(rest), '入力欄、ボタン、切り替えの JS のほかの script がない');
  assert.ok(!/class="val"|class="sk"|id="save"|id="who"|今は決めない|決めた人の名前|決めた値の一覧\.json|download/.test(h));
  for (let n = 1; n <= 5; n++) {
    assert.match(h, new RegExp(`<h2>仮-${n}</h2>`));
    assert.ok(h.includes(`<dt>値が入る文</dt><dd>TC-00${n} の 期待結果「文言は仮-${n}。」</dd>`));
  }
  // 材料の文は HTML として組まれず、文字として出る
  assert.ok(h.includes('&lt;b&gt;名前&lt;/b&gt; &amp; 値'));
  assert.ok(!h.includes('<b>名前</b>'));
});

test('テストケースの ID は、1 つずつ折り返さない span に入り、ID の間でだけ折り返せる', { skip: AJV_SKIP }, () => {
  const tmp = setup([1]);
  assert.equal(spawnSync('node', args(tmp)).status, 0);
  const h = readFileSync(`${tmp}/答えを見る.html`, 'utf8');
  assert.ok(h.includes('<dd><span class="tcid">TC-001</span>、<span class="tcid">TC-011</span></dd>'));
  assert.match(h, /\.tcid\s*\{[^}]*white-space:\s*nowrap/);
});

test('外のファイルを読まない: 外の URL、link、src、import、fetch を持たない', { skip: AJV_SKIP }, () => {
  const tmp = setup([1, 2]);
  assert.equal(spawnSync('node', args(tmp)).status, 0);
  const h = readFileSync(`${tmp}/答えを見る.html`, 'utf8');
  assert.ok(!/https?:\/\//.test(h));
  assert.ok(!/<link\b/i.test(h));
  assert.ok(!/<script[^>]*\bsrc=/i.test(h));
  assert.ok(!/@import|fetch\(|XMLHttpRequest/.test(h));
});

test('幅 1280px と 375px: viewport と、はみ出さない CSS を持つ', { skip: AJV_SKIP }, () => {
  const tmp = setup([1]);
  assert.equal(spawnSync('node', args(tmp)).status, 0);
  const h = readFileSync(`${tmp}/答えを見る.html`, 'utf8');
  assert.match(h, /<meta name="viewport" content="width=device-width/);
  assert.match(h, /max-width:\s*960px/); // 1280px でも本文は 960px 以内
  assert.match(h, /box-sizing:\s*border-box/);
  assert.match(h, /overflow-wrap:\s*anywhere/);
  assert.ok(!/min-width:\s*\d{3,}px/.test(h)); // 375px より広い固定の最小幅がない
  assert.ok(!/(?<!max-)width:\s*\d{4,}px/.test(h));
});

test('材料が 0 件、材料のファイルがない、形に外れる材料、引数なしは失敗する', { skip: AJV_SKIP }, () => {
  const tmp = setup([]);
  const r = spawnSync('node', args(tmp), { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
  assert.equal(spawnSync('node', args(join(root, 'ない')), { encoding: 'utf8' }).status, 1);
  const bad = join(root, 'bad');
  mkdirSync(bad);
  writeFileSync(join(bad, '仮ごとの材料の一覧.json'), JSON.stringify({ '版': '1', '材料': [{ '仮の番号': 1 }] }));
  assert.equal(spawnSync('node', args(bad), { encoding: 'utf8' }).status, 1);
  assert.equal(spawnSync('node', [script], { encoding: 'utf8' }).status, 2);
});

test('共通の CSS が style の先頭に入り、色と文字の大きさの直書きが残らない', { skip: AJV_SKIP }, () => {
  const tmp = setup([1, 2]);
  assert.equal(spawnSync('node', args(tmp)).status, 0);
  const h = readFileSync(`${tmp}/答えを見る.html`, 'utf8');
  const common = readFileSync(スキル.part(join(join(dirname(fileURLToPath(import.meta.url)), '..', 'shared'), '..', '..', 'assets', 'skill-output.css')), 'utf8').trimEnd();
  // 共通の CSS が先頭にあるかを、style の中身だけで確かめるため。
  const style = h.match(/<style>\n([\s\S]*?)<\/style>/)[1];
  assert.ok(style.startsWith(common), '共通の CSS が style の先頭にある');
  const own = style.slice(common.length);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(own), '色の直書きがない');
  assert.ok(!/\b\d+px/.test(own.replace(/max-width:\s*\d+px/g, '')), '文字の大きさと余白の px の直書きがない');
  assert.match(own, /var\(--so-space-/);
  assert.match(own, /var\(--so-text-/);
});

test('形の確かめ: 外れた一覧と決めた値の一覧は、ファイルと形の名前を出して終了コード 1 になり、HTML を書かない', { skip: AJV_SKIP }, () => {
  const tmp = setup([1]);
  writeFileSync(join(tmp, '決めた値の一覧.json'), JSON.stringify({ 版: '1' }));
  const r = spawnSync('node', args(tmp), { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*決めた値の一覧\.json が形のファイル 決めた値の一覧\.schema\.json に外れる\(.*\)\nユーザーが次にすること: /);
  assert.ok(!existsSync(join(tmp, '答えを見る.html')));
});

test('中間の JSON の形: 合う中身は通り、外れる中身は終了コード 1 になる', { skip: AJV_SKIP }, () => {
  const check = (name, doc) => {
    const p = join(root, 'x.json');
    writeFileSync(p, JSON.stringify(doc));
    return spawnSync('node', [join(join(dirname(fileURLToPath(import.meta.url)), '..', 'shared'), '確かめる.mjs'), '形', join(join(dirname(fileURLToPath(import.meta.url)), '..', 'shared'), '..', '..', 'references', `${name}.schema.json`), p], { encoding: 'utf8' }).status;
  };
  assert.equal(check('元のハッシュ', { 版: '1', 元のハッシュ: 'a'.repeat(64) }), 0);
  assert.equal(check('使える決定の一覧', { 版: '1', 使える決定: [], 使えなかった: [{ 仮の番号: 1, 理由: '節に残っていない' }] }), 0);
  assert.equal(check('仮ごとの材料の一覧', { 版: '1', 材料: [] }), 0);
  assert.equal(check('元のハッシュ', { 版: '1', 元のハッシュ: 'x' }), 1);
  assert.equal(check('使える決定の一覧', { 版: '1', 使える決定: [], 使えなかった: [{ 仮の番号: 1, 理由: '不明' }] }), 1);
  assert.equal(check('仮ごとの材料の一覧', { 版: '1', 材料: [], 余分: 1 }), 1);
});
