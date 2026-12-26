#!/usr/bin/env node
// 目的: 架空の結果と写真から、レポートの見本を書く。
// 引数: "<見本のフォルダ>"
// 読むもの: assets/skill-output.css、assets/skill-output-theme.js、assets/report.css、assets/report.js、.tools の pngjs
// 書くもの: <見本のフォルダ>/作業の前後のレポート.html、環境変数 TMPDIR の下の一時フォルダ rsc-sample-(終わる前に消す)
// 終了コード: 0 は書いた。2 は引数の誤りか、道具がない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadTools } from './screen-lib.mjs';
import { renderReport } from './render-report.mjs';

const out = process.argv[2];
if (!out) { console.error('理由: 引数の見本のフォルダがない\nユーザーが次にすること: node make-sample.mjs "<見本のフォルダ>" の形で実行する'); process.exit(2); }
const { PNG } = await loadTools().catch((e) => { console.error(`理由: ${e.message}\nユーザーが次にすること: ${e.next}`); process.exit(2); });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rsc-sample-'));
const draw = (name, width, bar, long) => {
  const png = new PNG({ width, height: 420 });
  for (let y = 0; y < 420; y++) for (let x = 0; x < width; x++) {
    const head = y < 48;
    const button = y >= 80 && y < 120 && x >= width - 24 - long && x < width - 24;
    const row = y > 150 && y % 40 < 2;
    png.data.set([...(head ? [31, 35, 40] : button ? bar : row ? [227, 230, 234] : [255, 255, 255]), 255], (y * width + x) * 4);
  }
  fs.writeFileSync(path.join(tmp, name), PNG.sync.write(png));
  return name;
};
const widths = [1280, 375].map((width) => ({ 幅: width, 結果: '変わった', 理由: null, 前の写真: draw(`a${width}.png`, width, [91, 100, 112], 96), 後の写真: draw(`b${width}.png`, width, [31, 78, 140], 160), 違う所: null,
  変更点: { 一覧: [{ 番号: 1, 種類: '変わった', 部品: 'ボタン「検索」', 変更: [{ 項目: '幅', 前: '96', 後: '160' }, { 項目: '背景の色', 前: '#5b6470', 後: '#1f4e8c' }], 場所: [{ 前: [width - 120, 80, 96, 40], 後: [width - 184, 80, 160, 40] }] }], つられて変わった部品: [] } }));
// 変わった画面のほかに、変わらない画面と比べられない画面を持たせ、レポートの 3 つの区分を見本だけで見分けられるようにする
const same = [1280, 375].map((width) => ({ 幅: width, 結果: '変わらない', 理由: null, 前の写真: draw(`c${width}.png`, width, [31, 78, 140], 160), 後の写真: draw(`d${width}.png`, width, [31, 78, 140], 160), 違う所: null, 変更点: null }));
const failed = [1280, 375].map((width) => ({ 幅: width, 結果: '比べられない', 理由: '作業の前は開けなかった(HTTP 403)', 前の写真: null, 後の写真: draw(`e${width}.png`, width, [31, 78, 140], 160), 違う所: null, 変更点: null }));
const result = {
  前の日時: '2026/01/15 10:01', 後の日時: '2026/01/15 11:20', 反映されていない疑い: false,
  画面: [{ 識別: 'screen-000000000001', 番号: '画面01', パス: '/orders', 名前: '注文の一覧', 利用者: 'staff', 結果: '変わった', 後の状態: '撮れた', 修正: [{ 番号: 1, 文: '検索ボタンを、決まりの青と幅にそろえた', ファイル: ['src/orders/search.css'] }], 幅ごと: widths },
    { 識別: 'screen-000000000002', 番号: '画面02', パス: '/sales', 名前: '売上の集計', 利用者: 'staff', 結果: '比べられない', 後の状態: '撮れた', 修正: [], 幅ごと: failed },
    { 識別: 'screen-000000000003', 番号: '画面03', パス: '/members', 名前: '会員の一覧', 利用者: 'staff', 結果: '変わらない', 後の状態: '撮れた', 修正: [], 幅ごと: same }],
  撮った画面にない修正: [{ パス: null, 修正: [{ 番号: 2, 文: '共通の見出しの色を直した', ファイル: ['src/components/heading.css'] }] }],
};
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, '作業の前後のレポート.html'), renderReport(result, tmp));
fs.rmSync(tmp, { recursive: true, force: true });
