#!/usr/bin/env node
// 目的: read-target.js のテスト。.fixtures/read-target-samples/ の架空の見本を一時フォルダに写し、--collect と --decide を実行して、
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// ファイルの集め方(シンボリックリンクのフォルダと、輪になるリンクを含む)、除外、100 件、読み込み先のたどり方、import type、末尾の一致、前の実行の残り、入口が 2 つ以上、ふだんのデータが 2 つ以上、
// パッケージの名前と開発サーバーの URL、サーバーで値を埋める画面、DB の道と API の道の条件と中止、DB の道のサーバー側のスクリプトの探し方
// (リポジトリのいちばん上の下、同じ名前か画面が呼ぶ API のパス)、見つけられないときに終了コード 0 と「回す: 調べて合わせる」の行で調べて合わせるに回すことと、調べて合わせるサブエージェントの記入 target-fix.json の確かめ、ログインの状態のファイル、部品の名前、
// 準備の一式の見分け方、わざと外した答え(形が違う、引用がその行にない、決まらない、選択肢の外)で止まること、同じ入力から同じ出力になることを確かめる。
// 使い方: node read-target.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'read-target.js');
const SAMPLES = path.join(__dirname, '.fixtures', 'read-target-samples');
let failed = 0;
let count = 0;
function t(name, fn) { count++; try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }

