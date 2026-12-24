#!/usr/bin/env node
// 目的: step 5-1、step 6-1 が使う部品として、DESIGN.mdの決定の記録.json の項目「値」と項目「部品」と、画面で測った見た目を使うと選んだ記録だけが持つ項目「画面に出た部品の見た目」を読み、値の決定(決定の番号、値の使いみち、トークンの名前、値、値の内容の番号、根拠、使われた回数、決めた日)と、部品の決定(決定の番号、タグ、まとまりの内容の番号、作り(部品の内容の番号を持つ)、根拠、決めた日)にする。JSON として読めないときは、problems に挙げる
// 引数: "<決定の記録.json のパス>"(標準出力に JSON)
// 読むもの: <決定の記録.json のパス>
// 書くもの: なし(標準出力だけ)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は出した。2 は呼び出しの誤りか、読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fillRecordIds, makeId } from './record-ids.mjs';

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// 作りの名前。種類の属性を持つ作りは「タグ[type=値].クラス.クラス」、持たない作りは「タグ.クラス.クラス」。
export function buildName({ tag, attr, classes }) {
  return `${String(tag).toLowerCase()}${attr === null || attr === undefined || attr === '' ? '' : `[type=${attr}]`}${(classes ?? []).map((c) => `.${c}`).join('')}`;
}

// 作りの名前から、タグと種類の属性とクラスを読む(構造を持たない作りに使う)。
export function parseBuildName(name) {
  // 作りの名前「タグ[type=値].クラス」を、タグ、種類の属性、クラスの 3 つに分ける
  const m = String(name).match(/^([^.[]+)(?:\[type=([^\]]*)\])?((?:\.[^.]+)*)$/);
  if (!m) return { tag: String(name), attr: null, classes: [] };
  return { tag: m[1], attr: m[2] ?? null, classes: m[3] ? m[3].slice(1).split('.') : [] };
}

// 根拠の組({ファイル、行、引用})。なしのときは null。形(欄の抜けと型)は、形のファイルが確かめるので、ここでは検査しない。
function evidenceOf(x) {
  return x === null || x === undefined ? null : { file: x['ファイル'], line: x['行'], quote: x['引用'] };
}

export const evidenceJson = (e) => (e ? { ファイル: e.file, 行: e.line, 引用: e.quote } : null);

// 前の版の欄の名前を新しい名前として読む前処理。形のファイルの検査の前に呼ぶ。前の版の決定の記録の値の決定の欄「役割」は「値の使いみち」に、前の版の決定の選択の値の選びの欄「役のキー」は「値の使いみちのキー」に読み替える。前の版の決定の記録の項目には、record-ids.mjs で識別と番号を付ける。欄の並びは変えない。新しい名前を持つ組は、そのまま返す。
const renameField = (item, from, to) => (isObject(item) && from in item && !(to in item) ? Object.fromEntries(Object.entries(item).map(([k, v]) => [k === from ? to : k, v])) : item);
export function migrateRecord(json) {
  return fillRecordIds(isObject(json) && Array.isArray(json['値']) ? { ...json, 値: json['値'].map((x) => renameField(x, '役割', '値の使いみち')) } : json);
}
export function migrateSelection(json) {
  if (!isObject(json) || !Array.isArray(json['値'])) return json;
  const out = { ...json, 値: json['値'].map((x) => renameField(x, '役のキー', '値の使いみちのキー')) };
  const items = [...out['値'], ...(Array.isArray(out['部品']) ? out['部品'] : []), ...(Array.isArray(out['画面に出た見た目']) ? out['画面に出た見た目'] : [])];
  return items.every((x) => isObject(x) && !('識別' in x)) ? addSelectionIds(out) : out;
}

