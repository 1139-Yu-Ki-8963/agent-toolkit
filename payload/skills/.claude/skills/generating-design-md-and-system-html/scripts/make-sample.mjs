#!/usr/bin/env node
// 目的: 架空の画面の見た目の現状調査結果.json と画面のファイルと決定の記録を持つプロジェクトを書き、このスキルのスクリプトを順に流して(DESIGN.md の下書きの組み立て、検査、DESIGN.md の書き出し、デザインシステムの HTML の組み立てと確かめ)、DESIGN.md とデザインシステムの HTML の見本を書く(見本を作るコマンド)。日時と乱数を持たない。テストも writeFixture を使う
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/sample/決定の記録.json。呼び出す build-design-md.mjs、build-html.mjs、find-inputs.mjs が頭の「読むもの」に書いたもの(../共通/assets/標準のタグの名前.json と ../共通/assets/画面のファイルの書き方.json と、references/ の同じ名前の形のファイルを含む)
// 書くもの: <見本のフォルダ>/sample-project/ の下の src/、css/、design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json、DESIGN.mdの決定の記録.json、DESIGN.md、design-system-results/2026-12-04-1030/(.gitignore、デザインシステム.html)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は見本を書いた。1 は見本の途中のスクリプトが失敗した。2 は呼び出しの誤り
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build-design-md.mjs';
import { documentOf } from './build-html.mjs';
import { groupId, partId, valueId } from '../../共通/scripts/content-id.mjs';
import { addContentIds, LOOK_FIELDS, lookId } from '../../共通/scripts/content-id.mjs';
import { packInventory } from '../../共通/scripts/inventory-file.mjs';
import { addRecordIds } from '../../共通/scripts/record-ids.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RESULT_REL = 'design-system-results/2026-12-04-1030';

const SCREEN = `<button class="btn">送信</button>
<button class="btn btn-small">戻る</button>
<button class="btn order-only">注文する</button>
<button class="ext-only">外</button>
<input type="text" class="x-field">
<x-widget type="text" class="wide">注文</x-widget>
<link rel="stylesheet" href="/css/main.css">
`;
const CSS = `:root{--primary:#1A5FB4}
.btn{background:#1A5FB4;color:#FFFFFF;padding:8px}
.btn-small{padding:4px}
.order-only{border:2px solid #000000}
`;

// 画面で測った見た目の見本(架空の値)。補った版の画面の測定の、画面に出た部品。ボタンは、独自のタグ x-widget の見た目 1 種類、画面の題名は 1 種類を持つ。
const LOOK = (background, color, size, weight, line, padding, border, radius) => ({ 背景の色: background, 文字の色: color, 書体: 'Noto Sans JP', 文字の大きさ: size, 文字の太さ: weight, 行の高さ: line, 内側の余白: padding, 外側の余白: '0px 0px 0px 0px', 枠線: border, 角の丸み: radius });
const EXTERNAL_CSS = 'http://127.0.0.1:41234/_lib/ui-kit.css';
const MEASURED_COMPONENTS = [
  { 使いみち: 'ボタン', 標準のタグ: 'button', 見た目の種類: [{ タグ: 'x-widget', クラス: ['wide'], 種類の属性: 'text', 見た目: LOOK('#0b6e4f', '#ffffff', '16px', '700', '24px', '12px 24px 12px 24px', '0px none #0b6e4f', '8px'), 回数: 3, 画面のパス: ['/app/orders'], 決めているcss: [{ ファイル: EXTERNAL_CSS, 種類: '外の css' }] }] },
  { 使いみち: '画面の題名', 標準のタグ: 'h1', 見た目の種類: [{ タグ: 'h1', クラス: [], 種類の属性: null, 見た目: LOOK('#ffffff', '#1a1a1c', '24px', '700', '32px', '0px 0px 0px 0px', '0px none #1a1a1c', '0px'), 回数: 2, 画面のパス: ['/app/orders', '/app/orders/edit'], 決めているcss: [{ ファイル: EXTERNAL_CSS, 種類: '外の css' }] }] },
];

