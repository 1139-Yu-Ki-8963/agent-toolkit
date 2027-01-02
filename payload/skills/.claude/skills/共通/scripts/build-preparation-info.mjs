#!/usr/bin/env node
// 目的: e2e の準備情報(<e2e のフォルダ>/info/準備情報.json)を形のファイルで確かめ、人が読む HTML の「E2E テスト準備情報」を <e2e のフォルダ>/reports/準備情報.html の 1 ファイルに作る。--compare --from のときは、一時フォルダの準備情報の下書きを形で確かめ、何も書かずに、準備情報.json と準備情報.html を今の中身と比べた結果だけを出す。--write と --redraft は、下書きを同じように比べてから、違うか、ない書く先だけを書く
// 引数: [--compare --from "<準備情報の下書きの JSON>"] "<e2e のフォルダ>"。準備の確かめのあとの書き直しは --checked "<準備情報の下書きの JSON>" "<e2e のフォルダ>" [<工程> "<元の JSON の絶対パス>"] [--after-try-fix]
//   --write [--overwrite] [--written "<この実行で書いたパス>"]... "<下書き>" "<e2e>": この実行の前からあり中身が違うファイルがあり、--overwrite も --written もないときは、「上書きするパス: <パス>」を出して、書かずに終了コード 4。ほかは書いて {"results": [{"path", "state"}]}(state は「同じ」か「この実行で書いた」)を出す
//   --redraft "<下書き>" "<e2e>": この実行で書いた準備情報の書き直しなので、上書きを聞かずに書き、{compared, written, warnings} を出す。下書きが形に合わないときは、欄ごとの行を標準出力に出して終了コード 1
// 読むもの: references/準備情報.schema.json(準備情報の形)、このスキルの assets/skill-output.css(共通の見た目)と assets/skill-output-theme.js(明るい表示と暗い表示の切り替え)、<e2e のフォルダ>/info/準備情報.json(--compare のときは、下書きの JSON と、今の準備情報.json と準備情報.html)、このスキルのツールのフォルダ .tools/node_modules の eta と minisearch、根拠のファイル(あるかだけ)
// 書くもの: <e2e のフォルダ>/reports/準備情報.html(--compare のときは書かず、「同じ: <パス>」「違う: <パス>」「ない: <パス>」の 2 行を標準出力に出す)
// 終了コード: 0 は HTML を書いたか、比べた。1 は準備情報.json(--compare のときは下書き)が形に合わないか読めない。2 は呼び出しの誤りか、eta か minisearch を読めない
// 1. 準備情報.json を、references/準備情報.schema.json(SCHEMA)の形で、DB の制約で確かめる。合わない欄があれば、欄ごとに 1 行を出し、終了コード 1 で止まる。文字の欄に「step <数>-<数>」(手順書の番号)があるときも、形の違反として止まる。形に合ったときは、欄の間の決まり(DB の種類が postgres、mysql、sqlserver のときの データ.db.command が JSON の配列か、画面.facts の行「公開パスの頭」が 1 行あり、画面.screens の url と ログイン.urls がその頭で始まるか、起動済みの環境を使う形のときの 環境.facts の行「起動済みの環境をテストに使う許し」)も確かめ、外れた欄を直し方とともに出す。
// 2. このスキルの .tools/node_modules の eta で 1 枚の HTML を組む(HTML の作り方はスキル本体なので、使うパッケージも e2e/ でなくスキルの側に置く)。CSS、minisearch(UMD)、検索の索引、画面を切り替える JS は、すべてその HTML の中に入れ、外のファイルを読まない。
// 3. 左のメニューで選んだカテゴリー(と「はじめに」)だけを出す。切り替えはアンカー(#<カテゴリーの id>)、行のアンカーは <カテゴリーの id>--<節>-<行の id>。
// 根拠の source.file と、行の ref は、リポジトリのいちばん上からの相対パスか絶対パス。絶対パスはそのまま確かめ、HTML にも絶対パスで出す。ref は、HTML を別のフォルダに写してもリンクが切れないように、リンクにせず、パスを文字(code)で出す。ファイルがないときは警告を出す。
import スキル from './スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { judgeSync } from './shared/確かめる.mjs';
import { numberItems } from './number-preparation-items.mjs';
import { fillEmpty } from './read-preparation-info.mjs';
import { 止まる文 } from './shared/止まる文.mjs';
import { 直接か } from './shared/動作を選ぶ.mjs';

// ── 準備情報.json の形 ──
// すべての項目は、根拠(evidence)を 1 つ以上持つ。根拠は、ファイルと行(source)か、実行したコマンドと終了コードと時刻(verified)。
// アプリの標準のファイルは中身を写さず、ref でリポジトリのいちばん上からのパスか絶対パスを指す。決まらない値は「リポジトリに書かれていない」と書く。
const STATUS = ['できている', 'まだ', '確かめていない'];
// SCHEMA と HTML と準備の検査が、同じ 16 のカテゴリーを同じ順で使うため
export const CATEGORY_NAMES = ['環境', 'ログイン', 'アカウント', '画面', '画面の部品', 'データ', 'アプリの前提', 'テストの実行', '根拠', '情報の置き場所', '初回の準備', '依存と外部サービス', '既知の初期状態', '確認の方法', 'つまずきやすい点', '用語'];
export const NOT_WRITTEN = 'リポジトリに書かれていない';
// アカウント.addMethod の value の頭(テスト専用の利用者の追加の仕方)。準備の検査の accounts も、この 4 つを使う。
export const ADD_METHODS = ['e2e の seed で追加する', 'サービスが起動のときに', 'テストの中で作る', '追加できない: '];
// 最上位の欄「プロジェクトが持つ部品」の名前。準備のスキルが作り、UI を壊すスキルが screens/ の件を追加する(改造の跡)。
export const PARTS_KEY = 'プロジェクトが持つ部品';
export const SCHEMA = JSON.parse(readFileSync(スキル.part(fileURLToPath(new URL('../references/準備情報.schema.json', スキル.anchor()))), 'utf8'));
// 形のファイルの $comment のうち、値を等幅の字で出す欄と、欄ごとに 1 行の表で出す節を見分ける文。形の確かめは決まっていない語を拒むので、見せ方は $comment で持つ
const AS_CODE = 'HTML では、コマンドや URL と同じ、等幅の字で出す';
const AS_ITEMS = 'HTML では、欄ごとに 1 行の表で出す';

