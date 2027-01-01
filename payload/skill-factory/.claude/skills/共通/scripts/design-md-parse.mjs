#!/usr/bin/env node
// 目的: DESIGN.md の front matter を読み、トークンの値を作る部品。checking-ui-against-design-md の read-design-md.mjs と generating-design-md-and-system-html の build-html.mjs が使う
// 引数: なし(部品)
// 読むもの: 共通/scripts/決まり/まとめ.sql/front matterの読めない行.sql (読めない行があるかと、そのときの文)
// 書くもの: なし
// 終了コード: なし

import { fileURLToPath } from 'node:url';
import { judgeSync } from './shared/確かめる.mjs';

// トークンとして書き出すキー。
export const TOKEN_KEYS = ['colors', 'typography', 'rounded', 'spacing', 'components', 'motion'];
// typography の名前付きのトークンごとに書き出すキー。
export const TYPO_PROPS = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing'];
const NONE = 'なし';

// front matter の 1 つの値の文字の並びを、引用符を外した文字列にする。
function scalar(raw) {
  const v = raw.trim();
  // 「"…"」と「'…'」は YAML の引用なので、中身だけを値にする。
  const q = v.match(/^"(.*)"$/) || v.match(/^'(.*)'$/);
  if (q) return q[1];
  if (v === '{}') return {};
  if (v === '[]') return [];
  return v;
}

// 行の末尾の「 # …」の注記を外す。引用符の中の「#」(色の値の "#0017C1")は値なので残す。
export function stripComment(text) {
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") quote = c;
    // YAML の注記は、行の頭か空白の後ろの「#」から始まる。
    else if (c === '#' && (i === 0 || /\s/.test(text[i - 1]))) return text.slice(0, i).trimEnd();
  }
  return text;
}

// front matter の YAML を、字下げで入れ子を決める小さな読み方で読む。YAML の部品を入れないので、Google の仕様の front matter が使う形(入れ子の対応、「- 」で始まる対応の並び、1 行の値と、字下げした続きの行、| と > の複数行の値、行の末尾の注記)だけを読む。
// 読めない行があるときは、その行の番号(ファイルの 1 行目から数える)を持つ誤りを投げる。
export function parseFrontMatter(lines, firstLine) {
  const items = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    // 空の行と「#」で始まる注記の行は、値を持たないので読み飛ばす。
    if (raw.trim() === '' || /^\s*#/.test(raw)) continue;
    items.push({ indent: raw.match(/^ */)[0].length, text: stripComment(raw.trim()), raw: raw.trim(), no: firstLine + i, index: i });
  }
  let pos = 0;
  // 読んだ行ごとの事実を、読んだ順に積む。どの行が読めないかと、止まる文は、決まり/まとめ.sql/front matterの読めない行.sql が決める
  const seen = [];
  const note = (it, facts) => seen.push({ 番号: String(it.no), 文: it.text, ...facts });
  function block(indent) {
    const first = items[pos];
    if (first.text.startsWith('- ')) {
      const list = [];
      while (pos < items.length && items[pos].indent === indent && items[pos].text.startsWith('- ')) {
        const it = items[pos];
        const rest = it.text.slice(2);
        // 「- <キー>: <値>」の並びの 1 件は、「- 」のあとの字下げで続くキーを、同じ対応に入れる。
        if (/^[^:]+:(\s|$)/.test(rest)) {
          const inner = indent + 2;
          items[pos] = { ...it, indent: inner, text: rest };
          list.push(map(inner));
        } else {
          pos++;
          list.push(scalar(rest));
        }
      }
      return list;
    }
    return map(indent);
  }
  function map(indent) {
    const out = {};
    while (pos < items.length && items[pos].indent === indent) {
      const it = items[pos];
      // 「<キー>: <値>」か「<キー>:」の行だけを読む。キーは、引用符で囲んでもよい。
      const m = it.text.match(/^("[^"]*"|'[^']*'|[^:]+?)\s*:(?:\s+(.*))?$/);
      const item = it.text.startsWith('- ');
      note(it, { 分けた: m !== null, 並び: item });
      // キーと値に分けられない行と「- 」の行は、値を作らずに次の行へ進む
      if (!m || item) { pos++; continue; }
      const key = scalar(m[1]);
      const value = m[2] === undefined ? '' : m[2];
      pos++;
      // 「|」と「>」は複数行の値なので、字下げが深い行を値として集める。
      if (/^[|>][-+]?$/.test(value.trim())) {
        const body = [];
        // 複数行の値の中の「#」は文字なので、注記を外す前の行を使う。
        while (pos < items.length && items[pos].indent > indent) body.push(items[pos++].raw);
        out[key] = body.join(value.trim().startsWith('|') ? '\n' : ' ');
      } else if (value.trim() !== '') {
        // 1 行の値のあとの、字下げが深い行は、YAML の折り返した値の続きなので、空白でつないで 1 つの値にする。
        const parts = [value];
        while (pos < items.length && items[pos].indent > indent) parts.push(items[pos++].text);
        out[key] = scalar(parts.join(' '));
      }
      else if (pos < items.length && items[pos].indent > indent) out[key] = block(items[pos].indent);
      else if (pos < items.length && items[pos].indent === indent && items[pos].text.startsWith('- ')) out[key] = block(indent);
      else out[key] = '';
    }
    return out;
  }
  const result = items.length === 0 ? {} : map(items[0].indent);
  if (pos < items.length) note(items[pos], { 読み残し: true });
  const { 文 } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/front matterの読めない行.sql', import.meta.url)), inputs: { 行: { 中身: seen } } }).出す物;
  if (文 !== null) throw new Error(文);
  return result;
}

// ファイルの文から、front matter の行と、front matter のあとの本文の最初の行の番号(0 から)を出す。front matter がないときは null。
export function splitFrontMatter(fileLines) {
  // ファイルの先頭の BOM は、「---」の行を見分ける前に外す。
  const head = (fileLines[0] ?? '').replace(/^\uFEFF/, '');
  if (head.trim() !== '---') return null;
  const end = fileLines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end < 0) return null;
  return { lines: fileLines.slice(1, end), bodyStart: end + 1 };
}