function sandbox(samples) {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rt-'));
  for (const s of samples) fs.cpSync(path.join(SAMPLES, s), path.join(root, s), { recursive: true });
  // 作業場の頭に .git を置き、プロジェクトのフォルダとリポジトリの根を探す処理が、作業場より上のフォルダ(TMPDIR の上の package.json など)を見ないようにする。
  fs.mkdirSync(path.join(root, '.git'));
  const tmp = path.join(root, '.tmp-work');
  fs.mkdirSync(tmp);
  return { root, tmp };
}
function write(root, rel, text) { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
function run(sb, args) {
  const r = cp.spawnSync(process.execPath, [SCRIPT, ...args, '--tmp', sb.tmp, '--root', sb.root], { encoding: 'utf8', cwd: sb.root });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function request(sb, o) {
  const req = Object.assign({ target: 'ない', writeTo: 'ない', devUrl: 'ない', scope: 'ない', normalWidth: 'ない', wideWidth: 'ない', range: 'すべての流れ' }, o);
  fs.writeFileSync(path.join(sb.tmp, 'confirmed-request.json'), JSON.stringify(req));
  return path.join(sb.tmp, 'confirmed-request.json');
}
function collect(sb, o) { return run(sb, ['--collect', request(sb, o)]); }
const jr = (sb, name) => JSON.parse(fs.readFileSync(path.join(sb.tmp, name), 'utf8'));
function lineWith(sb, file, sub) {
  const lines = fs.readFileSync(path.join(sb.root, file), 'utf8').split('\n');
  const i = lines.findIndex((l) => l.includes(sub));
  assert.ok(i >= 0, `${file} に「${sub}」の行がない`);
  return { file, line: i + 1, quote: lines[i].trim() };
}
// 答えを書く。fn(q) は 'はい' か 'いいえ' か [答え, 根拠]。はいで根拠がないときは、問いの行の文字を根拠にする(q1 だけ)。
function answer(sb, fn) {
  const qs = jr(sb, 'target-questions.json').questions;
  const answers = qs.map((q) => {
    let r = fn(q);
    if (r === undefined) r = 'いいえ';
    const [a, ev] = Array.isArray(r) ? r : [r, undefined];
    const o = { id: q.id, answer: a };
    if (ev) o.evidence = ev;
    else if (a === 'はい' && q.kind === 'q1') o.evidence = lineWith(sb, q.file, fs.readFileSync(path.join(sb.root, q.file), 'utf8').split('\n')[q.line - 1].trim());
    return o;
  });
  fs.writeFileSync(path.join(sb.tmp, 'target-answers.json'), JSON.stringify({ answers }));
}
const yesNames = (...names) => (q) => (q.kind === 'q1' && names.includes(q.name) ? 'はい' : 'いいえ');
const decide = (sb) => run(sb, ['--decide']);
function expectAbort(r, reasonPart) {
  assert.strictEqual(r.code, 2, `終了コードが 2 でない: ${r.code} ${r.err}`);
  // 中止の理由とユーザーが次にすることは、標準エラーの 2 行で出る。
  const lines = r.err.trim().split('\n');
  assert.strictEqual(lines.length, 2, '中止の文面が 2 行でない: ' + r.err);
  assert.ok(lines[0].startsWith('理由: '), lines[0]);
  assert.ok(lines[1].startsWith('ユーザーが次にすること: '), lines[1]);
  if (reasonPart) assert.ok(r.err.includes(reasonPart), `「${reasonPart}」がない: ${r.err}`);
}

// ---- 集め方 ----
t('ファイルを対象にすると、そのファイル 1 件を集め、読み込み先の 2 つのスクリプトをたどる', () => {
  const sb = sandbox(['plain-html']);
  const r = collect(sb, { target: 'plain-html/public/members.html' });
  assert.strictEqual(r.code, 0, r.out + r.err);
  const s = jr(sb, 'target-scan.json');
  assert.deepStrictEqual(s.targetFiles, ['plain-html/public/members.html']);
  assert.deepStrictEqual(s.tracedFiles, ['plain-html/public/members-data.js', 'plain-html/public/render.js']);
  assert.strictEqual(s.projectDir, 'plain-html');
  assert.strictEqual(s.componentName, 'members');
});
t('フォルダを対象にすると、test、tests、__tests__ のフォルダと、.test. と .spec. のファイルを集めない', () => {
  const sb = sandbox(['plain-html']);
  const r = collect(sb, { target: 'plain-html/public' });
  assert.strictEqual(r.code, 0, r.out);
  assert.deepStrictEqual(jr(sb, 'target-scan.json').targetFiles, ['plain-html/public/members-data.js', 'plain-html/public/members.html', 'plain-html/public/render.js']);
  assert.strictEqual(jr(sb, 'target-scan.json').componentName, 'public');
});
t('集めたファイルが 101 件のときは、中止の 3 行を出して終了コード 2', () => {
  const sb = sandbox([]);
  // 上限の 100 件を 1 件だけ超える数のファイルを作り、中止の境目を見るため。
  for (let i = 0; i < 101; i++) write(sb.root, `big/f${String(i).padStart(3, '0')}.txt`, 'x\n');
  const r = collect(sb, { target: 'big' });
  expectAbort(r, '集めたファイルが 101 件あり、上限の 100 件を超える。');
  assert.ok(r.err.includes('ユーザーが次にすること: 確かめる部品か画面のファイルを 1 つに絞ったパスを書いて、もう一度実行する。'));
});
t('集めたファイルが 100 件のときは、中止しない', () => {
  const sb = sandbox([]);
  // 上限ちょうどの 100 件のファイルを作り、中止しない側の境目を見るため。
  for (let i = 0; i < 100; i++) write(sb.root, `big/f${String(i).padStart(3, '0')}.txt`, 'x\n');
  assert.strictEqual(collect(sb, { target: 'big' }).code, 0);
});
t('対象のパスがないときは、「<対象のパス> を読めない。」で中止する', () => {
  const sb = sandbox([]);
  expectAbort(collect(sb, { target: 'no/such.html' }), 'no/such.html を読めない。');
  expectAbort(collect(sandbox([]), { target: 'ない' }), '<対象のパス> を読めない。');
});
t('フォルダの中に読めるファイルが 0 件のときは、中止する', () => {
  const sb = sandbox([]);
  write(sb.root, 'empty/tests/a.js', 'x\n');
  expectAbort(collect(sb, { target: 'empty' }), 'empty を読めない。');
});
t('読めないファイルがあるときは、そのパスを挙げて中止する', () => {
  if (process.getuid && process.getuid() === 0) return;
  const sb = sandbox([]);
  write(sb.root, 'locked/a.js', 'x\n');
  write(sb.root, 'locked/b.js', 'y\n');
  fs.chmodSync(path.join(sb.root, 'locked/b.js'), 0o000);
  const r = collect(sb, { target: 'locked' });
  // 作業場の後始末で削除できるように、読めなくした権限を元に戻すため。
  fs.chmodSync(path.join(sb.root, 'locked/b.js'), 0o644);
  expectAbort(r, 'locked/b.js を読めない。');
});

// ---- 読み込み先のたどり方 ----
t('import の拡張子の補い(.js、.ts)と index の補いと、`import type` を数えない決まり、css の読み込み、パッケージの名前', () => {
  const sb = sandbox(['react-like']);
  assert.strictEqual(collect(sb, { target: 'react-like/src/pages/MemberList.jsx' }).code, 0);
  const s = jr(sb, 'target-scan.json');
  assert.deepStrictEqual(s.tracedFiles, ['react-like/src/data/members.js', 'react-like/src/lib/helper.ts', 'react-like/src/lib/index.js']);
  assert.ok(!s.tracedFiles.includes('react-like/src/lib/types.ts'), 'import type の先をたどった');
  assert.ok(!s.edges.some((e) => e.spec === '../lib/types'), 'import type が読み込み先に入った');
  assert.deepStrictEqual(s.packages, ['react']);
  const css = s.edges.find((e) => e.spec === './style.css');
  assert.strictEqual(css.status, 'resolved');
});
t('見つからない読み込み先は、書かれたとおりのパスと探したパスを覚える', () => {
  const sb = sandbox(['unresolved']);
  collect(sb, { target: 'unresolved/page.html' });
  const e = jr(sb, 'target-scan.json').edges[0];
  assert.strictEqual(e.status, 'unresolved');
  assert.strictEqual(e.spec, './nowhere.js');
  assert.deepStrictEqual(e.searched.slice(0, 1), ['unresolved/nowhere.js']);
  assert.ok(e.searched.some((p) => p.includes('<プロジェクトのフォルダの下の全階層>/nowhere.js')));
});
t('拡張子のないパスは、6 つの拡張子と index の 6 つの拡張子を探す', () => {
  const sb = sandbox([]);
  write(sb.root, 'p/package.json', '{}');
  write(sb.root, 'p/a.js', "import './zzz';\n");
  collect(sb, { target: 'p/a.js' });
  const e = jr(sb, 'target-scan.json').edges[0];
  assert.deepStrictEqual(e.searched.slice(0, 13), ['p/zzz', 'p/zzz.js', 'p/zzz.mjs', 'p/zzz.ts', 'p/zzz.jsx', 'p/zzz.tsx', 'p/zzz.json', 'p/zzz/index.js', 'p/zzz/index.mjs', 'p/zzz/index.ts', 'p/zzz/index.jsx', 'p/zzz/index.tsx', 'p/zzz/index.json']);
});
t('`/` で始まるパスは、プロジェクトのフォルダからのパスとして探す', () => {
  const sb = sandbox(['suffix']);
  write(sb.root, 'suffix/root.js', 'var X_ROWS = [\n 1,\n];\n');
  write(sb.root, 'suffix/site/p2.html', '<script src="/root.js"></script>\n');
  collect(sb, { target: 'suffix/site/p2.html' });
  const e = jr(sb, 'target-scan.json').edges[0];
  assert.strictEqual(e.status, 'resolved');
  assert.deepStrictEqual(e.to, ['suffix/root.js']);
});
t('公開用のフォルダのスクリプトは、書かれたパスの末尾で探して 1 件見つかれば読み込み先にする', () => {
  const sb = sandbox(['suffix']);
  collect(sb, { target: 'suffix/site/page.html' });
  const e = jr(sb, 'target-scan.json').edges[0];
  assert.strictEqual(e.status, 'resolved');
  assert.deepStrictEqual(e.to, ['suffix/public/js/list.js']);
  assert.strictEqual(e.suffixMatches, 1);
  answer(sb, yesNames('LIST_ROWS'));
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out);
  const o = jr(sb, 'target.json');
  assert.strictEqual(o.dataFile, 'suffix/public/js/list.js');
  assert.deepStrictEqual(o.entryFiles, ['suffix/site/page.html']);
  assert.strictEqual(o.route, 'ブラウザ側');
  assert.strictEqual(o.project, 'プロジェクトがある');
});
t('末尾の一致が 2 つ以上見つかったときは、入口を決められないと中止する', () => {
  const sb = sandbox(['suffix']);
  write(sb.root, 'suffix/other/js/list.js', 'var LIST_ROWS2 = [\n 1,\n];\n');
  collect(sb, { target: 'suffix/site/page.html' });
  answer(sb, yesNames('LIST_ROWS'));
  expectAbort(decide(sb), '切り替えを置く場所を 1 つに決められない。');
});
t('http(s) の URL と、パッケージの名前と、API の URL は、探さず、見つからない読み込み先に数えない', () => {
  const sb = sandbox([]);
  write(sb.root, 'u/package.json', '{}');
  write(sb.root, 'u/a.html', '<script src="https://cdn.example.com/x.js"></script>\n<script>\n  fetch("/api/rows");\n  import("lodash");\n</script>\n');
  collect(sb, { target: 'u/a.html' });
  const s = jr(sb, 'target-scan.json');
  // edges の並びに頼らずに、読み込み先の種類の集まりだけを比べるため。
  assert.deepStrictEqual(s.edges.map((e) => e.status).sort(), ['package', 'url']);
  assert.deepStrictEqual(s.apiCandidates.map((a) => a.path), ['/api/rows']);
  assert.deepStrictEqual(s.packages, ['lodash']);
});
t('fetch の引数が式のときは、式の中の / で始まる文字列の定数(.json でないもの。クエリは除く)を API の候補にする', () => {
  const sb = sandbox([]);
  write(sb.root, 'x/package.json', '{}');
  write(sb.root, 'x/a.html', fs.readFileSync(path.join(__dirname, '.fixtures', 'api-sample/index.html'), 'utf8'));
  collect(sb, { target: 'x/a.html' });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').apiCandidates.map((a) => [a.path, a.via]), [['/api/members', 'fetch']]);
  const sb2 = sandbox([]);
  write(sb2.root, 'y/package.json', '{}');
  write(sb2.root, 'y/a.html', '<script>\n  fetch(base + (flag ? "/api/a?x=1" : "/data/b.json") + "rows");\n  fetch(pick(`/api/c/${id}`, "/api/d"));\n</script>\n');
  collect(sb2, { target: 'y/a.html' });
  assert.deepStrictEqual(jr(sb2, 'target-scan.json').apiCandidates.map((a) => a.path), ['/api/a', '/api/d']);
});
t('fetch の引数の式の中の候補が 2 つ以上のときは、中止する', () => {
  const sb = sandbox(['api-app']);
  write(sb.root, 'api-app/src/Members.jsx', fs.readFileSync(path.join(sb.root, 'api-app/src/Members.jsx'), 'utf8') + "fetch(q.get('t') || '/api/teams');\n");
  collect(sb, { target: 'api-app/src/Members.jsx', devUrl: 'http://localhost:3000' });
  answer(sb, () => 'いいえ');
  expectAbort(decide(sb), '対象が描く行を返す API が 2 つ以上ある(/api/members、/api/teams)。');
});
t('importmap で URL に当てた名前は、パッケージの名前に入らない', () => {
  const sb = sandbox([]);
  write(sb.root, 'm/package.json', '{}');
  write(sb.root, 'm/a.html', '<script type="importmap">{"imports":{"vue":"https://cdn.example.com/vue.js"}}</script>\n<script type="module">\n  import { createApp } from "vue";\n  import { x } from "lodash";\n</script>\n');
  collect(sb, { target: 'm/a.html' });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').packages, ['lodash']);
});
t('require と、fetch の固定の文字列の .json と、動的 import をたどる。テンプレートの ${} を持つ文字列はたどらない', () => {
  const sb = sandbox([]);
  write(sb.root, 'r/package.json', '{}');
  write(sb.root, 'r/a.js', "const d = require('./d');\nfetch('./rows.json');\nimport('./lazy');\nfetch(`./x/${id}.json`);\n");
  write(sb.root, 'r/d.js', 'module.exports = [\n  1,\n];\n');
  write(sb.root, 'r/rows.json', '[{"a":1}]\n');
  write(sb.root, 'r/lazy.js', 'export const Z = 1;\n');
  collect(sb, { target: 'r/a.js' });
  const s = jr(sb, 'target-scan.json');
  assert.deepStrictEqual(s.tracedFiles, ['r/d.js', 'r/lazy.js', 'r/rows.json']);
  // edges の並びに頼らずに、3 種類の読み込みが記録されたことだけを比べるため。
  assert.deepStrictEqual(s.edges.map((e) => e.kind).sort(), ['dynamic-import', 'fetch', 'require']);
});
t('node_modules の下とプロジェクトのフォルダの外の読み込み先のファイルは、読み込み先がたどらない', () => {
  const sb = sandbox([]);
  write(sb.root, 'n/package.json', '{}');
  write(sb.root, 'n/a.js', "import './b.js';\n");
  write(sb.root, 'n/b.js', "import '../outside.js';\nimport '../n/node_modules/x/i.js';\n");
  write(sb.root, 'outside.js', 'export const O_ROWS = [\n 1,\n];\n');
  write(sb.root, 'n/node_modules/x/i.js', 'export const N_ROWS = [\n 1,\n];\n');
  collect(sb, { target: 'n/a.js' });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').tracedFiles, ['n/b.js']);
});
t('プロジェクトのフォルダは、上のフォルダへたどって最初に package.json を持つフォルダにし、なければ対象のフォルダにする', () => {
  const sb = sandbox([]);
  write(sb.root, 'q/a.html', '<div>x</div>\n');
  collect(sb, { target: 'q/a.html' });
  assert.strictEqual(jr(sb, 'target-scan.json').projectDir, 'q');
  write(sb.root, 'q/package.json', '{}');
  write(sb.root, 'q/deep/er/b.html', '<div>y</div>\n');
  collect(sb, { target: 'q/deep/er/b.html' });
  assert.strictEqual(jr(sb, 'target-scan.json').projectDir, 'q');
});
t('リポジトリの根は、.git を持つ上のフォルダにする', () => {
  const sb = sandbox([]);
  write(sb.root, 'g/.git/HEAD', 'ref: x\n');
  write(sb.root, 'g/app/package.json', '{}');
  write(sb.root, 'g/app/a.html', '<div>y</div>\n');
  collect(sb, { target: 'g/app/a.html' });
  const s = jr(sb, 'target-scan.json');
  assert.strictEqual(s.projectDir, 'g/app');
  assert.strictEqual(s.repoRoot, 'g');
});

// ---- 問い ----
t('問いは 3 種類だけで、Q1 は値の候補ごと、Q2 は対象のファイルごと(.html など)、Q3 は 1 つ。Q1 の文は決まった形', () => {
  const sb = sandbox(['plain-html']);
  collect(sb, { target: 'plain-html/public/members.html' });
  const qs = jr(sb, 'target-questions.json').questions;
  assert.deepStrictEqual([...new Set(qs.map((q) => q.kind))], ['q1', 'q2', 'q3']);
  const q1 = qs.filter((q) => q.kind === 'q1');
  assert.deepStrictEqual(q1.map((q) => q.name), ['MEMBER_ROWS', 'COLUMN_LABELS']);
  assert.strictEqual(q1[0].text, 'このファイルのこの値(plain-html/public/members-data.js:1 の MEMBER_ROWS)を、画面のコードが描く値として読むか');
  assert.strictEqual(qs.filter((q) => q.kind === 'q2').length, 1);
  assert.strictEqual(qs.filter((q) => q.kind === 'q3').length, 1);
  assert.ok(!qs.some((q) => /SKIP_ME/.test(q.name || '')));
});
t('JSON のファイルは、全体を 1 つの値の候補にする', () => {
  const sb = sandbox([]);
  write(sb.root, 'j/package.json', '{}');
  write(sb.root, 'j/a.js', "fetch('./rows.json');\n");
  write(sb.root, 'j/rows.json', '[{"a":1}]\n');
  collect(sb, { target: 'j/a.js', devUrl: 'http://localhost:5173' });
  const q = jr(sb, 'target-questions.json').questions.filter((x) => x.kind === 'q1');
  assert.deepStrictEqual(q.map((x) => [x.file, x.line, x.name]), [['j/rows.json', 1, 'rows.json']]);
  answer(sb, (x) => (x.kind === 'q1' ? ['はい', { file: 'j/rows.json', line: 1, quote: '[{"a":1}]' }] : 'いいえ'));
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out);
  assert.strictEqual(jr(sb, 'target.json').dataFile, 'j/rows.json');
});
t('同じ入力から、target-scan.json と target-questions.json は同じバイト列になる', () => {
  const sb = sandbox(['react-like', 'kit-app']);
  collect(sb, { target: 'react-like/src/pages/MemberList.jsx' });
  const a = [fs.readFileSync(path.join(sb.tmp, 'target-scan.json'), 'utf8'), fs.readFileSync(path.join(sb.tmp, 'target-questions.json'), 'utf8')];
  collect(sb, { target: 'react-like/src/pages/MemberList.jsx' });
  const b = [fs.readFileSync(path.join(sb.tmp, 'target-scan.json'), 'utf8'), fs.readFileSync(path.join(sb.tmp, 'target-questions.json'), 'utf8')];
  assert.deepStrictEqual(a, b);
});

