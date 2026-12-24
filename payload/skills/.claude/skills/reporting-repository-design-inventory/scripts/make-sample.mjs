#!/usr/bin/env node
// 目的: 架空の小さなプロジェクト(html のテンプレート、jsx、vue、css、文書)を書き、画面の見た目の現状調査結果.json と報告の HTML を、部品の候補 1 件を人が認めた流れまで通して作って見本にする(見本を作るコマンド)。見本の JSON と HTML の中のプロジェクトのフォルダのパスは、架空の /work/my-app にする。テストも、writeFixture が書く同じ架空のプロジェクトを使う
// 引数: "<見本のフォルダ>"
// 読むもの: 一時フォルダの 部品の候補.json と 確かめた部品の候補.json と、書いた 画面の見た目の現状調査結果.json と 画面の見た目の現状調査結果.html(プロジェクトのフォルダのパスを架空のパスに置き換えるため)と、references/確かめた部品の候補.schema.json と確かめた部品の候補.つながり.json と部品の候補の選択.schema.json と部品の候補の選択.つながり.json(choice-lib.mjs 経由)、references/部品の候補.schema.json、references/画面の見た目の現状調査結果.schema.json、1 つ上のフォルダの SKILL.md の題名(make-result-folder.mjs、collect-inventory.mjs、check-component-candidates.mjs、add-components.mjs、check-inventory.mjs、build-report.mjs を子のプロセスで実行する)
// 書くもの: <見本のフォルダ>/project の下の架空のプロジェクト(部品の仕組みのタグ ui_button と ui_input は、標準のタグにないので自動で集まる)と、<見本のフォルダ>/project/design-inventory-results/2026-01-15-0900/ の 画面の見た目の現状調査結果.json、画面の見た目の現状調査結果.html、部品の候補の選択.json、.gitignore、<見本のフォルダ>/完了の報告.txt、環境変数 TMPDIR の下の一時フォルダ rdi-sample-…(終わる前に消す)。0 でないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は見本を作れなかった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { appendApproval, CANNOT_CHECK, ChoiceError, parseAnswer, readChecked } from './choice-lib.mjs';
import { CANDIDATE_SCHEMA } from './check-component-candidates.mjs';
import { run as checkShape } from './check-shape.mjs';
import { INVENTORY_NAME, INVENTORY_SCHEMA } from './inventory-file.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// 見本の承認は、write-choice.mjs と同じ appendApproval で書く。承認した日は、流す日によらず同じ中身にするため、決まった値にする。
const SAMPLE_APPROVAL_DAY = '2026-01-15';
function approve(work, out, project) {
  const checked = readChecked(path.join(work, '確かめた部品の候補.json'), project);
  appendApproval(out, checked, checked.list, parseAnswer('すべて', checked.list.map((c) => c.番号)), SAMPLE_APPROVAL_DAY);
}

export const FILES = {
  'app/css/main.css': `:root {
  --color-primary: #1A5FB4;
  --space-md: 16px;
}
/* .commented { color: #123456; } */
body { font-family: "Example Sans", sans-serif; font-size: 16px; line-height: 1.6; color: #222; }
.btn { padding: 8px var(--space-md); background: var(--color-primary); color: white; border-radius: 4px; transition: opacity 150ms ease; }
.btn-small { padding: 4px 8px; font-size: 12px; font-weight: bold; }
.card { box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2); letter-spacing: 0.02em; background-image: url(img/bg.png); }
p { color: #222; }
html, body { background: #fafafa; }
#app input.sample-readonly-text { background-color: #eeeeee; }
`,
  'src/order.html': `<html>
<head>
  <link rel="stylesheet" href="/css/main.css?v=1">
  <link rel="stylesheet" href="https://cdn.example.com/ext.css">
  <script src="https://cdn.example.com/lib.js"></script>
</head>
<body>
  <button class="btn"><%= label %></button>
  <button class="btn btn-small">{{ small }}</button>
  <div class="card ext-only" style="margin: 8px 0; color: #222222">
    <a href="#">詳しく</a>
  </div>
  <span class="tag-<%= kind %>">札</span>
</body>
</html>
`,
  'src/App.jsx': `import Kit from 'example-ui-kit';
import '../app/css/main.css';

export function App({ on }) {
  const accent = '#ff6600';
  return (
    <div className="card">
      <button className="btn" style={{ marginTop: 8, color: '#fff' }}>送信</button>
      <button className={on ? 'btn' : 'btn btn-small'}>切り替え</button>
    </div>
  );
}
`,
  'src/List.vue': `<template>
  <ul class="list">
    <li :class="{ active: on }" class="item">行</li>
  </ul>
</template>

<style scoped>
.list { padding: 16px; }
.item { border-bottom: 1px solid #ddd; }
.item.active { background: #eef; }
</style>
`,
  'docs/design-rule.md': `# 画面の決まり

ボタンの色は、青にする。
`,
  'docs/mock.html': `<button class="mock">モック</button>
`,
  'README.md': `# sample-shop

見本のお店。
`,
  'DESIGN.md': `---
name: sample-shop
---
`,
  'node_modules/lib/index.css': `.from-lib { color: #000; }
`,
};

