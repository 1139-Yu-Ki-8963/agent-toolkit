#!/usr/bin/env node
// 目的: ファイル名だけの指定が、0 件、1 件、2 件以上で決まり、フォルダを含む指定と新しく作るときは探さないかを確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプト
// 書くもの: 一時フォルダだけ
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');

test('使う定義のパスの決まり方と終了コード', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-definition-')));
  const find = (action, file) => spawnSync(process.execPath, [script, '決まり/まとめ.sql/find-definition.sql', `すること:=${action}`, `定義:=${file}`], { cwd: dir, encoding: 'utf8' });
  const name = '入力の定義.json';
  const put = (p) => { fs.mkdirSync(path.join(dir, path.dirname(p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), '{}'); };
  try {
    assert.deepEqual(JSON.parse(find('確かめる', name).stdout), { '使う定義のパス': name, '定義のフォルダ': '.', '定義のファイルの名前': name }, '0 件は、渡された値のまま');
    put(`node_modules/${name}`);
    put(`.git/${name}`);
    put(`a/b/${name}`);
    const one = find('直す', name);
    assert.equal(one.status, 0);
    assert.deepEqual(JSON.parse(one.stdout), { '使う定義のパス': `a/b/${name}`, '定義のフォルダ': 'a/b', '定義のファイルの名前': name });
    put(name);
    const many = find('確かめる', name);
    assert.equal(many.status, 5);
    assert.deepEqual(JSON.parse(many.stdout), { '定義の候補の一覧': [`a/b/${name}`, `./${name}`] });
    // 使う人が選べるように、標準エラーにも、候補が 1 行ずつ出るかを見る
    assert.match(many.stderr, /- a\/b\/入力の定義\.json/);
    assert.equal(JSON.parse(find('新しく作る', name).stdout)['使う定義のパス'], name, '新しく作るときは探さない');
    assert.equal(JSON.parse(find('確かめる', `./${name}`).stdout)['使う定義のパス'], `./${name}`, 'フォルダを含む指定は探さない');
    const bad = find('消す', name);
    assert.equal(bad.status, 2);
    // 1 行目が理由で、次の行がユーザーのすることかを見る
    assert.match(bad.stderr, /^理由: .*\nユーザーが次にすること: /);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
