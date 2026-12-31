#!/usr/bin/env node
// 目的: render-page.sql が、同じ設定から同じ HTML を作り、章と見本の順、エスケープ、リンクの形、入力欄を持つかを確かめる
// 引数: なし
// 読むもの: ../決まり/render-page.sql、assets/ の page-template.html と skill-output.css と skill-output-theme.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test, { after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { makeKit, RENDER, renderArgs, run, runByLink } from './kit.mjs';

const kit = AJV_SKIP ? null : makeKit();
after(() => kit?.remove());
const make = (name, change) => {
  const out = path.join(kit.tmp, name);
  const r = run(RENDER, renderArgs([kit.config(change), kit.dir, out]));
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
  // 見た目の指定が変わっても章立ての欠けを見つけられるように、章の見出しの文と、カードの組の名前と、カードと矢印の数だけを取り出して比べる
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
  // 札とパスが 1 つのリンクにまとまっていることを確かめるため、両方を持つリンクだけを取り出す
  const items = [...list.matchAll(/<a href="[^"]+" target="_blank" rel="noopener noreferrer" data-sample><span class="tag here">開く<\/span><span class="attach-path">([^<]+)<\/span><\/a>/g)];
  assert.deepEqual(items.map((m) => m[1]), ['見本/テスト仕様書-返品-結合.html', '見本/テスト仕様書-返品-総合.html']);
});

test('ホームを表す記号で始まるパスは、そのまま出す', { skip: AJV_SKIP }, () => {
  const file = ['~', '.pgpass'].join('/');
  assert.ok(make('p.html', (c) => { c.注意事項[1].箇条書き.push(`\`${file}\` を使う`); }).html.includes(`<code>${file}</code>`));
});

