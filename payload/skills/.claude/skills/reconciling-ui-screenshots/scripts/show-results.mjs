#!/usr/bin/env node
// 目的: 比べた結果から、差のある画面と差の画像の一覧と、差のほかの状態の画面の一覧を、チャットに表示する文にする
// 引数: --tmp "<一時フォルダ>" [--report-dir "<報告のフォルダの、アプリのリポジトリからの相対パス>"。既定は e2e/reports/見た目の差]
// 読むもの: <一時フォルダ>/result/結果.json
// 書くもの: なし(標準出力に表示する文を出す)
// 終了コード: 0 は表示する文を出した。2 は引数の誤りか、結果を読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATUS, die, readChecked } from './vrt-lib.mjs';

const DEFAULT_DIR = 'e2e/reports/見た目の差';

// 表示する文の行の配列を作る。dir は、報告のフォルダの、アプリのリポジトリからの相対パス。
export function resultLines(result, dir = DEFAULT_DIR) {
  const out = [];
  const diffs = result.items.filter((i) => i.status === STATUS.diff || i.status === STATUS.size);
  const others = result.items.filter((i) => i.status !== STATUS.same && !diffs.includes(i));
  out.push('**差のある画面と差の画像の一覧**');
  out.push(`- 件数: 差あり ${diffs.length} 件、同じ ${result.summary.same} 件、そのほか ${others.length} 件(全 ${result.summary.total} 件)`);
  out.push(`- 報告: ${dir}/見た目の差のレポート.html`);
  for (const i of diffs) {
    out.push('');
    out.push(`**${i.number} ${i.url}(幅 ${i.width}px、${i.scheme})**`);
    out.push(`- 状態: ${i.status}`);
    out.push(`- 違う画素: ${i.diffPixels}(${(i.diffRatio * 100).toFixed(2)}%)`);
    out.push(`- 差の画像: ${i.diffFile ? `${dir}/${i.diffFile}` : 'なし(大きさが違うので、差の画像を作れない)'}`);
    out.push(`- 今の写真: ${dir}/${i.currentFile}`);
  }
  if (others.length) {
    out.push('');
    out.push('**比べられなかった画面の一覧**');
    for (const i of others) out.push(`- ${i.number} ${i.url}(幅 ${i.width}px、${i.scheme}): ${i.status}。${i.note}`);
  }
  return out;
}

function main(argv) {
  const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const tmp = get('--tmp');
  if (!tmp) die(2, '引数 --tmp がない', 'node show-results.mjs --tmp "<一時フォルダ>" の形で実行する');
  const file = path.join(tmp, 'result', '結果.json');
  if (!fs.existsSync(file)) die(2, `${file} がない`, '写真を撮って比べる手順を先に行ってから、もう一度実行する');
  console.log(resultLines(readChecked('比べた結果', file), get('--report-dir') || DEFAULT_DIR).join('\n'));
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2));
