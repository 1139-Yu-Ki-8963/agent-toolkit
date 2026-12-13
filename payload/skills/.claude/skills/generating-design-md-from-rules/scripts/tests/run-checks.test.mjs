#!/usr/bin/env node
// 目的: run-checks.mjs が、呼び出しの誤りと、道具で検査できないときに終了コード 2 と中止の 2 行を出し、道具があるときは見本の下書きを検査して JSON の 1 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の run-checks.mjs、scripts/tests/sample/ の見本、スキルのフォルダの .tools(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const S = path.join(HERE, '..', 'run-checks.mjs');
const SAMPLE = path.join(HERE, 'sample');
const TOOLS = path.join(HERE, '..', '..', '.tools');
const HAS_TOOLS = fs.existsSync(path.join(TOOLS, 'node_modules', '@google', 'design.md', 'dist', 'linter', 'index.js'));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-run-checks-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

function setup(name) {
  const tmp = path.join(D, name, 'tmp');
  const result = path.join(D, name, 'result');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(result, { recursive: true });
  fs.copyFileSync(path.join(SAMPLE, 'DESIGN.mdの下書き.md'), path.join(tmp, 'DESIGN.mdの下書き.md'));
  fs.copyFileSync(path.join(SAMPLE, 'DESIGN.mdに入れなかった決まり.md'), path.join(tmp, 'DESIGN.mdに入れなかった決まり.md'));
  return { tmp, result };
}

test('引数が足りないときは終了コード 2 と中止の 2 行', () => {
  const r = spawnSync(process.execPath, [S, '--tools', D], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
});

test('道具の lint の出力が JSON でないときは、検査できないとして終了コード 2', () => {
  const { tmp, result } = setup('broken');
  const tools = path.join(D, 'broken-tools');
  const dist = path.join(tools, 'node_modules', '@google', 'design.md', 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.js'), 'console.log("not json"); process.exit(1);\n');
  const r = spawnSync(process.execPath, [S, '--tools', tools, '--tmp', tmp, '--result', result], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: DESIGN.md の下書きを Google の検査の道具で検査できない\(not json\)。\nユーザーが次にすること: /);
});

test('道具があるときは、見本の下書きを検査して JSON の 1 行を出す', { skip: !HAS_TOOLS }, () => {
  const { tmp, result } = setup('sample');
  const r = spawnSync(process.execPath, [S, '--tools', TOOLS, '--tmp', tmp, '--result', result], { encoding: 'utf8' });
  assert.ok(r.status === 0 || r.status === 3, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(typeof j.pass, 'boolean');
  assert.ok(fs.existsSync(path.join(tmp, 'lint-draft.json')));
});

test('検査し直し(--last)で道具が検査できないときは、検査を通らないとして終了コード 1 で中止し、下書きを結果のフォルダに残す', () => {
  const { tmp, result } = setup('broken-last');
  const tools = path.join(D, 'broken-tools-last');
  const dist = path.join(tools, 'node_modules', '@google', 'design.md', 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.js'), 'console.log("not json"); process.exit(1);\n');
  const r = spawnSync(process.execPath, [S, '--tools', tools, '--tmp', tmp, '--result', result, '--last'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: DESIGN.md の下書きが、Google の検査の道具とスクリプトの検査を通らない\(not json\)。\nユーザーが次にすること: /);
  assert.ok(fs.existsSync(path.join(result, 'DESIGN.mdの下書き.md')));
});

test('1 回目の検査で道具が検査できずに終了コード 2 で中止するときも、下書きを結果のフォルダに書いてから中止する', () => {
  const { tmp, result } = setup('broken-first');
  const tools = path.join(D, 'broken-tools-first');
  const dist = path.join(tools, 'node_modules', '@google', 'design.md', 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.js'), 'console.log("not json"); process.exit(1);\n');
  const r = spawnSync(process.execPath, [S, '--tools', tools, '--tmp', tmp, '--result', result], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.ok(fs.existsSync(path.join(result, 'DESIGN.mdの下書き.md')));
  assert.ok(fs.existsSync(path.join(result, 'DESIGN.mdに入れなかった決まり.md')));
});

test('入れなかった決まりが 0 件(空のファイル)になった回は、結果のフォルダの前の回のファイルを消してから検査する', () => {
  const { tmp, result } = setup('excluded-gone');
  fs.writeFileSync(path.join(result, 'DESIGN.mdに入れなかった決まり.md'), '# 前の回\n');
  fs.writeFileSync(path.join(tmp, 'DESIGN.mdに入れなかった決まり.md'), '');
  const tools = path.join(D, 'broken-tools-gone');
  const dist = path.join(tools, 'node_modules', '@google', 'design.md', 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.js'), 'console.log("not json"); process.exit(1);\n');
  const r = spawnSync(process.execPath, [S, '--tools', tools, '--tmp', tmp, '--result', result, '--last'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.equal(fs.existsSync(path.join(result, 'DESIGN.mdに入れなかった決まり.md')), false);
  assert.ok(fs.existsSync(path.join(result, 'DESIGN.mdの下書き.md')));
});
