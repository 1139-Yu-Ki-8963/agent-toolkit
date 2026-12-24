#!/usr/bin/env node
// 目的: SKILL.md の最終出力の表が、スクリプトの書くファイルだけを持つことを、共通のスクリプト check-final-outputs.mjs で確かめる。表のとおりの結果のフォルダ(最初の突き合わせのファイルと調べ直し-2/)では終了コード 0、表にない 写真/ と 照合の記録/ と 突き合わせの下書きのファイルを置くと終了コード 1 になる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-final-outputs.mjs、2 つ上の SKILL.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-final-outputs.mjs');
const skillMd = path.join(here, '..', '..', 'SKILL.md');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'final-outputs-table-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));

const touch = (...p) => { const f = path.join(...p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x\n'); };
const setup = () => {
  const root = fs.mkdtempSync(path.join(base, 'r-'));
  const results = path.join(root, 'results');
  for (const n of ['.gitignore', '指摘の一覧.html', '指摘の一覧.json', '直した行.json', '直す指摘の選択.json']) touch(results, n);
  for (const n of ['調べ直しの結果.html', '調べ直しの結果.json', '直す指摘の選択.json', '直した行.json']) touch(results, '調べ直し-2', n);
  touch(root, 'proj', 'ui-check-results', '直さないと決めた箇所の一覧.json');
  const skill = path.join(root, 'skill');
  for (const n of ['.gitignore', 'package.json', 'package-lock.json']) touch(skill, '.tools', n);
  fs.mkdirSync(path.join(skill, '.tools', 'node_modules'));
  return { root, results, skill };
};
const run = (s) => spawnSync(process.execPath, [script, skillMd, s.root, `結果のフォルダ=${s.results}`, '回=*', `ツールのフォルダのパス=${path.join(s.skill, '.tools')}`, `書く先のフォルダ=${s.results}`, `プロジェクトのフォルダ=${path.join(s.root, 'proj')}`, '場所=x', '件数=1'], { encoding: 'utf8' });

test('表のとおりの結果のフォルダは、表にないファイルが 0 件で、終了コード 0', () => {
  const s = setup();
  const r = run(s);
  assert.equal(r.status, 0, r.stderr);
});

test('写真/、照合の記録/、突き合わせの下書き、指摘の一覧.md を結果のフォルダに置くと、表にないファイルとして終了コード 1', () => {
  for (const extra of [['写真', '1-375.png'], ['照合の記録', 'まとめた指摘.json'], ['DESIGN.mdの決定の記録.json'], ['写真', '1-1440.png'], ['指摘の一覧.md']]) {
    const s = setup();
    touch(s.results, ...extra);
    const r = run(s);
    assert.equal(r.status, 1, `${extra.join('/')}: ${r.stderr}`);
    assert.ok(r.stderr.includes(extra[0]), r.stderr);
  }
});
