#!/usr/bin/env node
// 目的: 変更の位置と書き直し後の規則の文と参照の一覧から、規約の一式の書き換え後の全文(参照の置き換え、規則の挿入か置き換えか削除、新しい規約か節、規則の番号の振り直し、新しい語の行)と、書き戻すスキルのファイルの全文(参照の置き換えと、雛形の章「全スキル共通の決まり」を変えたときの全スキル共通の決まりの写し)と、決定の記録の表に 1 行を追加した設計書の全文と、消すときは 1 件を追加した消した規則の記録の全文を作り、今の中身と比べて違うファイルだけを、書く中身として一時フォルダの中に作り、書く先の一覧を出す(最終出力の置き場には書かない。書くのは実行者がファイルを書くツールで行う)。--承認 がないときは、書く中身を作らずに上書きするパスを出す
// 引数: "<一時フォルダのパス>" "<設計書のパス>" [--承認](設計書のパスの相対パスは、実行のフォルダから始める)
// 読むもの: <一時フォルダのパス>/入力の一覧.json、変更の位置.json、書き直し後の規則の文.json、参照の一覧.json(ないときは「なし」とする)、規約の一式の 4 ファイル、参照のあるファイル、スキルの一式の全スキル共通の決まり.md、<設計書のパス>、消すときは <設計書のパスのフォルダ>/消した規則の記録.md
// 書くもの: <一時フォルダのパス>/書く中身/<3 桁の番号>/<書く先のファイルの名前>(書く先ごとの全文)、<一時フォルダのパス>/書き換えの結果.json({"書く一覧": [{"書く先": 絶対パス, "中身": 絶対パス}](規約の一式、スキルのファイル、設計書、消した規則の記録の順), "変更なし": [パス]})と、標準出力に書く一覧の JSON。--承認 がないときは、標準出力に上書きするパスを 1 行に 1 つ。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書く中身を作った。1 は中止(読めない、書く中身を作れない、設計書に「決定の記録」の表がない)。2 は引数の誤り。4 は --承認 がなく、上書きするパスを標準出力に出した
import fs from 'node:fs';
import path from 'node:path';
import {
  readJson, readJsonIf, toLines, fromLines, FILE_KEYS, placementEdits, termEdit, applyEdits,
  renumber, replaceRefs, commonRulesBlock, isCommonRules, termFileKey,
} from './lib-change.mjs';

const stop = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(1);
};

const args = process.argv.slice(2);
const approved = args.includes('--承認');
const [tmp, design] = args.filter((a) => a !== '--承認');
if (!tmp || !design) {
  console.error('引数が足りない。node scripts/apply-change.mjs "<一時フォルダのパス>" "<設計書のパス>" [--承認] の形で実行してください。');
  process.exit(2);
}

let inputs; let position; let rule;
try {
  inputs = readJson(path.join(tmp, '入力の一覧.json'));
  position = readJson(path.join(tmp, '変更の位置.json'));
  rule = readJson(path.join(tmp, '書き直し後の規則の文.json'));
} catch (e) {
  stop(`${tmp} の入力の一覧.json、変更の位置.json、書き直し後の規則の文.json のどれかを読めない(${e.message.split('\n')[0]})。`, 'step 3-2 から案を作り直してから、もう一度実行する。');
}
const refs = readJsonIf(path.join(tmp, '参照の一覧.json')) ?? { 観点の対応表: 'なし', 参照のあるファイルの一覧: 'なし' };
const table = refs.観点の対応表 === 'なし' ? [] : refs.観点の対応表;
const refFiles = refs.参照のあるファイルの一覧 === 'なし' ? [] : refs.参照のあるファイルの一覧;
const ruleSetPaths = FILE_KEYS.map((k) => inputs.規約の一式のパス[k]);

// 読んだ今の中身と、書き換え後の全文
const current = new Map();
const next = new Map();
const unreadable = [];
const read = (p) => {
  if (current.has(p)) return current.get(p);
  try { const t = fs.readFileSync(p, 'utf8'); current.set(p, t); return t; } catch { unreadable.push(p); return null; }
};
const base = (p) => (next.has(p) ? next.get(p) : read(p));

// 1. 参照の修正
for (const p of refFiles) {
  const t = read(p);
  if (t !== null) next.set(p, replaceRefs(t, table));
}

