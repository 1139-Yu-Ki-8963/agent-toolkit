#!/usr/bin/env node
// 目的: 比べた結果のフォルダ(結果.json、報告の HTML、今の写真、差の画像)を、アプリのリポジトリの e2e/reports/見た目の差/ に書く。既にあって中身が同じなら書かず、中身が違うときは、上書きの許しがあるときだけ置き換える
// 引数: --tmp "<一時フォルダ>" [--overwrite]
// 読むもの: <一時フォルダ>/plan.json、<一時フォルダ>/result/ の下のすべてのファイル、<アプリのリポジトリ>/e2e/reports/見た目の差/ の下の既にあるファイル
// 書くもの: <アプリのリポジトリ>/e2e/reports/見た目の差/ の下(--overwrite のときは、既にあるフォルダを消して書き直す)
// 終了コード: 0 は書いた。3 は、既にあるフォルダの中身が同じで、書かなかった。4 は、既にあるフォルダの中身が違い、--overwrite がないので書かなかった(標準出力に違うパスの一覧)。2 は引数の誤りか、読むファイルがない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { die, readChecked, sha256 } from './vrt-lib.mjs';

// フォルダの下のすべてのファイルを、相対パスから SHA-256 への対応にする。フォルダがないときは空の対応にする。
export function treeHashes(dir) {
  const out = {};
  const walk = (d, rel) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r); else out[r] = sha256(fs.readFileSync(path.join(d, e.name)));
    }
  };
  walk(dir, '');
  return out;
}

// 2 つの対応の、違うか片方にしかない相対パスの一覧を返す。
export function differing(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
}

function main(argv) {
  const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const tmp = get('--tmp');
  if (!tmp) die(2, '引数 --tmp がない', 'node write-results.mjs --tmp "<一時フォルダ>" [--overwrite] の形で実行する');
  const src = path.join(tmp, 'result');
  const planFile = path.join(tmp, 'plan.json');
  if (!fs.existsSync(path.join(src, '見た目の差のレポート.html')) || !fs.existsSync(planFile)) die(2, `${src} に見た目の差のレポート.html か、${planFile} がない`, '報告の HTML を書く手順を先に行ってから、もう一度実行する');
  const dest = path.join(readChecked('撮影の計画', planFile).e2eDir, 'reports', '見た目の差');
  const want = treeHashes(src);
  const have = treeHashes(dest);
  const diff = differing(want, have);
  if (fs.existsSync(dest) && diff.length === 0) { console.log(`変更なし: ${dest}`); process.exit(3); }
  if (fs.existsSync(dest) && !argv.includes('--overwrite')) { console.log(diff.map((p) => `違う: ${p}`).join('\n')); process.exit(4); }
  fs.rmSync(dest, { recursive: true, force: true });
  for (const rel of Object.keys(want)) {
    fs.mkdirSync(path.dirname(path.join(dest, rel)), { recursive: true });
    fs.copyFileSync(path.join(src, rel), path.join(dest, rel));
  }
  const after = treeHashes(dest);
  const bad = differing(want, after);
  if (bad.length) die(2, `書いたあとのファイルが合わない(${bad[0]})`, '書く先に書けるかを確かめてから、もう一度実行する');
  console.log(`書いた: ${dest}(${Object.keys(want).length} ファイル)`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2));