// 部品の仕組みのタグ(ui_button、ui_input)を持つテンプレートと、JS が組み立てる部品(collect-inventory.mjs では集まらない)を持つファイル。
export const MECHANISM_FILES = {
  'src/shop.erb': `<ui_button type="primary" class="btn-main"/>
<ui_button type="secondary"></ui_button>
<ui_input type="text"></ui_input>
<table><tr><th class="cell" <%= attr("id", 'h1') %>>名前</th></tr></table>
<input type="checkbox" class="agree">
<input class="agree">
`,
  'src/toast.js': `export function showToast(text) {
  const el = document.createElement('div');
  el.className = 'toast toast-info';
  el.textContent = text;
  return el;
}
`,
};

// 実行者が決める部品の候補の見本(src/toast.js が JS で組み立てる部品)。
export const CANDIDATES = {
  候補: [{ ファイル: 'src/toast.js', 行: 3, 引用: "el.className = 'toast toast-info';", 部品と見た理由: 'className に決まったクラスを入れて、画面に出る通知の部品を組み立てている' }],
  名前の根拠: [{ ファイル: 'src/toast.js', 候補の行: 3, 行: 2, 引用: "document.createElement('div')" }, { ファイル: 'src/toast.js', 候補の行: 3, 行: 3, 引用: "el.className = 'toast toast-info'" }],
  決まらない: [],
};

export function writeMechanismFixture(dir) {
  for (const [rel, text] of Object.entries(MECHANISM_FILES)) {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  return dir;
}

export function writeFixture(dir) {
  for (const [rel, text] of Object.entries(FILES)) {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  return dir;
}

// SKILL.md の題名と、references/全スキル共通の決まり.md の章 2 の書式で、完了の報告の見本を作る。
export function reportSample() {
  // SKILL.md の題名は、最初の「# 」の行にある。
  const title = fs.readFileSync(path.join(HERE, '..', 'SKILL.md'), 'utf8').match(/^# (.+)$/m)[1];
  const dir = 'design-inventory-results/2026-01-15-0900/';
  return `**${title} が完了しました**\n- 結果のフォルダ: ${dir}\n- 画面の見た目の現状調査結果の JSON: ${dir}画面の見た目の現状調査結果.json\n- 画面の見た目の現状調査結果の報告の HTML: ${dir}画面の見た目の現状調査結果.html\n- 部品の候補の選択の JSON: ${dir}部品の候補の選択.json\n- 部品の候補の選択の HTML: なし\n- ツールのフォルダ: .claude/skills/reporting-repository-design-inventory/.tools/\n`;
}

export const SAMPLE_PROJECT = '/work/my-app';

const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };

function build(argv) {
  const project = writeMechanismFixture(writeFixture(path.join(path.resolve(argv[0]), 'project')));
  const out = path.join(project, 'design-inventory-results', '2026-01-15-0900');
  // 見本を作り直すときに、前の見本で止まらないようにする。
  fs.rmSync(out, { recursive: true, force: true });
  const run = (name, ...a) => spawnSync(process.execPath, [path.join(HERE, name), ...a], { encoding: 'utf8' });
  const work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-sample-'));
  try {
    fs.writeFileSync(path.join(work, '部品の候補.json'), JSON.stringify(CANDIDATES));
    const candidates = checkShape(CANDIDATE_SCHEMA, path.join(work, '部品の候補.json'));
    if (candidates.code !== 0) return stop(1, `見本の 部品の候補.json が形のファイルに合うと確かめられない(${candidates.lines.slice(0, 3).join('、')})。`, candidates.code === 2 ? CANNOT_CHECK : 'make-sample.mjs の CANDIDATES を形のファイルに合わせてから、もう一度実行する。');
    for (const [name, ...a] of [['make-result-folder.mjs', out], ['collect-inventory.mjs', project, out, '2026-01-15T09:00', work], ['check-component-candidates.mjs', path.join(work, '部品の候補.json'), project, out], ['@approve'], ['add-components.mjs', out, path.join(work, '確かめた部品の候補.json')], ['check-inventory.mjs', project, out, path.join(work, '確かめた部品の候補.json')], ['build-report.mjs', out]]) {
      if (name === '@approve') { approve(work, out, project); continue; }
      const r = run(name, ...a);
      if (r.status !== 0) { console.error(r.stderr); return 1; }
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  // 見本が、作った PC の一時フォルダのパスを持たないように、プロジェクトのフォルダのパスを架空の SAMPLE_PROJECT にする。
  for (const f of ['画面の見た目の現状調査結果.json', '画面の見た目の現状調査結果.html']) {
    const file = path.join(out, f);
    let text = fs.readFileSync(file, 'utf8');
    for (const p of new Set([fs.realpathSync(project), project])) text = text.split(p).join(SAMPLE_PROJECT);
    fs.writeFileSync(file, text);
  }
  const shape = checkShape(INVENTORY_SCHEMA, path.join(out, INVENTORY_NAME));
  if (shape.code !== 0) return stop(1, `パスを置き換えた ${INVENTORY_NAME} が形のファイルに合うと確かめられない(${shape.lines.slice(0, 3).join('、')})。`, shape.code === 2 ? CANNOT_CHECK : '外れの行が挙げる欄を書くスクリプトを直してから、もう一度実行する。');
  fs.writeFileSync(path.join(path.resolve(argv[0]), '完了の報告.txt'), reportSample());
  console.log(`書いた: ${out}`);
  return 0;
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) return stop(2, 'make-sample.mjs の引数が 1 つでない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。');
  try { return build(argv); } catch (e) {
    if (e instanceof ChoiceError) return stop(1, e.reason, e.next);
    return stop(1, `make-sample.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '見本のフォルダと一時フォルダに書けるかを確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