// ---- 点検の道: ブラウザ側 ----
t('ふだんのデータが別のファイルにあるときは、「プロジェクトがある」「ブラウザ側」で、入口と読んだファイルを決める', () => {
  const sb = sandbox(['plain-html']);
  collect(sb, { target: 'plain-html/public/members.html' });
  answer(sb, yesNames('MEMBER_ROWS'));
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out);
  const o = jr(sb, 'target.json');
  assert.strictEqual(o.route, 'ブラウザ側');
  assert.strictEqual(o.dataFile, 'plain-html/public/members-data.js');
  assert.strictEqual(o.project, 'プロジェクトがある');
  assert.deepStrictEqual(o.entryFiles, ['plain-html/public/members.html']);
  assert.strictEqual(o.componentName, 'members');
  assert.strictEqual(o.projectDir, 'plain-html');
  assert.strictEqual(o.e2eTestDirs, null);
  assert.strictEqual(o.reportsDir, 'e2e/reports');
  assert.strictEqual(o.apiPath, null);
  assert.deepStrictEqual(o.readFiles, ['plain-html/public/members-data.js', 'plain-html/public/members.html', 'plain-html/public/render.js']);
});
t('Q1 が「いいえ」だけのときは、ブラウザ側のデータを持たない画面とする(共通の定数の配列は数えない)', () => {
  const sb = sandbox(['plain-html']);
  collect(sb, { target: 'plain-html/public/members.html' });
  answer(sb, () => 'いいえ');
  const r = decide(sb);
  assert.strictEqual(r.code, 2);
  assert.ok(r.err.includes('設定のファイル e2e.config.ts が 0 個あり、一式のフォルダを 1 つに決められない。'));
});
t('ふだんのデータを対象のファイルの中に持つときは、「プロジェクトがない」「ブラウザ側」にする', () => {
  const sb = sandbox(['inline-data']);
  collect(sb, { target: 'inline-data/page.html' });
  const q = jr(sb, 'target-questions.json').questions.find((x) => x.kind === 'q1');
  assert.strictEqual(q.name, 'CARDS');
  assert.strictEqual(q.line, 5);
  answer(sb, yesNames('CARDS'));
  assert.strictEqual(decide(sb).code, 0);
  const o = jr(sb, 'target.json');
  assert.strictEqual(o.project, 'プロジェクトがない');
  assert.strictEqual(o.route, 'ブラウザ側');
  assert.strictEqual(o.dataFile, null);
});
t('React 風の import の画面は、ふだんのデータのファイルを決め、パッケージの名前は開発サーバーの URL があれば中止しない', () => {
  const sb = sandbox(['react-like']);
  collect(sb, { target: 'react-like/src/pages/MemberList.jsx', devUrl: 'http://localhost:5173' });
  answer(sb, yesNames('members'));
  assert.strictEqual(decide(sb).code, 0);
  const o = jr(sb, 'target.json');
  assert.strictEqual(o.dataFile, 'react-like/src/data/members.js');
  assert.deepStrictEqual(o.entryFiles, ['react-like/src/pages/MemberList.jsx']);
  assert.deepStrictEqual(o.packages, ['react']);
});
t('開発サーバーの URL がなく、パッケージの名前で import するときは、作る範囲が「すべての流れ」なら中止する', () => {
  const sb = sandbox(['react-like']);
  collect(sb, { target: 'react-like/src/pages/MemberList.jsx' });
  answer(sb, yesNames('members'));
  const r = decide(sb);
  expectAbort(r, 'react-like/src/pages/MemberList.jsx は、パッケージの名前で react を import するので、開発サーバーがないと画面を開いて測れない。');
  assert.ok(r.err.includes('ユーザーが次にすること: 開発サーバーを起動して、その URL を依頼の文に添えて、もう一度実行する。'));
  assert.ok(!fs.existsSync(path.join(sb.tmp, 'target.json')));
});
t('作る範囲が「点検用のデータと切り替えだけ」のときは、開発サーバーの URL がなくても中止しない', () => {
  const sb = sandbox(['react-like']);
  collect(sb, { target: 'react-like/src/pages/MemberList.jsx', range: '点検用のデータと切り替えだけ' });
  answer(sb, yesNames('members'));
  assert.strictEqual(decide(sb).code, 0);
});
t('前の実行の切り替えが残っているときは、残っているファイルを挙げて中止する', () => {
  const sb = sandbox(['residue']);
  collect(sb, { target: 'residue/page.html' });
  answer(sb, yesNames('ROWS'));
  const r = decide(sb);
  expectAbort(r, 'residue/page.html に、前の実行の切り替えか、点検用のデータの読み込みが残っている。');
  assert.ok(r.err.includes('前の実行が書き換えた箇所を元に戻し'));
});
t('前の実行の残りの中止は、ふだんのデータのファイルが 2 つ以上ある中止より先に出す', () => {
  const sb = sandbox(['two-data']);
  write(sb.root, 'two-data/data-b.js', 'window.worstCasePick = 1;\nconst DATA_B = [\n  { id: 2 },\n];\n');
  collect(sb, { target: 'two-data/page.html' });
  answer(sb, yesNames('DATA_A', 'DATA_B'));
  expectAbort(decide(sb), 'two-data/data-b.js に、前の実行の切り替えか、点検用のデータの読み込みが残っている。');
});
t('ふだんのデータのファイルの名前が .worst-case. を持つときも、前の実行の残りとする', () => {
  const sb = sandbox(['two-data']);
  write(sb.root, 'two-data/page.html', '<script src="./data-a.worst-case.js"></script>\n');
  write(sb.root, 'two-data/data-a.worst-case.js', 'const DATA_A = [\n  { id: 1 },\n];\n');
  collect(sb, { target: 'two-data/page.html' });
  answer(sb, yesNames('DATA_A'));
  expectAbort(decide(sb), 'two-data/data-a.worst-case.js');
});
t('ふだんのデータのファイルが 2 つ以上あるときは、両方のパスを挙げて中止する', () => {
  const sb = sandbox(['two-data']);
  collect(sb, { target: 'two-data/page.html' });
  answer(sb, yesNames('DATA_A', 'DATA_B'));
  const r = decide(sb);
  expectAbort(r, 'ふだんのデータのファイルが 2 つ以上ある(two-data/data-a.js、two-data/data-b.js)。');
  assert.ok(r.err.includes('点検する画面が読むふだんのデータのファイルを 1 つにしてから、もう一度実行する。'));
});
t('ふだんのデータを読み込む入口が 2 つ以上あるときは、入口のパスを挙げて中止する', () => {
  const sb = sandbox(['two-entries']);
  collect(sb, { target: 'two-entries/pages' });
  answer(sb, yesNames('ITEMS'));
  const r = decide(sb);
  expectAbort(r, 'two-entries/pages/a.html、two-entries/pages/b.html が 2 つ以上あり、切り替えを置く場所を 1 つに決められない。');
  assert.ok(r.err.includes('入口か公開用のフォルダの読み込み先を 1 つにしてから、もう一度実行する。'));
});
t('Q2 が「はい」のファイルの中の値の候補は、ブラウザ側のデータに数えない', () => {
  const sb = sandbox(['inline-data']);
  collect(sb, { target: 'inline-data/page.html' });
  answer(sb, (q) => (q.kind === 'q1' ? 'はい' : q.kind === 'q2' ? ['はい', lineWith(sb, 'inline-data/page.html', 'const CARDS')] : 'いいえ'));
  const r = decide(sb);
  assert.strictEqual(r.code, 2);
  assert.ok(r.err.includes('設定のファイル e2e.config.ts が 0 個あり'));
  assert.deepStrictEqual(Object.keys(JSON.parse('{}')), []);
});
t('見つからない読み込み先があり、データも一式も API もないときは、探したパスを挙げて中止する', () => {
  const sb = sandbox(['unresolved']);
  collect(sb, { target: 'unresolved/page.html' });
  answer(sb, () => 'いいえ');
  const r = decide(sb);
  expectAbort(r, './nowhere.js を見つけられない(探したパス: unresolved/nowhere.js、');
  assert.ok(r.err.includes('に、そのファイルを置くか写してから、もう一度実行する。'));
});
t('見つからない読み込み先があっても、Q2 が「はい」(サーバーで値を埋める画面)のときは、この中止を出さない', () => {
  const sb = sandbox(['unresolved']);
  write(sb.root, 'unresolved/page.html', '<script src="./nowhere.js"></script>\n<p><%= name %></p>\n');
  collect(sb, { target: 'unresolved/page.html' });
  answer(sb, (q) => (q.kind === 'q2' ? ['はい', lineWith(sb, 'unresolved/page.html', '<%= name %>')] : 'いいえ'));
  const r = decide(sb);
  assert.ok(!r.out.includes('を見つけられない'), r.out);
  assert.ok(r.err.includes('設定のファイル e2e.config.ts が 0 個あり'));
});

