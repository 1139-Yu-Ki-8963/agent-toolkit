#!/usr/bin/env node
// 目的: 架空の画面の見た目の現状調査結果.json と画面のファイルとルールの文書 2 つを持つプロジェクトを書き、このスキルのスクリプトを順に流して(既にある DESIGN.md の読み取り、ルールの文書の読み取り、決まりの取り出しの確かめ、決定の選択の画面、初めの選択のままの架空の選択、決定の記録の組み立て)、結果のフォルダと決定の記録の見本を書く(見本を作るコマンド)。日時と乱数を持たない。テストも writeFixture を使う
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/sample/ の button.md、color.md、values-1.json、values-2.json、references/ の 決まりの取り出しの結果.schema.json(read-decisions.mjs 経由)、呼び出す build-choices.mjs、決まり/まとめ.sql/find-inventory.sql、compose-rules.mjs、write-decisions.mjs などが頭の「読むもの」に書いたもの
// 書くもの: <見本のフォルダ>/sample-project/ の下の src/、css/、docs/、design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json、design-decision-results/2026-12-04-1030/(.gitignore、決定の選択.html、決定の選択.json、承認の記録.json)、DESIGN.mdの決定の記録.json。途中のファイルは、環境変数 TMPDIR の下の一時フォルダに書き、終わる前に消す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は見本を書いた。1 は見本の途中のスクリプトが失敗した。2 は呼び出しの誤り
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from './build-choices.mjs';
import { addSelectionIds, writeTemp } from './read-decisions.mjs';
import { canonical, fnv, readClasses, sha64, CANDIDATES_NAME, SELECTION_NAME } from './choices.mjs';
import { appendApproval } from './approval-record.mjs';
import { compose } from './compose-rules.mjs';
import { write } from './write-decisions.mjs';
import { readContext } from './rule-examples.mjs';
import { buildFindings, FINDINGS_KEY } from '../../共通/scripts/usage-table.mjs';
import { addContentIds } from '../../共通/scripts/content-id.mjs';
import { packInventory } from '../../共通/scripts/inventory-file.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.join(HERE, 'tests', 'sample');
export const RESULT_REL = 'design-decision-results/2026-12-04-1030';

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

// 内容の番号の作り方 inventoryContent/v1(content-id.mjs の頭の注釈「番号の決まり」)。見本とテストの架空の画面の見た目の現状調査結果.json に番号を付けるためだけに使う。
const hash16 = (text) => crypto.createHash('sha256').update(text.normalize('NFC').trim()).digest('hex').slice(0, 16);
const norm = (x) => String(x ?? '').normalize('NFC').trim();
// クラスの書かれた順が違っても、同じ部品に同じ番号を付ける
export const partNumber = (tag, attr, classes) => `p-${hash16([norm(tag), norm(attr), [...new Set(classes.map(norm))].sort().join(' ')].join('\n'))}`;
// 部品の並びが違っても、同じまとまりに同じ番号を付ける
export const groupNumber = (partNumbers) => `g-${hash16([...partNumbers].sort().join('\n'))}`;
export const valueNumber = (kind, value) => `v-${hash16(`${norm(kind)}\n${norm(value)}`)}`;