// 見本の決定の記録に、画面で測った見た目の決定 2 件(ボタンは独自のタグ x-widget の部品に当てはめる)と、その規則 2 件を足した全文。足した決定は、D6、D7 とし、規則は Components-05、06 とする。
export function withLooks(recordText) {
  const r = JSON.parse(recordText);
  const looks = MEASURED_COMPONENTS.map((u, i) => {
    const k = u.見た目の種類[0];
    const build = `${k.タグ}${k.種類の属性 ? `[type=${k.種類の属性}]` : ''}${k.クラス.map((c) => `.${c}`).join('')}`;
    return { 決定の番号: `D${6 + i}`, 使いみち: u.使いみち, 標準のタグ: u.標準のタグ, タグ: k.タグ, クラス: k.クラス, 種類の属性: k.種類の属性, 作りの名前: build, 見た目の番号: lookId(u.使いみち, k), 見た目: k.見た目, 回数: k.回数, 画面のパス: k.画面のパス, 決めているcss: k.決めているcss, 決めた日: '2026-12-04' };
  });
  looks.forEach((d, i) => {
    const values = LOOK_FIELDS.map((f) => `${f} \`${d.見た目[f]}\``).join('、');
    const open = (extra) => `<${d.タグ}${d.種類の属性 ? ` type="${d.種類の属性}"` : ''}${d.クラス.length ? ` class="${d.クラス.join(' ')}"` : ''}${extra}>`;
    r.規則.push({ 頭の語: 'Components', 番号: 5 + i, 見出し: `Components-0${5 + i}`, 規則の文: `${d.使いみち}の部品 \`${d.作りの名前}\` は、画面で測った見た目(${values})にする`, 出典: { '文書の id': 'S3', ファイル: null, 行: null, 文: `${d.決定の番号}: ${d.使いみち}の画面に出た見た目` }, 重さ: '直す', 確かめる場所: 'コードと画面', 決まりの対象: `${d.使いみち}(${d.標準のタグ})の画面に出た見た目`, 合格の例: `\`${open('')}\``, 違反の例: `\`${open(' style="background-color:red"')}\``, 例文の出どころ: '元の文から作った', トークン: [], 番号の由来: `画面の見た目の決定 ${d.決定の番号}`, 採らなかった決まり: [] });
  });
  r.規則の番号の最大.Components = 6;
  r['画面に出た部品の見た目'] = looks;
  return `${JSON.stringify(addRecordIds(r), null, 2)}\n`;
}

// 架空のプロジェクトを <dir> に書く。画面の見た目の現状調査結果.json の sha256 は、書いたファイルから計算する。measured が true のときは、画面の測定(画面を開いて測った値。補った版)を足す。
export function writeFixture(dir, { measured = false } = {}) {
  const w = (rel, text) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  w('src/order.html', SCREEN);
  w('css/main.css', CSS);
  const sha = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, rel))).digest('hex');
  const occ = (line, quote) => [{ ファイル: 'src/order.html', 行: line, 引用: quote }];
  const value = (id, category, v, style, line, property, selector, count) => ({ id, 内容の番号: valueId(category, v), 値: v, 書き方: style, 回数: count, 出現: Array.from({ length: count }, () => ({ ファイル: 'css/main.css', 行: line, 引用: CSS.split('\n')[line - 1], プロパティ: property, セレクタ: selector })) });
  const part = (id, tag, kind, classes, line, count) => ({ id, 内容の番号: partId({ タグ: tag, 種類の属性: kind, クラス: classes }), タグ: tag, 種類の属性: kind, クラス: classes, 回数: count, 出現: occ(line, SCREEN.split('\n')[line - 1]), 出どころ: 'スクリプトが集めた' });
  const inventory = {
    調べた範囲: { プロジェクトのフォルダ: '.', 開始日時: '2026-01-10T09:00', 内容の番号の作り方: 'inventoryContent/v1', 外したフォルダ: ['node_modules'], 画面のファイルだけ外したフォルダ: [], 画面のファイルの数: 1, 部品の総数: 6, 文書の候補の総数: 0, ファイル: ['src/order.html', 'css/main.css'].map((p) => ({ パス: p, sha256: sha(p) })) },
    値: { 色: [value('V001', '色', '#1A5FB4', 'hex', 2, 'background', '.btn', 3), value('V002', '色', '#FFFFFF', 'hex', 2, 'color', '.btn', 2)], 書体: [], 文字の大きさ: [], 文字の太さ: [], 行の高さ: [], 字間: [], 余白: [value('V003', '余白', '8px', 'px', 2, 'padding', '.btn', 2)], 角の丸み: [], 影: [], 動き: [] },
    CSS変数: [{ 名前: '--primary', 値: '#1A5FB4', ファイル: 'css/main.css', 行: 1, 引用: CSS.split('\n')[0], セレクタ: ':root', 使った回数: 0 }],
    部品: [part('C001', 'button', null, ['btn'], 1, 3), part('C002', 'button', null, ['btn', 'btn-small'], 2, 2), part('C003', 'button', null, ['btn', 'order-only'], 3, 1), part('C004', 'button', null, ['ext-only'], 4, 1), part('C005', 'input', 'text', ['x-field'], 5, 1), { ...part('C006', 'x-widget', 'text', ['wide'], 6, 1), 仕組みのタグ: true }],
    クラス: Object.fromEntries([['btn', 6, true], ['btn-small', 2, true], ['order-only', 1, true], ['ext-only', 1, false], ['x-field', 1, false], ['wide', 1, false]].map(([n, c, d]) => [n, { 回数: c, ファイルの数: 1, 定義がある: d }])),
    組: [],
    外部: { 読み込み: [{ 種類: 'stylesheet', 先: '/css/main.css', ファイル: 'src/order.html', 行: 7, 引用: '<link rel="stylesheet" href="/css/main.css">', リポジトリの中: true }], 定義のないクラス: ['ext-only', 'x-field', 'wide'] },
    文書の候補: [],
    保留: [],
    部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 7, 変種: ['C001', 'C002', 'C003', 'C004'] }, { id: 'G002', タグ: 'input', 回数: 1, 変種: ['C005'] }, { id: 'G003', タグ: 'x-widget', 回数: 1, 変種: ['C006'] }],
    // 値の使いみちごとの見つかり方は、このスキルが読まない項目なので、形のファイルが認める空の配列を持たせる。
    値の使いみちごとの見つかり方: [],
  };
  // 部品のまとまりの内容の番号は、変種の部品の内容の番号から作る。
  const numberOfPart = (id) => inventory.部品.find((c) => c.id === id).内容の番号;
  inventory.部品のまとまり = inventory.部品のまとまり.map((g) => ({ id: g.id, 内容の番号: groupId(g.変種.map(numberOfPart)), ...Object.fromEntries(Object.entries(g).filter(([k]) => k !== 'id')) }));
  if (measured) {
    inventory.画面の測定 = {
      版: 'screenMeasure/v1', 元の結果のフォルダ: 'design-inventory-results/2026-01-10-0900', 日時: '2026-01-11T09:30:00',
      測った画面: [{ 画面のパス: '/app/orders', 利用者: { 名前: 'staff', 権限のグループ: '店員', 根拠: null }, 最終のパス: '/app/orders', 幅: 1280, 高さ: 800, 測った要素の数: 214, 写真: '画面の写真/001-app-orders.png' }],
      測れなかった画面: [],
      画面に出た部品: MEASURED_COMPONENTS,
    };
  }
  w('design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json', JSON.stringify(packInventory(addContentIds(inventory)), null, 2));
  return dir;
}

