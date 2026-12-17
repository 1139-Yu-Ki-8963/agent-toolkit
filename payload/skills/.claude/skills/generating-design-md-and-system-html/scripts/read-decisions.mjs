#!/usr/bin/env node
// 目的: step 2-2、step 4-1、step 6-2、step 6-3 が使う部品として、DESIGN.mdの決定の記録.json の項目「値」と項目「部品」を読み、値の決定(決定の番号、役割、トークンの名前、値、値の id、根拠、使われた回数、決めた日)と、部品の決定(決定の番号、タグ、まとまりの番号、作り、根拠、決めた日)にする。読めない項目は、problems に挙げる
// 引数: "<決定の記録.json のパス>"(標準出力に JSON)
// 読むもの: <決定の記録.json のパス>
// 書くもの: なし(標準出力だけ)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は出した。2 は呼び出しの誤りか、読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const BUILD_KINDS = ['基本', '変種', '画面専用', '使わない'];
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isText = (x) => typeof x === 'string' && x !== '';

// 作りの名前。種類の属性を持つ作りは「タグ[type=値].クラス.クラス」、持たない作りは「タグ.クラス.クラス」。
export function buildName({ tag, attr, classes }) {
  return `${String(tag).toLowerCase()}${attr === null || attr === undefined || attr === '' ? '' : `[type=${attr}]`}${(classes ?? []).map((c) => `.${c}`).join('')}`;
}

// 作りの名前から、タグと種類の属性とクラスを読む(構造を持たない作りに使う)。
export function parseBuildName(name) {
  const m = String(name).match(/^([^.[]+)(?:\[type=([^\]]*)\])?((?:\.[^.]+)*)$/);
  if (!m) return { tag: String(name), attr: null, classes: [] };
  return { tag: m[1], attr: m[2] ?? null, classes: m[3] ? m[3].slice(1).split('.') : [] };
}

// 根拠の組({ファイル、行、引用})。読めないときは undefined、なしのときは null。
function evidenceOf(x) {
  if (x === null) return null;
  if (!isObject(x) || !isText(x['ファイル']) || !Number.isInteger(x['行']) || typeof x['引用'] !== 'string') return undefined;
  return { file: x['ファイル'], line: x['行'], quote: x['引用'] };
}

export const evidenceJson = (e) => (e ? { ファイル: e.file, 行: e.line, 引用: e.quote } : null);

// 決定の記録の JSON(読み込み済みの値)から、値の決定と部品の決定を読む。形に合わない項目は、problems に入れる。
export function readDecisionItems(json) {
  const values = [];
  const parts = [];
  const problems = [];
  if (!isObject(json)) return { values, parts, problems: ['決定の記録が、JSON の組(オブジェクト)でない'] };
  for (const [key, label] of [['値', '値'], ['部品', '部品']]) if (!Array.isArray(json[key])) problems.push(`項目「${label}」が配列でない`);
  for (const [at, x] of (Array.isArray(json['値']) ? json['値'] : []).entries()) {
    const e = isObject(x) ? evidenceOf(x['根拠']) : undefined;
    const ok = isObject(x) && /^D\d+$/.test(x['決定の番号']) && isText(x['役割']) && isText(x['トークンの名前']) && typeof x['値'] === 'string' && isText(x['値の id']) && e !== undefined && Number.isInteger(x['使われた回数']) && isText(x['決めた日']);
    if (!ok) { problems.push(`項目「値」の ${at + 1} 件目が、決めた項目(決定の番号、役割、トークンの名前、値、値の id、根拠、使われた回数、決めた日)で読めない`); continue; }
    values.push({ id: x['決定の番号'], role: x['役割'], token: x['トークンの名前'], value: x['値'], valueId: x['値の id'], evidence: e, count: x['使われた回数'], date: x['決めた日'] });
  }
  for (const [at, x] of (Array.isArray(json['部品']) ? json['部品'] : []).entries()) {
    const e = isObject(x) ? evidenceOf(x['根拠']) : undefined;
    const list = isObject(x) && Array.isArray(x['作り']) ? x['作り'] : null;
    const builds = (list ?? []).map((b) => (isObject(b) && isText(b['作りの名前']) && isText(b['タグ']) && (b['種類の属性'] === null || typeof b['種類の属性'] === 'string') && Array.isArray(b['クラス']) && b['クラス'].every(isText) && BUILD_KINDS.includes(b['区分']) && typeof b['別のまとまりに移った'] === 'boolean'
      ? { build: b['作りの名前'], tag: b['タグ'], attr: b['種類の属性'], classes: b['クラス'], kind: b['区分'], moved: b['別のまとまりに移った'] }
      : null));
    const ok = isObject(x) && /^D\d+$/.test(x['決定の番号']) && isText(x['タグ']) && /^G\d+$/.test(x['まとまりの番号']) && list !== null && builds.every(Boolean) && e !== undefined && isText(x['決めた日']);
    if (!ok) { problems.push(`項目「部品」の ${at + 1} 件目が、決めた項目(決定の番号、タグ、まとまりの番号、作り、根拠、決めた日)で読めない`); continue; }
    parts.push({ id: x['決定の番号'], tag: x['タグ'], group: x['まとまりの番号'], builds, evidence: e, date: x['決めた日'] });
  }
  return { values, parts, problems };
}

// 決定の記録の本文(JSON の文字列)から、値の決定と部品の決定を読む。JSON として読めないときは、problems に挙げる。
export function parseDecisions(text) {
  let json;
  try { json = JSON.parse(text); } catch (e) { return { values: [], parts: [], problems: [`JSON として読めない(${String(e.message).split('\n')[0]})`] }; }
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

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