test('印のないもの、済みのもの、あとで使うものは、それぞれの見た目で出る', { skip: AJV_SKIP }, () => {
  const { html } = make('k.html');
  // 扱いごとの見た目の違いを 1 枚ずつ比べるため、クラスの値と中身を組で取り出す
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

test('組が 2 つあるときは、見本の表のマスで組を見分けられる', { skip: AJV_SKIP }, () => {
  const { html } = make('c.html', (c) => { c.見本.項目.push({ ...c.見本.項目[0], 組: '交換' }); });
  assert.ok(html.includes('<span class="job">業務: 返品</span>') && html.includes('<span class="job">業務: 交換</span>'));
});

test('</script> と <>& は文字として出し、値の中の {{ }} は置き換えない', { skip: AJV_SKIP }, () => {
  const { html } = make('d.html', (c) => { c.注意事項[1].箇条書き[0] = '</script><script>alert(1)</script> & {{MAIN}}'; });
  assert.ok(html.includes('&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; {{MAIN}}'));
  // 値の中の </script> がタグとして残ると、数が増える
  assert.equal(html.match(/<\/script>/g).length, 2, '切り替えのボタンの JS と、ページの JS だけ');
});

test('日本語と空白を含むパスは、URL の形にしたリンクから開ける', { skip: AJV_SKIP }, () => {
  const added = path.join(kit.dir, '見本', '返品の 流れ.md');
  fs.writeFileSync(added, 'x');
  const { html } = make('s.html', (c) => { c.見本.項目.push({ ...c.見本.項目[0], パス: '見本/返品の 流れ.md' }); });
  fs.rmSync(added);
  // 外の URL はファイルの有無を確かめられないので、一式の中を指すリンクの先だけを取り出す
  const targets = [...html.matchAll(/<a href="(\.\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(targets.includes('./' + ['見本', '返品の 流れ.md'].map(encodeURIComponent).join('/')), targets.join(' '));
  assert.ok(targets.every((t) => !t.includes(' ')), targets.join(' '));
});

test('入力欄は、選べる値があるときは切り替え、ないときは例を持つ入力欄にする', { skip: AJV_SKIP }, () => {
  const { html } = make('a.html');
  assert.match(html, /<input type="radio" name="工程" data-field="工程" value="結合" autocomplete="off" checked>/);
  // 間の属性の並びが変わっても合うように、タグの終わりの手前までを問わない
  assert.match(html, /<input type="text" data-field="アプリのリポジトリのパス"[^>]*placeholder="例: projects\/sample-shop">/);
  assert.match(html, /data-slot="工程">\(工程\)<\/span>/);
  // プロンプトの欄を 1 つずつ取り出し、置き換わっていない差し込みが残らないかを見る
  for (const [pre] of html.matchAll(/<pre[\s\S]*?<\/pre>/g)) assert.doesNotMatch(pre, /\{\{/);
});

test('共通の CSS と切り替えのボタンの JS を <head> に持ち、ひな形の CSS は色と文字の値を変数で書く', { skip: AJV_SKIP }, () => {
  const asset = (name) => fs.readFileSync(fileURLToPath(new URL(name === 'page-template.html' ? `../../assets/${name}` : `../../../共通/assets/${name}`, import.meta.url)), 'utf8');
  const head = make('t.html').html.split('</head>')[0];
  assert.ok(head.includes(`<style>\n${asset('skill-output.css').trimEnd()}`));
  assert.ok(head.includes(`<script>\n${asset('skill-output-theme.js').trimEnd()}\n</script>`));
  const own = asset('page-template.html').split('{{CSS}}')[1].split('</style>')[0];
  // 16 進の色を直接書くと、暗い表示で色が切り替わらない
  assert.doesNotMatch(own, /#[0-9a-f]{3,8}\b/i, '色');
  // 文字、角、余白の宣言を 1 つずつ取り出し、変数でない数値が残るかを見る。44px は、共通の CSS に変数がない切り替えのボタンの高さなので除く
  for (const [, name, value] of own.matchAll(/(font-size|font-weight|font-family|line-height|border-radius|padding[a-z-]*|margin[a-z-]*|gap|row-gap):\s*([^;}]+)/g)) assert.doesNotMatch(value.replace(/var\([^)]*\)/g, '').replace(/44px/g, ''), /[1-9]/, `${name}: ${value}`);
});

test('外れがあると HTML を書かない', { skip: AJV_SKIP }, () => {
  const { r, out } = make('e.html', (c) => { c.見本.項目[0].パス = 'ない.md'; });
  assert.equal(r.status, 1);
  assert.ok(!fs.existsSync(out));
});

const page = (type) => {
  const other = makeKit(type);
  try {
    const out = path.join(other.tmp, 'page.html');
    const r = run(RENDER, renderArgs([other.config(), other.dir, out]));
    assert.equal(r.status, 0, r.stderr);
    const html = fs.readFileSync(out, 'utf8');
    // CSS と JS にも部品の名前があるので、本文だけを見る
    return html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
  } finally {
    other.remove();
  }
};
const titlesOf = (html) => [...html.matchAll(/data-chapter><h2>([^<]+)<\/h2>/g)].map((m) => m[1]);

test('規約だけの一式は、矢印、プロンプトの欄、入力欄、案内の文、見本の表を出さない', { skip: AJV_SKIP }, () => {
  const main = page('規約');
  assert.deepEqual(titlesOf(main), ['1. お渡しする規約', '2. 使い始め方', '1. 取り扱いの注意']);
  for (const part of ['class="arrow', 'class="prompt', 'data-field', 'class="hint"', 'matrix', 'class="result"']) assert.ok(!main.includes(part), part);
  assert.ok(main.includes('<ol class="flow loose">'));
  assert.ok(main.includes('<p class="place">置く場所: プロジェクトのフォルダの <code>.claude/rules/</code></p>'));
  assert.equal([...main.matchAll(/data-step>/g)].length, 3);
  assert.equal([...main.matchAll(/<div class="tree">/g)].length, 1);
});

test('種類の混ざった一式は、列のない見本、4 章の注意事項、2 つの出典を出す', { skip: AJV_SKIP }, () => {
  const main = page('混在');
  assert.deepEqual(titlesOf(main), ['1. お渡しするもの', '2. できあがりの見本', '3. 一緒に渡す資料', '4. 使い始め方', '1. 使うツール', '2. 取り扱いの注意', '3. 資料へのお願い', '4. 見本を見てほしいお願い']);
  const matrix = main.slice(main.indexOf('<div class="box stack-table matrix">')).split('</table>')[0];
  assert.ok(!matrix.includes('<thead>'));
  assert.equal([...matrix.matchAll(/<td /g)].length, 1);
  assert.ok(main.includes('<p class="hint">会議の名前を入れると、コピーできます。</p>'));
  assert.ok(main.includes('</a><br><a href="https://example.com/convert-license"'));
  assert.ok(main.includes('<p class="lead">次の点がそろうと、議事録の直しが減ります。</p>'));
  assert.equal([...main.matchAll(/<ul class="attach">/g)].length, 1);
  assert.equal([...main.matchAll(/data-copy="prompt-0"/g)].length, 1);
});

test('引数が足りないときは 2', () => {
  assert.equal(run(RENDER, renderArgs([])).status, 2);
});

test('Ajv がないときは、理由と次にすることを 2 行で出し、設定の外れにしない', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-noajv-'));
  try {
    fs.writeFileSync(path.join(dir, 'config.json'), '{}');
    const script = fileURLToPath(new URL(`../${RENDER}`, import.meta.url));
    const r = spawnSync(process.execPath, [script, ...renderArgs([path.join(dir, 'config.json'), dir, path.join(dir, 'out.html')])], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: dir } });
    assert.equal(r.status, 1);
    // 2 つの文が、別の行の頭から始まることを見る
    assert.match(r.stderr, /^理由: .*Ajv/m);
    assert.match(r.stderr, /^ユーザーが次にすること: /m);
    assert.doesNotMatch(r.stderr, /外れが/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('リンクを通して実行しても、引数を確かめる', () => {
  const r = runByLink(RENDER, renderArgs([]));
  assert.equal(r.status, 2, r.stdout + r.stderr);
  // 前に別の文が出ても見つかるように、行の頭で探す
  assert.match(r.stderr, /^理由: /m);
});

test('書けないときと、assets/ を読めないときは、原因ごとの直し方を出す', { skip: AJV_SKIP }, () => {
  const out = path.join(kit.tmp, 'ないフォルダ', 'x.html');
  const unwritten = run(RENDER, renderArgs([kit.config(), kit.dir, out]));
  assert.equal(unwritten.status, 1);
  assert.ok(unwritten.stderr.includes(`${out} に書けるか`), unwritten.stderr);
  const copy = path.join(kit.tmp, 'スキルの写し');
  const skill = fileURLToPath(new URL('../../', import.meta.url));
  for (const name of ['scripts', 'references', 'assets']) fs.cpSync(path.join(skill, name), path.join(copy, name), { recursive: true });
  fs.rmSync(path.join(copy, 'assets', 'page-template.html'));
  const tools = process.env.SKILL_DATA_CHECK_TOOLS || path.join(skill, '.tools');
  const unread = spawnSync(process.execPath, [path.join(copy, 'scripts', RENDER), ...renderArgs([kit.config(), kit.dir, path.join(kit.tmp, 'y.html')])], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: tools } });
  assert.equal(unread.status, 1);
  assert.ok(unread.stderr.includes('assets/ のファイルを読めるか') && !unread.stderr.includes('に書けるか'), unread.stderr);
});