// ── 形の確かめ(SCHEMA に照らす) ──
export function resolveRef(node) {
  while (node && node.$ref) {
    // $ref の #/ のあとを / で分けて SCHEMA の中をたどり、内部の $ref だけを読むため
    const target = node.$ref.slice(2).split('/').reduce((o, k) => o[k], SCHEMA);
    const { $ref, ...rest } = node;
    node = { ...target, ...rest };
  }
  return node;
}
// 準備情報の値を SCHEMA で確かめ、合わない欄の行と、決まり 決まり/まとめ.sql/準備情報の決まり.sql の外れの行の配列を返す(合うときは空の配列)
export function validate(data) {
  const { 外れ, 流せない } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/準備情報の決まり.sql', スキル.anchor())), inputs: { 準備情報: { 中身: data } } }).出す物;
  if (流せない !== null) throw new Error(流せない);
  return 外れ;
}

// 読めないとき、外れがあるとき、呼ぶ子が終わったときの、止まるか、終了コード、文と、前の番号を引き継ぐかは、決まり 決まり/まとめ.sql/準備情報の止まり.sql が決める
const stopOf = (材料) => judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/準備情報の止まり.sql', import.meta.url)), inputs: { 材料: { 中身: 材料 } } }).出す物.止まり;
const halt = (材料) => {
  const { 行, 終了 } = stopOf(材料);
  for (const l of 行) console.error(l);
  if (終了 !== null) process.exit(終了);
};

// ── 人が読む HTML ──
// ページのアンカーの名前を英字の決まった名前にし、ページを 16 のカテゴリーの順で並べるため
const CATS = [
  ['環境', 'environment'], ['ログイン', 'login'], ['アカウント', 'accounts'], ['画面', 'screens'],
  ['画面の部品', 'components'], ['データ', 'data'], ['アプリの前提', 'app-premises'], ['テストの実行', 'running'],
  ['根拠', 'sources'], ['情報の置き場所', 'locations'], ['初回の準備', 'first-setup'], ['依存と外部サービス', 'dependencies'],
  ['既知の初期状態', 'initial-state'], ['確認の方法', 'checks'], ['つまずきやすい点', 'pitfalls'], ['用語', 'glossary'],
];
// 左の目次を、読む人が探す順の 5 つのまとまりにするため
export const GROUPS = [
  { label: '準備の状態', categories: ['確認の方法', '既知の初期状態'] },
  { label: '実行と環境', categories: ['初回の準備', 'テストの実行', '環境', 'ログイン'] },
  { label: 'テストの対象', categories: ['アカウント', '画面', '画面の部品', 'データ', '依存と外部サービス'] },
  { label: '注意事項', categories: ['アプリの前提', 'つまずきやすい点'] },
  { label: '参考情報', categories: ['根拠', '情報の置き場所', '用語'] },
];