// 画面で測った見た目の見本(架空の値)。補った版の画面の測定の、画面に出た部品。ボタンは、案件の css で決まる見た目と、外の css で決まる独自のタグの見た目の 2 種類、画面の題名は 1 種類を持つ。
const LOOK = (background, color, size, weight, line, padding, border, radius) => ({ 背景の色: background, 文字の色: color, 書体: 'Noto Sans JP', 文字の大きさ: size, 文字の太さ: weight, 行の高さ: line, 内側の余白: padding, 外側の余白: '0px 0px 0px 0px', 枠線: border, 角の丸み: radius });
const EXTERNAL_CSS = 'http://127.0.0.1:41234/_lib/ui-kit.css';
const MEASURED_COMPONENTS = [
  { 使いみち: 'ボタン', 標準のタグ: 'button', 見た目の種類: [
    { タグ: 'button', クラス: ['btn'], 種類の属性: null, 見た目: LOOK('#1a5fb4', '#ffffff', '14px', '400', '20px', '8px 16px 8px 16px', '1px solid #1a5fb4', '4px'), 回数: 12, 画面のパス: ['/app/orders', '/app/orders/edit'], 決めているcss: [{ ファイル: 'css/main.css', 種類: '案件の css' }] },
    { タグ: 'x-widget', クラス: ['wide'], 種類の属性: 'submit', 見た目: LOOK('#0b6e4f', '#ffffff', '16px', '700', '24px', '12px 24px 12px 24px', '0px none #0b6e4f', '8px'), 回数: 3, 画面のパス: ['/app/orders'], 決めているcss: [{ ファイル: EXTERNAL_CSS, 種類: '外の css' }] },
  ] },
  { 使いみち: '画面の題名', 標準のタグ: 'h1', 見た目の種類: [
    { タグ: 'h1', クラス: [], 種類の属性: null, 見た目: LOOK('#ffffff', '#1a1a1c', '24px', '700', '32px', '0px 0px 0px 0px', '0px none #1a1a1c', '0px'), 回数: 2, 画面のパス: ['/app/orders', '/app/orders/edit'], 決めているcss: [{ ファイル: EXTERNAL_CSS, 種類: '外の css' }] },
  ] },
];

