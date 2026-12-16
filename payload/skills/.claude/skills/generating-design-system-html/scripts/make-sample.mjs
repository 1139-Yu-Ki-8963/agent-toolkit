#!/usr/bin/env node
// 目的: 架空の小さなプロジェクト(DESIGN.md、決定の記録、画面の見た目の現状調査結果.json、css 1 本、画面のファイル 1 本)を書き、デザインシステムの HTML を作って、見本を書く(見本を作るコマンド)。テストも、writeFixture が書く同じ架空のプロジェクトを使う
// 引数: "<見本のフォルダ>"
// 読むもの: なし(build-html.mjs を子のプロセスで実行する)
// 書くもの: <見本のフォルダ>/project の下の架空のプロジェクトと、<見本のフォルダ>/project/design-system-results/2026-01-15-0900/ の デザインシステム.html と .gitignore、<見本のフォルダ>/完了の報告.txt(チャットに出す完了の報告の見本)
// 終了コード: 0 は書いた。1 は HTML を作れなかった。2 は引数の誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const DESIGN_MD = `---
version: alpha
name: sample-shop
description: 見本のお店の画面
colors:
  primary: "#1A5FB4"
  surface: "#FFFFFF"
typography:
  body-md:
    fontFamily: Noto Sans JP
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
rounded:
  sm: 4px
spacing:
  sm: 8px
  md: 16px
elevation:
  card: 0 1px 3px rgba(0,0,0,0.2)
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
motion:
  fast: 150ms ease-out
omitted:
  - section: breakpoints
    reason: 画面の幅の値を決めていない
---

# sample-shop

## Overview

見本のお店。

## Colors

## Typography

## Layout

## Elevation & Depth

## Shapes

## Motion

## Components

### Components-01: 部品 G001 のボタンは、決めた作りのどれかで書く
- 出典: S1
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: \`<button class="btn">送信</button>\`
- 違反の例: \`<button style="color:red">送信</button>\`

### Components-02: 小さいボタンは btn-small を付ける
- 出典: S1
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: \`<button class="btn btn-small">送信</button>\`
- 違反の例: \`<button class="small">送信</button>\`

### Components-03: 見出しの下に線を引かない
- 出典: S1
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: \`<h2 class="title">見出し</h2>\`
- 違反の例: \`<h2 class="title-line">見出し</h2>\`

## Accessibility

## Sources

- S1: 見本の規約, docs/rule.md
`;

export const DECISIONS_MD = `# DESIGN.mdの決定の記録

## 値

## 部品

- D1: button の部品 G001は、\`button.btn\`(基本)、\`button.btn.btn-small\`(変種)、\`button.ext-only\`(変種) のどれかの作りにしなければならない(画面専用: \`button.btn.order-only\`)。根拠: src/order.html:3 \`<button class="btn">\`。決めた日: 2026-01-10。
`;

export const CSS = `.btn{display:inline-block;padding:8px 16px;background:#1A5FB4;color:#fff;border:0;border-radius:4px;background-image:url(img/bg.png)}
.btn-small{padding:4px 8px;font-size:12px}
.order-only{border:2px solid #000}
`;

export const ORDER_HTML = `<html>
<body>
  <button class="btn"><%= label %></button>
  <button class="btn btn-small">{{ small }}</button>
  <button class="btn order-only"><imart:label key="a"/></button>
  <button class="ext-only">外</button>
</body>
</html>
`;