// 決定の選択の値、部品、画面に出た見た目の 1 件ごとに、中身から作る番号(欄 識別)と、並びの順の通し番号(欄 番号)を付ける。確かめの印は、この 2 つの欄を除いた中身から作る。
export function addSelectionIds(sel) {
  const add = (list, prefix, letter, materialsOf) => list.map((x, i) => { const { 識別: _old, 番号: _no, ...rest } = x; return { 識別: makeId(prefix, materialsOf(x)), 番号: `${letter}${String(i + 1).padStart(3, '0')}`, ...rest }; });
  return {
    ...sel,
    値: add(sel['値'], 'sv-', 'V', (x) => [x['値の使いみちのキー'], x['値の内容の番号']]),
    部品: add(sel['部品'], 'sp-', 'P', (x) => [x['まとまりの内容の番号'], x['部品の内容の番号']]),
    ...(sel['画面に出た見た目'] ? { 画面に出た見た目: add(sel['画面に出た見た目'], 'sl-', 'M', (x) => [x['使いみち']]) } : {}),
  };
}

// 決定の記録の JSON(読み込み済みの値)から、値の決定と部品の決定を読む。形は、書く前と読む前に形のファイルで確かめた JSON だけを渡す。前の版の記録の欄は、migrateRecord で読み替えてから読む。
export function readDecisionItems(rawJson) {
  const json = migrateRecord(rawJson);
  if (!isObject(json)) return { values: [], parts: [], looks: [], problems: ['決定の記録が、JSON の組(オブジェクト)でない'] };
  const values = (Array.isArray(json['値']) ? json['値'] : []).map((x) => ({ id: x['決定の番号'], role: x['値の使いみち'], token: x['トークンの名前'], value: x['値'], valueNumber: x['値の内容の番号'], evidence: evidenceOf(x['根拠']), count: x['使われた回数'], date: x['決めた日'] }));
  const parts = (Array.isArray(json['部品']) ? json['部品'] : []).map((x) => ({
    id: x['決定の番号'],
    tag: x['タグ'],
    groupNumber: x['まとまりの内容の番号'],
    builds: (x['作り'] ?? []).map((b) => ({ build: b['作りの名前'], tag: b['タグ'], attr: b['種類の属性'], classes: b['クラス'], kind: b['区分'], moved: b['別のまとまりに移った'], number: b['部品の内容の番号'] })),
    evidence: evidenceOf(x['根拠']),
    date: x['決めた日'],
  }));
  // 画面で測った見た目の決定。画面で測った見た目を使うと選んだ記録だけが持つ。
  const looks = (Array.isArray(json['画面に出た部品の見た目']) ? json['画面に出た部品の見た目'] : []).map((x) => ({
    id: x['決定の番号'], use: x['使いみち'], std: x['標準のタグ'], tag: x['タグ'], classes: x['クラス'], attr: x['種類の属性'], build: x['作りの名前'], number: x['見た目の番号'], look: x['見た目'], count: x['回数'], screens: x['画面のパス'], css: (x['決めているcss'] ?? []).map((c) => ({ file: c['ファイル'], kind: c['種類'] })), date: x['決めた日'],
  }));
  return { values, parts, looks, problems: [] };
}

// 決定の記録の本文(JSON の文字列)から、値の決定と部品の決定を読む。JSON として読めないときは、problems に挙げる。
export function parseDecisions(text) {
  let json;
  try { json = JSON.parse(text); } catch (e) { return { values: [], parts: [], looks: [], problems: [`JSON として読めない(${String(e.message).split('\n')[0]})`] }; }
  return readDecisionItems(json);
}

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };
  if (argv.length !== 1) return stop('read-decisions.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/read-decisions.mjs" "<決定の記録.json のパス>" の形で、もう一度実行する。');
  let text;
  try { text = fs.readFileSync(argv[0], 'utf8'); } catch (e) { return stop(`決定の記録 ${argv[0]} を読めない(${e.code ?? e.message})`, 'ファイルのパスと権限を確かめてから、もう一度実行する。'); }
  process.stdout.write(JSON.stringify(parseDecisions(text), null, 2) + '\n');
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
