#!/usr/bin/env node
// 目的: 架空の画面の見た目の現状調査結果.json と画面のファイルを持つプロジェクトを書き、テストの架空の入力(scripts/tests/sample/ のルールの文書 2 つと、DESIGN.md の下書きと入れなかった決まり)で read-rule-document.js を流して強さの語を持つ行がすべて引用にあることを確かめ、決定の候補と選ぶ画面を作り、初めの選択のままの架空の選択を書いて決定の記録の下書きを作り、結果のフォルダと DESIGN.md の見本を書く(見本を作るコマンド)。日時と乱数を持たない。テストも writeFixture を使う
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/sample/ の button.md、color.md、DESIGN.mdの下書き.md、DESIGN.mdに入れなかった決まり.md、read-rule-document.js の出力(子のプロセスで実行する)
// 書くもの: <見本のフォルダ> の下の src/、css/、design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json、design-md-results/2026-12-04-1030/(.gitignore、下書き、入れなかった決まり、決定の候補、選択の画面、選択、決定の記録の下書き、決定.json)、DESIGN.md、DESIGN.mdの決定の記録.md。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は見本を書いた。1 は見本の下書きが、ルールの文書の強さの語を持つ行を引用に持たないか、見本の決定を作れない。2 は呼び出しの誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from './build-choices.mjs';
import { canonical, fnv, sha12, CANDIDATES_NAME, SELECTION_NAME } from './choices.mjs';
import { write } from './write-decisions.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.join(HERE, 'tests', 'sample');