// 架空のプロジェクトを <dir> に書く。画面の見た目の現状調査結果.json は、形のファイルに合う形で、sha256 は書いたファイルから計算する。measured が true のときは、画面を開いて測った値を足した補った版にする(値 #1A5FB4 は、ファイルと画面の両方で見つかり、値 #cc0000 は、外の css で決まる画面だけで見つかる)。
export function writeFixture(dir, { measured = false } = {}) {
  const w = (rel, text) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  w('src/order.html', SCREEN);
  w('css/main.css', CSS);
  const sha = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, rel))).digest('hex');
  const occ = (line, quote) => [{ ファイル: 'src/order.html', 行: line, 引用: quote }];
  let valueSerial = 0;
  const value = (kind, v, style, line, property, selector, count) => ({ id: `V${String(++valueSerial).padStart(3, '0')}`, 内容の番号: valueNumber(kind, v), 値: v, 書き方: style, 回数: count, 出現: Array.from({ length: count }, () => ({ ファイル: 'css/main.css', 行: line, 引用: CSS.split('\n')[line - 1], プロパティ: property, セレクタ: selector })) });
  const part = (id, classes, line, count) => ({ id, 内容の番号: partNumber('button', null, classes), タグ: 'button', 種類の属性: null, クラス: classes, 回数: count, 出現: occ(line, SCREEN.split('\n')[line - 1]), 出どころ: 'スクリプトが集めた' });
  const parts = [part('C001', ['btn'], 1, 3), part('C002', ['btn', 'btn-small'], 2, 2), part('C003', ['btn', 'order-only'], 3, 1), part('C004', ['ext-only'], 4, 1)];
  const inventory = {
    調べた範囲: { プロジェクトのフォルダ: '.', 開始日時: '2026-01-10T09:00', 内容の番号の作り方: 'inventoryContent/v1', 外したフォルダ: ['node_modules'], 画面のファイルだけ外したフォルダ: [], 画面のファイルの数: 1, 部品の総数: 4, 文書の候補の総数: 0, ファイル: ['src/order.html', 'css/main.css'].map((p) => ({ パス: p, sha256: sha(p) })) },
    値: {
      色: [value('色', '#1A5FB4', 'hex', 2, 'background', '.btn', 3), value('色', '#FFFFFF', 'hex', 2, 'color', '.btn', 2), value('色', '#000000', 'hex', 4, 'border', '.order-only', 1)],
      書体: [], 文字の大きさ: [], 文字の太さ: [], 行の高さ: [], 字間: [],
      余白: [value('余白', '8px', 'px', 2, 'padding', '.btn', 2), value('余白', '4px', 'px', 3, 'padding', '.btn-small', 1)], 角の丸み: [], 影: [], 動き: [],
    },
    CSS変数: [{ 名前: '--primary', 値: '#1A5FB4', ファイル: 'css/main.css', 行: 1, 引用: CSS.split('\n')[0], セレクタ: ':root', 使った回数: 0 }],
    部品: parts,
    クラス: Object.fromEntries([['btn', 6, true], ['btn-small', 2, true], ['order-only', 1, true], ['ext-only', 1, false]].map(([n, c, d]) => [n, { 回数: c, ファイルの数: 1, 定義がある: d }])),
    組: [{ id: 'P001', 部品: ['C001', 'C002'], 重なり: ['btn'], 答え: '決まらない', 理由: '大きさが違う' }],
    外部: { 読み込み: [{ 種類: 'stylesheet', 先: '/css/main.css', ファイル: 'src/order.html', 行: 5, 引用: '<link rel="stylesheet" href="/css/main.css">', リポジトリの中: true }], 定義のないクラス: ['ext-only'] },
    文書の候補: [],
    保留: [{ 種類: '定義がリポジトリにないクラス', 何が: 'ext-only', ファイル: 'src/order.html', 行: 4, 引用: '<button class="ext-only">外</button>', なぜ: '外の css にしか定義がない', 人が渡すもの: 'クラスの定義', 回数: 1 }],
    部品のまとまり: [{ id: 'G001', 内容の番号: groupNumber(parts.map((p) => p['内容の番号'])), タグ: 'button', 回数: 7, 変種: ['C001', 'C002', 'C003', 'C004'] }],
  };
  // 値の使いみちごとの見つかり方は、調べるスキルと同じ計算(usage-table.mjs)で、この見本の値と部品から作る。
  inventory[FINDINGS_KEY] = buildFindings(inventory);
  if (measured) {
    const first = inventory.値.色.find((x) => x.値 === '#1A5FB4');
    first.出どころ = ['ファイル', '画面で測った'];
    first.画面で測った = [{ 画面のパス: '/app/orders', タグ: 'button', クラス: ['btn'], プロパティ: 'background-color', 当たった要素の数: 12, ファイル: 'css/main.css', 種類: '案件の css' }];
    first.回数 += 12;
    const error = { id: 'V099', 内容の番号: valueNumber('色', '#cc0000'), 値: '#cc0000', 書き方: 'hex', 回数: 3, 出現: [], 出どころ: ['画面で測った'], 画面で測った: [{ 画面のパス: '/app/orders', タグ: 'div', クラス: ['message', 'error'], プロパティ: 'color', 当たった要素の数: 3, ファイル: EXTERNAL_CSS, 種類: '外の css' }] };
    inventory.値.色.push(error);
    const found = inventory[FINDINGS_KEY].find((f) => f.値の使いみち.トークンの名前 === 'colors.error');
    Object.assign(found, { 判定: '画面で測った(外の css)', 見つかった値: [{ 値: '#cc0000', 場所の数: 3, 場所: [], 出どころ: ['画面で測った'], 画面で測った: error.画面で測った.map(({ 画面のパス, タグ, クラス, 当たった要素の数, ファイル, 種類 }) => ({ 画面のパス, タグ, クラス, 当たった要素の数, ファイル, 種類 })) }], 見立て: null, 人にしてほしいこと: null });
    inventory.画面の測定 = {
      版: 'screenMeasure/v1', 元の結果のフォルダ: 'design-inventory-results/2026-01-10-0900', 日時: '2026-01-11T09:30:00',
      測った画面: [{ 画面のパス: '/app/orders', 利用者: { 名前: 'staff', 権限のグループ: '店員', 根拠: null }, 最終のパス: '/app/orders', 幅: 1280, 高さ: 800, 測った要素の数: 214, 写真: '画面の写真/001-app-orders.png' }],
      測れなかった画面: [{ 画面のパス: '/app/admin/users', 理由: 'どの利用者でも開けなかった(店員: 権限の誤りの画面)', 試した利用者: ['staff'] }],
      画面に出た部品: MEASURED_COMPONENTS,
    };
  }
  w('design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json', JSON.stringify(packInventory(addContentIds(inventory)), null, 2));
  return dir;
}