const TEMPLATES = {
  '@doc': `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><%= it.site.title %></title>
<style>
<%~ it.style %>
</style>
<script>
<%~ it.themeJs %>
</script>
</head>
<body>
<header class="top" data-so-chrome>
  <a class="site" href="#intro"><%= it.site.title %><span class="site-sub so-sub"><%= it.site.subtitle %></span></a>
  <div class="search">
    <label class="sr-only" for="q">キーワードで探す</label>
    <input id="q" type="search" placeholder="キーワードで探す" autocomplete="off">
    <div id="results" class="results" hidden></div>
  </div>
</header>
<div class="wrap">
  <details class="toc" id="toc" data-so-chrome open>
    <summary>目次</summary>
    <nav class="so-nav" aria-label="目次">
      <a class="home" href="#intro" data-page="intro">はじめに</a>
      <% it.groups.forEach(function (g) { %>
      <p class="group so-sub"><%= g.label %></p>
      <ul>
        <% g.categories.forEach(function (c) { %>
        <li><a href="#<%= c.slug %>" data-page="<%= c.slug %>"><%= c.name %></a></li>
        <% }) %>
      </ul>
      <% }) %>
    </nav>
  </details>
  <main>
    <div class="page" id="page-intro" data-page="intro">
<%~ include('@index', it) %>
    </div>
    <% it.pages.forEach(function (p) { %>
    <div class="page" id="page-<%= p.slug %>" data-page="<%= p.slug %>" hidden>
<%~ include('@category', { category: p }) %>
    </div>
    <% }) %>
  </main>
</div>
<script>
<%~ it.minisearch %>
</script>
<script>
<%~ it.searchData %>
</script>
<script>
<%~ it.appJs %>
</script>
</body>
</html>
`,
  '@index': `<section class="section so-card">
  <h2>準備の状況</h2>
  <ul class="status-list">
    <% it.checks.forEach(function (c) { %>
    <li>
      <span class="badge so-tag <%= c.cls %>"><%= c.status %></span>
      <div>
        <p class="status-name"><%= c.name %></p>
        <p class="status-result"><%= c.result %></p>
        <%~ include('@evidence', { evidence: c.evidence }) %>
      </div>
    </li>
    <% }) %>
  </ul>
  <p class="more"><a href="<%= it.links.checks %>">確認の方法を見る</a></p>
</section>

<section class="section so-card">
  <h2>テストを実行するコマンド</h2>
  <p>e2e のフォルダで実行します。<%= it.shapeNote %>初めて実行するときは、先に<a href="<%= it.links.first %>">初回の準備</a>をします。</p>
  <% it.commands.forEach(function (c) { %>
  <div class="cmd">
    <div class="cmd-head"><span><%= c.name %></span> <span class="badge so-tag <%= c.cls %>"><%= c.status %></span></div>
    <pre class="cmdbox"><code class="so-code"><%= c.command %></code></pre>
  </div>
  <% }) %>
</section>

<section class="section so-card">
  <h2>プロジェクトが持つ部品</h2>
  <p>スキルが初回だけ雛形から作り、以後は上書きしない部品です。アプリに合わせて改造してよく、合否はスキルの確かめで決めます。</p>
  <% if (it.parts.length === 0) { %><p class="empty">なし</p><% } else { %>
  <ul class="plain">
    <% it.parts.forEach(function (p) { %><li><code class="so-code"><%= p.short %></code>(雛形 <%= p.templateShort %> <%= p.version %>)。<%= p.wrote %>。最後に確かめた結果: <%= p.lastCheck %> <details class="rec"><summary>詳しい記録</summary><code class="so-code"><%= p.file %></code> <span>雛形: <%= p.template %></span></details></li><% }) %>
  </ul>
  <% } %>
</section>

<section class="section so-card">
  <h2>次にすること</h2>
  <% if (it.next.length === 0) { %><p class="empty">なし</p><% } else { %>
  <ul class="plain">
    <% it.next.forEach(function (n) { %><li><%= n.value %> <%~ include('@evidence', { evidence: n.evidence }) %></li><% }) %>
  </ul>
  <% } %>
</section>

<section class="section so-card">
  <h2>状態のバッジ</h2>
  <p class="legend"><span class="badge so-tag ok">できている</span> 実行して確かめた <span class="badge so-tag todo">まだ</span> まだ作っていない <span class="badge so-tag unk">確かめていない</span> ファイルから書いたが、実行していない</p>
</section>
`,
  '@category': `
<section class="section so-card page-head">
<p class="crumb so-sub"><%= it.category.group %></p>
<h1><%= it.category.name %></h1>
<% if (it.category.sections.length > 1) { %>
<ul class="jump">
  <% it.category.sections.forEach(function (s) { %><li><a href="#<%= s.anchor %>"><%= s.title %></a></li><% }) %>
</ul>
<% } %>
</section>
<% it.category.sections.forEach(function (s) { %>
<%~ include('@section', { section: s }) %>
<% }) %>
`,
  '@section': `<% const s = it.section; %>
<section class="section so-card" id="<%= s.anchor %>">
  <h2><%= s.title %> <span class="count so-sub"><%= s.rows.length %> 件</span></h2>
  <% if (s.rows.length === 0) { %>
  <p class="empty">なし</p>
  <% } else if (s.mode === 'table') { %>
  <div class="table-wrap">
  <table class="so-table">
    <thead><tr>
      <% s.columns.forEach(function (c) { %><th scope="col"><%= c.title %></th><% }) %>
    </tr></thead>
    <tbody>
      <% s.rows.forEach(function (r) { %>
      <tr id="<%= r.anchor %>">
        <% r.cells.forEach(function (cell, i) { %>
        <td<%~ i === 0 ? ' class="name"' : '' %>><%~ include('@cell', { cell: cell }) %><% if (i === 0) { %><%~ include('@evidence', { evidence: r.evidence }) %><% } %></td>
        <% }) %>
      </tr>
      <% }) %>
    </tbody>
  </table>
  </div>
  <% } else { %>
  <% s.rows.forEach(function (r) { %>
  <div class="item" id="<%= r.anchor %>">
    <h3><%~ include('@cell', { cell: r.cells[0] }) %></h3>
    <dl>
      <% s.columns.forEach(function (c, i) { if (i === 0) return; %>
      <dt><%= c.title %></dt><dd><%~ include('@cell', { cell: r.cells[i] }) %></dd>
      <% }) %>
    </dl>
    <%~ include('@evidence', { evidence: r.evidence }) %>
  </div>
  <% }) %>
  <% } %>
</section>
`,
  '@cell': `<% const c = it.cell; %><% if (!c || c.text === undefined || c.text === '') { %><span class="none">なし</span><% } else if (c.kind === 'status') { %><span class="badge so-tag <%= c.cls %>"><%= c.text %></span><% } else if (c.kind === 'path') { %><code class="so-code"><%= c.text %></code> <details class="rec"><summary>詳しい記録</summary><code class="so-code"><%= c.full %></code></details><% } else if (c.kind === 'code') { %><code class="so-code"><%= c.text %></code><% } else { %><%= c.text %><% } %>`,
  '@evidence': `<% if (it.evidence && it.evidence.length) { %><details class="rec"><summary>詳しい記録</summary><span class="evidence so-sub">根拠: <% it.evidence.forEach(function (e, i) { %><%= i ? '、' : '' %><% if (e.source) { %><span class="src"><%= e.source.file %>:<%= e.source.line %></span><% } else { %><span class="src">実行した結果: <%= e.verified.command %>(終了コード <%= e.verified.exitCode %>、<%= e.verified.at %>)</span><% } %><% }) %></span></details><% } %>`,
};

