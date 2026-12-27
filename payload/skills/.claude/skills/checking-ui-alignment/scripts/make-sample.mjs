#!/usr/bin/env node
// 目的: 保存した計測の結果の見本(scripts/tests/sample/)から、ブラウザを使わずにこのスキルのスクリプトを順に流し、レポート、調べ直しの結果、チャットの表示の見本を作る
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/sample/ の 計測の結果.json、画面の部品の記入.json、写真/、project/、このスキルのスクリプトが読む references/ と assets/ のファイル
// 書くもの: <見本のフォルダ>/ の orders.整列のレポート.html、orders-ずれなし.整列のレポート.html、orders-選べない件あり.整列のレポート.html、調べ直しの結果.html、チャットの件数.txt、調べ直しの件数.txt、一時フォルダ(終わりに消す)
// 終了コード: 0 は見本を書いた。2 は、引数がないか、見本の元を読めない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readList } from './alignment-list.mjs';
import { buildCandidates } from './build-candidates.mjs';
import { decide } from './decide-inputs.mjs';
import { recheck } from './recheck.mjs';
import { settle } from './settle-judgement.mjs';
import { summary as recheckSummary } from './show-recheck.mjs';
import { summary } from './show-summary.mjs';
import { TempError, isMain, runMain, writeChecked } from './temp-json.mjs';
import { writeOutputs } from './write-outputs.mjs';

export const SAMPLE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'tests', 'sample');
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// 項目の文字ごとの、直す場所の記入
const PLACES = {
  メニュー: ['  padding: 4px 44px;', '.side h2 の左の余白を、アイコンの線と同じ 16px にする', '見出しの左端が、アイコンの左端の線に乗る'],
  56: ['  margin-right: 6px;', '.invoices の件数の右の余白を消す', '件数の右端が、ほかの行の件数の右端の線に乗る'],
  新しい受注: ['  top: 5px;', '.new の top の指定を消す', 'ボタンの上下の中心が、ほかのボタンの線に乗る'],
  顧客: ['  margin-left: 3px;', '.customers の左の余白を消す', '文字の左端が、ほかの行の文字の線に乗る'],
};
export function placeOf(project, c) {
  const row = c.項目 && PLACES[c.項目.文字];
  if (!row) return { 番号: c.番号, 答え: 'いいえ', 場所: null, 直し方: '線の案を選んでから、組の余白を決める', 直したあとの見た目: '4 件の左端が、選んだ線に乗る', 決まらない理由: 'この組の位置を決める指定が、画面のコードにない' };
  const file = 'app/public/orders.css';
  const at = fs.readFileSync(path.join(project, file), 'utf8').split('\n').indexOf(row[0]) + 1;
  return { 番号: c.番号, 答え: 'はい', 場所: { ファイル: file, 行: at, 引用: row[0] }, 直し方: row[1], 直したあとの見た目: row[2], 決まらない理由: null };
}

// 見本のプロジェクトと、レポートを書く前までの一時フォルダを作る
export async function prepare(root) {
  const project = path.join(root, 'project');
  const tmp = path.join(root, 'tmp');
  fs.cpSync(path.join(SAMPLE, 'project'), project, { recursive: true });
  fs.mkdirSync(tmp, { recursive: true });
  fs.cpSync(path.join(SAMPLE, '写真'), path.join(tmp, '写真'), { recursive: true });
  const put = (name, data) => writeChecked(name, path.join(tmp, `${name}.json`), data);
  put('調べる範囲', await decide({ project, screens: ['/orders'] }));
  put('画面の部品の記入', read(path.join(SAMPLE, '画面の部品の記入.json')));
  const measured = read(path.join(SAMPLE, '計測の結果.json'));
  put('計測の結果', measured);
  const found = buildCandidates(measured);
  put('ずれの候補の一覧', found);
  const yes = new Map(found.候補.map((c) => [c.番号, { 番号: c.番号, 答え: 'はい', 理由: '写真で、1 つだけ線から離れて見える' }]));
  const { out } = settle(found.候補, yes, yes, new Map());
  put('決まった候補の一覧', out);
  put('直す場所の記入', { 件: found.候補.map((c) => ({ ...placeOf(project, c), ...(c.項目 ? {} : { 答え: 'はい', 場所: { ファイル: 'app/public/orders.css', 行: 1, 引用: ':root { --pad: 16px; --icon: 16px; --gap: 12px; }' }, 決まらない理由: null }) })) });
  return { project, tmp, measured, found };
}