// 決定の候補の初めの選択のままの選択を作る(答えの文から作る選択の代わり)。決定の候補は一時フォルダにある。
export function proposedSelection(tmp) {
  const buf = fs.readFileSync(path.join(tmp, CANDIDATES_NAME));
  const c = JSON.parse(buf);
  const sel = {
    版: sha64(buf),
    値: c.values.filter((v) => v.initial).flatMap((v) => v.candidates.find((x) => x.id === v.initial).ids.map((n) => ({ 値の使いみちのキー: v.key, 値の内容の番号: n }))),
    部品: c.parts.flatMap((g) => g.variants.map((v) => ({ まとまりの内容の番号: g.id, 部品の内容の番号: v.id, 区分: g.kinds[v.id] }))),
    ...(c.looks ? { 画面に出た見た目: c.looks.map((l) => ({ 使いみち: l.use, 見た目の番号: l.initial })) } : {}),
    文: Object.fromEntries(c.sentences.map((s) => [s.key, s.initial ?? s.kind])),
    食い違い: Object.fromEntries((c.conflicts ?? []).map((p) => [p.id, p.initial ?? p.keys[0]])),
    決まりの対象: Object.fromEntries(c.sentences.filter((s) => !s.target && s.initialTarget).map((s) => [s.key, s.initialTarget])),
  };
  sel['確かめの印'] = fnv(canonical(sel));
  return addSelectionIds(sel);
}

// 初めの選択のままの選択を結果のフォルダに書き(答えの文から書く代わり)、決定の選択を読むスクリプト(find-choices.mjs)の代わりに、承認を決まった日で 承認の記録.json に追記する。
export function saveProposed(tmp, result, date = '2026-12-04') {
  const selection = proposedSelection(tmp);
  fs.writeFileSync(path.join(result, SELECTION_NAME), JSON.stringify(selection, null, 2) + '\n');
  appendApproval(result, sha64(fs.readFileSync(path.join(tmp, CANDIDATES_NAME))), selection['確かめの印'], date);
  return selection;
}

// 見本を作る途中で止めるかと、終了コード、文は 決まり/まとめ.sql/見本の止まり.sql が決める。止めないときは undefined
const judgeStop = (事実) => judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/見本の止まり.sql'), inputs: { 事実: { 中身: 事実 } }, 守る: ['事実'] }).問題[0];

