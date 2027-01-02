#!/usr/bin/env node
// 目的: 最終出力の表の見分け方の山かっこの名前ごとに「<名前>=<値>」を渡して check-final-outputs.mjs を流し、このスキルを実行したあとの形の e2e/ が、終了コード 0 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-final-outputs.mjs と、スキルの SKILL.md の最終出力の表と、開始時の入力の表と受け渡す値の表
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// 最終出力の確かめは、共有の 1 本(../共通/scripts/shared/)を呼ぶ。指摘は標準出力の JSON に出る
function finalCheck(cwd, skillMd, work, ...pairs) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared');
  const r = spawnSync(process.execPath, [path.join(dir, '確かめる.mjs'), path.join(dir, 'まとめ.sql/最終出力.sql'), `skill:=${skillMd}`, `作業:=${work}`, ...pairs.map((p) => `埋:${p.replace('=', ':=')}`)], { encoding: 'utf8', cwd });
  return { status: r.status, stdout: r.stdout, stderr: `${r.stdout}${r.stderr}` };
}

const skillDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const skillMd = path.join(skillDir, 'SKILL.md');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-final-outputs-skill-table-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// 最終出力の表の、出力の種類が「ファイル」と「フォルダ」の行の見分け方から、3 つ目からの引数の名前を取り出すため
function argNamesOfTable() {
  const text = fs.readFileSync(skillMd, 'utf8');
  const s = text.indexOf('### 最終出力');
  const table = text.slice(s, text.indexOf('\n### ', s + 5)).split('\n').filter((l) => /\| (ファイル|フォルダ) \|/.test(l));
  const need = new Set();
  for (const l of table) {
    const how = l.split('|')[3];
    // 書き方の列から、最初のバッククォートの中の字を取り出し、なければ括弧の前の字を使うため
    const tick = [...how.matchAll(/`([^`]+)`/g)].map((m) => m[1])[0] ?? how.split(/[(（]/)[0];
    // 取り出した字の中の <名前> の形の置き換えの箇所を、必要な値の名前として集めるため
    for (const m of tick.matchAll(/<([^<>]+)>/g)) need.add(m[1]);
  }
  return [...need];
}
// 開始時の入力の表と受け渡す値の表の文を取り出すため(最終出力の確認で渡す値は、確定した入力と受け渡す値から取る)
function tablesText() {
  const text = fs.readFileSync(skillMd, 'utf8');
  return text.slice(text.indexOf('### 開始時の入力'), text.indexOf('### 中間成果物'));
}
const touch = (p, s = 'x\n') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };

// 実行の形ごとに、アプリのリポジトリと e2e/ とツールのフォルダを作り、最終出力の確認と同じ引数で流した結果を返す
function build(stage, { drop } = {}) {
  const dir = fs.mkdtempSync(path.join(tmp, 'case-'));
  const repo = path.join(dir, 'app');
  const e2e = path.join(repo, 'e2e');
  const files = ['package.json', '.npmrc', 'e2e.config.ts', 'info/準備情報.json', 'reports/準備情報.html', 'lib/run-e2e.mjs', 'lib/data.ts', 'lib/users.mjs', 'lib/fixtures.ts', 'lib/auth.setup.e2e.ts', 'lib/準備の確かめ.e2e.ts',
    'lib/services/db.ts', 'lib/services/state.ts', 'lib/services/app-data.ts', 'lib/services/db-running.ts', '.npm-cache/_cacache/index', '.config/e2e/telemetry.json', 'work/results/setup/report.json', 'work/results/prep/report.json', 'work/logs/app.log', 'node_modules/e2e/package.json'];
  files.push('cases/結合/テストケースの場所.json', 'cases/結合/テストデータの計画.json', 'cases/結合/突き合わせ.json', 'cases/結合/記録.json', 'cases/結合/準備の確かめ.e2e.ts',
    'work/.e2e/突き合わせ-結合.前.json', 'work/.e2e/try-files/試し-TC-001.e2e.ts', 'work/.e2e/try-files/試し-TC-002.e2e.ts', 'work/results/try/counts.json', 'lib/vite.e2e.config.ts');
  for (const f of files) if (f !== drop) touch(path.join(e2e, f));
  const exclude = path.join(repo, '.git', 'info', 'exclude');
  touch(exclude, 'e2e/secrets/\n');
  const tools = path.join(dir, 'skill', '.tools');
  for (const f of ['.gitignore', 'package.json', 'package-lock.json', 'node_modules/eta/package.json']) touch(path.join(tools, f));
  const values = { アプリのリポジトリのパス: repo, 工程: stage, 'git の除外のファイルのパス': exclude, ツールのフォルダのパス: tools };
  const names = argNamesOfTable();
  const missing = names.filter((n) => !(n in values));
  assert.deepEqual(missing, [], `最終出力の表の見分け方に、テストが値を持たない名前がある: ${missing}`);
  return finalCheck(undefined, skillMd, e2e, ...names.map((n) => `${n}=${values[n]}`));
}

test('テストケースありの実行の形の e2e/ は、最終出力の確認のコマンドの終了コードが 0 になる', () => {
  const r = build('結合');
  assert.equal(r.status, 0, r.stderr);
});

test('最終出力の表の見分け方の山かっこの名前は、すべて、開始時の入力の表か受け渡す値の表の文にある', () => {
  const text = tablesText();
  assert.deepEqual(argNamesOfTable().filter((n) => !text.includes(n)), []);
});

test('いいえの行のファイルがないと、終了コード 1 で、その行の名前を標準エラーに出す', () => {
  const r = build('結合', { drop: 'cases/結合/突き合わせ.json' });
  assert.equal(r.status, 1);
  // 出力の食い違いを知らせるエラーに「突き合わせ」が出ることを確かめるため
  assert.match(r.stderr, /突き合わせ/);
});
