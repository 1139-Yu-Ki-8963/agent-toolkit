#!/usr/bin/env node
// 目的: make-sample.mjs が、架空のプロジェクトと画面の見た目の現状調査結果の見本を書くことと、見本の画面の背景の色の見つかり方に html と body の背景だけが入ることと、見本の結果のフォルダが SKILL.md の最終出力の表に合い、表にないファイルを check-final-outputs.mjs が見つけることと、書けないときに理由と次にすることを出して止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs と check-final-outputs.mjs、スキルのフォルダの SKILL.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 最終出力の確かめは、共有の 1 本(../共通/scripts/shared/)を呼ぶ。指摘は標準出力の JSON に出る
function finalCheck(cwd, skillMd, work, ...pairs) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared');
  const r = spawnSync(process.execPath, [path.join(dir, '確かめる.mjs'), path.join(dir, '最終出力.sql'), `skill:=${skillMd}`, `作業:=${work}`, ...pairs.map((p) => `埋:${p.replace('=', ':=')}`)], { encoding: 'utf8', cwd });
  return { status: r.status, stdout: r.stdout, stderr: `${r.stdout}${r.stderr}` };
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(HERE, '..', 'make-sample.mjs'), ...a], { encoding: 'utf8' });

test('画面の見た目の現状調査結果.json と HTML と完了の報告の見本を書く', { skip: AJV_SKIP }, () => {
  assert.equal(run(tmp).status, 0);
  const out = path.join(tmp, 'project', 'design-inventory-results', '2026-01-15-0900');
  for (const f of ['画面の見た目の現状調査結果.json', '画面の見た目の現状調査結果.html', '.gitignore']) assert.ok(fs.existsSync(path.join(out, f)), f);
  assert.match(fs.readFileSync(path.join(tmp, '完了の報告.txt'), 'utf8'), /が完了しました/);
});

test('見本の入力欄の背景(input.sample-readonly-text)は、画面の背景の色の見つかり方に入らず、html と body の背景だけが入る', { skip: AJV_SKIP }, () => {
  const sample = fs.mkdtempSync(path.join(tmp, 'surface-'));
  assert.equal(run(sample).status, 0);
  const json = JSON.parse(fs.readFileSync(path.join(sample, 'project', 'design-inventory-results', '2026-01-15-0900', '画面の見た目の現状調査結果.json'), 'utf8'));
  assert.ok(JSON.stringify(json['値']).includes('#eeeeee'), '入力欄の背景の値は、値の一覧には出る');
  const f = json['値の使いみちごとの見つかり方'].find((x) => x['値の使いみち']['トークンの名前'] === 'colors.surface');
  assert.deepEqual(f['見つかった値'].map((v) => [v['値'], v['場所の数'], v['場所'][0]['セレクタ']]), [['#fafafa', 1, 'html, body']]);
});

test('見本のフォルダに書けないときは、終了コード 1 と標準エラーの 2 行', { skip: AJV_SKIP }, () => {
  const file = path.join(tmp, 'ただのファイル');
  fs.writeFileSync(file, 'x');
  const r = run(file);
  assert.equal(r.status, 1);
  // 理由の文を直してもテストが落ちないように、2 行の形だけを見る
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
});

test('引数がないときは、終了コード 2',() => assert.equal(run().status, 2));

test('SKILL.md の最終出力の表で、結果のフォルダにあるのが表のファイルと .gitignore だけであることを確かめ、表にないファイルを見つける', { skip: AJV_SKIP }, () => {
  const sample = fs.mkdtempSync(path.join(tmp, 'final-'));
  assert.equal(run(sample).status, 0);
  const out = path.join(sample, 'project', 'design-inventory-results', '2026-01-15-0900');
  // ファイルを読む順は環境で変わるので、名前の順にそろえて比べる
  assert.deepEqual(fs.readdirSync(out).sort(), ['.gitignore', '画面の見た目の現状調査結果.html', '画面の見た目の現状調査結果.json', '部品の候補の選択.json']);
  const tools = path.join(sample, '.tools');
  fs.mkdirSync(path.join(tools, 'node_modules'), { recursive: true });
  for (const f of ['.gitignore', 'package.json', 'package-lock.json']) fs.writeFileSync(path.join(tools, f), '');
  const check = () => finalCheck(undefined, path.join(HERE, '..', '..', 'SKILL.md'), sample, `結果のフォルダ=${out}`, `ツールのフォルダのパス=${tools}`);
  assert.equal(check().status, 0, check().stderr);
  fs.writeFileSync(path.join(out, '下書き.json'), '{}\n');
  const r = check();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /下書き\.json/);
});
