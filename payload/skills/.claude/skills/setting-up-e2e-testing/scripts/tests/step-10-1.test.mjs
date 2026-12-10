#!/usr/bin/env node
// 目的: 最終出力の表の見分け方の山かっこの名前ごとに「<名前>=<値>」を渡して check-final-outputs.mjs を流し、土台の実行の形とテストケースありの実行の形の e2e/ が、終了コード 0 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-final-outputs.mjs と、スキルの SKILL.md の step 10-1 と最終出力の表
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const skillDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const skillMd = path.join(skillDir, 'SKILL.md');
const script = path.join(skillDir, 'scripts', 'check-final-outputs.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'step-10-1-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// 最終出力の表の、出力の種類が「ファイル」と「フォルダ」の行の見分け方から、3 つ目からの引数の名前を取り出すため
function argNamesOfTable() {
  const text = fs.readFileSync(skillMd, 'utf8');
  const s = text.indexOf('### 最終出力');
  const table = text.slice(s, text.indexOf('\n### ', s + 5)).split('\n').filter((l) => /\| (ファイル|フォルダ) \|/.test(l));
  const need = new Set();
  for (const l of table) {
    const how = l.split('|')[3];
    const tick = [...how.matchAll(/`([^`]+)`/g)].map((m) => m[1])[0] ?? how.split(/[(（]/)[0];
    for (const m of tick.matchAll(/<([^<>]+)>/g)) need.add(m[1]);
  }
  return [...need];
}
// step 10-1 の情報の入力の行から、渡す値の名前(かぎ括弧で囲んだ語)を取り出すため
function namesOfStep() {
  const text = fs.readFileSync(skillMd, 'utf8');
  const start = text.indexOf('#### ── step 10-1 の情報 ──');
  const line = text.slice(start, text.indexOf('\n### ', start)).split('\n').find((l) => l.startsWith('- 入力: '));
  assert.ok(line, 'step 10-1 の情報に入力の行がない');
  return [...line.matchAll(/「([^「」]+)」/g)].map((m) => m[1]);
}
const touch = (p, s = 'x\n') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };

// 実行の形ごとに、アプリのリポジトリと e2e/ とツールのフォルダを作り、step 10-1 と同じ引数で流した結果を返す
function build(stage, { drop } = {}) {
  const dir = fs.mkdtempSync(path.join(tmp, 'case-'));
  const repo = path.join(dir, 'app');
  const e2e = path.join(repo, 'e2e');
  const files = ['package.json', '.npmrc', 'e2e.config.ts', 'info/準備情報.json', 'reports/準備情報.html', 'lib/run-e2e.mjs', 'lib/data.ts', 'lib/users.mjs', 'lib/fixtures.ts', 'lib/auth.setup.e2e.ts', 'lib/準備の確かめ-土台.e2e.ts',
    'lib/services/db.ts', 'lib/services/state.ts', 'lib/services/app-data.ts', 'lib/services/db-running.ts', '.npm-cache/_cacache/index', '.config/e2e/telemetry.json', 'work/results/setup/report.json', 'work/results/prep/report.json', 'work/logs/app.log', 'node_modules/e2e/package.json'];
  if (stage === '土台') files.push('info/記録-土台.md', 'work/results/prep/counts.json');
  else files.push('cases/結合/テストケースの場所.txt', 'cases/結合/テストデータの計画.md', 'cases/結合/突き合わせ.md', 'cases/結合/記録.md', 'cases/結合/準備の確かめ.e2e.ts',
    'work/.e2e/突き合わせ-結合.前.md', 'work/.e2e/try-files/試し-TC-001.e2e.ts', 'work/.e2e/try-files/試し-TC-002.e2e.ts', 'work/results/try/counts.json', 'lib/vite.e2e.config.ts');
  for (const f of files) if (f !== drop) touch(path.join(e2e, f));
  const exclude = path.join(repo, '.git', 'info', 'exclude');
  touch(exclude, 'e2e/secrets/\n');
  const tools = path.join(dir, 'skill', '.tools');
  for (const f of ['.gitignore', 'package.json', 'package-lock.json', 'node_modules/eta/package.json']) touch(path.join(tools, f));
  const values = { アプリのリポジトリのパス: repo, 工程: stage, 'git の除外のファイルのパス': exclude, ツールのフォルダのパス: tools };
  const names = argNamesOfTable();
  const missing = names.filter((n) => !(n in values));
  assert.deepEqual(missing, [], `最終出力の表の見分け方に、テストが値を持たない名前がある: ${missing}`);
  return spawnSync(process.execPath, [script, skillMd, e2e, ...names.map((n) => `${n}=${values[n]}`)], { encoding: 'utf8' });
}

test('土台の実行の形の e2e/ は、最終出力の確認のコマンドの終了コードが 0 になる', () => {
  const r = build('土台');
  assert.equal(r.status, 0, r.stderr);
});

test('テストケースありの実行の形の e2e/ は、最終出力の確認のコマンドの終了コードが 0 になる', () => {
  const r = build('結合');
  assert.equal(r.status, 0, r.stderr);
});

test('step 10-1 の入力の行は、最終出力の表の見分け方の山かっこの名前をすべて、かぎ括弧で囲んで挙げる', () => {
  assert.deepEqual(argNamesOfTable().filter((n) => !namesOfStep().includes(n)), []);
});

test('いいえの行のファイルがないと、終了コード 1 で、その行の名前を標準エラーに出す', () => {
  const r = build('結合', { drop: 'package.json' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /準備のファイル\(package\.json\)/);
});