// ---- 準備の一式と DB の道 ----
function kitAnswers(sb) {
  answer(sb, (q) => {
    if (q.kind === 'q2') return ['はい', lineWith(sb, 'kit-app/public/members.html', '<%= row.name %>')];
    if (q.kind === 'q3') return ['はい', lineWith(sb, 'kit-app/public/members.html', 'rows.forEach')];
    return 'いいえ';
  });
}
t('準備の一式(設定、e2e を呼ぶスクリプト、準備情報の DB の操作、ログインの setup、利用者を引く部品、6 つの関数の印)がそろうときは、点検の道を「DB」にし、tests の配列から探す先を読み、レポートとアダプタの置き場を一式の reports/ と screens/<部品の名前>/ にする', () => {
  const sb = sandbox(['kit-app']);
  assert.strictEqual(collect(sb, { target: 'kit-app/public/members.html' }).code, 0);
  const kit = jr(sb, 'target-scan.json').kit;
  assert.deepStrictEqual(kit.configs, ['kit-app/e2e/e2e.config.ts']);
  assert.deepStrictEqual(kit.items.missing, []);
  assert.strictEqual(kit.items.dir, 'kit-app/e2e');
  assert.strictEqual(kit.items.layout, '新しい形');
  assert.deepStrictEqual(kit.items.testsDirs, ['kit-app/e2e/lib', 'kit-app/e2e/cases']);
  assert.deepStrictEqual(kit.items.migrate, []);
  kitAnswers(sb);
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out);
  const o = jr(sb, 'target.json');
  assert.strictEqual(o.route, 'DB');
  assert.strictEqual(o.project, 'プロジェクトがある');
  assert.strictEqual(o.kitDir, 'kit-app/e2e');
  assert.deepStrictEqual(o.e2eTestDirs, ['kit-app/e2e/lib', 'kit-app/e2e/cases']);
  assert.deepStrictEqual([o.kitLayout, o.kitMigrate, o.reportsDir, o.screensDir], ['新しい形', [], 'kit-app/e2e/reports', 'kit-app/e2e/screens/members']);
  assert.strictEqual(o.componentName, 'members');
  assert.deepStrictEqual(o.serverScripts, ['kit-app/server/members.py']);
  assert.deepStrictEqual(o.serverCode, ['kit-app/server/members.py']);
  assert.deepStrictEqual(o.serverTemplateFiles, ['kit-app/public/members.html']);
});
t('一式の 5 つのもののどれか 1 つが欠けるときは、欠けたものの名前を挙げて中止する(開発サーバーの URL も API もないとき)', () => {
  const cases = [
    ['kit-app/e2e/lib/run-e2e.mjs', 'e2e を呼ぶスクリプト(lib/run-e2e.mjs)'],
    ['kit-app/e2e/lib/auth.setup.e2e.ts', 'ログインの状態を保存する setup(lib/auth.setup.e2e.ts の session.save)'],
    ['kit-app/e2e/lib/users.mjs', '利用者を役割で引く部品(lib/users.mjs の userFor)'],
    ['kit-app/e2e/lib/data.ts', '汎用の DB の操作の 6 つの関数'],
  ];
  for (const [rm, name] of cases) {
    const sb = sandbox(['kit-app']);
    fs.rmSync(path.join(sb.root, rm));
    collect(sb, { target: 'kit-app/public/members.html' });
    kitAnswers(sb);
    const r = decide(sb);
    expectAbort(r, name);
    assert.ok(r.err.includes('の画面の値がブラウザ側のファイルになく、テスト用の DB に行を入れる E2E のテストの準備の一式のうち、'), r.err);
  }
});
t('lib/data.ts の 6 つの関数のうち 1 つがないときと、info/準備情報.json が `データ.db` を持たないときは、欠けるとする', () => {
  const sb = sandbox(['kit-app']);
  // 6 つの関数のうち deleteRows だけを消して、関数が欠けた一式を作るため。
  write(sb.root, 'kit-app/e2e/lib/data.ts', fs.readFileSync(path.join(sb.root, 'kit-app/e2e/lib/data.ts'), 'utf8').replace('export function deleteRows() {}\n', ''));
  collect(sb, { target: 'kit-app/public/members.html' });
  assert.strictEqual(jr(sb, 'target-scan.json').kit.items.missing.length, 1);
  const sb3 = sandbox(['kit-app']);
  write(sb3.root, 'kit-app/e2e/lib/data.ts', fs.readFileSync(path.join(sb3.root, 'kit-app/e2e/lib/data.ts'), 'utf8').split('\n').filter((l) => !l.includes(' ──')).join('\n'));
  collect(sb3, { target: 'kit-app/public/members.html' });
  assert.strictEqual(jr(sb3, 'target-scan.json').kit.items.missing.length, 0);
  const sb2 = sandbox(['kit-app']);
  write(sb2.root, 'kit-app/e2e/info/準備情報.json', '{ "categories": { "データ": { "kinds": [] } } }\n');
  collect(sb2, { target: 'kit-app/public/members.html' });
  assert.deepStrictEqual(jr(sb2, 'target-scan.json').kit.items.missing, ['準備情報(info/準備情報.json の `データ.db`)']);
});
t('準備情報の、値がない欄に「なし」が入っていても、対象を読んだ結果は変わらず、`データ.db.kind` が空の字か「なし」のときは欠けるとする', () => {
  const info = 'kit-app/e2e/info/準備情報.json';
  const scan = (edit) => {
    const sb = sandbox(['kit-app']);
    const o = JSON.parse(fs.readFileSync(path.join(sb.root, info), 'utf8'));
    edit(o.categories);
    write(sb.root, info, JSON.stringify(o, null, 2) + '\n');
    collect(sb, { target: 'kit-app/public/members.html' });
    // 実行ごとに違う一時フォルダのパスを、同じ字にそろえて比べるため。
    return JSON.parse(JSON.stringify(jr(sb, 'target-scan.json')).split(sb.root).join('<root>'));
  };
  const fill = (v) => (c) => { c.データ.counting = { dbFile: { value: v } }; c.環境 = { ...c.環境, runningUrl: { value: v }, loginUrl: { value: v } }; };
  assert.deepStrictEqual(scan(fill('なし')), scan(fill('')));
  assert.deepStrictEqual(scan(fill('なし')).kit.items.missing, []);
  for (const v of ['', 'なし']) assert.deepStrictEqual(scan((c) => { c.データ.db.kind.value = v; }).kit.items.missing, ['準備情報(info/準備情報.json の `データ.db`)']);
});
t('e2e.config.ts が 2 個あるときは、個数を挙げて中止する。.e2e/ と work/worst-case/ の下の設定と、準備情報を持たない設定は数えない', () => {
  const sb = sandbox(['kit-app']);
  write(sb.root, 'kit-app/e2e/.e2e/worst-case/e2e.config.ts', 'export default {};\n');
  write(sb.root, 'kit-app/e2e/work/worst-case/e2e.config.ts', 'export default {};\n');
  write(sb.root, 'kit-app/other/e2e.config.ts', 'export default {};\n');
  collect(sb, { target: 'kit-app/public/members.html' });
  assert.strictEqual(jr(sb, 'target-scan.json').kit.configs.length, 1);
  fs.cpSync(path.join(sb.root, 'kit-app/e2e'), path.join(sb.root, 'kit-app/e2e-copy'), { recursive: true });
  fs.rmSync(path.join(sb.root, 'kit-app/e2e-copy/.e2e'), { recursive: true });
  fs.rmSync(path.join(sb.root, 'kit-app/e2e-copy/work'), { recursive: true });
  collect(sb, { target: 'kit-app/public/members.html' });
  kitAnswers(sb);
  const r = decide(sb);
  expectAbort(r, '設定のファイル e2e.config.ts が 2 個あり、一式のフォルダを 1 つに決められない。');
  assert.ok(r.err.includes('一式のフォルダを依頼の文に書いてから、もう一度実行する。'));
});
t('依頼の文が書く先のフォルダも、一式を探す範囲に入れる', () => {
  const sb = sandbox(['kit-app']);
  const outer = path.join(sb.root, 'work');
  fs.mkdirSync(outer);
  collect({ root: outer, tmp: sb.tmp }, { target: '../kit-app/public/members.html', writeTo: '../kit-app/e2e' });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').kit.configs, ['../kit-app/e2e/e2e.config.ts']);
});
t('DB の道で、作る範囲が「点検用のデータと切り替えだけ」のときは、中止する(データのファイルも切り替えも作らない道のため)', () => {
  const sb = sandbox(['kit-app']);
  collect(sb, { target: 'kit-app/public/members.html', range: '点検用のデータと切り替えだけ' });
  kitAnswers(sb);
  expectAbort(decide(sb), 'DB の道は、点検用のデータと切り替えのファイルを作らないので、作る範囲「点検用のデータと切り替えだけ」で作るものがない。');
  assert.ok(!fs.existsSync(path.join(sb.tmp, 'target.json')), 'target.json を書かない');
});
t('DB の道で、対象のパスがフォルダのときは、中止する', () => {
  const sb = sandbox(['kit-app']);
  collect(sb, { target: 'kit-app/public' });
  kitAnswers(sb);
  const r = decide(sb);
  expectAbort(r, 'DB に入れる道では、対象のパスがフォルダで、点検する画面のファイルを 1 つに決められない。');
  assert.ok(r.err.includes('点検する画面のファイルのパスを書いて、もう一度実行する。'));
});
t('DB の道で、前の実行の点検のテストか点検用の関数が残っているときは、中止する', () => {
  const sb = sandbox(['kit-app']);
  write(sb.root, 'kit-app/e2e/work/worst-case/worst-case-lib.ts', '// 残り\n');
  collect(sb, { target: 'kit-app/public/members.html' });
  kitAnswers(sb);
  expectAbort(decide(sb), 'kit-app/e2e/work/worst-case/worst-case-lib.ts に、前の実行の点検のテストか、点検用の関数が残っている。');
  const sb2 = sandbox(['kit-app']);
  write(sb2.root, 'kit-app/e2e/lib/data.ts', fs.readFileSync(path.join(sb2.root, 'kit-app/e2e/lib/data.ts'), 'utf8') + 'export function insertWorstCaseRows() {}\n');
  collect(sb2, { target: 'kit-app/public/members.html' });
  kitAnswers(sb2);
  const r2 = decide(sb2);
  expectAbort(r2, 'kit-app/e2e/lib/data.ts に、前の実行の点検のテストか、点検用の関数が残っている。');
  assert.ok(r2.err.includes('`lib/` に追加した点検用の関数'), r2.err);
});
// 前の形の見本(kit-app-legacy)の答え。kit-app と同じ画面を持つ。
function legacyAnswers(sb) {
  answer(sb, (q) => {
    if (q.kind === 'q2') return ['はい', lineWith(sb, 'kit-app-legacy/public/members.html', '<%= row.name %>')];
    if (q.kind === 'q3') return ['はい', lineWith(sb, 'kit-app-legacy/public/members.html', 'rows.forEach')];
    return 'いいえ';
  });
}
t('前の形の一式(直下の 準備情報.json と tools/、tests/、prep/)を見つけたときは、止めずに、前の形のパスで確かめて DB の道を続け、一式にある行だけの移す手順を target.json に書く', () => {
  const sb = sandbox(['kit-app-legacy']);
  write(sb.root, 'kit-app-legacy/e2e/playwright-extra.json', '{}\n');
  assert.strictEqual(collect(sb, { target: 'kit-app-legacy/public/members.html' }).code, 0);
  const kit = jr(sb, 'target-scan.json').kit;
  assert.deepStrictEqual([kit.configs, kit.items.layout, kit.items.missing, kit.items.testsDirs], [['kit-app-legacy/e2e/e2e.config.ts'], '前の形', [], ['kit-app-legacy/e2e/tests']]);
  legacyAnswers(sb);
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out);
  const o = jr(sb, 'target.json');
  assert.deepStrictEqual([o.route, o.kitLayout, o.reportsDir, o.screensDir], ['DB', '前の形', 'kit-app-legacy/e2e/reports', 'kit-app-legacy/e2e/screens/members']);
  assert.deepStrictEqual(o.kitMigrate, [
    { from: '準備情報.json', to: 'info/準備情報.json' },
    { from: 'tools/run-e2e.mjs', to: 'lib/run-e2e.mjs' },
    { from: 'prep/data.ts', to: 'lib/data.ts' },
    { from: 'tests/auth.setup.e2e.ts', to: 'lib/auth.setup.e2e.ts' },
    { from: 'playwright-extra.json', to: 'lib/playwright-extra.json' },
  ]);
});
t('前の形の一式の欠けたものは、前の形のパスで挙げ、前の実行の残りは prep/ と services/ で探す', () => {
  const sb = sandbox(['kit-app-legacy']);
  fs.rmSync(path.join(sb.root, 'kit-app-legacy/e2e/tests/auth.setup.e2e.ts'));
  collect(sb, { target: 'kit-app-legacy/public/members.html' });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').kit.items.missing, ['ログインの状態を保存する setup(tests/auth.setup.e2e.ts の session.save)']);
  const sb2 = sandbox(['kit-app-legacy']);
  write(sb2.root, 'kit-app-legacy/e2e/prep/data.ts', fs.readFileSync(path.join(sb2.root, 'kit-app-legacy/e2e/prep/data.ts'), 'utf8') + 'export function insertWorstCaseRows() {}\n');
  collect(sb2, { target: 'kit-app-legacy/public/members.html' });
  legacyAnswers(sb2);
  expectAbort(decide(sb2), 'kit-app-legacy/e2e/prep/data.ts に、前の実行の点検のテストか、点検用の関数が残っている。');
});
t('前の形の一式に、前のスキルの点検が残した .e2e/worst-case/inserted-keys.json があるときは、残りとして挙げ、work/worst-case/ へ移す手順を出して中止する。新しい形の一式の .e2e/ の下は見ない', () => {
  const sb = sandbox(['kit-app-legacy']);
  write(sb.root, 'kit-app-legacy/e2e/.e2e/worst-case/inserted-keys.json', '{ "child": [5], "parent": [] }\n');
  collect(sb, { target: 'kit-app-legacy/public/members.html' });
  legacyAnswers(sb);
  const r = decide(sb);
  expectAbort(r, 'kit-app-legacy/e2e/.e2e/worst-case/inserted-keys.json に、前の実行の点検用の行の主キーの控えが残っている。');
  assert.ok(r.err.includes('ユーザーが次にすること: kit-app-legacy/e2e/.e2e/worst-case/inserted-keys.json を kit-app-legacy/e2e/work/worst-case/inserted-keys.json に移してから、もう一度実行する。'), r.err);
  fs.mkdirSync(path.join(sb.root, 'kit-app-legacy/e2e/work/worst-case'), { recursive: true });
  fs.renameSync(path.join(sb.root, 'kit-app-legacy/e2e/.e2e/worst-case/inserted-keys.json'), path.join(sb.root, 'kit-app-legacy/e2e/work/worst-case/inserted-keys.json'));
  assert.strictEqual(decide(sb).code, 0);
  const sb2 = sandbox(['kit-app']);
  write(sb2.root, 'kit-app/e2e/.e2e/worst-case/inserted-keys.json', '{ "child": [5], "parent": [] }\n');
  collect(sb2, { target: 'kit-app/public/members.html' });
  kitAnswers(sb2);
  assert.strictEqual(decide(sb2).code, 0);
});
t('SKILL.md を直下に持つフォルダ(スキルのフォルダ)の下の一式は、歩き始めのフォルダでないときに拾わない', () => {
  const sb = sandbox(['plain-html']);
  fs.cpSync(path.join(SAMPLES, 'kit-app/e2e'), path.join(sb.root, 'skills/x/scripts/tests/read-target-samples/kit-app/e2e'), { recursive: true });
  write(sb.root, 'skills/x/SKILL.md', '# x\n');
  collect(sb, { target: 'plain-html/public/members.html' });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').kit.configs, []);
  collect({ root: path.join(sb.root, 'skills/x'), tmp: sb.tmp }, { target: '../../plain-html/public/members.html' });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').kit.configs, ['scripts/tests/read-target-samples/kit-app/e2e/e2e.config.ts']);
});
t('tests が 1 つの文字のときも、探す先のフォルダを 1 つ読む', () => {
  const sb = sandbox(['kit-app']);
  write(sb.root, 'kit-app/e2e/e2e.config.ts', "import { defineConfig } from 'e2e';\nexport default defineConfig({ tests: 'cases/**/*.e2e.ts', targets: [] });\n");
  collect(sb, { target: 'kit-app/public/members.html' });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').kit.items.testsDirs, ['kit-app/e2e/cases']);
});
t('DB の道で、画面と同じ名前か、画面が呼ぶ API のパスを持つサーバー側のスクリプトが 0 件のときは、中止せずに、終了コード 0 と「回す: 調べて合わせる」の行で調べて合わせるに回し、target.json を書かない', () => {
  const sb = sandbox(['kit-app']);
  fs.rmSync(path.join(sb.root, 'kit-app/server/members.py'));
  collect(sb, { target: 'kit-app/public/members.html' });
  kitAnswers(sb);
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out + r.err);
  assert.deepStrictEqual(r.out.trim().split('\n'), ['回す: 調べて合わせる', '理由: kit-app/public/members.html と同じ名前か、画面が呼ぶ API のパスを持つサーバー側のスクリプトが 0 件で、画面に値を渡すサーバーのコードを見つけられない。']);
  assert.ok(!fs.existsSync(path.join(sb.tmp, 'target.json')), 'target.json を書かない');
});
// サーバー側のスクリプトを、名前でも経路の道筋でも見つけられない見本(経路を辞書で決めるアプリ)。調べて合わせるサブエージェントが target-fix.json に書いたファイルを使う。
function noRouteApp() {
  const sb = sandbox(['kit-app']);
  fs.rmSync(path.join(sb.root, 'kit-app/server/members.py'));
  write(sb.root, 'kit-app/server/routes.py', "ROUTES = {'list': 'members_list'}\ndef members_list(db):\n    return db.execute('SELECT name FROM members')\n");
  write(sb.root, 'kit-app/db/schema.sql', 'CREATE TABLE members (name TEXT);\n');
  collect(sb, { target: 'kit-app/public/members.html' });
  kitAnswers(sb);
  return sb;
}
t('DB の道で、target-fix.json の serverScripts の根拠が確かめに合うときは、そのファイルをサーバー側のスクリプトとサーバーのコードの候補にし、そのファイルが使う表の SQL も候補にする', () => {
  const sb = noRouteApp();
  write(sb.tmp, 'target-fix.json', JSON.stringify({ serverScripts: [{ file: 'kit-app/server/routes.py', line: 3, quote: "SELECT name FROM members" }] }));
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out + r.err);
  const o = jr(sb, 'target.json');
  assert.deepStrictEqual(o.serverScripts, ['kit-app/server/routes.py']);
  assert.deepStrictEqual(o.serverCode, ['kit-app/db/schema.sql', 'kit-app/server/routes.py']);
});
t('DB の道で、target-fix.json が確かめに外れる(引用がその行にない、サーバーの言語のファイルでない、画面のファイル、準備の一式の下、パスに auth を含む、形が違う)ときは、外れの行を持って終了コード 0 と「回す: 調べて合わせる」の行で調べて合わせるに回す', () => {
  const cases = [
    [{ file: 'kit-app/server/routes.py', line: 1, quote: 'SELECT name' }, 'serverScripts[0].quote: kit-app/server/routes.py:1 の行にその文字がない'],
    [{ file: 'kit-app/db/schema.sql', line: 1, quote: 'CREATE TABLE' }, 'serverScripts[0].file: kit-app/db/schema.sql が、サーバーの言語のファイルでないか'],
    [{ file: 'kit-app/public/members.html', line: 1, quote: 'html' }, 'サーバーの言語のファイルでないか、画面のファイルか画面が読み込むファイル'],
    [{ file: 'kit-app/e2e/prep/data.ts', line: 1, quote: '汎用の DB の操作' }, '準備の一式のフォルダの下にある'],
    [{ file: 'kit-app/server/auth/list.py', line: 1, quote: 'members' }, 'のパスが、auth、seed、secret、credential、password のどれかを含む'],
    [{ file: 'kit-app/server/routes.py', line: 3, quote: 'SEL' }, 'serverScripts[0].quote: 4 文字未満'],
  ];
  for (const [ev, part] of cases) {
    const sb = noRouteApp();
    write(sb.root, 'kit-app/server/auth/list.py', "members = 1\n");
    write(sb.tmp, 'target-fix.json', JSON.stringify({ serverScripts: [ev] }));
    const r = decide(sb);
    assert.strictEqual(r.code, 0, r.out + r.err);
    const lines = r.out.trim().split('\n');
    assert.strictEqual(lines[0], '回す: 調べて合わせる');
    assert.strictEqual(lines[1], '理由: 調べて合わせるサブエージェントが書いた target-fix.json が、確かめに外れた。');
    assert.ok(lines[2].startsWith('外れ: target-fix.json の ') && lines[2].includes(part), lines[2]);
    assert.ok(!fs.existsSync(path.join(sb.tmp, 'target.json')));
  }
  const sb = noRouteApp();
  write(sb.tmp, 'target-fix.json', JSON.stringify({ serverScripts: [] }));
  assert.ok(decide(sb).out.includes('外れ: target-fix.json の serverScripts: 1 つ以上の配列でない'));
});
t('DB の道で、サーバー側のスクリプトが 0 件でも、Q3 が「いいえ」(1 件だけを出す画面)のときは、調べて合わせるに回さずに中止する(記入で直せない止まり方のため)', () => {
  const sb = sandbox(['kit-app']);
  fs.rmSync(path.join(sb.root, 'kit-app/server/members.py'));
  collect(sb, { target: 'kit-app/public/members.html' });
  answer(sb, (q) => (q.kind === 'q2' ? ['はい', lineWith(sb, 'kit-app/public/members.html', '<%= row.name %>')] : 'いいえ'));
  expectAbort(decide(sb), '入れた行のうち、画面に出るのは 1 件だけなので、点検できない。');
});
t('DB の道で、Q3 が「いいえ」(1 件だけを出す画面)のときは、中止する', () => {
  const sb = sandbox(['kit-app']);
  collect(sb, { target: 'kit-app/public/members.html' });
  answer(sb, (q) => (q.kind === 'q2' ? ['はい', lineWith(sb, 'kit-app/public/members.html', '<%= row.name %>')] : 'いいえ'));
  const r = decide(sb);
  expectAbort(r, '入れた行のうち、画面に出るのは 1 件だけなので、点検できない。');
  assert.ok(r.err.includes('行を並べて出す画面のパスを書いて、もう一度実行する。'));
});
t('画面に値を渡すサーバーのコードの候補に、部品の名前を持つサーバーのファイルと SQL を入れ、テストのフォルダと一式のフォルダは入れない', () => {
  const sb = sandbox(['kit-app']);
  write(sb.root, 'kit-app/db/schema.sql', 'CREATE TABLE members (name TEXT);\n');
  write(sb.root, 'kit-app/server/other.py', "VIEW = 'members.html'\n");
  write(sb.root, 'kit-app/server/unrelated.py', 'X = 1\n');
  write(sb.root, 'kit-app/server/tests/members_test.py', "members = 'members'\n");
  collect(sb, { target: 'kit-app/public/members.html' });
  kitAnswers(sb);
  assert.strictEqual(decide(sb).code, 0);
  assert.deepStrictEqual(jr(sb, 'target.json').serverCode, ['kit-app/db/schema.sql', 'kit-app/server/members.py', 'kit-app/server/other.py']);
});
// 画面が frontend/ にあり、サーバーが backend/ にあるアプリの見本(split-app)に、準備の一式とリポジトリの印 .git を追加する。
function splitApp() {
  const sb = sandbox(['split-app']);
  fs.cpSync(path.join(SAMPLES, 'kit-app/e2e'), path.join(sb.root, 'split-app/e2e'), { recursive: true });
  write(sb.root, 'split-app/.git/HEAD', 'ref: x\n');
  return sb;
}
function splitAnswers(sb) {
  answer(sb, (q) => (q.kind === 'q3' ? ['はい', lineWith(sb, 'split-app/frontend/src/pages/MembersPage.tsx', 'rows.map')] : 'いいえ'));
}
const SPLIT_PAGE = 'split-app/frontend/src/pages/MembersPage.tsx';
t('DB の道で、サーバーが画面のプロジェクトのフォルダの外にあり、名前が違っても、画面が呼ぶ API のパスを道筋の字に持つファイルを、サーバー側のスクリプトにする', () => {
  const sb = splitApp();
  assert.strictEqual(collect(sb, { target: SPLIT_PAGE }).code, 0);
  const s = jr(sb, 'target-scan.json');
  assert.strictEqual(s.projectDir, 'split-app/frontend');
  assert.strictEqual(s.repoRoot, 'split-app');
  assert.deepStrictEqual(s.clientApiPaths.map((a) => [a.call, a.path, a.line, a.from]), [['api.members.list', '/members', 7, 'split-app/frontend/src/api/client.ts']]);
  splitAnswers(sb);
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out);
  const o = jr(sb, 'target.json');
  assert.strictEqual(o.route, 'DB');
  assert.deepStrictEqual(o.serverScripts, ['split-app/backend/app/routers/members.py']);
  assert.ok(fs.readFileSync(path.join(sb.root, 'split-app/docs/api-list.js'), 'utf8').includes('"/members"'));
});
// フォルダのシンボリックリンクを作る。Windows はフォルダのリンクを作る権限を持たないことがあるので、ジャンクションにする。
const linkDir = (target, link) => fs.symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
// サーバーのフォルダ split-app/backend を、作業場の外の名前のフォルダ real-backend に移し、split-app/backend をそのフォルダへのリンクにする。
function linkedSplitApp() {
  const sb = splitApp();
  fs.renameSync(path.join(sb.root, 'split-app/backend'), path.join(sb.root, 'real-backend'));
  linkDir(path.join(sb.root, 'real-backend'), path.join(sb.root, 'split-app/backend'));
  return sb;
}
t('DB の道で、サーバーのフォルダがシンボリックリンクのときも、リンクの中に入って、画面が呼ぶ API のパスを持つファイルをサーバー側のスクリプトにする', () => {
  const sb = linkedSplitApp();
  assert.strictEqual(collect(sb, { target: SPLIT_PAGE }).code, 0);
  splitAnswers(sb);
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out + r.err);
  assert.deepStrictEqual(jr(sb, 'target.json').serverScripts, ['split-app/backend/app/routers/members.py']);
});
t('シンボリックリンクが上のフォルダを指して輪になっても、同じフォルダを 2 回たどらずに終わり、同じファイルを 2 回数えない', () => {
  const sb = linkedSplitApp();
  // 上のフォルダを指す輪のリンクと、同じフォルダを別の名前で指すリンクを置くため。
  linkDir(path.join(sb.root, 'real-backend'), path.join(sb.root, 'real-backend/app/loop'));
  linkDir(path.join(sb.root, 'real-backend'), path.join(sb.root, 'split-app/backend-alias'));
  assert.strictEqual(collect(sb, { target: SPLIT_PAGE }).code, 0);
  splitAnswers(sb);
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out + r.err);
  assert.deepStrictEqual(jr(sb, 'target.json').serverScripts, ['split-app/backend/app/routers/members.py']);
});
t('フォルダを対象にしたとき、中のシンボリックリンクのフォルダのファイルも集める', () => {
  const sb = sandbox(['plain-html']);
  write(sb.root, 'shared-real/extra.js', 'const x = 1;\n');
  linkDir(path.join(sb.root, 'shared-real'), path.join(sb.root, 'plain-html/public/linked'));
  // 対象のフォルダ自身を指す輪のリンクも置き、2 回たどらないことを見るため。
  linkDir(path.join(sb.root, 'plain-html/public'), path.join(sb.root, 'plain-html/public/self'));
  const r = collect(sb, { target: 'plain-html/public' });
  assert.strictEqual(r.code, 0, r.out + r.err);
  assert.deepStrictEqual(jr(sb, 'target-scan.json').targetFiles, ['plain-html/public/linked/extra.js', 'plain-html/public/members-data.js', 'plain-html/public/members.html', 'plain-html/public/render.js']);
});
t('画面のファイルと、画面が読み込む API の呼び出しの部品は、API のパスの字を持っても、サーバー側のスクリプトに数えない', () => {
  const sb = splitApp();
  fs.rmSync(path.join(sb.root, 'split-app/backend'), { recursive: true });
  write(sb.root, 'split-app/frontend/src/api/client.ts', fs.readFileSync(path.join(sb.root, 'split-app/frontend/src/api/client.ts'), 'utf8') + "export const membersMock = http.get('/api/members', () => null);\n");
  collect(sb, { target: SPLIT_PAGE });
  assert.ok(jr(sb, 'target-scan.json').tracedFiles.includes('split-app/frontend/src/api/client.ts'));
  splitAnswers(sb);
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out + r.err);
  assert.ok(r.out.startsWith('回す: 調べて合わせる\n'), r.out);
  assert.ok(r.out.includes(`理由: ${SPLIT_PAGE} と同じ名前か、画面が呼ぶ API のパスを持つサーバー側のスクリプトが 0 件で、画面に値を渡すサーバーのコードを見つけられない。`), r.out);
});
t('API のパスの頭の区切りまでの形だけを持つファイル(APIRouter(prefix="/members") と @router.get("/active") の組み合わせ)も、サーバー側のスクリプトにする', () => {
  const sb = splitApp();
  // 画面が呼ぶパスを /members/active に変え、サーバーのコードが道筋の全体を 1 つの字で持たない状態を作るため。
  write(sb.root, 'split-app/frontend/src/api/client.ts', fs.readFileSync(path.join(sb.root, 'split-app/frontend/src/api/client.ts'), 'utf8').replace("req<Member[]>('/members')", "req<Member[]>('/members/active')"));
  fs.rmSync(path.join(sb.root, 'split-app/backend/app/routers/members.py'));
  write(sb.root, 'split-app/backend/app/routers/roster.py', 'from fastapi import APIRouter\n\nrouter = APIRouter(prefix="/members", tags=["roster"])\n\n\n\x40router.get("/active")\ndef list_active():\n    return []\n');
  collect(sb, { target: SPLIT_PAGE });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').clientApiPaths.map((a) => a.path), ['/members/active']);
  splitAnswers(sb);
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out);
  assert.deepStrictEqual(jr(sb, 'target.json').serverScripts, ['split-app/backend/app/routers/roster.py']);
});
t('画面が fetch で呼ぶ API のパス(頭の /api を外した形)を持つファイルもサーバー側のスクリプトにし、テストのフォルダと Python の仮想環境の下は探さない', () => {
  const sb = splitApp();
  write(sb.root, 'split-app/frontend/src/pages/MembersPage.tsx', "export default function MembersPage() {\n  fetch('/api/members');\n  return rows.map((row) => row.name);\n}\n");
  fs.rmSync(path.join(sb.root, 'split-app/frontend/src/api'), { recursive: true });
  write(sb.root, 'split-app/.venv/lib/python3.12/site-packages/pkg/routes.py', '@router.get("/members")\ndef f():\n    pass\n');
  write(sb.root, 'split-app/backend/env/pyvenv.cfg', 'home = /usr/bin\n');
  write(sb.root, 'split-app/backend/env/lib/routes.py', '@router.get("/members")\ndef f():\n    pass\n');
  collect(sb, { target: SPLIT_PAGE });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').apiCandidates.map((a) => a.path), ['/api/members']);
  splitAnswers(sb);
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out);
  assert.deepStrictEqual(jr(sb, 'target.json').serverScripts, ['split-app/backend/app/routers/members.py']);
});
t('サーバーのコードの候補は、リポジトリのいちばん上の下の、部品の名前を持つファイルと、サーバー側のスクリプトが使う表の SQL で、名前に auth か seed を持つファイルは入れない', () => {
  const sb = splitApp();
  write(sb.root, 'split-app/supabase/schema.sql', 'CREATE TABLE members (name TEXT);\n');
  write(sb.root, 'split-app/supabase/team.sql', 'CREATE TABLE team (id INT);\n');
  write(sb.root, 'split-app/supabase/seeds/members.sql', "INSERT INTO members (name) VALUES ('a');\n");
  write(sb.root, 'split-app/backend/app/auth.py', "PAGE = 'MembersPage'\n");
  write(sb.root, 'split-app/backend/app/views.py', "PAGE = 'MembersPage'\n");
  write(sb.root, 'split-app/supabase/add-kana.sql', 'ALTER TABLE public."members" ADD COLUMN kana TEXT;\n');
  write(sb.root, 'split-app/supabase/report.sql', "-- MembersPage の一覧の集計\nSELECT name FROM members;\n");
  write(sb.root, 'split-app/backend/app/views.test.py', "PAGE = 'MembersPage'\n");
  collect(sb, { target: SPLIT_PAGE });
  splitAnswers(sb);
  assert.strictEqual(decide(sb).code, 0);
  assert.deepStrictEqual(jr(sb, 'target.json').serverCode, ['split-app/backend/app/views.py', 'split-app/supabase/add-kana.sql', 'split-app/supabase/schema.sql']);
});

