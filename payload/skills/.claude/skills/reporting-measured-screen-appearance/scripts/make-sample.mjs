#!/usr/bin/env node
// 目的: 架空の調べるスキルの結果と、架空の画面で測った要素から、補った版の結果を一時フォルダに作り、報告の HTML を見本のフォルダに書く(同じ入力から、いつも同じ中身になる)。テストが使う架空の結果と測った要素の部品(関数 sampleInventory、sampleMeasured)も持つ
// 引数: "<見本のフォルダ>"
// 読むもの: 部品の usage-table.mjs と group-parts.mjs が読む assets/値の使いみちの表.json と assets/部品の使いみちの表.json、references/ の同じ名前の形のファイル(値の使いみちの表.schema.json、部品の使いみちの表.schema.json)、build-augmented.mjs と build-report.mjs が頭の「読むもの」に書いたもの
// 書くもの: <見本のフォルダ>/画面の見た目の現状調査結果.html。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。2 は呼び出しの誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { augment } from './build-augmented.mjs';
import { buildHtml } from './build-report.mjs';
import { addContentIds, valueId } from './content-id.mjs';
import { buildFindings } from './usage-table.mjs';

// 1 画素の PNG(写真の見本)
export const TINY_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CATEGORIES = ['色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '字間', '余白', '角の丸み', '影', '動き'];

// 架空の調べるスキルの結果。ファイルの色 #333333 と、文字の大きさ 14px だけを持つ
export function sampleInventory() {
  const values = Object.fromEntries(CATEGORIES.map((c) => [c, []]));
  const add = (kind, n, value, prop, selector, line) => values[kind].push({ id: `V${String(n).padStart(3, '0')}`, 内容の番号: valueId(kind, value), 値: value, 書き方: value, 回数: 1, 出現: [{ ファイル: 'app/css/main.css', 行: line, 引用: `${prop}: ${value};`, プロパティ: prop, セレクタ: selector }] });
  add('色', 1, '#333333', 'color', 'body', 3);
  add('文字の大きさ', 2, '14px', 'font-size', 'body', 4);
  const inv = {
    調べた範囲: { プロジェクトのフォルダ: '/sample/project', 開始日時: '2026-01-01T00:00', 内容の番号の作り方: 'inventoryContent/v1', 外したフォルダ: [], 画面のファイルだけ外したフォルダ: [], 画面のファイルの数: 1, 部品の総数: 0, 文書の候補の総数: 0, ファイル: [] },
    値: values, CSS変数: [], 部品: [], クラス: {}, 組: [], 外部: { 読み込み: [], 定義のないクラス: [] }, 文書の候補: [], 保留: [], 部品のまとまり: [],
  };
  inv['値の使いみちごとの見つかり方'] = buildFindings(inv);
  return addContentIds(inv);
}

const css = (file, kind, selector) => ({ ファイル: file, 種類: kind, セレクタ: selector });
const LOOK = { 背景の色: { 値: 'rgba(0, 0, 0, 0)', css: null }, 文字の色: { 値: '#333333', css: css('app/css/main.css', '案件の css', 'body') }, 書体: { 値: 'sans-serif', css: null }, 文字の大きさ: { 値: '14px', css: css('app/css/main.css', '案件の css', 'body') }, 文字の太さ: { 値: '400', css: null }, 行の高さ: { 値: 'normal', css: null }, 内側の余白: { 値: '0px 0px 0px 0px', css: null }, 外側の余白: { 値: '0px 0px 0px 0px', css: null }, 枠線: { 値: '0px none #333333', css: null }, 角の丸み: { 値: '0px', css: null } };
const el = (タグ, クラス, over, 種類の属性 = null, 独自のタグ = false) => ({ タグ, クラス, 種類の属性, 文字: '', 独自のタグ, 祖先のタグ: ['body'], 見た目: { ...LOOK, ...over } });
const KIT = '/_lib/ui-kit.css';

// 架空の画面で測った要素。ボタンの背景は外の css、表の見出しの背景は案件の css で決まる
export function sampleMeasured() {
  const button = (n) => el('button', ['btn', 'btn-primary'], { 背景の色: { 値: '#1a5fb4', css: css(KIT, '外の css', '.btn-primary') }, 文字の色: { 値: '#ffffff', css: css(KIT, '外の css', '.btn-primary') }, 角の丸み: { 値: '4px', css: css(KIT, '外の css', '.btn') }, 内側の余白: { 値: '8px 16px 8px 16px', css: css(KIT, '外の css', '.btn') } }, 'button');
  const th = () => el('th', [], { 背景の色: { 値: '#f3f4f6', css: css('app/css/main.css', '案件の css', 'table.list th') }, 内側の余白: { 値: '8px 8px 8px 8px', css: css('app/css/main.css', '案件の css', 'table.list th') } });
  return {
    測った画面: [
      { 画面のパス: '/orders/search', 利用者: { 名前: 'staff', 権限のグループ: '店員', 根拠: { ファイル: 'docs/auth.md', 行: 5, 引用: '- 店員は、注文の検索(/orders/search)を開ける。' } }, 最終のパス: '/orders/search', 幅: 1280, 高さ: 800, 要素: [el('h1', [], {}), button(), button(), th(), el('x-button', ['primary'], { 背景の色: { 値: '#26a269', css: css(KIT, '外の css', 'x-button') }, 角の丸み: { 値: '8px', css: css(KIT, '外の css', 'x-button') } }, null, true)], 写真ファイル: null },
    ],
    測れなかった画面: [{ 画面のパス: '/nobody/zone', 理由: 'どの利用者でも開けなかった(staff: 権限の誤りの画面が出た。manager: 権限の誤りの画面が出た)', 試した利用者: ['staff', 'manager'] }],
  };
}

function main(argv) {
  if (argv.length !== 1) { process.stderr.write('理由: make-sample.mjs の引数が 1 つでない。\nユーザーが次にすること: node "scripts/make-sample.mjs" "<見本のフォルダ>" の形で、もう一度実行する。\n'); return 2; }
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'measured-sample-'));
  try {
    const photo = path.join(tmp, 'shot.png');
    fs.writeFileSync(photo, TINY_PNG);
    const measured = sampleMeasured();
    measured.測った画面[0].写真ファイル = photo;
    const { next, photos } = augment(sampleInventory(), measured, { originalName: 'design-inventory-results/2026-01-01-0000', nowText: '2026-01-01T00:00:00' });
    const out = path.join(tmp, 'result');
    fs.mkdirSync(path.join(out, '画面の写真'), { recursive: true });
    for (const p of photos) fs.copyFileSync(p.元, path.join(out, p.先));
    fs.mkdirSync(argv[0], { recursive: true });
    fs.writeFileSync(path.join(argv[0], '画面の見た目の現状調査結果.html'), buildHtml(next, out));
    return 0;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