// 架空のプロジェクトに書いた画面の見た目の現状調査結果.json から、値と部品とまとまりの通し番号(V001、C001、G001)ごとの内容の番号を読む(テストが決定の記録の番号を作るときに使う)。
export function fixtureNumbers(dir) {
  const inv = JSON.parse(fs.readFileSync(path.join(dir, 'design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json'), 'utf8'));
  const pick = (list) => Object.fromEntries(list.map((x) => [x.id, x.内容の番号]));
  return { value: pick(Object.values(inv.値).flat()), part: pick(inv.部品), group: pick(inv.部品のまとまり) };
}

// 見本の決定の記録を、架空のプロジェクトに書き、DESIGN.md を組み立てて書く。looks が true のときは、見本の決定の記録に、画面で測った見た目の決定を足す(見本を作るコマンドが使う)。
export function writeProject(dir, { looks = false } = {}) {
  writeFixture(dir, { measured: looks });
  const base = fs.readFileSync(path.join(HERE, 'tests', 'sample', '決定の記録.json'), 'utf8');
  const record = looks ? withLooks(base) : base;
  fs.writeFileSync(path.join(dir, 'DESIGN.mdの決定の記録.json'), record);
  const r = build({ recordText: record, existingText: null, templateText: null });
  fs.writeFileSync(path.join(dir, 'DESIGN.md'), r.text);
  return r;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); return code; };
  if (argv.length !== 1 || !argv[0]) return stop(2, '見本のフォルダが 1 つ渡されていない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。');
  const dir = path.resolve(argv[0]);
  try {
    const project = path.join(dir, 'sample-project');
    fs.mkdirSync(project, { recursive: true });
    writeProject(project, { looks: true });
    const out = path.join(project, RESULT_REL);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, '.gitignore'), '*\n');
    fs.writeFileSync(path.join(out, 'デザインシステム.html'), documentOf(project, '2026-12-04 10:30').html);
    return 0;
  } catch (e) {
    return stop(1, `見本の途中のスクリプトが止まった(${String(e?.message ?? e).trim()})。`, 'スクリプトとテストの入力を確かめてから、もう一度実行する。');
  }
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