// ---- 点検の道: API ----
function apiSample() {
  const sb = sandbox(['api-app']);
  return sb;
}
t('一式がなく、開発サーバーの URL があり、API から行を取る画面は、点検の道を「API」にし、API のパスとログインの状態のファイルを決める', () => {
  const sb = apiSample();
  collect(sb, { target: 'api-app/src/Members.jsx', devUrl: 'http://localhost:3000' });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').apiCandidates.map((a) => [a.path, a.via]), [['/api/members', 'fetch']]);
  answer(sb, () => 'いいえ');
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out);
  const o = jr(sb, 'target.json');
  assert.strictEqual(o.route, 'API');
  assert.strictEqual(o.apiPath, '/api/members');
  assert.strictEqual(o.storageStatePath, 'api-app/.auth/user.json');
  assert.strictEqual(o.project, 'プロジェクトがある');
  assert.strictEqual(o.dataFile, null);
});
t('API の道の条件は、開発サーバーの URL と API の読み込みの両方で、片方だけでは API にしない', () => {
  const sb = apiSample();
  collect(sb, { target: 'api-app/src/Members.jsx' });
  answer(sb, () => 'いいえ');
  assert.ok(decide(sb).err.includes('設定のファイル e2e.config.ts が 0 個あり'));
});
t('API のクライアントの関数(api.get(...)、apiClient.get(...)、fetchJson(...))を通す呼び出しも、API の候補にする', () => {
  const sb = sandbox([]);
  write(sb.root, 'c/package.json', '{}');
  write(sb.root, 'c/a.js', "api.get('/api/a?x=1');\nconst r = apiClient.post(`${BASE}/api/b`);\nfetchJson('/api/c');\nother.get('/not-api');\nfetch('/data/x.json');\n");
  write(sb.root, 'c/data/x.json', '[]\n');
  collect(sb, { target: 'c/a.js' });
  assert.deepStrictEqual(jr(sb, 'target-scan.json').apiCandidates.map((a) => a.path), ['/api/a', '/api/b', '/api/c']);
});
t('API が 2 つ以上あるときは、API のパスの一覧を挙げて中止する', () => {
  const sb = apiSample();
  write(sb.root, 'api-app/src/Members.jsx', fs.readFileSync(path.join(sb.root, 'api-app/src/Members.jsx'), 'utf8') + "fetch('/api/teams');\n");
  collect(sb, { target: 'api-app/src/Members.jsx', devUrl: 'http://localhost:3000' });
  answer(sb, () => 'いいえ');
  expectAbort(decide(sb), '対象が描く行を返す API が 2 つ以上ある(/api/members、/api/teams)。');
});
t('API の道で、作る範囲が「点検用のデータと切り替えだけ」のときは、中止する', () => {
  const sb = apiSample();
  collect(sb, { target: 'api-app/src/Members.jsx', devUrl: 'http://localhost:3000', range: '点検用のデータと切り替えだけ' });
  answer(sb, () => 'いいえ');
  expectAbort(decide(sb), 'API の道は、点検用のデータと切り替えを作らないので、作る範囲「点検用のデータと切り替えだけ」で作るものがない。');
});
t('API の道で、ログインの状態のファイルがないときは、そのパスを挙げて中止する', () => {
  const sb = apiSample();
  fs.rmSync(path.join(sb.root, 'api-app/.auth/user.json'));
  collect(sb, { target: 'api-app/src/Members.jsx', devUrl: 'http://localhost:3000' });
  answer(sb, () => 'いいえ');
  const r = decide(sb);
  expectAbort(r, 'ログインの状態のファイル api-app/.auth/user.json がない。');
  assert.ok(r.err.includes('プロジェクトの E2E の準備(global setup など)を実行して、ログインの状態のファイルを作ってから、もう一度実行する。'));
});
t('ログインの状態のファイルの指し方: 文字列、定数、別のファイルの定数、use と projects の両方にあるときは use、設定がないときは「なし」', () => {
  const cases = [
    ["export default { use: { storageState: 'auth/s.json' } };\n", 'api-app/auth/s.json'],
    ["import path from 'node:path';\nconst F = path.resolve(__dirname, 'x', 's.json');\nexport default { use: { storageState: F } };\n", 'api-app/x/s.json'],
    ["export default { projects: [{ use: { storageState: 'p.json' } }], use: { storageState: 'u.json' } };\n", 'api-app/u.json'],
    ["import { FILE } from './consts';\nexport default { use: { storageState: FILE } };\n", 'api-app/k/s.json'],
  ];
  for (const [cfg, expected] of cases) {
    const sb = apiSample();
    write(sb.root, 'api-app/playwright.config.ts', cfg);
    write(sb.root, 'api-app/consts.ts', "import path from 'node:path';\nexport const FILE = path.join(__dirname, 'k', 's.json');\n");
    collect(sb, { target: 'api-app/src/Members.jsx', devUrl: 'http://localhost:3000' });
    assert.strictEqual(jr(sb, 'target-scan.json').storageState.path, expected);
  }
  const sb = apiSample();
  write(sb.root, 'api-app/playwright.config.ts', 'export default {};\n');
  write(sb.root, 'api-app/playwright.dev.config.ts', "export default { use: { storageState: 'dev.json' } };\n");
  collect(sb, { target: 'api-app/src/Members.jsx', devUrl: 'http://localhost:3000' });
  assert.strictEqual(jr(sb, 'target-scan.json').storageState.path, null);
  answer(sb, () => 'いいえ');
  assert.strictEqual(decide(sb).code, 0);
  assert.strictEqual(jr(sb, 'target.json').storageStatePath, 'なし');
});
t('一式があるときは、API の条件も満たしていても、「DB」を優先する', () => {
  const sb = sandbox(['kit-app']);
  write(sb.root, 'kit-app/public/members.html', fs.readFileSync(path.join(sb.root, 'kit-app/public/members.html'), 'utf8') + "<script>fetch('/api/members');</script>\n");
  collect(sb, { target: 'kit-app/public/members.html', devUrl: 'http://localhost:3000' });
  kitAnswers(sb);
  assert.strictEqual(decide(sb).code, 0);
  assert.strictEqual(jr(sb, 'target.json').route, 'DB');
});

