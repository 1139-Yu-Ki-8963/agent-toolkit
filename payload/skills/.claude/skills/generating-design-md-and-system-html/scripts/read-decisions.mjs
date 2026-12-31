#!/usr/bin/env node
// 目的: build-design-md.mjs、build-html.mjs が使う部品として、DESIGN.mdの決定の記録.json の項目「値」と項目「部品」と、画面で測った見た目を使うと選んだ記録だけが持つ項目「画面に出た部品の見た目」を読み、値の決定(決定の番号、値の使いみち、トークンの名前、値、値の内容の番号、根拠、使われた回数、決めた日)と、部品の決定(決定の番号、タグ、まとまりの内容の番号、作り(部品の内容の番号を持つ)、根拠、決めた日)にし、画面の見た目の現状調査結果があるときは、まとまりの内容の番号から通し番号(G001)を引く。形の確かめは、check-inputs.mjs が先に行う
// 引数: "<決定の記録.json のパス>"(標準出力に JSON)
// 読むもの: <決定の記録.json のパス>
// 書くもの: なし(標準出力だけ)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は出した。2 は呼び出しの誤りか、読めない
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fillRecordIds } from '../../共通/scripts/record-ids.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { buildName } from '../../共通/scripts/build-name.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// 作りの名前。種類の属性を持つ作りは「タグ[type=値].クラス.クラス」、持たない作りは「タグ.クラス.クラス」。
export { buildName };

// 作りの名前から、タグと種類の属性とクラスを読む(構造を持たない作りに使う)。
export function parseBuildName(name) {
  const m = String(name).match(/^([^.[]+)(?:\[type=([^\]]*)\])?((?:\.[^.]+)*)$/);
  if (!m) return { tag: String(name), attr: null, classes: [] };
  return { tag: m[1], attr: m[2] ?? null, classes: m[3] ? m[3].slice(1).split('.') : [] };
}

// 根拠の組({ファイル、行、引用})。なしのときは null。形は、形のファイルが確かめ済みとして読む。
const evidenceOf = (x) => (x === null ? null : { file: x['ファイル'], line: x['行'], quote: x['引用'] });

// 見た目の 10 の欄の名前。決定の記録の項目「画面に出た部品の見た目」の欄「見た目」が持つ。
export const LOOK_FIELDS = ['背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み'];
export const evidenceJson = (e) => (e ? { ファイル: e.file, 行: e.line, 引用: e.quote } : null);

// 前の版の決定の記録の値の決定の欄「役割」を、「値の使いみち」として読み替え、項目に識別と番号がないときは record-ids.mjs で付ける前処理。形のファイルの検査の前に呼ぶ。欄の並びは変えない。新しい欄を持つ記録は、そのまま返す。
export function migrateRecord(json) {
  const rename = (x) => (isObject(x) && '役割' in x && !('値の使いみち' in x) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k === '役割' ? '値の使いみち' : k, v])) : x);
  return fillRecordIds(isObject(json) && Array.isArray(json['値']) ? { ...json, 値: json['値'].map(rename) } : json);
}

