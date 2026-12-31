#!/usr/bin/env node
// 目的: テストの架空の入力(scripts/tests/.fixtures/render-report-sample/ のレポートの中身と写真)で HTMLを作る.mjs と assets/崩れのレポート.json を使い、崩れのレポートの見本を書く。guide.html の章「skill出力の見本」の元にする。
// 引数: "<見本のフォルダ>"
// 読むもの: 同じフォルダの findings-list.js、scripts/tests/.fixtures/render-report-sample/ の report.json、photos.json と画面写真、assets/ の雛形
// 書くもの: <見本のフォルダ>/会員の一覧.崩れのレポート.html と、選んだあとの状態を見せる 2 本の HTML(日時と乱数を持たず、同じ入力からいつも同じ中身)
// 終了コード: 0 は書けた。2 は引数の誤りか、入力を読めないか、書けない
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from '../../共通/scripts/shared/HTMLを作る.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.join(here, 'tests', '.fixtures', 'render-report-sample');
// 開いた直後に画面を操作して、選んだあとの状態を見せる見本。名前の後ろの言葉と、画面で行う操作の組
const STATES = [
  ['2件を選んだ状態', "Array.from(document.querySelectorAll('[data-fs-check]')).slice(0, 2).forEach(function (c) { c.click(); });"],
  ['今後も直さないの状態', "document.querySelector('[data-fs-skip]').click();"],
];

// 見本の選ぶ画面に出す崩れの指摘の一覧を、見本のレポートの中身から作る
function sampleList(report, F) {
  const all = [...report.fixes.map((x) => [x, 'fixes']), ...report.decisions.map((x) => [x, 'decisions'])];
  const prints = F.fingerprints(all.map(([x]) => x));
  const results = all.map(([x, part], i) => F.resultOf(x, prints[i], part, report.fixes.length, part === 'fixes' ? x.where.map(() => '') : []));
  return F.sarif(results, { 部品の名前: report.name });
}

export function main(argv) {
  if (argv.length !== 1) { process.stderr.write('使い方: node make-sample.mjs "<見本のフォルダ>"\n'); return 2; }
  try {
    // findings-list.js は CommonJS なので、require で読む。
    const require = createRequire(import.meta.url);
    const F = require('./findings-list.js');
    const report = JSON.parse(fs.readFileSync(path.join(SAMPLE, 'report.json'), 'utf8'));
    // 写真の一覧のパスは見本のフォルダからの相対なので、見本のフォルダで読む。
    fs.mkdirSync(argv[0], { recursive: true });
    const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
    let html;
    try {
      const listFile = path.join(tmp, '崩れの指摘の一覧.json');
      fs.writeFileSync(listFile, JSON.stringify(sampleList(report, F), null, 2) + '\n');
      const given = (名, 本文, パス = null) => ({ 名, パス, 本文 });
      html = build(path.join(here, '..', 'assets', '崩れのレポート.json'), report, { 追加: [given('photos', fs.readFileSync(path.join(SAMPLE, 'photos.json'), 'utf8')), given('base', SAMPLE), given('list', null, listFile), given('place', `e2e/reports/${report.name}.崩れの指摘の一覧.json`), given('project', tmp)] });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    fs.writeFileSync(path.join(argv[0], `${report.name}.崩れのレポート.html`), html);
    const end = html.lastIndexOf('</body>');
    for (const [state, action] of STATES) fs.writeFileSync(path.join(argv[0], `${report.name}.崩れのレポート-${state}.html`), `${html.slice(0, end)}<script>${action}</script>${html.slice(end)}`);
    return 0;
  } catch (e) {
    process.stderr.write(`失敗: 見本を作れない(${e.message})。\n`);
    return 2;
  }
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) process.exit(main(process.argv.slice(2)));