// ルールの文書(docs/ の下)を、step 3-2 と step 4-1 と同じ順のスクリプトで読み、一時フォルダに rule-<番号>.json、source-<番号>.json、振り分け-<番号>.json、values-<番号>.json を書く。失敗したスクリプトの標準エラーの 1 行を返す(成功なら null)。
// overrides は、文書の名前ごとの、values-<番号>.json の中身(テストが、見本と違う値を使うときだけ渡す)。
export function readRuleDocuments(out, tmp, docs = ['button', 'color'], overrides = {}) {
  const passed = (status, 役 = '') => !judgeStop({ 段: '子', 役, 終了: String(status) });
  const run = (script, args, 役) => {
    const r = spawnSync(process.execPath, [path.join(HERE, script), ...args], { encoding: 'utf8' });
    return passed(r.status, 役) ? { ...r, ok: true } : { ...r, ok: false, why: `${script}(${(r.stderr || r.stdout).trim()})` };
  };
  // ルールの文書の 1 件ごとの出典の手順は、決まり/順に動かす.json の行 read-rule-documents と同じ引数で実行する
  const steps = JSON.parse(fs.readFileSync(path.join(HERE, '決まり/順に動かす.json'), 'utf8'))['read-rule-documents'].件ごと.動かす.filter(([, a]) => a[0] !== '--雛形のページ');
  const fill = (args, v) => args.map((a) => a.replace(/\{\{(.+?)\}\}/g, (m, k) => v[k]));
  let r = run('../../共通/scripts/shared/書き出す.mjs', ['決まり/まとめ.sql/read-existing-design.sql', `プロジェクト:=${out}`, `一時:=${tmp}`]);
  if (!r.ok) return r.why;
  for (const [i, name] of docs.entries()) {
    const n = i + 1;
    const file = path.join(out, 'docs', `${name}.md`);
    r = run(steps[0][0], fill(steps[0][1], { 項: file, tmp, 番号: String(n) }));
    if (!r.ok) return r.why;
    // 引用の場所がフォルダの場所に左右されないように、プロジェクトのフォルダを作業のフォルダにして、相対パスで渡す。
    r = spawnSync(process.execPath, [path.join(HERE, 'read-rule-document.js'), `docs/${name}.md`, fs.realpathSync(out), tmp, String(n)], { encoding: 'utf8', cwd: out });
    if (!passed(r.status)) return `read-rule-document.js(${(r.stderr || r.stdout).trim()})`;
    // 終了コード 5 は、既にある DESIGN.md が同じ版の出典を持つので、決まりを取り出さない。
    r = run(steps[2][0], fill(steps[2][1], { tmp, 番号: String(n) }), '出典');
    if (!r.ok) return r.why;
    if (r.status === 5) continue;
    r = run(steps[3][0], fill(steps[3][1], { tmp, 番号: String(n) }));
    if (!r.ok) return r.why;
    fs.writeFileSync(path.join(tmp, `values-${n}.json`), overrides[name] ? JSON.stringify(overrides[name]) : fs.readFileSync(path.join(SAMPLE, `values-${n}.json`)));
  }
  return null;
}

// step 5-6 と同じく、選択と値から rules-<番号>.json を書く。失敗したら理由を返す(成功なら null)。
export function composeRules(tmp, result) {
  const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const classes = readClasses(tmp);
  const values = new Map([...classes.keys()].map((n) => [n, read(path.join(tmp, `values-${n}.json`))]));
  const r = compose(read(path.join(tmp, CANDIDATES_NAME)), read(path.join(result, SELECTION_NAME)), classes, values, readContext(tmp));
  if (r.problems.length) return r.problems.join('。');
  for (const [n, v] of r.results) writeTemp('決まりの取り出しの結果', path.join(tmp, `rules-${n}.json`), v);
  return null;
}

function main(argv) {
  const stop = (code, reason, next) => { console.error(止まる文(reason, next)); return code; };
  if (argv.length !== 1 || !argv[0]) return stop(2, '見本のフォルダが渡されていない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。');
  // 決定の記録の name は、プロジェクトのフォルダの名前になるので、見本のフォルダの名前に左右されない名前のフォルダに書く。
  const out = path.join(path.resolve(argv[0]), 'sample-project');
  const result = path.join(out, RESULT_REL);
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    writeFixture(out, { measured: true });
    for (const name of ['button', 'color']) { fs.mkdirSync(path.join(out, 'docs'), { recursive: true }); fs.copyFileSync(path.join(SAMPLE, `${name}.md`), path.join(out, 'docs', `${name}.md`)); }
    fs.mkdirSync(result, { recursive: true });
    fs.writeFileSync(path.join(result, '.gitignore'), '*\n');
    const why = readRuleDocuments(out, tmp);
    const failed = judgeStop({ 段: '途中', 何: why ?? '' });
    if (failed) return stop(failed.終了, failed.理由, failed.直し方);
    build(out, tmp, result);
    saveProposed(tmp, result, '2026-12-04');
    const bad = composeRules(tmp, result);
    const broken = judgeStop({ 段: '組み立て', 何: bad ?? '' });
    if (broken) return stop(broken.終了, broken.理由, broken.直し方);
    write(out, result, tmp, '2026-12-04', { apply: true });
  } catch (e) {
    return stop(1, `見本の決定を作れない(${String(e?.reason ?? e?.message ?? e).trim()})。`, '見本のフォルダに書けるかを確かめてから、もう一度実行する。');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return 0;
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
