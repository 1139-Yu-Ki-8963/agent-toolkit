#!/usr/bin/env node
// 目的: テストの見本の架空の入力(scripts/tests/見本/集めたアカウントの結果.json)で merge-accounts.mjs と build-outputs.mjs を流し、見本のフォルダに 3 つのファイルの見本を書く。集めた日時を決まった値にするので、流すたびに同じ中身になる
// 引数: "<見本のフォルダ>"
// 読むもの: このスクリプトと同じフォルダの tests/見本/集めたアカウントの結果.json、merge-accounts.mjs と build-outputs.mjs が読むもの
// 書くもの: <見本のフォルダ>/e2e/users.env.template、<見本のフォルダ>/e2e/fill-users-env.mjs、<見本のフォルダ>/e2e/info/既存のアカウント.html。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は見本を書いた。2 は引数の誤りか、merge-accounts.mjs か build-outputs.mjs が 0 で終わらなかった
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const [out, ...extra] = process.argv.slice(2);
if (!out || extra.length > 0) {
  console.error('使い方: node scripts/make-sample.mjs "<見本のフォルダ>"。見本を書くフォルダを 1 つ渡してください。');
  process.exit(2);
}
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'generating-e2e-users-template-sample-'));
try {
  fs.copyFileSync(path.join(here, 'tests', '見本', '集めたアカウントの結果.json'), path.join(tmp, '集めたアカウントの結果.json'));
  const steps = [
    ['merge-accounts.mjs', [tmp, '--at', '2026-01-01 09:00']],
    ['build-outputs.mjs', [path.join(tmp, '集めたアカウントの一覧.json'), path.join(out, 'e2e')]],
  ];
  for (const [script, args] of steps) {
    const r = spawnSync(process.execPath, [path.join(here, script), ...args], { encoding: 'utf8' });
    if (r.status !== 0) {
      console.error(`${script} が終了コード ${r.status} で終わった(${(r.stderr || '').split('\n')[0]})。スキルの scripts/ と tests/見本/ のファイルを確かめてください。`);
      process.exit(2);
    }
  }
  console.log(`見本を書いた: ${path.join(out, 'e2e')}`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
