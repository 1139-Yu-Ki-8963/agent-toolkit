#!/usr/bin/env node
// 目的: 実行者が書いた判断の結果.json を、形、つながり、閉じた選択肢、DESIGN.md の根拠の引用、単位の抜けで確かめる。決まらないが選ばれたときは、止まる
// 引数: "<仕分け結果.json>" "<判断の結果.json>" "<DESIGN.md のパス>"
// 読むもの: 引数の 3 ファイル。形とつながりの確かめは、同じフォルダの check-shape.mjs と check-links.mjs を呼ぶ(つながりの基準フォルダは、判断の結果.json があるフォルダ)
// 書くもの: なし(外れを 1 件 1 行で標準エラーに出す)
// 終了コード: 0 は合格。1 は外れ(直し方を標準エラーに出す)。2 は引数の誤りか、読めないファイル。3 は実行者が「決まらない」を選んだ(中止)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StopError, guardLinks, guardShape, main, norm, readShaped, readText } from './common.mjs';

const GROUP_PREFIX = { color: 'colors.', radius: 'rounded.', spacing: 'spacing.', 'font-size': 'typography.' };

export function check({ sorted, judged, designText }) {
  const problems = [];
  const undecided = [];
  const lines = designText.split('\n');
  const units = new Map(sorted.単位.map((u) => [u.単位, u]));
  const rulesSet = new Set(sorted.規則の候補);
  const tokenSet = new Set(sorted.トークンの候補);
  const needWrite = sorted.単位.filter((u) => u.状態 === '書き戻す').map((u) => u.単位);
  const needMove = sorted.単位.filter((u) => u.状態 === '機械へ移す').map((u) => u.単位);
  const evidenceProblem = (e, where) => {
    if (e.ファイル !== 'DESIGN.md') return `${where}: 根拠のファイルが DESIGN.md でない`;
    const line = lines[e.行 - 1];
    return line !== undefined && norm(line).includes(norm(e.引用)) ? null : `${where}: DESIGN.md の ${e.行} 行目に引用「${norm(e.引用).slice(0, 30)}」がない`;
  };
  const oneLine = (s, where) => { if (/\n/.test(s) || s.length > 200) problems.push(`${where}: 1 行で 200 字以内の文にする`); };

  for (const [list, expected, label] of [[judged.書き戻し, needWrite, '書き戻し'], [judged.写し先, needMove, '写し先']]) {
    const seen = list.map((j) => j.単位);
    for (const u of expected) if (!seen.includes(u)) problems.push(`${label}: 単位 ${u} の判断がない。直し方: 単位 ${u} の項目を追加する`);
    for (const u of seen) {
      if (!expected.includes(u)) problems.push(`${label}: 単位 ${u} は、状態が ${label === '書き戻し' ? '書き戻す' : '機械へ移す'} の単位でない。直し方: その項目を消す`);
      if (seen.indexOf(u) !== seen.lastIndexOf(u)) problems.push(`${label}: 単位 ${u} が 2 件以上ある。直し方: 1 件にする`);
    }
  }
  for (const j of judged.書き戻し) {
    const u = units.get(j.単位);
    if (!u) continue;
    const where = `書き戻し ${j.単位}`;
    if (j.原因の規則の番号 === '決まらない') { undecided.push(where); continue; }
    if (j.原因の規則の番号 !== 'なし' && !rulesSet.has(j.原因の規則の番号)) problems.push(`${where}: 原因の規則の番号 ${j.原因の規則の番号} が規則の候補にない。直し方: 仕分け結果の規則の候補の 1 つか、なしにする`);
    if (u.既にある規則の番号 && j.原因の規則の番号 !== u.既にある規則の番号) problems.push(`${where}: 原因の規則の番号が ${u.既にある規則の番号} でない(指摘の規則の番号が DESIGN.md にあるので、スクリプトが決めた値)。直し方: ${u.既にある規則の番号} にする`);
    if (j.原因の規則の番号 !== 'なし') {
      if (j.根拠 === null) { if (!u.既にある規則の番号) problems.push(`${where}: 根拠がない。直し方: DESIGN.md の規則の見出しの行を、ファイルと行と引用で書く`); } else {
        const p = evidenceProblem(j.根拠, where);
        if (p) problems.push(p);
        else if (!norm(lines[j.根拠.行 - 1]).includes(j.原因の規則の番号)) problems.push(`${where}: 根拠の行に規則の番号 ${j.原因の規則の番号} がない。直し方: 規則の見出しの行を引用する`);
      }
    }
    if (j.原因の規則の番号 === 'なし' && u.既にある規則の番号) problems.push(`${where}: 既にある規則 ${u.既にある規則の番号} があるのに、なしとしている`);
    for (const t of j.トークン) if (!tokenSet.has(t)) problems.push(`${where}: トークン ${t} がトークンの候補にない。直し方: 仕分け結果のトークンの候補から選ぶ`);
    oneLine(j.規則の文, `${where} の規則の文`);
    oneLine(j.合格の例, `${where} の合格の例`);
  }
  for (const j of judged.写し先) {
    const where = `写し先 ${j.単位}`;
    if (j.写し先 === '決まらない') { undecided.push(where); continue; }
    const p = evidenceProblem(j.根拠, where);
    if (p) problems.push(p);
    const u = units.get(j.単位);
    if (u && !norm(lines[j.根拠.行 - 1] ?? '').includes(u.既にある規則の番号 ?? '\u0000')) problems.push(`${where}: 根拠の行に規則の番号 ${u.既にある規則の番号} がない。直し方: 規則の見出しの行を引用する`);
    const writes = !['なし'].includes(j.写し先);
    if (writes && j.規則の文 === null) problems.push(`${where}: 写し先が ${j.写し先} なのに規則の文がない。直し方: 値を限る形の 1 文を書く`);
    if (!writes && j.規則の文 !== null) problems.push(`${where}: 写し先がなしなのに規則の文がある。直し方: 規則の文を null にする`);
    if (writes && j.規則の文 !== null) {
      oneLine(j.規則の文, `${where} の規則の文`);
      const fits = j.写し先 === 'inline-style' ? j.規則の文.includes('style 属性') : [...tokenSet].some((t) => t.startsWith(GROUP_PREFIX[j.写し先]) && j.規則の文.includes(t));
      if (!fits) problems.push(`${where}: 規則の文が写し先 ${j.写し先} の形でない。直し方: ${j.写し先 === 'inline-style' ? '語「style 属性」' : `${GROUP_PREFIX[j.写し先]} で始まるトークンの名前`}を文に入れる`);
    }
  }
  return { problems, undecided };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(() => {
    const args = process.argv.slice(2);
    if (args.length !== 3) throw new StopError(2, '引数が足りない', 'node check-judgement.mjs "<仕分け結果.json>" "<判断の結果.json>" "<DESIGN.md のパス>" の形で実行する');
    const [sortedPath, judgedPath, designPath] = args.map((a) => path.resolve(a));
    guardShape('判断の結果', judgedPath);
    guardLinks('判断の結果', judgedPath, path.dirname(judgedPath));
    const { problems, undecided } = check({ sorted: readShaped('仕分け結果', sortedPath, '仕分け結果'), judged: readShaped('判断の結果', judgedPath, '判断の結果'), designText: readText(designPath, 'DESIGN.md') });
    if (undecided.length) throw new StopError(3, `実行者が決まらないを選んだ(${undecided.join('、')})`, '決まらない項目の材料(DESIGN.md と指摘の引用)を、ユーザーに見せて決めてもらうか、その単位を外してから、もう一度実行する');
    if (problems.length) throw new StopError(1, `判断の結果が外れている:\n${problems.join('\n')}`, '外れた項目を直して、もう一度確かめる');
  });
}