// 2. 置き場のファイルと、語の定義の表を持つ規約集
const placePath = inputs.規約の一式のパス[position.置き場のファイル];
const termPath = inputs.規約の一式のパス[termFileKey(position)];
const placeText = base(placePath);
const termText = rule.新しい語 !== 'なし' && termPath !== placePath ? base(termPath) : null;
if (unreadable.length > 0) stop(`${[...new Set(unreadable)].join('、')} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。');

const edits = placementEdits(toLines(placeText), position, rule.規則の文);
if (rule.新しい語 !== 'なし' && termPath === placePath) edits.push(termEdit(rule.新しい語));
let placeLines = applyEdits(toLines(placeText), edits);
const renumbers = position.置き場のファイル !== '雛形' && position.変更の種類 !== '直す';
if (renumbers) placeLines = renumber(placeLines);
next.set(placePath, fromLines(placeLines));
if (termText !== null) next.set(termPath, fromLines(applyEdits(toLines(termText), [termEdit(rule.新しい語)])));

// 3. 雛形の章「全スキル共通の決まり」を変えたときは、全スキルの全スキル共通の決まり.md を写し直す
if (isCommonRules(position)) {
  const block = commonRulesBlock(next.get(placePath));
  if (block === null) stop(`${placePath} に章「全スキル共通の決まり」のコードブロックがない。`, '雛形の章「全スキル共通の決まり」の形を確かめてから、もう一度実行する。');
  for (const s of inputs.スキルの一式のファイルの一覧) {
    for (const f of s.ファイル) if (f.endsWith('/references/全スキル共通の決まり.md')) { read(f); next.set(f, block); }
  }
  if (unreadable.length > 0) stop(`${[...new Set(unreadable)].join('、')} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。');
}

// 4. 今の中身と比べる
const changed = [...next.keys()].filter((p) => current.get(p) !== next.get(p));
const same = [...next.keys()].filter((p) => current.get(p) === next.get(p));
if (!approved) {
  for (const p of changed) console.log(p);
  process.exit(4);
}

// 書く順: 規約の一式、スキルのファイル、設計書、消した規則の記録
const toWrite = [
  ...changed.filter((p) => ruleSetPaths.includes(p)).map((p) => [p, next.get(p)]),
  ...changed.filter((p) => !ruleSetPaths.includes(p)).map((p) => [p, next.get(p)]),
];

// 5. 設計書の決定の記録と、消した規則の記録
let designText;
try { designText = fs.readFileSync(design, 'utf8'); } catch { stop(`${design} を読めない。`, '設計書のパスと権限を確かめてから、もう一度実行する。'); }
const dl = toLines(designText);
const h = dl.findIndex((l) => /^#{1,6} .*決定の記録/.test(l));
let last = -1;
if (h >= 0) {
  for (let i = h + 1; i < dl.length; i++) {
    if (/^#{1,6} /.test(dl[i])) break;
    if (dl[i].startsWith('|')) last = i;
    else if (last >= 0 && dl[i].trim() !== '') break;
  }
}
if (last < 0) stop(`${design} に「決定の記録」の表がない。`, '設計書に「決定の記録」の表を作ってから、もう一度実行する。');
dl.splice(last + 1, 0, rule.決定の記録の行);
const designOut = [[design, fromLines(dl)]];

if (position.変更の種類 === '消す') {
  const recPath = path.join(path.dirname(design), '消した規則の記録.md');
  let recText;
  try { recText = fs.readFileSync(recPath, 'utf8'); } catch { stop(`${recPath} を読めない。`, '消した規則の記録のパスと権限を確かめてから、もう一度実行する。'); }
  const r = rule.消した規則の記録;
  const entry = [
    `### ${r.消した日} ${r.規約集と観点}`,
    '',
    '- 消した規則の原文:',
    ...String(r.原文).split('\n').map((l) => `  > ${l}`),
    `- 理由: ${r.理由}`,
    `- 根拠にした事実: ${r.根拠にした事実}`,
    `- 置き換え先: ${r.置き換え先}`,
    `- 決めた人: ${r.決めた人}`,
  ];
  // 章「記録」の末尾(次の「## 」の見出しの前か、ファイルの末尾)に追加する
  const rl = toLines(recText);
  const rh = rl.findIndex((l) => /^## 記録/.test(l));
  let end = rl.length;
  if (rh >= 0) for (let i = rh + 1; i < rl.length; i++) if (/^## /.test(rl[i])) { end = i; break; }
  while (end > 0 && rl[end - 1].trim() === '') end--;
  rl.splice(end, 0, '', ...entry);
  designOut.push([recPath, fromLines(rl)]);
}
toWrite.push(...designOut);

// 6. 書く中身を一時フォルダの中に作り、書く先と一時フォルダの中のパスの組の一覧を出す(最終出力の置き場には書かない)
const contentDir = path.join(tmp, '書く中身');
const list = [];
try {
  fs.rmSync(contentDir, { recursive: true, force: true });
  toWrite.forEach(([p, t], i) => {
    const c = path.join(contentDir, String(i + 1).padStart(3, '0'), path.basename(p));
    fs.mkdirSync(path.dirname(c), { recursive: true });
    fs.writeFileSync(c, t);
    list.push({ 書く先: path.resolve(p), 中身: path.resolve(c) });
  });
  fs.writeFileSync(path.join(tmp, '書き換えの結果.json'), JSON.stringify({ 書く一覧: list, 変更なし: same }, null, 2) + '\n');
} catch (e) {
  stop(`${tmp} の中に書く中身を作れない(${e.message.split('\n')[0]})。`, '一時フォルダの権限と空きを確かめてから、もう一度実行する。');
}
console.log(JSON.stringify(list, null, 2));
