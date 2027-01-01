#!/usr/bin/env node
// 目的: 規約の一式の 1 ファイルの全文に、変更の位置と規則の文の変更(追加する、直す、消す、新しい規約か節、並べ方の文の直し、新しい語の行)を当て、規則の番号を振り直し、規則への参照を置き換え、雛形の章「全スキル共通の決まり」のコードブロックの中身を取り出す部品。find-references.mjs、check-result.mjs、show-plan.mjs、apply-change.mjs が import して使う
// 引数: なし(ほかのスクリプトが import する)
// 読むもの: なし(呼ぶ元が渡した全文と JSON の値だけを使う)
// 書くもの: なし
// 終了コード: なし(import されるだけで、単独では実行しない)
import fs from 'node:fs';

export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
export const readJsonIf = (file) => (fs.existsSync(file) ? readJson(file) : null);

// 置き場のファイルの名前から、入力の一覧の欄「規約の一式のパス」のキーを決める
export const FILE_KEYS = ['規約集', '雛形の規約集', '雛形', '完成例'];

// 全文を行の配列にする。末尾の改行は、join で戻す
export const toLines = (text) => text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
export const fromLines = (lines) => lines.join('\n') + '\n';

const RULE_HEADING = /^### 規則(\d+)-(\d+):/;
const RULE_SET_HEADING = /^## 規約(\d+):/;

// コードブロックの中の行を見出しと読まないために、行ごとにコードブロックの中かを返す
export function fenceMap(lines) {
  const inside = [];
  let fence = null;
  for (const l of lines) {
    const m = l.match(/^(`{3,})/);
    if (fence === null && m) { fence = m[1]; inside.push(true); continue; }
    if (fence !== null && l.startsWith(fence) && l.trim() === fence) { inside.push(true); fence = null; continue; }
    inside.push(fence !== null);
  }
  return inside;
}

// 位置({行の番号, 引用})が、その行の文字(前後の空白を除く)と一致するかを返す
export function anchorOk(lines, pos) {
  if (!pos || !Number.isInteger(pos.行の番号) || pos.行の番号 < 1 || pos.行の番号 > lines.length) return false;
  return lines[pos.行の番号 - 1].trim() === String(pos.引用 ?? '').trim();
}

// 規則の見出しの行(0 から数えた番号)から、規則の終わりの行(次の見出しの前の、空でない最後の行)を返す
export function ruleEnd(lines, start) {
  const inside = fenceMap(lines);
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (!inside[i] && /^#{1,6} /.test(lines[i])) break;
    if (lines[i].trim() !== '') end = i;
  }
  return end;
}

const asLines = (v) => (Array.isArray(v) ? v : String(v).split('\n'));

// 変更の位置と規則の文から、置き場のファイルへの編集の一覧({start, del, ins})を作る。start は 0 から数えた行
export function placementEdits(lines, position, ruleText) {
  const n = position.位置.行の番号 - 1;
  const text = ruleText === 'なし' ? [] : asLines(ruleText);
  const edits = [];
  const kind = position.変更の種類;
  const form = position.形;
  if (kind === '追加する') {
    const block = [];
    const nw = position.新しい規約か節;
    if (nw && nw !== 'なし') block.push('', nw.見出し, '', nw.場面の文);
    if (form === '規則' || (nw && nw !== 'なし')) block.push('');
    block.push(...text);
    edits.push({ start: n + 1, del: 0, ins: block });
    const fix = position.並べ方の文の直し;
    if (fix && fix !== 'なし') edits.push({ start: fix.位置.行の番号 - 1, del: 1, ins: [fix.後の文] });
  } else if (form === '規則') {
    const end = ruleEnd(lines, n);
    if (kind === '直す') edits.push({ start: n, del: end - n + 1, ins: text });
    else {
      const withBlank = n > 0 && lines[n - 1].trim() === '';
      edits.push({ start: withBlank ? n - 1 : n, del: end - n + 1 + (withBlank ? 1 : 0), ins: [] });
    }
  } else {
    edits.push({ start: n, del: 1, ins: kind === '直す' ? text : [] });
  }
  return edits;
}

// 新しい語の行を、語の定義の表の位置の直後に追加する編集を作る
export const termEdit = (term) => ({ start: term.位置.行の番号, del: 0, ins: [term.行] });

// 編集を、下の行から順に当てる(上の行の番号がずれないようにするため)
export function applyEdits(lines, edits) {
  const out = [...lines];
  for (const e of [...edits].sort((a, b) => b.start - a.start)) out.splice(e.start, e.del, ...e.ins);
  return out;
}

// 規約の見出しと規則の見出しの番号を、並び順で 1 から空きなく振り直す
export function renumber(lines) {
  const inside = fenceMap(lines);
  let ruleSet = 0;
  let rule = 0;
  return lines.map((l, i) => {
    if (inside[i]) return l;
    if (RULE_SET_HEADING.test(l)) { ruleSet++; rule = 0; return l.replace(RULE_SET_HEADING, `## 規約${ruleSet}:`); }
    if (RULE_HEADING.test(l)) { rule++; return l.replace(RULE_HEADING, `### 規則${ruleSet}-${rule}:`); }
    return l;
  });
}

// 「規則「<前の観点>」」を「規則「<後の観点>」」に置き換える
export function replaceRefs(text, table) {
  let out = text;
  for (const row of table) out = out.split(`規則「${row.前}」`).join(`規則「${row.後}」`);
  return out;
}

// 観点の対応表を、変更の位置から作る。直すで、観点の文が変わるときだけ 1 行
export function viewpointTable(position) {
  const before = position.観点;
  const after = position.直したあとの観点;
  if (position.変更の種類 !== '直す' || !after || after === 'なし' || after === before) return [];
  return [{ 前: before, 後: after }];
}

// 雛形の全文から、章「全スキル共通の決まり」のコードブロックの中身を取り出す。ないときは null
export function commonRulesBlock(text) {
  const lines = toLines(text);
  const h = lines.findIndex((l) => l.trim() === '## 全スキル共通の決まり');
  if (h < 0) return null;
  const open = lines.findIndex((l, i) => i > h && /^````markdown/.test(l));
  if (open < 0) return null;
  const close = lines.findIndex((l, i) => i > open && l === '````');
  if (close < 0) return null;
  return fromLines(lines.slice(open + 1, close));
}

// 置き場が雛形の章「全スキル共通の決まり」かを返す
export const isCommonRules = (position) => position.置き場のファイル === '雛形' && /全スキル共通の決まり/.test(position.置く規約か節);

// 語の定義の表を持つ規約集のキー(置き場が雛形の規約集なら雛形の規約集、ほかは規約集)
export const termFileKey = (position) => (position.置き場のファイル === '雛形の規約集' ? '雛形の規約集' : '規約集');

// 置き場のファイルの、変更する範囲の今の文(直すと消すの前の文)。追加するときは「なし」
export function currentText(lines, position) {
  if (position.変更の種類 === '追加する') return 'なし';
  const n = position.位置.行の番号 - 1;
  if (position.形 === '規則') return lines.slice(n, ruleEnd(lines, n) + 1).join('\n');
  return lines[n];
}
