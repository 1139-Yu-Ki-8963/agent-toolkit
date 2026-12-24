#!/usr/bin/env node
// 目的: render-page.mjs が、同じ設定から同じ HTML を作り、章と見本の順、エスケープ、リンクの形、入力欄を持つかを確かめる
// 引数: なし
// 読むもの: ../render-page.mjs、assets/ の page-template.html と skill-output.css と skill-output-theme.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test, { after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { makeKit, run, runByLink } from './kit.mjs';

const kit = AJV_SKIP ? null : makeKit();
after(() => kit?.remove());
const make = (name, change) => {
  const out = path.join(kit.tmp, name);
  const r = run('render-page.mjs', [kit.config(change), kit.dir, out]);
  return { r, out, html: r.status === 0 ? fs.readFileSync(out, 'utf8') : null };
};

test('合格の条件 5: 同じ設定を 2 回渡すと、同じ HTML ができる', { skip: AJV_SKIP }, () => {
  assert.equal(make('a.html').html, make('b.html').html);
});

// タグを除いた、表の行ごとのセルの文
const rows = (html, cls) => {
  const box = html.slice(html.indexOf(`<div class="box stack-table ${cls}">`)).split('</table>')[0];
  // 行、行の中のセルの順に取り出し、セルの文だけを比べるため、小さな補足の文とタグを除く
  return [...box.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((m) => m[1].replace(/<small>[\s\S]*?<\/small>|<[^>]*>/g, '')));
};

