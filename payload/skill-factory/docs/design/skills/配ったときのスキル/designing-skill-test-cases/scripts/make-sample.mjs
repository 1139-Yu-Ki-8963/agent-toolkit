#!/usr/bin/env node
// 目的: テストの架空の入力(scripts/tests/見本/テスト計画書の下書き.md。架空のスキル summarizing-logs のテスト計画書の下書き)で write-test-plan.mjs を流し、出した書く一覧のとおりに書く中身を写して、最終出力の見本(出力先のフォルダとテスト計画書)を書く。日時と乱数を持たないので、流すたびに同じ中身になる。guide.html の章「skill出力の見本」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: このスクリプトと同じフォルダの write-test-plan.mjs と tests/見本/テスト計画書の下書き.md
// 書くもの: <見本のフォルダ>/skills/summarizing-logs/tests/テスト計画書.md。環境変数 TMPDIR の下の一時フォルダ(write-test-plan.mjs に渡す。終わる前に消す)
// 終了コード: 0 は見本を書いた。2 は引数の誤り。ほかは write-test-plan.mjs が書く一覧を出せなかったか、見本を書けなかった
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [out, ...extra] = process.argv.slice(2);
if (!out || extra.length > 0) {
  console.error('使い方: node scripts/make-sample.mjs "<見本のフォルダ>"。見本を書くフォルダを 1 つ渡してください。');
  process.exit(2);
}
const outDir = path.join(out, 'skills', 'summarizing-logs', 'tests');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
let code = 1;
try {
  fs.copyFileSync(path.join(here, 'tests', '見本', 'テスト計画書の下書き.md'), path.join(tmp, 'テスト計画書の下書き.md'));
  // 見本は、流すたびに同じ中身で書き直すので、上書きを許す。中身が同じで書く一覧が 0 件の終了コード 3 も、見本があるので正常とする
  const r = spawnSync(process.execPath, [path.join(here, 'write-test-plan.mjs'), tmp, outDir, '--overwrite'], { encoding: 'utf8' });
  if (r.status === 0) {
    // 実行者はファイルを書くツールで書くが、見本はスクリプトが書く一覧のとおりに写す
    for (const f of JSON.parse(r.stdout)['書く一覧']) {
      fs.mkdirSync(path.dirname(f.書く先), { recursive: true });
      fs.copyFileSync(f.中身のパス, f.書く先);
    }
    code = 0;
  } else if (r.status === 3) {
    code = 0;
  } else {
    process.stderr.write(r.stderr);
    code = r.status ?? 1;
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(code);