// ---- 測るページの道の値と dataVar ----
t('target.json の measure は、ブラウザ側で開発サーバーがないときは page と root(プロジェクトのフォルダ)の絶対パス、dataVar はデータの変数の名前、幅は依頼の数', () => {
  const sb = sandbox(['plain-html']);
  // 既定と違う幅を依頼に書き、その幅が measure にそのまま渡ることを見るため。
  collect(sb, { target: 'plain-html/public/members.html', normalWidth: 1000, wideWidth: 1600 });
  answer(sb, yesNames('MEMBER_ROWS'));
  assert.strictEqual(decide(sb).code, 0);
  const o = jr(sb, 'target.json');
  assert.deepStrictEqual(o.measure, { page: sb.root + '/plain-html/public/members.html', root: sb.root + '/plain-html', width: 1000, maxWidth: 1600 });
  assert.strictEqual(o.dataVar, 'MEMBER_ROWS');
});
t('target.json の measure は、ブラウザ側で開発サーバーがあるときは url と file(対象がファイルのときだけ)', () => {
  const sb = sandbox(['plain-html']);
  collect(sb, { target: 'plain-html/public/members.html', devUrl: 'http://localhost:8080' });
  answer(sb, yesNames('MEMBER_ROWS'));
  decide(sb);
  assert.deepStrictEqual(jr(sb, 'target.json').measure, { url: 'http://localhost:8080', file: sb.root + '/plain-html/public/members.html' });
});
t('target.json の measure は、DB の道では db(対象のファイルの絶対パス)、API の道では url と api と storageState と file', () => {
  const sb = sandbox(['kit-app']);
  collect(sb, { target: 'kit-app/public/members.html' });
  kitAnswers(sb);
  decide(sb);
  assert.deepStrictEqual(jr(sb, 'target.json').measure, { db: sb.root + '/kit-app/public/members.html' });
  const sb2 = apiSample();
  collect(sb2, { target: 'api-app/src/Members.jsx', devUrl: 'http://localhost:3000' });
  answer(sb2, () => 'いいえ');
  decide(sb2);
  assert.deepStrictEqual(jr(sb2, 'target.json').measure, { url: 'http://localhost:3000', api: '/api/members', storageState: sb2.root + '/api-app/.auth/user.json', file: sb2.root + '/api-app/src/Members.jsx' });
});
t('ブラウザ側で開発サーバーがなく、開く .html のページがないときは、測るページを決められないと中止し、作る範囲が「点検用のデータと切り替えだけ」なら中止しない', () => {
  const sb = sandbox(['react-like']);
  collect(sb, { target: 'react-like/src/pages/MemberList.jsx', devUrl: 'ない' });
  const sb2 = sandbox(['inline-data']);
  write(sb2.root, 'inline-data/page.jsx', 'const K = [\n 1,\n];\n');
  collect(sb2, { target: 'inline-data/page.jsx' });
  answer(sb2, yesNames('K'));
  expectAbort(decide(sb2), '測るページを決められない。');
  collect(sb2, { target: 'inline-data/page.jsx', range: '点検用のデータと切り替えだけ' });
  answer(sb2, yesNames('K'));
  assert.strictEqual(decide(sb2).code, 0);
});

