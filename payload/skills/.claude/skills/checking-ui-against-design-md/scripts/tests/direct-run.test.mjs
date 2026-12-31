#!/usr/bin/env node
// 目的: 直接実行するスクリプトのそれぞれが、シンボリックリンク越しに実行しても、直接実行したときと同じ終了コードと標準エラーを出すことを確かめる(リンクのパスと本物のパスを比べる見分け方だと、何もせずに終了コード 0 で終わるため)
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のフォルダのスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'direct-run-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const empty = path.join(tmp, '空');
fs.mkdirSync(empty);
// 直接実行しない部品。頭の「引数」の行が「なし」で始まる
const isPart = (name) => fs.readFileSync(path.join(SCRIPTS, name), 'utf8').split('\n')[2].startsWith('// 引数: なし(');
// スクリプトのファイルだけを選び、テストの並びをいつも同じにするため、名前の順に並べる
const scripts = fs.readdirSync(SCRIPTS).filter((n) => /\.m?js$/.test(n) && !isPart(n)).sort();

test('直接実行するスクリプトが、見つかる', () => {
  for (const n of ['resolve-inputs.mjs', 'merge-findings.js']) assert.ok(scripts.includes(n), n);
});

for (const name of scripts) {
  test(`${name} は、シンボリックリンク越しに実行しても動く`, () => {
    const link = path.join(tmp, name);
    fs.symlinkSync(path.join(SCRIPTS, name), link);
    // 引数なしと、DESIGN.md のないフォルダは、どのスクリプトでも止まる条件なので、動いたことが終了コードと標準エラーで分かる
    const run = (file) => { const r = spawnSync(process.execPath, [file], { encoding: 'utf8', cwd: empty }); return { status: r.status, stderr: r.stderr, stdout: r.stdout }; };
    const direct = run(path.join(SCRIPTS, name));
    assert.notEqual(direct.status, 0, `${name} が、引数なしで止まらない`);
    assert.notEqual(direct.stderr, '');
    assert.deepEqual(run(link), direct);
    assert.deepEqual(fs.readdirSync(empty), []);
  });
}