// front matter の対応から、トークンの値を作る。front matter にないキーと、omitted にあるキーだけを「なし」にし、ほかは書かれた値をそのまま読む。
export function tokensOf(fm) {
  const omitted = (Array.isArray(fm.omitted) ? fm.omitted : []).map((o) => (o && typeof o === 'object' ? String(o.section ?? '') : String(o))).filter(Boolean);
  const tokens = {};
  for (const key of TOKEN_KEYS) {
    const v = fm[key];
    if (v === undefined || omitted.includes(key)) { tokens[key] = NONE; continue; }
    if (key === 'typography' && v && typeof v === 'object' && !Array.isArray(v)) {
      // 名前付きのトークンごとに、5 つのキーのうち front matter にないキーを「なし」にする。
      tokens[key] = Object.fromEntries(Object.entries(v).map(([name, t]) => [name, Object.fromEntries(TYPO_PROPS.map((p) => [p, t && typeof t === 'object' && t[p] !== undefined ? t[p] : NONE]))]));
    } else tokens[key] = v;
  }
  return tokens;
}

// front matter のあとの本文から、節の見出し、規則の見出し、規則の塊を読む。rowNames は読む行の頭の語、deleted は消した規則の見出しの文。rows は、塊にあった行の頭の語を、出た順に(同じ語が 2 行あれば 2 つ)持つ
export function readRuleBlocks(fileLines, bodyStart, { rowNames, deleted }) {
  const heads = [];
  const rules = [];
  const headings = [];
  let section = '';
  let sectionTitle = '';
  let current = null;
  // コードブロックを開いた囲みの文字(``` か ~~~)。空のときは、コードブロックの外。
  let fence = '';
  for (let i = bodyStart; i < fileLines.length; i++) {
    // 見出しは、行の頭から始まる「## 」「### 」だけとする。行の後ろの空白と改行の文字だけを除く。
    const line = fileLines[i].trimEnd();
    // コードブロックの中の「## 」「### 」の行は、例として書いた文なので、見出しとして読まない。囲みは、開いたときと同じ文字で閉じる。
    const mark = line.match(/^(```|~~~)/);
    if (mark) { fence = fence === '' ? mark[1] : (fence === mark[1] ? '' : fence); continue; }
    if (fence !== '') continue;
    // 「## 」の見出しだけを節とする。「### 」は 3 つ目の字が空白でないので当たらない。
    const sec = line.match(/^##\s+(.+)$/);
    if (sec) {
      const title = sec[1].trim();
      // 規則の番号の頭の語と比べるため、見出しの最初の語を節とする(## Elevation & Depth は Elevation)。
      section = title.split(/\s+/)[0];
      sectionTitle = title;
      current = null;
      headings.push({ title, line: i + 1 });
      continue;
    }
    // 形の違う見出しも中止の理由に出すため、「### <語>-<数字>: 」で始まる見出しをすべて規則の見出しとして拾い、拾ったあとで形を確かめる。
    const head = line.match(/^###\s+(\S+?)-(\d+): (.*)$/);
    if (head) {
      const [, word, num, rest] = head;
      const id = `${word}-${num}`;
      heads.push({ line: i + 1, 文: line, word, num, section });
      const ruleText = rest.trim();
      // 消した規則の番号は、今の DESIGN.md にない番号として扱うため、規則の一覧に入れない。
      if (ruleText === deleted) { current = null; continue; }
      // 合格の例と違反の例の行がないときの値は、「なし」とする。
      current = { id, section, section_title: sectionTitle, line: i + 1, text: ruleText, quote: '', weight: '直す', where: 'コードと画面', pass_example: NONE, fail_example: NONE, scope: NONE, rows: [] };
      rules.push(current);
      continue;
    }
    // 規則の見出しでないほかの見出し(「# 」の題名や「#### 」)の下の行を、前の規則の塊の行として読まないため、いま読んでいる規則を空にする。
    if (/^#{1,6}\s/.test(line)) { current = null; continue; }
    if (!current) continue;
    // 規則の塊の行は「- <頭の語>: <値>」の形なので、頭の語で行の種類を見分ける。
    // 塊の行は、字下げしていても読む。
    const row = line.trim().match(/^-\s*([^:]+?)\s*:\s*(.*)$/);
    if (!row || !rowNames.includes(row[1])) continue;
    current.rows.push(row[1]);
    const value = row[2].trim();
    // 重さは、行があるときは書かれた値をそのまま読む。行がないときだけ、既定の「直す」のままにする。
    if (row[1] === '重さ') current.weight = value;
    // 出典の行「S3 <ファイル> 「<引用>」」から、いちばん外の「」の中を引用とする。引用の中の「」も残す。
    if (row[1] === '出典') current.quote = value.match(/「(.*)」\s*$/)?.[1] ?? '';
    // 行があるときは書かれた値をそのまま読み、行がないときだけ既定の値のままにする。
    if (row[1] === '確かめる場所') current.where = value;
    if (row[1] === '合格の例') current.pass_example = value;
    if (row[1] === '違反の例') current.fail_example = value;
    if (row[1] === '決まりの対象') current.scope = value;
  }
  return { headings, heads, rules };
}