// 直したあとの画面の代わりに、2 件が直り、1 件が途中まで直り、1 件が新しく出た計測の結果を返す
export function fixedMeasure(measured) {
  const s = structuredClone(measured.画面[0]);
  for (const state of s.測った状態) {
    const customer = state.候補.find((c) => c.項目?.文字 === '顧客');
    state.候補 = state.候補.filter((c) => !['メニュー', '新しい受注'].includes(c.項目?.文字) && c.種類 !== '決めてほしい線');
    if (!customer) continue;
    const added = structuredClone(customer);
    Object.assign(added, { px: 7, 今の位置: 51, 項目: { ...added.項目, 文字: '設定', セレクタ: added.項目.セレクタ.replace('nth-of-type(2)', 'nth-of-type(5)') } });
    Object.assign(customer, { px: 2, 今の位置: 46 });
    state.候補.push(added);
  }
  return async () => ({ 開けた: true, 理由: null, 状態: { パス: s.パス, 見出し: '受注の一覧', 本文: '受注の一覧', パスワード欄: false }, 測った状態: s.測った状態, 開けなかった部品: [] });
}

// ずれが 1 件もない画面のレポートを書く
async function noneFound(root, file) {
  const { project, tmp, measured } = await prepare(root);
  const none = structuredClone(measured);
  for (const s of none.画面) for (const state of s.測った状態) state.候補 = [];
  const put = (name, data) => writeChecked(name, path.join(tmp, `${name}.json`), data);
  const found = buildCandidates(none);
  put('計測の結果', none);
  put('ずれの候補の一覧', found);
  put('決まった候補の一覧', settle(found.候補, new Map(), new Map(), new Map()).out);
  put('直す場所の記入', { 件: [] });
  writeOutputs(tmp, false);
  fs.copyFileSync(path.join(project, 'e2e', 'reports', 'orders.整列のレポート.html'), file);
}

// 前に直さないと決めたずれ、直す行が決まらないずれ、開けなかった部品が 1 件ずつある画面のレポートを書く
async function notSelectable(root, file) {
  const { project, tmp, measured, found } = await prepare(root);
  const at = (text) => found.候補.find((c) => c.項目?.文字 === text);
  const put = (name, data) => writeChecked(name, path.join(tmp, `${name}.json`), data);
  const parts = structuredClone(measured);
  parts.画面[0].開けなかった部品 = [{ 名前: '絞り込み', 幅: 390, 理由: '押すボタンが見つからない' }];
  put('計測の結果', parts);
  put('ずれの候補の一覧', buildCandidates(parts));
  const places = read(path.join(tmp, '直す場所の記入.json'));
  put('直す場所の記入', { 件: places.件.map((x) => (x.番号 === at('顧客').番号 ? { ...x, 答え: 'いいえ', 場所: null, 決まらない理由: '位置を決める指定が、画面のコードにない' } : x)) });
  const skipped = path.join(project, 'ui-check-results', '直さないと決めたずれの一覧.json');
  fs.mkdirSync(path.dirname(skipped), { recursive: true });
  const print = at('新しい受注').指紋;
  writeChecked('直さないと決めたずれの一覧', skipped, { 記録: [{ 番号: 'A001', 識別: createHash('sha256').update(`/orders\n${print}`).digest('hex'), 画面のパス: '/orders', 指紋: print, 呼び名: '「新しい受注」', 理由: '次の改修でなくすため', 決めた日: '2026-12-01' }] });
  writeOutputs(tmp, false);
  fs.copyFileSync(path.join(project, 'e2e', 'reports', 'orders.整列のレポート.html'), file);
}

async function main() {
  const out = process.argv[2];
  if (!out) throw new TempError('見本のフォルダの引数がない', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行する');
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ui-alignment-sample-')));
  try {
    const { project, tmp, measured } = await prepare(root);
    // 調べられなかった画面の出方も見本に入れるため、開けなかった画面を 1 つ追加する
    writeChecked('計測の結果', path.join(tmp, '計測の結果.json'), { ...measured, 画面: [...measured.画面, { ...measured.画面[0], id: 'S2', パス: '/stock', 名前: 'stock', 利用者: null, 開けた: false, 理由: '権限がある利用者がいない', 測った状態: [], 開けなかった部品: [] }] });
    writeOutputs(tmp, false);
    const reports = path.join(project, 'e2e', 'reports');
    const listFile = path.join(reports, 'orders.整列の指摘の一覧.json');
    const again = await recheck({ file: listFile, tmp, head: 'S', open: fixedMeasure(measured) });
    fs.mkdirSync(out, { recursive: true });
    const copy = (from, name) => fs.copyFileSync(from, path.join(out, name));
    copy(path.join(reports, 'orders.整列のレポート.html'), 'orders.整列のレポート.html');
    copy(again.レポート, '調べ直しの結果.html');
    await noneFound(path.join(root, 'none'), path.join(out, 'orders-ずれなし.整列のレポート.html'));
    await notSelectable(path.join(root, 'locked'), path.join(out, 'orders-選べない件あり.整列のレポート.html'));
    // 見本の中身が、作った PC の一時フォルダの名前で変わらないようにする
    const plain = (text) => `${text.replaceAll(project, '<作業フォルダ>')}\n`;
    fs.writeFileSync(path.join(out, 'チャットの件数.txt'), plain(summary(read(path.join(tmp, '書いたファイルの記録.json')), project)));
    fs.writeFileSync(path.join(out, '調べ直しの件数.txt'), plain(['**調べ直しの結果**', recheckSummary(readList(again.一覧))].join('\n\n')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