// ---- 答えの確かめ(わざと外した記入で止まる) ----
function plainReady() {
  const sb = sandbox(['plain-html']);
  collect(sb, { target: 'plain-html/public/members.html' });
  return sb;
}
function writeAnswers(sb, answers) { fs.writeFileSync(path.join(sb.tmp, 'target-answers.json'), JSON.stringify({ answers })); }
function validAnswers(sb) {
  const qs = jr(sb, 'target-questions.json').questions;
  return qs.map((q) => ({ id: q.id, answer: q.name === 'MEMBER_ROWS' ? 'はい' : 'いいえ', ...(q.name === 'MEMBER_ROWS' ? { evidence: lineWith(sb, 'plain-html/public/members-data.js', 'window.MEMBER_ROWS') } : {}) }));
}
t('答えのファイルがないときは、外れとして終了コード 0 と「外れ:」の行を出す', () => {
  const sb = plainReady();
  const r = decide(sb);
  assert.strictEqual(r.code, 0);
  assert.ok(r.out.startsWith('外れ: target-answers.json'));
});
t('形が違う答え(選択肢の外の語、根拠のない「はい」)は、外れた所を 1 行ずつ出して終了コード 0 で終え、target.json を書かない', () => {
  const sb = plainReady();
  const a = validAnswers(sb);
  const i = a.findIndex((x) => x.answer === 'はい');
  delete a[i].evidence;
  a[a.length - 1].answer = 'たぶんはい';
  writeAnswers(sb, a);
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out);
  const lines = r.out.trim().split('\n');
  assert.ok(lines.every((l) => l.startsWith('外れ: ')), r.out);
  assert.ok(lines.length >= 2);
  assert.ok(!fs.existsSync(path.join(sb.tmp, 'target.json')));
});
t('引用がその行にない答えは、外れとして止まる', () => {
  const sb = plainReady();
  const a = validAnswers(sb);
  const i = a.findIndex((x) => x.answer === 'はい');
  a[i].evidence.quote = 'この文字は行にない';
  writeAnswers(sb, a);
  const r = decide(sb);
  assert.strictEqual(r.code, 0);
  assert.ok(r.out.includes('外れ: ') && r.out.includes('に引用「この文字は行にない」がない'), r.out);
});
t('引用が 4 文字未満の答えは、外れとして止まる', () => {
  const sb = plainReady();
  const a = validAnswers(sb);
  const i = a.findIndex((x) => x.answer === 'はい');
  a[i].evidence.quote = 'win';
  writeAnswers(sb, a);
  const r = decide(sb);
  assert.strictEqual(r.code, 0);
  assert.ok(r.out.startsWith('外れ: '), r.out);
});
t('問いに答えがないときと、問いにない id の答えがあるときは、外れとして止まる', () => {
  const sb = plainReady();
  const a = validAnswers(sb);
  writeAnswers(sb, a.slice(1));
  assert.ok(decide(sb).out.includes('の答えがない'));
  const b = validAnswers(sb);
  b.push({ id: 'q1-99', answer: 'いいえ' });
  writeAnswers(sb, b);
  const r = decide(sb);
  assert.strictEqual(r.code, 0);
  assert.ok(r.out.startsWith('外れ: ') && r.out.includes('q1-99'), r.out);
});
t('「決まらない」の答えがあるときは、既定の値で埋めずに「決まらない: <場所>」を出して終了コード 6 で止まる', () => {
  const sb = plainReady();
  const a = validAnswers(sb);
  a[0] = { id: a[0].id, answer: '決まらない' };
  writeAnswers(sb, a);
  const r = decide(sb);
  assert.strictEqual(r.code, 6, r.out);
  assert.ok(r.out.startsWith('決まらない: '), r.out);
  assert.ok(!fs.existsSync(path.join(sb.tmp, 'target.json')));
});
t('2 回直しても外れたときは、「外れ:」の行のあとに「進展なし:」の行を出して終了コード 0 で終える', () => {
  const sb = plainReady();
  const a = validAnswers(sb);
  a[0].answer = 'たぶん';
  writeAnswers(sb, a);
  for (const k of [1, 2]) { const x = decide(sb); assert.strictEqual(x.code, 0, String(k)); assert.ok(x.out.startsWith('外れ: ') && !x.out.includes('進展なし: '), x.out); }
  const r = decide(sb);
  assert.strictEqual(r.code, 0);
  assert.ok(r.out.startsWith('外れ: ') && r.out.endsWith('進展なし: target-answers を 2 回直しても外れた\n'), r.out);
});
t('外れた所だけを直して実行し直すと、通って target.json を書く', () => {
  const sb = plainReady();
  const a = validAnswers(sb);
  a[0].answer = 'たぶん';
  writeAnswers(sb, a);
  const r1 = decide(sb);
  assert.strictEqual(r1.code, 0);
  assert.ok(r1.out.startsWith('外れ: '), r1.out);
  writeAnswers(sb, validAnswers(sb));
  assert.strictEqual(decide(sb).code, 0);
  assert.ok(fs.existsSync(path.join(sb.tmp, 'target.json')));
});
t('同じ答えから、target.json は同じバイト列になる', () => {
  const sb = plainReady();
  writeAnswers(sb, validAnswers(sb));
  decide(sb);
  const a = fs.readFileSync(path.join(sb.tmp, 'target.json'), 'utf8');
  decide(sb);
  assert.strictEqual(fs.readFileSync(path.join(sb.tmp, 'target.json'), 'utf8'), a);
});
t('引数の誤り(--collect も --decide もない、--tmp がない)は、終了コード 2', () => {
  const r = cp.spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.strictEqual(r.status, 2);
  const r2 = cp.spawnSync(process.execPath, [SCRIPT, '--decide'], { encoding: 'utf8' });
  assert.strictEqual(r2.status, 2);
});

