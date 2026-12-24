#!/usr/bin/env node
// 目的: テストの架空の入力(scripts/tests/.fixtures/render-report-sample/ のレポートの中身と写真)で render-report.js を流し、崩れのレポートの見本を書く。guide.html の章「skill出力の見本」の元にする。
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/.fixtures/render-report-sample/ の report.json、photos.json と画面写真、assets/ の雛形、ツールのフォルダの mustache
// 書くもの: <見本のフォルダ>/会員の一覧.崩れのレポート.html(日時と乱数を持たず、同じ入力からいつも同じ中身)
// 終了コード: 0 は書けた。2 は引数の誤りか、入力を読めないか、書けない
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.join(here, 'tests', '.fixtures', 'render-report-sample');

export function main(argv) {
  if (argv.length !== 1) { process.stderr.write('使い方: node make-sample.mjs "<見本のフォルダ>"\n'); return 2; }
  try {
    // render-report.js は CommonJS なので、require で読む。
    const { render } = createRequire(import.meta.url)('./render-report.js');
    const report = JSON.parse(fs.readFileSync(path.join(SAMPLE, 'report.json'), 'utf8'));
    const photos = JSON.parse(fs.readFileSync(path.join(SAMPLE, 'photos.json'), 'utf8'));
    // 写真の一覧のパスは見本のフォルダからの相対なので、見本のフォルダで読む。
    const html = render(report, photos, (f) => fs.readFileSync(path.join(SAMPLE, f)));
    fs.mkdirSync(argv[0], { recursive: true });
    fs.writeFileSync(path.join(argv[0], `${report.name}.崩れのレポート.html`), html);
    return 0;
  } catch (e) {
    process.stderr.write(`失敗: 見本を作れない(${e.message})。ツールのフォルダに mustache があるかを確かめてください。\n`);
    return 2;
  }
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