// 共通の見た目(skill-output.css の写し)を、外のファイルを読まない 1 ファイルの出力の先頭に入れるため
const SKILL_OUTPUT_CSS = readFileSync(スキル.part(join(スキル.dir(), 'assets', 'skill-output.css')), 'utf8');
// 明るい表示と暗い表示の切り替えのボタン(skill-output-theme.js の写し)を、同じ 1 ファイルの出力の <head> に入れるため
const SKILL_OUTPUT_THEME_JS = readFileSync(スキル.part(join(スキル.dir(), 'assets', 'skill-output-theme.js')), 'utf8');
const STYLE = `* { box-sizing: border-box; }
a { text-decoration: none; }
main a:not([class]) { text-decoration: underline; }
a:hover { text-decoration: underline; }
code, pre { font-family: var(--so-mono); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.top { display: flex; align-items: center; gap: var(--so-space-2xl); padding: var(--so-space-md) 68px var(--so-space-md) max(var(--so-space-lg), calc((100vw - 1280px) / 2 + var(--so-space-lg))); border-bottom: 1px solid var(--so-line); position: sticky; top: 0; background: var(--so-surface); z-index: 10; }
.site { font-weight: var(--so-weight-h3); color: var(--so-fg); white-space: nowrap; }
.site-sub { display: block; }
.search { position: relative; flex: 1; max-width: 480px; margin-left: auto; }
.search input { width: 100%; font: inherit; min-height: 44px; padding: var(--so-space-sm) var(--so-space-md); border: 1px solid var(--so-line); border-radius: var(--so-radius-sm); background: var(--so-th); color: var(--so-fg); }
.search input:focus { outline: 2px solid var(--so-accent); outline-offset: -1px; border-color: var(--so-accent); }
.results { position: absolute; left: 0; right: 0; top: calc(100% + var(--so-space-xs)); background: var(--so-th); box-shadow: 0 4px 12px var(--so-line); border: 1px solid var(--so-line); border-radius: var(--so-radius-sm); max-height: 60vh; overflow: auto; }
.results ul { list-style: none; margin: 0; padding: var(--so-space-xs) 0; }
.results a { display: flex; justify-content: space-between; gap: var(--so-space-md); padding: var(--so-space-sm) var(--so-space-md); color: var(--so-fg); }
.results a:hover { background: var(--so-accent-soft); text-decoration: none; }
.hit-cat { color: var(--so-sub); white-space: nowrap; }
.no-hit { margin: 0; padding: var(--so-space-sm) var(--so-space-md); color: var(--so-sub); }
.wrap { display: flex; align-items: stretch; max-width: 1280px; margin: 0 auto; }
.toc { width: 232px; flex: none; background: var(--so-surface); border-right: 1px solid var(--so-line); }
.toc nav { position: sticky; top: 73px; max-height: calc(100vh - 73px); overflow: auto; padding: var(--so-space-lg) var(--so-space-sm) var(--so-space-2xl) var(--so-space-xs); }
.toc summary { display: none; }
.toc .home { display: block; margin-bottom: var(--so-space-sm); color: var(--so-fg); }
.toc .group { margin: var(--so-space-lg) 0 var(--so-space-xs); padding-left: var(--so-space-md); }
.toc ul { list-style: none; margin: 0; padding: 0; }
.toc a:hover { text-decoration: none; }
.toc a.current { color: var(--so-accent); background: var(--so-accent-soft); }
main { flex: 1; min-width: 0; padding: var(--so-space-2xl) var(--so-space-3xl) var(--so-space-3xl); }
h1 { margin: 0 0 var(--so-space-sm); }
h2 { margin: 0 0 var(--so-space-md); padding-bottom: var(--so-space-sm); border-bottom: 1px solid var(--so-line); }
h3 { margin: 0 0 var(--so-space-sm); }
.subtitle { margin: calc(var(--so-space-sm) * -1) 0 var(--so-space-md); }
.count { font-weight: var(--so-weight-body); margin-left: var(--so-space-sm); }
.crumb { margin: 0; }
.lead { color: var(--so-sub); margin: 0 0 var(--so-space-2xl); }
.page { display: flex; flex-direction: column; gap: var(--so-space-lg); }
.page[hidden] { display: none; }
.section { margin: 0; }
.page-head h1 { margin-bottom: 0; }
.jump { display: flex; flex-wrap: wrap; gap: var(--so-space-xs) var(--so-space-lg); list-style: none; padding: 0; margin: var(--so-space-sm) 0 0; }
.empty, .none { color: var(--so-sub); }
.table-wrap { overflow-x: auto; }
.so-table { width: 100%; }
.so-table th, .so-table td { vertical-align: top; }
.so-table th { white-space: nowrap; }
td.name { min-width: 12em; }
.item { padding: var(--so-space-md) 0 var(--so-space-lg); border-bottom: 1px solid var(--so-line); }
.item:last-child { border-bottom: none; }
dl { display: grid; grid-template-columns: 11em 1fr; gap: var(--so-space-xs) var(--so-space-lg); margin: 0; }
dt { color: var(--so-sub); }
dd { margin: 0; min-width: 0; }
.evidence { display: block; margin-top: var(--so-space-xs); overflow-wrap: anywhere; }
.src { font-family: var(--so-mono); display: inline-block; max-width: 100%; overflow-x: auto; white-space: nowrap; vertical-align: bottom; }
.rec { margin-top: var(--so-space-xs); }
.rec summary { cursor: pointer; color: var(--so-sub); font-size: var(--so-text-caption); }
.badge { white-space: nowrap; }
.badge.ok { background: var(--so-ok-bg); color: var(--so-ok); }
.badge.todo { background: var(--so-fix-bg); color: var(--so-fix); }
.badge.unk { background: var(--so-warn-bg); color: var(--so-warn); }
.status-list { list-style: none; padding: 0; margin: 0; }
.status-list li { display: grid; grid-template-columns: 8.5em 1fr; gap: var(--so-space-md); padding: var(--so-space-md) 0; border-bottom: 1px solid var(--so-line); }
.status-list .badge { justify-self: start; align-self: start; margin-top: var(--so-space-xs); }
.status-name { margin: 0; font-weight: var(--so-weight-h3); }
.status-result { margin: 0; color: var(--so-sub); }
.more { margin: var(--so-space-md) 0 0; }
.legend .badge { margin: 0 var(--so-space-xs) 0 var(--so-space-md); }
.legend .badge:first-child { margin-left: 0; }
.plain { padding-left: var(--so-space-lg); }
.cmd { margin: var(--so-space-md) 0; }
.cmd-head { margin-bottom: var(--so-space-xs); }
pre.cmdbox { margin: 0; overflow-x: auto; background: var(--so-code); border-radius: var(--so-radius-sm); padding: var(--so-space-md) var(--so-space-lg); }
pre code.so-code { display: inline; overflow: visible; background: none; padding: 0; }
@media (max-width: 800px) {
  .top { flex-wrap: wrap; gap: var(--so-space-sm); padding: var(--so-space-md) 68px var(--so-space-md) var(--so-space-lg); position: static; }
  .site { white-space: normal; }
  .search { max-width: none; flex-basis: 100%; }
  .wrap { display: block; }
  .toc { width: auto; border-right: none; border-bottom: 1px solid var(--so-line); padding: var(--so-space-sm) var(--so-space-lg); }
  .toc nav { position: static; max-height: none; padding: 0; }
  .toc summary { display: list-item; cursor: pointer; font-weight: var(--so-weight-h3); }
  main { padding: var(--so-space-lg) var(--so-space-lg) var(--so-space-3xl); }
  dl { grid-template-columns: 1fr; gap: 0; }
  dd { margin-bottom: var(--so-space-sm); }
  .status-list li { grid-template-columns: 1fr; gap: var(--so-space-xs); }
}
`;
const STYLE_EXTRA = `
[id] { scroll-margin-top: 72px; }
`;

