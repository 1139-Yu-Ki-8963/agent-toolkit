#!/usr/bin/env node
// 目的: テストの架空の入力(scripts/tests/report-sample/report-fixtures.mjs の見本「図書の貸し出し」)で render-results-html.mjs を流し、テスト結果のレポートの見本を書く。guide.html の章「skill出力の見本」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/report-sample/report-fixtures.mjs、scripts/render-results-html.mjs
// 書くもの: <見本のフォルダ>/結果-結合-2.html。途中で <見本のフォルダ>/.work/ に架空の e2e のフォルダを作り、終わる前に消す
// 終了コード: 0 は書けた、1 はレポートを書けなかった、2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SETS } from './tests/report-sample/report-fixtures.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
if (process.argv.length !== 3) {
  console.error('使い方: node scripts/make-sample.mjs "<見本のフォルダ>"。見本を書くフォルダを 1 つ渡してください。');
  process.exit(2);
}
const out = path.resolve(process.argv[2]);
// 架空の e2e のフォルダを見本のフォルダの中に作る。レポートに出る元の md のパスが見本のフォルダの下になり、guide.html を作るスクリプトがそのパスを山かっこの名前に戻すので、流すたびに同じ中身になる。
const work = path.join(out, '.work');
fs.rmSync(work, { recursive: true, force: true });
try {
  const e2e = path.join(work, '貸し出し', 'e2e');
  const set = SETS.貸し出し(e2e);
  // render-results-html.mjs は <e2e のフォルダ> をカレントのフォルダにして実行するので、cwd を架空の e2e のフォルダにする。
  const r = spawnSync(process.execPath, [path.join(here, 'render-results-html.mjs'), set.stage, set.md], { cwd: e2e, encoding: 'utf8' });
  if (r.status !== 0) {
    // 出力の 1 行目に理由の行があるので、1 行目だけを出す。
    console.error(`見本のレポートを書けない(${(r.stdout + r.stderr).split('\n')[0]})。node scripts/tests/render-results-html.test.mjs を流して直してください。`);
    process.exit(1);
  }
  // 見本のフォルダには、レポートのファイルの名前だけで写す。
  fs.copyFileSync(path.join(e2e, set.report), path.join(out, path.basename(set.report)));
} finally {
  // 書けたときも書けなかったときも、架空の e2e のフォルダを消す。
  fs.rmSync(work, { recursive: true, force: true });
}
