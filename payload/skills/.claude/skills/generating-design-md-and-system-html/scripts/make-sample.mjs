#!/usr/bin/env node
// 目的: 架空の画面の見た目の現状調査結果.json と画面のファイルと決定の記録を持つプロジェクトを書き、このスキルのスクリプトを順に流して(DESIGN.md の下書きの組み立て、検査、DESIGN.md の書き出し、デザインシステムの HTML の組み立てと確かめ)、DESIGN.md とデザインシステムの HTML の見本を書く(見本を作るコマンド)。日時と乱数を持たない。テストも writeFixture を使う
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/sample/決定の記録.json
// 書くもの: <見本のフォルダ>/sample-project/ の下の src/、css/、design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json、DESIGN.mdの決定の記録.json、DESIGN.md、design-system-results/2026-12-04-1030/(.gitignore、デザインシステム.html)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は見本を書いた。1 は見本の途中のスクリプトが失敗した。2 は呼び出しの誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build-design-md.mjs';
import { documentOf } from './build-html.mjs';
import { groupNumber, partNumber, valueNumber } from './check-inputs.mjs';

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

// 架空のプロジェクトを <dir> に書く。画面の見た目の現状調査結果.json の sha256 は、書いたファイルから計算する。
export function writeFixture(dir) {
  const w = (rel, text) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  w('src/order.html', SCREEN);
  w('css/main.css', CSS);
  const sha = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, rel))).digest('hex');
  const occ = (line, quote) => [{ ファイル: 'src/order.html', 行: line, 引用: quote }];
  const value = (id, category, v, style, line, property, selector, count) => ({ id, 内容の番号: valueNumber(category, v), 値: v, 書き方: style, 回数: count, 出現: Array.from({ length: count }, () => ({ ファイル: 'css/main.css', 行: line, 引用: CSS.split('\n')[line - 1], プロパティ: property, セレクタ: selector })) });
  const part = (id, tag, kind, classes, line, count) => ({ id, 内容の番号: partNumber({ tag, attr: kind, classes }), タグ: tag, 種類の属性: kind, クラス: classes, 回数: count, 出現: occ(line, SCREEN.split('\n')[line - 1]), 出どころ: 'スクリプトが集めた' });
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
  inventory.部品のまとまり = inventory.部品のまとまり.map((g) => ({ id: g.id, 内容の番号: groupNumber(g.変種.map(numberOfPart)), ...Object.fromEntries(Object.entries(g).filter(([k]) => k !== 'id')) }));
  w('design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json', JSON.stringify(inventory, null, 2));
  return dir;
}

// 架空のプロジェクトに書いた画面の見た目の現状調査結果.json から、値と部品とまとまりの通し番号(V001、C001、G001)ごとの内容の番号を読む(テストが決定の記録の番号を作るときに使う)。
export function fixtureNumbers(dir) {
  const inv = JSON.parse(fs.readFileSync(path.join(dir, 'design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json'), 'utf8'));
  const pick = (list) => Object.fromEntries(list.map((x) => [x.id, x.内容の番号]));
  return { value: pick(Object.values(inv.値).flat()), part: pick(inv.部品), group: pick(inv.部品のまとまり) };
}

// 見本の決定の記録を、架空のプロジェクトに書き、DESIGN.md を組み立てて書く。
export function writeProject(dir) {
  writeFixture(dir);
  const record = fs.readFileSync(path.join(HERE, 'tests', 'sample', '決定の記録.json'), 'utf8');
  fs.writeFileSync(path.join(dir, 'DESIGN.mdの決定の記録.json'), record);
  const r = build({ recordText: record, existingText: null, templateText: null });
  fs.writeFileSync(path.join(dir, 'DESIGN.md'), r.text);
  return r;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 1 || !argv[0]) return stop(2, '見本のフォルダが 1 つ渡されていない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。');
  const dir = path.resolve(argv[0]);
  try {
    const project = path.join(dir, 'sample-project');
    fs.mkdirSync(project, { recursive: true });
    writeProject(project);
    const out = path.join(project, RESULT_REL);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, '.gitignore'), '*\n');
    fs.writeFileSync(path.join(out, 'デザインシステム.html'), documentOf(project, '2026-12-04 10:30').html);
    return 0;
  } catch (e) {
    return stop(1, `見本の途中のスクリプトが止まった(${String(e?.message ?? e).split('\n')[0]})。`, 'スクリプトとテストの入力を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
