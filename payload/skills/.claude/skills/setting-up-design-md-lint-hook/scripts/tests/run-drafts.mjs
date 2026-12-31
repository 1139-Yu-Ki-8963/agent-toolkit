#!/usr/bin/env node
// 目的: 下書きとプロジェクトを比べるスクリプトのテストが使う、同じ実行の関数
// 引数: なし(import して使う)
// 読むもの: なし(渡されたスクリプトを実行する)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(テストの終わりに消す)
// 終了コード: なし(import して使う)
// このスキルのテストで使うスクリプト
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// 下書きと、プロジェクトの今のファイルを持つフォルダを作り、スクリプトを実行する
export const runner = (SCRIPT) => (t, draft, now) => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'cd-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  for (const [dir, files] of [['draft', draft], ['project', now]]) {
    fs.mkdirSync(path.join(d, dir));
    for (const [n, b] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, dir, n)), { recursive: true }); fs.writeFileSync(path.join(d, dir, n), b); }
  }
  return spawnSync(process.execPath, [SCRIPT, path.join(d, 'draft'), path.join(d, 'project')], { encoding: 'utf8' });
};
