#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/工程の範囲.sql を、JSON の中身と名前(か工程の語)で呼び、違反の配列を返す
// 引数: なし(ほかのテストが読む)
// 読むもの: 決まり/まとめ.sql/工程の範囲.sql
// 書くもの: 一時フォルダ(終わる前に消す)
// 終了コード: なし(ほかのテストが読む)
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const run = (args, opts = {}) => spawnSync(process.execPath, [path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/工程の範囲.sql', ...args], { encoding: 'utf8', ...opts });

async function checkBoundary(obj, nameOrStage, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'boundary-'));
  try {
    const file = path.join(dir, 'テストケース.json');
    fs.writeFileSync(file, JSON.stringify(obj));
    const base = (opts.baseDirs && opts.baseDirs.length ? opts.baseDirs : [process.cwd()])[0];
    const r = run(['対象=' + file, '工程:=' + nameOrStage], { cwd: base });
    if (r.status !== 0 && r.status !== 1) throw new Error(r.stderr.replace(/^失敗: /, '').trim());
    const problems = r.stdout.trimEnd().split(/\n(?=違反: )/).filter(l => l.startsWith('違反: ')).map(l => l.slice(4));
    return { problems, stdout: r.stdout };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

module.exports = { run, checkBoundary };