// 目次の畳み方、アンカー(#<カテゴリー>、#<カテゴリー>--<行>)による画面の切り替え、検索。外のファイルを読まず、同じファイルの中の値だけを使う。
// 下の文字列の正規表現は、URL の先頭の # を外してページの名前を取り出し、HTML で意味を持つ 5 つの字を文字参照に置き換えて検索の結果を字のまま表示するためのもの
const APP_JS = `(function () {
  var toc = document.getElementById('toc');
  var narrow = window.matchMedia('(max-width: 800px)');
  function fitToc() { if (toc) toc.open = !narrow.matches; }
  fitToc();
  if (narrow.addEventListener) narrow.addEventListener('change', fitToc);
  var pages = {};
  Array.prototype.forEach.call(document.querySelectorAll('.page'), function (p) { pages[p.getAttribute('data-page')] = p; });
  var links = document.querySelectorAll('.toc a[data-page]');
  function route() {
    // ページの名前と比べられるように、URL の # を外す
    var h = location.hash.replace(/^#/, '');
    try { h = decodeURIComponent(h); } catch (e) {}
    var slug = h.split('--')[0];
    if (!pages[slug]) { slug = 'intro'; h = ''; }
    Object.keys(pages).forEach(function (k) { pages[k].hidden = k !== slug; });
    Array.prototype.forEach.call(links, function (a) {
      var on = a.getAttribute('data-page') === slug;
      a.classList.toggle('current', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var el = h.indexOf('--') >= 0 ? document.getElementById(h) : null;
    if (el) el.scrollIntoView(); else window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  route();
  var input = document.getElementById('q');
  var box = document.getElementById('results');
  if (!input || !box || !window.MiniSearch || !window.SEARCH_INDEX) return;
  var ms = window.MiniSearch.loadJS(window.SEARCH_INDEX, { fields: window.SEARCH_FIELDS, storeFields: ['name', 'category', 'url'], tokenize: window.SEARCH_TOKENIZE });
  function esc(s) {
    // 検索の結果の字を、HTML のタグとして解釈させないため
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function show() {
    var q = input.value.trim();
    if (!q) { box.hidden = true; box.innerHTML = ''; return; }
    var hits = ms.search(q, { prefix: true, combineWith: 'AND', boost: { name: 2 } }).slice(0, 20);
    box.innerHTML = hits.length === 0 ? '<p class="no-hit">当たる項目がありません</p>' : '<ul>' + hits.map(function (h) {
      return '<li><a href="' + esc(h.url) + '"><span class="hit-name">' + esc(h.name) + '</span><span class="hit-cat">' + esc(h.category) + '</span></a></li>';
    }).join('') + '</ul>';
    box.hidden = false;
  }
  box.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('a')) { box.hidden = true; setTimeout(route, 0); }
  });
  input.addEventListener('input', show);
  input.addEventListener('keydown', function (e) { if (e.key === 'Escape') { input.value = ''; show(); } });
  document.addEventListener('click', function (e) { if (!box.contains(e.target) && e.target !== input) box.hidden = true; });
})();
`;