const SCREEN = `<button class="btn">送信</button>
<button class="btn btn-small">戻る</button>
<button class="btn order-only">注文する</button>
<button class="ext-only">外</button>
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
  const value = (v, style, line, property, selector, count) => ({ 値: v, 書き方: style, 回数: count, 出現: Array.from({ length: count }, () => ({ ファイル: 'css/main.css', 行: line, 引用: CSS.split('\n')[line - 1], プロパティ: property, セレクタ: selector })) });
  const part = (id, classes, line, count) => ({ id, タグ: 'button', クラス: classes, 回数: count, 出現: occ(line, SCREEN.split('\n')[line - 1]) });
  const inventory = {
    調べた範囲: { プロジェクトのフォルダ: '.', 開始日時: '2026-01-10T09:00', 外したフォルダ: ['node_modules'], 画面のファイルだけ外したフォルダ: [], 画面のファイルの数: 1, 部品の総数: 4, 文書の候補の総数: 0, ファイル: ['src/order.html', 'css/main.css'].map((p) => ({ パス: p, sha256: sha(p) })) },
    値: {
      色: [value('#1A5FB4', 'hex', 2, 'background', '.btn', 3), value('#FFFFFF', 'hex', 2, 'color', '.btn', 2), value('#000000', 'hex', 4, 'border', '.order-only', 1)],
      書体: [], 文字の大きさ: [], 文字の太さ: [], 行の高さ: [], 字間: [],
      余白: [value('8px', 'px', 2, 'padding', '.btn', 2), value('4px', 'px', 3, 'padding', '.btn-small', 1)], 角の丸み: [], 影: [], 動き: [],
    },
    CSS変数: [{ 名前: '--primary', 値: '#1A5FB4', ファイル: 'css/main.css', 行: 1 }],
    部品: [part('C001', ['btn'], 1, 3), part('C002', ['btn', 'btn-small'], 2, 2), part('C003', ['btn', 'order-only'], 3, 1), part('C004', ['ext-only'], 4, 1)],
    クラス: Object.fromEntries([['btn', 6, true], ['btn-small', 2, true], ['order-only', 1, true], ['ext-only', 1, false]].map(([n, c, d]) => [n, { 回数: c, ファイルの数: 1, 定義がある: d }])),
    組: [{ id: 'P001', 部品: ['C001', 'C002'], 重なり: 'btn', 答え: '別の作り', 理由: '大きさが違う' }],
    外部: { 読み込み: [{ 種類: 'stylesheet', 先: '/css/main.css', ファイル: 'src/order.html', 行: 5, 引用: '<link rel="stylesheet" href="/css/main.css">', リポジトリの中: true }], 定義のないクラス: ['ext-only'] },
    文書の候補: [],
    保留: [{ 種類: '定義がリポジトリにないクラス', 何が: 'ext-only', ファイル: 'src/order.html', 行: 4, 引用: '<button class="ext-only">外</button>', なぜ: '外の css にしか定義がない', 人が渡すもの: 'クラスの定義', 回数: 1 }],
    部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 7, 変種: ['C001', 'C002', 'C003', 'C004'] }],
  };
  w('design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json', JSON.stringify(inventory, null, 2));
  return dir;
}

// 決定の候補の初めの選択のままの選択を作る(人が画面で保存するファイルの代わり)。
export function proposedSelection(result) {
  const buf = fs.readFileSync(path.join(result, CANDIDATES_NAME));
  const c = JSON.parse(buf);
  const sel = {
    版: sha12(buf),
    値: Object.fromEntries(c.values.filter((v) => v.initial).map((v) => [v.key, v.initial])),
    部品: Object.fromEntries(c.parts.map((g) => [g.id, g.kinds])),
    文: Object.fromEntries(c.sentences.map((s) => [s.key, s.kind])),
  };
  sel['確かめの印'] = fnv(canonical(sel));
  return sel;
}

// 見本の下書きに、決定の値(colors)と部品の規則の塊と決定の記録の出典の行を入れる。リファレンスの章「決定の記録の入れ方」の見本。
export function withDecisions(text, decisions) {
  let out = text;
  for (const d of decisions['値']) {
    const [group, name] = d.token.split('.');
    if (group === 'colors') out = out.replace(new RegExp(`^  ${name}: .*$`, 'm'), `  ${name}: "${d.value}"`);
  }
  const blocks = decisions['部品'].map((p, i) => p['規則の塊'].replace('<規則の番号>', String(i + 2).padStart(2, '0')).replace('<出典の番号>', '3'));
  // 部品の規則は、章「## Components」の終わり(次の「## 」の見出しの前)に置く。
  const next = out.indexOf('\n## ', out.indexOf('\n## Components') + 1);
  out = `${out.slice(0, next)}\n${blocks.join('\n')}${out.slice(next)}`;
  return `${out.replace(/\n*$/, '')}\n- S3: DESIGN.mdの決定の記録(場所: DESIGN.mdの決定の記録.md、version: ${decisions['版']})\n`;
}

function main(argv) {
  const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); return code; };
  if (argv.length !== 1 || !argv[0]) return stop(2, '見本のフォルダが渡されていない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。');
  const out = path.resolve(argv[0]);
  const draft = path.join(SAMPLE, 'DESIGN.mdの下書き.md');
  const excluded = path.join(SAMPLE, 'DESIGN.mdに入れなかった決まり.md');
  const r = spawnSync(process.execPath, [path.join(HERE, 'read-rule-document.js'), path.join(SAMPLE, 'button.md'), path.join(SAMPLE, 'color.md'), '--fallback', '見本', '--draft', draft, '--excluded', excluded], { encoding: 'utf8' });
  if (r.status !== 0) return stop(1, `見本の下書きが、ルールの文書の強さの語を持つ行を引用に持たない(${(r.stdout || r.stderr).split('\n')[0]})。`, 'scripts/tests/sample/ の下書きの出典の引用を直してから、もう一度実行する。');
  const result = path.join(out, 'design-md-results', '2026-12-04-1030');
  fs.mkdirSync(result, { recursive: true });
  fs.writeFileSync(path.join(result, '.gitignore'), '*\n');
  try {
    writeFixture(out);
    build(out, path.join(out, 'ない'), result);
    fs.writeFileSync(path.join(result, SELECTION_NAME), JSON.stringify(proposedSelection(result), null, 2) + '\n');
    write(out, result, '2026-12-04');
  } catch (e) {
    return stop(1, `見本の決定を作れない(${String(e?.reason ?? e?.message ?? e).split('\n')[0]})。`, '見本のフォルダに書けるかを確かめてから、もう一度実行する。');
  }
  const sampleDraft = withDecisions(fs.readFileSync(draft, 'utf8'), JSON.parse(fs.readFileSync(path.join(result, '決定.json'), 'utf8')));
  fs.writeFileSync(path.join(result, 'DESIGN.mdの下書き.md'), sampleDraft);
  fs.copyFileSync(excluded, path.join(result, 'DESIGN.mdに入れなかった決まり.md'));
  // 承認を得た下書きを、そのままプロジェクトの直下に書くので、DESIGN.md と決定の記録は下書きと同じ中身にする。
  fs.writeFileSync(path.join(out, 'DESIGN.md'), sampleDraft);
  fs.copyFileSync(path.join(result, 'DESIGN.mdの決定の記録.md'), path.join(out, 'DESIGN.mdの決定の記録.md'));
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