test('見本と同じ章立て、表の行と列、手順の数を持つ', { skip: AJV_SKIP }, () => {
  const { html } = make('a.html');
  // 章の見出しの文と、カードの組の名前と、カードと矢印の数を取り出す
  const titles = [...html.matchAll(/data-chapter><h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(titles, ['1. お渡しする skill', '2. 「サンプル商店」の「返品」での見本', '3. 「サンプル商店」のための補足資料', '4. 最初から最後までを実行するプロンプト', '1. 使うツールと、使ってよいかの確認', '2. 取り扱いと実行のときの注意', '3. 資料へのお願い']);
  assert.deepEqual([...html.matchAll(/<p class="group">([^<]+)<\/p>/g)].map((m) => m[1]), ['テストを作る', 'E2E で流す']);
  assert.equal([...html.matchAll(/data-skill>/g)].length, 8);
  assert.equal([...html.matchAll(/class="arrow"/g)].length, 6);
  const matrix = rows(html, 'matrix');
  assert.deepEqual(matrix[0], ['', '結合テスト', '総合テスト']);
  assert.deepEqual(matrix.slice(1).map((r) => r[0]), ['E2E の結果', 'E2E のテストコード', 'テストケース', 'シナリオ']);
  assert.ok(matrix.every((r) => r.length === 3));
  assert.deepEqual(rows(html, 'materials')[0], ['資料', '何のために要るか', '置く場所']);
  assert.equal(rows(html, 'materials').length, 7);
  assert.deepEqual(rows(html, 'need').map((r) => r[0]), ['用意するもの', 'OS', 'Claude Code', 'Node.js、npm', 'git', 'アプリ', 'テスト用の DB', 'psql']);
  assert.deepEqual(rows(html, 'tools')[0], ['ツール', '何に使うか', '確かめた版', 'ライセンス', '出典']);
  assert.equal([...html.matchAll(/data-step>/g)].length, 5);
  assert.equal([...html.matchAll(/<div class="tree">/g)].length, 2);
  assert.ok(!html.includes('class="job"'), '業務が 1 つのときは、業務の名前を出さない');
});

test('案内の 1 行と、ツールの表の上の 1 文を出す', { skip: AJV_SKIP }, () => {
  const { html } = make('h.html');
  assert.ok(html.includes('<p class="hint">アプリのリポジトリのパスを入れると、コピーできます。</p></div></div>'));
  assert.ok(html.includes('<p class="lead">skill は、次のツールを使います。どれも公開されているツールです。プロジェクトで使ってよいかを、実行の前に確認してください。</p><div class="box stack-table tools">'));
});

test('添える見本が 2 つあるお願いは、「開く」の札とパスのリンクを 2 組出す', { skip: AJV_SKIP }, () => {
  const { html } = make('o.html');
  const list = html.slice(html.indexOf('<ul class="attach">')).split('</ul>')[0];
  // 札とパスを持つリンクだけを取り出し、パスの文を比べる
  const items = [...list.matchAll(/<a href="[^"]+" target="_blank" rel="noopener noreferrer" data-sample><span class="tag here">開く<\/span><span class="attach-path">([^<]+)<\/span><\/a>/g)];
  assert.deepEqual(items.map((m) => m[1]), ['見本/テスト仕様書-返品-結合.html', '見本/テスト仕様書-返品-総合.html']);
});

test('ホームを表す記号で始まるパスは、そのまま出す', { skip: AJV_SKIP }, () => {
  const file = ['~', '.pgpass'].join('/');
  assert.ok(make('p.html', (c) => { c.注意.push(`\`${file}\` を使う`); }).html.includes(`<code>${file}</code>`));
});

test('3 種類の扱いの skill は、それぞれの見た目で出る', { skip: AJV_SKIP }, () => {
  const { html } = make('k.html');
  // カードごとに、見た目を決めるクラスの値と中身を取り出す
  const cards = [...html.matchAll(/<li class="(skill[^"]*)" data-skill>([\s\S]*?)<\/li>/g)];
  const [done, run, , later] = cards;
  assert.equal(done[1], 'skill done');
  assert.ok(done[2].includes('<span class="tag">実施済み</span>'));
  assert.equal(run[1], 'skill');
  assert.ok(!run[2].includes('class="tag') && !run[2].includes('data-copy'));
  assert.equal(later[1], 'skill later');
  assert.ok(later[2].includes('<span class="tag after">実行のあとに使う</span>'));
  assert.ok(later[2].includes('>頼み方をコピー(結合)</button>'));
});

test('業務が 2 つあるときは、見本の表のマスで業務を見分けられる', { skip: AJV_SKIP }, () => {
  const { html } = make('c.html', (c) => { c.確かめた範囲.業務.push('交換'); c.見本.push({ ...c.見本[0], 業務の名前: '交換' }); });
  assert.ok(html.includes('「返品」「交換」での見本'));
  assert.ok(html.includes('<span class="job">業務: 返品</span>') && html.includes('<span class="job">業務: 交換</span>'));
});

test('</script> と <>& は文字として出し、値の中の {{ }} は置き換えない', { skip: AJV_SKIP }, () => {
  const { html } = make('d.html', (c) => { c.注意[0] = '</script><script>alert(1)</script> & {{MAIN}}'; });
  assert.ok(html.includes('&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; {{MAIN}}'));
  assert.equal(html.match(/<\/script>/g).length, 2, '切り替えのボタンの JS と、ページの JS だけ');
});

test('日本語と空白を含むパスは、URL の形にしたリンクから開ける', { skip: AJV_SKIP }, () => {
  fs.writeFileSync(path.join(kit.dir, '見本', '返品の 流れ.md'), 'x');
  const { html } = make('s.html', (c) => { c.見本[0].パス = '見本/返品の 流れ.md'; });
  // 一式の中を指すリンクの先だけを取り出す
  const targets = [...html.matchAll(/<a href="(\.\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(targets.every((t) => !t.includes(' ') && fs.existsSync(path.join(kit.dir, decodeURIComponent(t)))), targets.join(' '));
});

test('入力欄は、選べる値があるときは切り替え、ないときは例を持つ入力欄にする', { skip: AJV_SKIP }, () => {
  const { html } = make('a.html');
  assert.match(html, /<input type="radio" name="工程" data-field="工程" value="結合" autocomplete="off" checked>/);
  assert.match(html, /<input type="text" data-field="アプリのリポジトリのパス"[^>]*placeholder="例: projects\/sample-shop">/);
  assert.match(html, /data-slot="工程">\(工程\)<\/span>/);
  // プロンプトの欄を 1 つずつ取り出し、置き換わっていない差し込みが残らないかを見る
  for (const [pre] of html.matchAll(/<pre[\s\S]*?<\/pre>/g)) assert.doesNotMatch(pre, /\{\{/);
});

test('共通の CSS と切り替えのボタンの JS を <head> に持ち、ひな形の CSS は色と文字の値を変数で書く', { skip: AJV_SKIP }, () => {
  const asset = (name) => fs.readFileSync(fileURLToPath(new URL(`../../assets/${name}`, import.meta.url)), 'utf8');
  const head = make('t.html').html.split('</head>')[0];
  assert.ok(head.includes(`<style>\n${asset('skill-output.css').trimEnd()}`));
  assert.ok(head.includes(`<script>\n${asset('skill-output-theme.js').trimEnd()}\n</script>`));
  const own = asset('page-template.html').split('{{CSS}}')[1].split('</style>')[0];
  assert.doesNotMatch(own, /#[0-9a-f]{3,8}\b/i, '色');
  // 文字、角、余白の宣言を 1 つずつ取り出し、変数でない数値が残るかを見る。44px は、共通の CSS に変数がない切り替えのボタンの高さなので除く
  for (const [, name, value] of own.matchAll(/(font-size|font-weight|font-family|line-height|border-radius|padding[a-z-]*|margin[a-z-]*|gap|row-gap):\s*([^;}]+)/g)) assert.doesNotMatch(value.replace(/var\([^)]*\)/g, '').replace(/44px/g, ''), /[1-9]/, `${name}: ${value}`);
});

test('外れがあると HTML を書かない', { skip: AJV_SKIP }, () => {
  const { r, out } = make('e.html', (c) => { c.見本[0].パス = 'ない.md'; });
  assert.equal(r.status, 1);
  assert.ok(!fs.existsSync(out));
});

test('引数が足りないときは 2', () => {
  assert.equal(run('render-page.mjs', []).status, 2);
});

test('Ajv がないときは、理由と次にすることを 2 行で出し、設定の外れにしない', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-noajv-'));
  try {
    fs.writeFileSync(path.join(dir, 'config.json'), '{}');
    const script = fileURLToPath(new URL('../render-page.mjs', import.meta.url));
    const r = spawnSync(process.execPath, [script, path.join(dir, 'config.json'), dir, path.join(dir, 'out.html')], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: dir } });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: .*Ajv/m);
    assert.match(r.stderr, /^ユーザーが次にすること: /m);
    assert.doesNotMatch(r.stderr, /外れが/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('リンクを通して実行しても、引数を確かめる', () => {
  const r = runByLink('render-page.mjs', []);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /^理由: /m);
});