// 決定の記録の JSON(読み込み済みで、形のファイルの確かめを通った値)から、値の決定と部品の決定を読む。前の版の記録の欄は、migrateRecord で読み替えてから読む。部品の決定の group は、初めはまとまりの内容の番号(g- で始まる)とし、通し番号(G001)は withGroupNumbers が画面の見た目の現状調査結果から引く。
export function readDecisionItems(rawJson) {
  const json = migrateRecord(rawJson);
  const values = (json['値'] ?? []).map((x) => ({ id: x['決定の番号'], role: x['値の使いみち'], token: x['トークンの名前'], value: x['値'], contentId: x['値の内容の番号'], evidence: evidenceOf(x['根拠']), count: x['使われた回数'], date: x['決めた日'] }));
  const parts = (json['部品'] ?? []).map((x) => ({
    id: x['決定の番号'],
    tag: x['タグ'],
    groupContentId: x['まとまりの内容の番号'],
    group: x['まとまりの内容の番号'],
    builds: x['作り'].map((b) => ({ build: b['作りの名前'], tag: b['タグ'], attr: b['種類の属性'], classes: b['クラス'], kind: b['区分'], moved: b['別のまとまりに移った'], contentId: b['部品の内容の番号'] })),
    evidence: evidenceOf(x['根拠']),
    date: x['決めた日'],
  }));
  // 画面で測った見た目の決定。画面で測った見た目を使うと選んだ記録だけが、項目「画面に出た部品の見た目」を持つ。
  const looks = (json['画面に出た部品の見た目'] ?? []).map((x) => ({
    id: x['決定の番号'], use: x['使いみち'], std: x['標準のタグ'], tag: x['タグ'], classes: x['クラス'], attr: x['種類の属性'], build: x['作りの名前'], number: x['見た目の番号'], look: x['見た目'], count: x['回数'], screens: x['画面のパス'], css: (x['決めているcss'] ?? []).map((c) => ({ file: c['ファイル'], kind: c['種類'] })), date: x['決めた日'],
  }));
  return { values, parts, looks };
}

// 部品の決定の group を、画面の見た目の現状調査結果の部品のまとまりの通し番号(G001)にする。まとまりが見つからないときは、内容の番号のままにする。
export function withGroupNumbers(decisions, inventory) {
  const byContent = new Map((inventory?.['部品のまとまり'] ?? []).map((g) => [g['内容の番号'], g.id]));
  for (const p of decisions.parts) p.group = byContent.get(p.groupContentId) ?? p.groupContentId;
  return decisions;
}

// 部品のまとまりの並べ方。通し番号(G001)は数の順、通し番号でないものは後ろに文字の順で並べる。
export const groupRank = (g) => (/^G\d+$/.test(g) ? Number(g.slice(1)) : Infinity);
export const compareGroups = (a, b) => groupRank(a) - groupRank(b) || (a < b ? -1 : a > b ? 1 : 0);

// 決定の記録の本文(JSON の文字列。形の確かめ済み)から、値の決定と部品の決定を読む。inventory(画面の見た目の現状調査結果の中身)があるときは、部品の決定の group を通し番号にする。JSON として読めないときは、problems に挙げる。
export function parseDecisions(text, inventory = null) {
  let json, said = '';
  let 読めた = true;
  try { json = JSON.parse(text); } catch (e) { 読めた = false; said = String(e.message).split('\n')[0]; }
  // 読めた値を使うかと、使わないときの文は、決まり/まとめ.sql/入力の確かめ.sql が決める。誤りの文は SQL を通すと字が変わることがあるので、{文} の所にここで入れる
  const none = { 値: '' };
  const 本文 = { 中身: { 読めた, 型: Array.isArray(json) ? 'array' : json === null ? 'null' : typeof json } };
  const { 出す物 } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/入力の確かめ.sql', import.meta.url)), inputs: { 段: { 値: '本文' }, プロジェクト: none, 形の道: none, 決め直す: none, 調べ直す: none, 測り直す: none, 本文 } });
  const problems = 出す物.本文.map((p) => p.replace('{文}', () => said));
  if (problems.length) return { values: [], parts: [], looks: [], problems };
  return { ...withGroupNumbers(readDecisionItems(json), inventory), problems };
}

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); return 2; };
  if (argv.length !== 1) return stop('read-decisions.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/read-decisions.mjs" "<決定の記録.json のパス>" の形で、もう一度実行する。');
  let text;
  try { text = fs.readFileSync(argv[0], 'utf8'); } catch (e) { return stop(`決定の記録 ${argv[0]} を読めない(${e.code ?? e.message})`, 'ファイルのパスと権限を確かめてから、もう一度実行する。'); }
  process.stdout.write(JSON.stringify(parseDecisions(text), null, 2) + '\n');
  return 0;
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