// 架空のプロジェクトを <dir> に書く。画面の見た目の現状調査結果.json の sha256 は、書いたファイルから計算する。
export function writeFixture(dir) {
  const w = (rel, text) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  w('DESIGN.md', DESIGN_MD);
  w('DESIGN.mdの決定の記録.md', DECISIONS_MD);
  w('app/css/main.css', CSS);
  w('src/order.html', ORDER_HTML);
  const sha = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, rel))).digest('hex');
  const occ = (line, quote) => [{ ファイル: 'src/order.html', 行: line, 引用: quote }];
  const inventory = {
    調べた範囲: { プロジェクトのフォルダ: '.', 開始日時: '2026-01-10T09:00', 外したフォルダ: ['node_modules'], 画面のファイルだけ外したフォルダ: [], 画面のファイルの数: 1, 部品の総数: 4, 文書の候補の総数: 0, ファイル: [{ パス: 'app/css/main.css', sha256: sha('app/css/main.css') }, { パス: 'src/order.html', sha256: sha('src/order.html') }] },
    値: { 色: [{ 値: '#1A5FB4', 書き方: 'hex', 回数: 5, 出現: [] }], 書体: [], 文字の大きさ: [], 文字の太さ: [], 行の高さ: [], 字間: [], 余白: [], 角の丸み: [], 影: [], 動き: [] },
    クラス: Object.fromEntries([['btn', 4, true], ['btn-small', 1, true], ['order-only', 1, true], ['ext-only', 1, false]].map(([name, count, defined]) => [name, { 回数: count, ファイルの数: 1, 定義がある: defined }])),
    CSS変数: [],
    部品: [
      { id: 'C001', タグ: 'button', クラス: ['btn'], 回数: 3, 出現: occ(3, '<button class="btn"><%= label %></button>') },
      { id: 'C002', タグ: 'button', クラス: ['btn', 'btn-small'], 回数: 1, 出現: occ(4, '<button class="btn btn-small">{{ small }}</button>') },
      { id: 'C003', タグ: 'button', クラス: ['btn', 'order-only'], 回数: 1, 出現: occ(5, '<button class="btn order-only"><imart:label key="a"/></button>') },
      { id: 'C004', タグ: 'button', クラス: ['ext-only'], 回数: 1, 出現: occ(6, '<button class="ext-only">外</button>') },
    ],
    部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 6, 変種: ['C001', 'C002', 'C003', 'C004'] }],
    組: [],
    外部: { 読み込み: [
      { 種類: 'stylesheet', 先: '/css/main.css?v=1', ファイル: 'src/order.html', 行: 1, 引用: '<link rel="stylesheet" href="/css/main.css?v=1">', リポジトリの中: true },
      { 種類: 'stylesheet', 先: 'https://cdn.example.com/ext.css', ファイル: 'src/order.html', 行: 1, 引用: '<link rel="stylesheet" href="https://cdn.example.com/ext.css">', リポジトリの中: false },
    ], 定義のないクラス: ['ext-only'] },
    文書の候補: [],
    保留: [{ 種類: '定義がリポジトリにないクラス', 何が: 'ext-only', ファイル: 'src/order.html', 行: 6, 引用: '<button class="ext-only">外</button>', なぜ: '外の css にしか定義がない', 人が渡すもの: 'クラスの定義', 回数: 1 }],
  };
  w('design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json', JSON.stringify(inventory, null, 2));
  w('design-inventory-results/2025-12-01-0900/画面の見た目の現状調査結果.json', '{ 古い画面の見た目の現状調査結果');
  return dir;
}

// SKILL.md の題名と、references/全スキル共通の決まり.md の章 2 の書式で、完了の報告の見本を作る。
export function reportSample() {
  const title = fs.readFileSync(path.join(HERE, '..', 'SKILL.md'), 'utf8').match(/^# (.+)$/m)[1];
  const dir = 'design-system-results/2026-01-15-0900/';
  return `**${title} が完了しました**\n- 結果のフォルダ: ${dir}\n- デザインシステムの HTML: ${dir}デザインシステム.html\n`;
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) { console.error('引数が足りない。node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。'); return 2; }
  const project = writeFixture(path.join(path.resolve(argv[0]), 'project'));
  const out = path.join(project, 'design-system-results', '2026-01-15-0900');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, '.gitignore'), '*\n');
  const r = spawnSync(process.execPath, [path.join(HERE, 'build-html.mjs'), project, out, '2026-01-15 09:00'], { encoding: 'utf8' });
  if (r.status !== 0) { console.error(r.stderr); return 1; }
  fs.writeFileSync(path.join(path.resolve(argv[0]), '完了の報告.txt'), reportSample());
  console.log(r.stdout.trim());
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
