#!/usr/bin/env node
// 目的: テストの架空の入力(scripts/tests/見本/構成の案の下書き.md。架空のスキル checking-logs の構成の案の下書き)で write-structure-plan.mjs を流して書く中身を作り、その中身を見本のフォルダに写して、最終出力の見本(出力先のフォルダと構成の案)を書く。日時と乱数を持たないので、流すたびに同じ中身になる。guide.html の章「skill出力の見本」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: このスクリプトと同じフォルダの write-structure-plan.mjs と tests/見本/構成の案の下書き.md
// 書くもの: <見本のフォルダ>/skills/checking-logs/構成の案.md。環境変数 TMPDIR の下の一時フォルダ(write-structure-plan.mjs が書く中身を作る置き場。終わる前に消す)
// 終了コード: 0 は見本を書いた。2 は引数の誤り。ほかは write-structure-plan.mjs が書く中身を作れなかったか、見本を書けなかった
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
const target = path.join(out, 'skills', 'checking-logs', '構成の案.md');
const draft = path.join(here, 'tests', '見本', '構成の案の下書き.md');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
let code = 0;
try {
  // 見本は、流すたびに同じ中身で書き直すので、上書きを許す。中身が同じで書く中身を作らなかった終了コード 3 も、見本があるので正常とする
  const r = spawnSync(process.execPath, [path.join(here, 'write-structure-plan.mjs'), target, draft, tmp, '--overwrite'], { encoding: 'utf8' });
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status === 0) {
    // 本番では実行者がファイルを書くツールで書く中身を書くパスに書く(step 9-2)。見本では、このスクリプトが同じ中身を写す
    for (const { 書くパス: to, 一時フォルダの中のパス: from } of JSON.parse(r.stdout)['書く一覧']) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
    }
  } else if (r.status !== 3) code = r.status ?? 1;
} catch (e) {
  console.error(`見本 ${target} を書けない(${e.code ?? e.message})。見本のフォルダに書けるかを確かめてください。`);
  code = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(code);