// 日本語は 2 文字ずつ、英数字は語ごとに区切る。ブラウザの検索も、この関数の字を HTML に埋め込んで使う(TOKENIZE_SRC)。
const tokenize = function (text) {
  var out = [];
  // 英数字と _ の連なりは語として、記号と空白を除いた日本語などの連なりはまとまりとして取り出すため
  var parts = String(text).match(/[A-Za-z0-9_]+|[^\sA-Za-z0-9_!-\/:-@\[-\x60{-~、。，．・「」『』（）［］｛｝〈〉《》【】…—―〜]+/g) || [];
  for (var i = 0; i < parts.length; i++) {
    var w = parts[i];
    // 英数字の語は 2 文字ずつに分けず、小文字にそろえて 1 語で登録するため
    if (/^[A-Za-z0-9_]/.test(w)) { out.push(w.toLowerCase()); continue; }
    var ch = Array.from(w);
    if (ch.length === 1) { out.push(w); continue; }
    for (var j = 0; j < ch.length - 1; j++) out.push(ch[j] + ch[j + 1]);
  }
  return out;
};
// ブラウザには、この関数の字をそのまま写し、node の検索の索引と同じ区切りにするため
const TOKENIZE_SRC = tokenize.toString();
// 状態ごとに、バッジの色の class を分けるため
const STATUS_CLASS = { できている: 'ok', まだ: 'todo', 確かめていない: 'unk' };
// id と根拠を、表の列に並べないため
const SKIP = new Set(['id', '識別', '番号', 'evidence']);

// フォルダの区切りと拡張子を持つ 1 語の字は、使う人が開かないファイルの場所なので、本文にはファイルの名前だけを出し、全体を「詳しい記録」の中に出す
const isPath = (v) => typeof v === 'string' && !/\s|:\/\//u.test(v) && /\//u.test(v) && /\.[A-Za-z0-9]+(:\d+)?$/u.test(v);
// 末尾の「:行番号」を外し、ファイルの名前だけを取り出すため
const baseName = (v) => v.replace(/:\d+$/u, '').split('/').pop();

// 1 つの節の表を作る。配列の節は、要素ごとに 1 行。欄の集まりの節($comment が AS_ITEMS)は、欄ごとに 1 行の「項目」と「中身」の表。
// アンカーは、カテゴリーの id を頭に付け(<カテゴリーの id>--<節>-<行の id>)、カテゴリーが違っても重ならない。
function buildSection(slug, key, secSchema, value) {
  const sectionAnchor = `${slug}--${key}`;
  const cellOf = (k, prop, v) => {
    if (v === undefined) return { text: '' };
    const p = resolveRef(prop);
    if (Array.isArray(v)) return { text: v.join('、') };
    if (p.enum && STATUS.includes(v)) return { kind: 'status', text: v, cls: STATUS_CLASS[v] };
    if (isPath(v)) return { kind: 'path', text: baseName(v), full: v };
    if (k === 'ref') return v === NOT_WRITTEN ? { text: v } : { kind: 'code', text: v };
    if (p.$comment === AS_CODE) return { kind: 'code', text: v };
    return { text: v };
  };
  // 1 つの値の節(item。例: アカウント.usersFile)は、「項目」と「中身」の 1 行の表。
  if (secSchema.$comment !== AS_ITEMS && !secSchema.items && secSchema.properties?.value) {
    const r = { id: key, anchor: `${sectionAnchor}-${key}`, evidence: value.evidence, cells: [{ text: secSchema.title }, cellOf('value', secSchema.properties.value, value.value)] };
    return { key, anchor: sectionAnchor, title: secSchema.title, mode: 'table', columns: [{ title: '項目' }, { title: '中身' }], rows: [r], docs: [{ anchor: r.anchor, name: r.cells[0].text, text: r.cells[1].text }] };
  }
  if (secSchema.$comment === AS_ITEMS) {
    const rows = Object.entries(secSchema.properties).map(([k, p]) => ({
      id: k, anchor: `${sectionAnchor}-${k}`, evidence: value[k].evidence,
      cells: [{ text: p.title }, cellOf('value', p.properties.value, value[k].value)],
    }));
    return { key, anchor: sectionAnchor, title: secSchema.title, mode: 'table', columns: [{ title: '項目' }, { title: '中身' }], rows, docs: rows.map((r) => ({ anchor: r.anchor, name: r.cells[0].text, text: r.cells[1].text })) };
  }
  const itemSchema = resolveRef(secSchema.items);
  const props = Object.entries(itemSchema.properties).filter(([k]) => !SKIP.has(k)).filter(([k]) => itemSchema.required.includes(k) || value.some((r) => r[k] !== undefined));
  const columns = props.map(([k, p]) => ({ key: k, title: p.title ?? resolveRef(p).title ?? k, prop: p }));
  const rows = value.map((r) => ({ id: r.id, anchor: `${sectionAnchor}-${r.id}`, evidence: r.evidence, cells: columns.map((c) => cellOf(c.key, c.prop, r[c.key])) }));
  const docs = value.map((r) => ({
    anchor: `${sectionAnchor}-${r.id}`, name: r.name,
    // 検索の本文に、id と名前と根拠を重ねて入れないため
    text: Object.entries(r).filter(([k]) => !['id', '識別', '番号', 'name', 'evidence'].includes(k)).map(([, v]) => (Array.isArray(v) ? v.join(' ') : String(v))).join(' '),
  }));
  // 列が 5 つより多い節を、縦に並べて読めるようにするため
  return { key, anchor: sectionAnchor, title: secSchema.title, mode: columns.length > 5 ? 'list' : 'table', columns: columns.map(({ key: k, title }) => ({ key: k, title })), rows, docs };
}

// <script> の中に置く JS と JSON が、</script や <!-- で閉じないようにする。
const safeScript = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

// 準備情報の下書きに識別と番号を補って、準備情報.json に書く。前に振った番号は、今の準備情報.json から引き継ぐ。書いた直後に読み直し、形に合わないときは例外を投げる
export function writePreparationInfo(draft, info) {
  let previous = null;
  // 引き継ぐかは SQL が、ファイルの有無と読めたかの事実で決める
  let read = true;
  try { previous = JSON.parse(readFileSync(info, 'utf8')); } catch { read = false; }
  if (!stopOf({ 前: { ある: existsSync(info), 読めた: read } }).引き継ぐ) previous = null;
  mkdirSync(dirname(info), { recursive: true });
  writeFileSync(info, `${JSON.stringify(numberItems(fillEmpty(JSON.parse(readFileSync(draft, 'utf8'))).data, previous), null, 2)}\n`);
  const { 投げる } = stopOf({ 外れ: validate(JSON.parse(readFileSync(info, 'utf8'))) });
  if (投げる !== null) throw new Error(投げる);
}

// 下書きを今の中身と比べ、違うか、ない書く先だけを書く。redraft は、決め直した下書きの書き直し
function writeFlow(redraft, args) {
  const self = fileURLToPath(import.meta.url);
  const stop = (reason, next) => { console.error(止まる文(reason, next)); process.exit(2); };
  let overwrite = redraft;
  const written = [];
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (!redraft && args[i] === '--overwrite') overwrite = true;
    else if (!redraft && args[i] === '--written' && args[i + 1]) written.push(resolve(args[++i]));
    else rest.push(args[i]);
  }
  const [draft, dir, ...extra] = rest;
  if (!draft || !dir || extra.length > 0) {
    stop(`build-preparation-info.mjs ${redraft ? '--redraft' : '--write'} の引数が違う`, `node build-preparation-info.mjs ${redraft ? '--redraft' : '--write [--overwrite] [--written "<パス>"]...'} "<準備情報の下書きの JSON>" "<e2e のフォルダ>" の形で実行し直す。`);
  }
  const e2e = resolve(dir);
  // 出力の 1 行目(空の行は飛ばす)。ないときは null
  const first = (text) => text.split('\n').find((l) => l.trim()) ?? null;
  const node = (...list) => spawnSync(process.execPath, [self, ...list], { encoding: 'utf8' });
  const cmp = node('--compare', '--from', draft, e2e);
  // 形に合わない欄の行を、やり直しの step が「準備の確かめの違反」にするため、標準出力に写す
  const compareEnd = stopOf({ 子: { 段: '比べる', status: cmp.status, redraft, 行: first(redraft ? `${cmp.stderr || cmp.stdout}` : cmp.stderr || '') } });
  if (compareEnd.終了 === 2) stop(compareEnd.理由, compareEnd.次);
  if (compareEnd.終了 !== null) {
    for (const l of cmp.stderr.split('\n')) if (l.trim()) console.log(l);
    process.exit(compareEnd.終了);
  }
  // 比べた結果の行は「同じ: <パス>」の形なので、頭の語とパスに分ける
  const lines = cmp.stdout.split('\n');
  const compared = lines.filter((l) => /^(同じ|違う|ない): /.test(l)).map((l) => ({ state: l.slice(0, l.indexOf(': ')), path: l.slice(l.indexOf(': ') + 2) }));
  // 上書きを止めるかは、決まり/まとめ.sql/上書きの止まり.sql が決める。パスは SQL を通すと字が変わることがあるので、ここで入れる
  const held = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/上書きの止まり.sql', import.meta.url)), inputs: { 比べ: { 中身: { 上書き可: overwrite, 頭: '上書きするパス', 行: compared.map((c) => ({ 状態: c.state, 書いた: written.includes(resolve(c.path)) })) } } } }).問題;
  if (held.length > 0) { for (const p of held) console.log(p.理由.replace('{パス}', () => compared[Number(p.場所)].path)); process.exit(held[0].終了); }
  const info = join(e2e, 'info', '準備情報.json');
  const html = join(e2e, 'reports', '準備情報.html');
  const stateOf = (p) => compared.find((c) => resolve(c.path) === p)?.state ?? 'ない';
  const wrote = [];
  if (stateOf(info) !== '同じ') {
    try { writePreparationInfo(draft, info); } catch { stop(`${info} を書けない。`, `${redraft ? dir : `${e2e}/`} に書けるかを確かめてから、もう一度依頼する。`); }
    wrote.push(info);
  }
  // 準備情報.json を書き直したときは、HTML の比べた結果が古いので、--write は HTML も作り直す
  if (stateOf(html) !== '同じ' || (!redraft && wrote.length > 0)) {
    const b = node(e2e);
    const buildEnd = stopOf({ 子: { 段: '作る', status: b.status, redraft, 行: first(redraft ? `${b.stderr || b.stdout}` : b.stderr || '') } });
    if (buildEnd.終了 !== null) stop(buildEnd.理由, buildEnd.次);
    wrote.push(html);
  }
  if (redraft) {
    const name = (p) => relative(e2e, p).split(sep).join('/');
    const warnings = lines.filter((l) => l.startsWith('警告: ')).map((l) => l.slice(4));
    console.log(JSON.stringify({ compared: { 'info/準備情報.json': stateOf(info), 'reports/準備情報.html': stateOf(html) }, written: wrote.map(name), warnings }, null, 2));
  } else console.log(JSON.stringify({ results: [info, html].map((p) => ({ path: p, state: wrote.includes(p) ? 'この実行で書いた' : '同じ' })) }, null, 2));
  process.exit(0);
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--write' || args[0] === '--redraft') return writeFlow(args[0] === '--redraft', args.slice(1));
  // --compare --from は、書く前に比べる step が、一時フォルダの下書きを形で確かめ、書かずに比べた結果だけを得るため
  const compare = args[0] === '--compare';
  if (compare && (args[1] !== '--from' || !args[2])) { console.error('呼び出しの誤り: --compare に --from "<準備情報の下書きの JSON>" がない。直し方: node build-preparation-info.mjs --compare --from "<準備情報の下書きの JSON>" "<e2e のフォルダ>" の形で実行し直す'); process.exit(2); }
  const [dirArg, ...extra] = compare ? args.slice(3) : args;
  if (!dirArg || extra.length > 0) { console.error('呼び出しの誤り: e2e のフォルダが渡されていないか、引数が多い。直し方: node build-preparation-info.mjs [--compare --from "<準備情報の下書きの JSON>"] "<e2e のフォルダ>" の形で、アプリのリポジトリの e2e/ のパスを 1 つ渡して実行し直す'); process.exit(2); }
  const e2e = resolve(dirArg);
  const info = join(e2e, 'info', '準備情報.json');
  const file = compare ? resolve(args[2]) : info;
  let data;
  try { data = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { halt({ 読めない: { 道: file, 文: e.message } }); }
  // 前の版が空の字で書いた値では止まらず、埋めて読み、埋めた欄を警告に出す
  const empty = fillEmpty(data);
  data = empty.data;
  let errors;
  try { errors = validate(data); } catch (e) { console.error(`呼び出しの誤り: ${e.message}`); process.exit(2); }
  halt({ 外れ: errors });

  const tools = join(スキル.dir(), '.tools');
  const req = createRequire(join(tools, 'package.json'));
  let Eta;
  let MiniSearch;
  let umdSource;
  try {
    ({ Eta } = await import(pathToFileURL(req.resolve('eta')).href));
    MiniSearch = req('minisearch');
    const umd = join(tools, 'node_modules/minisearch/dist/umd/index.js');
    if (!existsSync(umd)) throw new Error(`${umd} がない`);
    umdSource = readFileSync(umd, 'utf8');
  } catch (e) { console.error(`呼び出しの誤り: ${tools}/node_modules の eta か minisearch を読めない(${e.message})。直し方: 中止せずに、AI が、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、同じコマンドを実行し直して続ける`); process.exit(2); }

  // 警告の行(空の字の欄、ない根拠のファイル、行の数を超える根拠の行、行き先がない ref)は、決まり 決まり/まとめ.sql/準備情報の警告.sql が決める。相対パスは、リポジトリ(e2e のフォルダの親)の下から探す
  const warnings = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/準備情報の警告.sql', import.meta.url)), base: join(e2e, '..'), inputs: { 準備情報: { 中身: data }, 空の欄: { 中身: { filled: empty.filled, none: empty.none } } } }).出す物.警告;

  const slugOf = Object.fromEntries(CATS);
  const groupOf = Object.fromEntries(GROUPS.flatMap((g) => g.categories.map((c) => [c, g.label])));
  const groups = GROUPS.map((g) => ({ label: g.label, categories: g.categories.map((name) => ({ name, slug: slugOf[name] })) }));
  const catSchemas = SCHEMA.properties.categories.properties;
  const pages = CATS.map(([name, slug]) => ({
    name, slug, group: groupOf[name],
    sections: Object.entries(catSchemas[name].properties).map(([key, s]) => buildSection(slug, key, s, data.categories[name][key])),
  }));

  // 名前と本文を検索の対象にし、ブラウザの検索も同じ欄を使うため
  const FIELDS = ['name', 'text'];
  const ms = new MiniSearch({ fields: FIELDS, storeFields: ['name', 'category', 'url'], tokenize });
  const docs = pages.flatMap((p) => p.sections.flatMap((s) => s.docs.map((d) => ({ id: d.anchor, name: d.name, text: d.text, category: p.name, url: `#${d.anchor}` }))));
  ms.addAll(docs);
  const searchData = `window.SEARCH_TOKENIZE = ${TOKENIZE_SRC};\nwindow.SEARCH_FIELDS = ${JSON.stringify(FIELDS)};\nwindow.SEARCH_INDEX = ${JSON.stringify(ms.toJSON())};\n`;

  // 準備情報の値の字を、HTML の中でそのままの字で見せるため
  const eta = new Eta({ autoEscape: true, autoTrim: false });
  for (const [k, v] of Object.entries(TEMPLATES)) eta.loadTemplate(k, v);
  const withCls = (xs) => xs.map((c) => ({ ...c, cls: STATUS_CLASS[c.status] }));
  const c = data.categories;
  const html = eta.render('@doc', {
    site: { title: data.meta.title, subtitle: data.meta.subtitle, app: data.meta.app },
    groups, pages,
    style: SKILL_OUTPUT_CSS + STYLE + STYLE_EXTRA,
    themeJs: safeScript(SKILL_OUTPUT_THEME_JS),
    minisearch: safeScript(umdSource),
    searchData: safeScript(searchData),
    appJs: safeScript(APP_JS),
    // 雛形のパスからフォルダの部分を外し、本文にファイルの名前だけを出すため
    parts: data[PARTS_KEY].map((p) => ({ ...p, short: baseName(p.file), templateShort: p.template.replace(/(?:[^\s/]+\/)+/gu, '') })),
    checks: withCls(c.確認の方法.checks), commands: withCls(c.テストの実行.commands), next: c.確認の方法.next,
    shapeNote: c.環境.shape.shape.value === '実行のたびに立てて止める' ? 'テスト用の環境は、実行のたびに立てて、終わったら止めます。' : '起動済みのテスト専用の環境を使い、起動も停止もしません。',
    links: { checks: `#${slugOf['確認の方法']}`, first: `#${slugOf['初回の準備']}` },
  });
  const out = join(e2e, 'reports', '準備情報.html');
  if (compare) {
    // 準備情報.json は、識別と番号のほかの値を比べ(識別と番号がない前の形のファイルは、次に書くときに補う)、HTML は、作る字を比べる。「同じ」「違う」「ない」は、決まり 決まり/まとめ.sql/準備情報の比べ.sql が決める
    const now = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null);
    const numbered = (t) => { try { const v = JSON.parse(t); return [JSON.stringify(numberItems(v, v)), JSON.stringify(numberItems(data, v))]; } catch { return null; } };
    const j = now(info);
    const material = { json: { 道: info, ある: j !== null, 組: j === null ? null : numbered(j) }, html: { 道: out, 今: now(out), 作る: html } };
    for (const l of judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/準備情報の比べ.sql', import.meta.url)), inputs: { 材料: { 中身: material } } }).出す物.行) console.log(l);
    for (const w of warnings) console.log(`警告: ${w}`);
    return;
  }
  mkdirSync(join(e2e, 'reports'), { recursive: true });
  writeFileSync(out, html);

  console.log(`${out} を 1 ファイルで書いた(カテゴリー ${pages.length} 件と「はじめに」)。検索の項目は ${docs.length} 件。`);
  for (const w of warnings) console.log(`警告: ${w}`);
}

// --checked: 準備の確かめのあとの下書きを --compare --from で形で確かめて今の中身と比べ、違うか、ない書く先だけを書き直し、準備の検査の verified で確かめて、次の行き先を終了コードで分ける。
// 0 は書き直して verified が通った。5 は同じく --after-try-fix を渡した。1 は下書きが形に合わない(何も書かない)。6 は verified が通らない。2 は中止。テストのときだけ、環境変数 PREP_INFO_BUILDER と E2E_SETUP_CHECKER で、呼ぶスクリプトを差し替える
function checkedMain(args) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const builder = process.env.PREP_INFO_BUILDER || fileURLToPath(import.meta.url);
  const checker = process.env.E2E_SETUP_CHECKER ? [process.env.E2E_SETUP_CHECKER] : [path.join(here, 'shared', 'e2eを動かす.mjs'), path.join(スキル.dir(), 'scripts', '決まり/e2eを動かす.json'), 'check'];
  const abort = (reason, next) => {
    console.error(止まる文(reason, next));
    process.exit(2);
  };
  const afterTryFix = args.includes('--after-try-fix');
  // 工程と元の JSON を受け取るかは、スキルごとに違うので、assets/ のデータに持つ
  const { 工程と元のJSONを受け取る: takesCase } = JSON.parse(fs.readFileSync(path.join(スキル.dir(), 'assets', '共通のスクリプトの値.json'), 'utf8'));
  const [draft, e2e, proc, casesFile, ...extra] = args.filter((a) => a !== '--after-try-fix');
  if (!draft || !e2e || (proc !== undefined && !casesFile) || proc === '' || (!takesCase && proc !== undefined) || extra.length > 0) abort('build-preparation-info.mjs --checked の引数が足りないか多い', '"<準備情報の下書きの JSON>" "<e2e のフォルダ>" [<工程> "<元の JSON の絶対パス>"] [--after-try-fix] の形で、もう一度実行する。');
  // 出力を行に分け、理由に出す 1 行目を取り出すため。ないときは null
  const firstLine = (r) => `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/)[0] || null;
  // 子の終了を SQL に渡し、中止ならここで止める。戻り値は終了コード(進むときは null)
  const childEnd = (段, r, more = {}) => {
    const s = stopOf({ 子: { 段, status: r.status, 行: firstLine(r), ...more } });
    if (s.終了 === 2) abort(s.理由, s.次);
    return s.終了;
  };
  // 出力を行に分け、空の行を除くため
  const lines = (text) => (text || '').split(/\r?\n/).filter((l) => l.trim() !== '');
  // maxBuffer(64 * 1024 * 1024): e2e の実行の出力、伏せた report.json、DB の行は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
  const node = (script, list, cwd) => spawnSync(process.execPath, [script, ...list], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = { '警告': [], '書く先の比べた結果': [], '準備情報の形の違反': [], '準備の確かめの違反': [] };

  const cmp = node(builder, ['--compare', '--from', draft, e2e]);
  const compareEnd = childEnd('確かめの比べ', cmp);
  if (compareEnd !== null) {
    // 形に合わない欄ごとの行は標準エラーに出るので、最後のまとめの行を除いて違反にする。
    out['準備情報の形の違反'] = lines(cmp.stderr).filter((l) => !l.startsWith('問題あり:'));
    console.log(JSON.stringify(out));
    process.exit(compareEnd);
  }
  const infoPath = path.join(e2e, 'info', '準備情報.json');
  const htmlPath = path.join(e2e, 'reports', '準備情報.html');
  const state = {};
  for (const l of lines(cmp.stdout)) {
    if (l.startsWith('警告: ')) { out['警告'].push(l.slice(4)); continue; }
    // 「同じ」「違う」「ない」の行を、比べた結果とパスに分けるため
    const m = /^(同じ|違う|ない): (.+)$/.exec(l);
    if (m) state[path.resolve(m[2])] = m[1];
  }
  for (const [p, write] of [
    [infoPath, () => {
      try { writePreparationInfo(draft, infoPath); } catch {
        abort(`${infoPath} を書けない`, `${e2e}/ に書けるかを確かめてから、もう一度依頼する。`);
      }
    }],
    [htmlPath, () => {
      const b = node(builder, [e2e]);
      childEnd('確かめの作る', b);
    }],
  ]) {
    const result = state[path.resolve(p)] ?? 'ない';
    // この実行で書いたファイルの書き直しなので、上書きを聞かずに、中身が同じでないときだけ書く。
    if (result !== '同じ') write();
    out['書く先の比べた結果'].push({ 'パス': path.relative(e2e, p).split(path.sep).join('/'), '結果': result, 'この実行で書いた': result !== '同じ' });
  }
  // 工程を渡さない呼び出しでは、verified に「-」を渡し、データ.requiredData の行を確かめさせない
  const vArgs = [e2e, 'verified', 'info/準備情報.json', proc ?? '-', 'work/results/setup/report.json', 'work/results/prep/report.json'];
  if (casesFile) vArgs.push(casesFile);
  const v = node(checker[0], [...checker.slice(1), ...vArgs], e2e);
  const verifiedEnd = childEnd('確かめ', v, { 試した後: afterTryFix, 道: infoPath });
  // 0 と 5 のほかの終了は、確かめの違反
  if (v.status !== 0) out['準備の確かめの違反'] = lines(v.stderr).filter((l) => !l.startsWith('問題あり:'));
  console.log(JSON.stringify(out));
  process.exit(verifiedEnd);
}

if (直接か(import.meta.url)) {
  if (process.argv[2] === '--checked') checkedMain(process.argv.slice(3));
  else await main();
}