t('対象のファイル自体がサーバーの言語のファイル(画面の HTML を返す server.mjs)のときは、そのファイルを画面と同じ名前のサーバー側のスクリプトに数え、点検の道を「DB」にする', () => {
  const sb = sandbox(['kit-app']);
  fs.rmSync(path.join(sb.root, 'kit-app/server'), { recursive: true }); fs.rmSync(path.join(sb.root, 'kit-app/public'), { recursive: true });
  write(sb.root, 'kit-app/server.mjs', "import { createServer } from 'node:http';\nconst page = (rows) => `<ul>${rows.map((row) => `<li>${row.name}</li>`).join('')}</ul>`;\ncreateServer((req, res) => res.end(page([]))).listen(3000);\n");
  assert.strictEqual(collect(sb, { target: 'kit-app/server.mjs' }).code, 0);
  answer(sb, (q) => {
    if (q.kind === 'q2') return ['はい', lineWith(sb, 'kit-app/server.mjs', 'row.name')];
    if (q.kind === 'q3') return ['はい', lineWith(sb, 'kit-app/server.mjs', 'rows.map')];
    return 'いいえ';
  });
  const r = decide(sb);
  assert.strictEqual(r.code, 0, r.out);
  const o = jr(sb, 'target.json');
  assert.strictEqual(o.route, 'DB');
  assert.deepStrictEqual(o.serverScripts, ['kit-app/server.mjs']);
});
t('target.json の measure は、プロジェクトがなく開発サーバーがないときは、page を書かず、worstCaseHtml(<部品の名前>.worst-case.html)と base と root を書く', () => {
  const sb = sandbox(['inline-data']);
  collect(sb, { target: 'inline-data/page.html' });
  answer(sb, (q) => (q.kind === 'q1' ? 'はい' : 'いいえ'));
  assert.strictEqual(decide(sb).code, 0);
  const o = jr(sb, 'target.json');
  assert.strictEqual(o.project, 'プロジェクトがない');
  assert.deepStrictEqual(o.measure, { root: sb.root + '/inline-data', worstCaseHtml: 'page.worst-case.html', base: sb.root });
});
t('target.json の measure は、依頼の点検する範囲を scope に持つ(ないときは持たない)', () => {
  const sb = sandbox(['plain-html']);
  collect(sb, { target: 'plain-html/public/members.html', scope: '#member-list' });
  answer(sb, yesNames('MEMBER_ROWS'));
  assert.strictEqual(decide(sb).code, 0);
  assert.strictEqual(jr(sb, 'target.json').measure.scope, '#member-list');
  const sb2 = sandbox(['kit-app']);
  collect(sb2, { target: 'kit-app/public/members.html', scope: '#member-list' });
  kitAnswers(sb2); decide(sb2);
  assert.strictEqual(jr(sb2, 'target.json').measure.scope, '#member-list');
  const sb3 = sandbox(['plain-html']);
  collect(sb3, { target: 'plain-html/public/members.html' });
  answer(sb3, yesNames('MEMBER_ROWS')); decide(sb3);
  assert.ok(!('scope' in jr(sb3, 'target.json').measure));
});

process.stdout.write(`\n${count - failed} 件合格、${failed} 件不合格(全 ${count} 件)\n`);
process.exit(failed === 0 ? 0 : 1);
