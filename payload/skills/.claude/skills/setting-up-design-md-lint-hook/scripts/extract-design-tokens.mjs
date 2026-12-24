#!/usr/bin/env node
// 目的: DESIGN.md の front matter の値(colors、rounded、spacing、typography の fontSize)と、本文の規則の塊(番号、見出しの行、重さ、確かめる場所)を JSON にし、確かめる場所に「コード」を持つ規則を候補に仕分ける
// 引数: "<DESIGN.md のパス>" "<値と規則の JSON を書くパス>"
// 読むもの: 引数の DESIGN.md、references/値.schema.json
// 書くもの: 値と規則の JSON。止まるときは標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行
// 終了コード: 0 は読めた。1 は front matter がないか、結果の JSON が形のファイルに合わない(例: 値が空のトークンがある)か、結果の JSON を書けない。2 は引数の誤りか、読めないファイル
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { writeJson } from './guard-shape.mjs';
import { runMain, stop } from './stop-with-reason.mjs';

// YAML の値は引用符で囲んでも囲まなくても同じ値なので、比べられるように、両端の同じ引用符だけを除く
const unquote = (s) => s.trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');

// front matter(先頭の --- から次の --- まで)の字下げの入れ子を、キーと値の対応にする。値の中の # は注釈にしない(色の値のため)
export function parseFrontMatter(text) {
  const lines = text.split('\n');
  if (lines[0].trim() !== '---') return null;
  const end = lines.indexOf('---', 1);
  if (end < 0) return null;
  const root = {};
  const stack = [{ indent: -1, obj: root }];
  for (const raw of lines.slice(1, end)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;
    // 値の中にもコロンと # があるので、値を途中で切らないように、最初のコロンだけで分ける
    const m = raw.trim().match(/^([^:]+):\s*(.*)$/);
    if (!m) continue;
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack[stack.length - 1].obj;
    if (m[2] === '') { const child = {}; parent[unquote(m[1])] = child; stack.push({ indent, obj: child }); }
    else parent[unquote(m[1])] = unquote(m[2]);
  }
  return { values: root, bodyStart: end + 1 };
}

// 本文を「### 番号: 文」の塊に分け、行「重さ」と行「確かめる場所」を取る。見出しの行番号は 1 始まり
export function parseRules(text, bodyStart) {
  const lines = text.split('\n');
  const rules = [];
  let cur = null;
  for (let i = bodyStart; i < lines.length; i++) {
    // 規則でない「###」の小見出しを規則に数えないために、「頭の語-2 桁以上の番号: 規則の文」の形の見出しだけを、規則の塊の始まりにする
    const h = lines[i].match(/^### ([A-Za-z]+-\d{2,}): (.+)$/);
    // 次の節の行を前の規則の行として読まないために、節の見出し(# か ##)でも塊を終える
    if (h || /^##? /.test(lines[i])) { cur = null; }
    if (h) {
      if (h[2].startsWith('(消した規則)')) continue;
      // 行「重さ」か行「確かめる場所」がない塊は、値を「なし」にする(形のファイルが空の文字列を許さないため)
      cur = { 番号: h[1], 見出し: lines[i], 行: i + 1, 重さ: 'なし', 確かめる場所: 'なし' };
      rules.push(cur);
      continue;
    }
    if (!cur) continue;
    // 塊には例や出典の行もあり、文の途中に同じ語が出るので、行の頭が項目の名前の行だけを読む
    const w = lines[i].match(/^- 重さ: (.+)$/);
    const p = lines[i].match(/^- 確かめる場所: (.+)$/);
    if (w) cur.重さ = w[1].trim();
    if (p) cur.確かめる場所 = p[1].trim();
  }
  return rules.map((r) => ({ ...r, 候補: r.確かめる場所.includes('コード') }));
}

export function extract(text) {
  const fm = parseFrontMatter(text);
  if (!fm) return null;
  const v = fm.values;
  const fontSize = {};
  for (const [name, t] of Object.entries(v.typography || {})) if (t && typeof t === 'object' && t.fontSize) fontSize[name] = t.fontSize;
  const flat = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, x]) => typeof x === 'string'));
  return { トークン: { colors: flat(v.colors), rounded: flat(v.rounded), spacing: flat(v.spacing), fontSize }, 規則: parseRules(text, fm.bodyStart) };
}

function main() {
  const [file, out] = process.argv.slice(2);
  if (!out) stop(2, '引数が 2 つない', 'DESIGN.md のパスと、値と規則の JSON を書くパスを渡す');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { stop(2, `${file} を読めない(${e.message})`, 'DESIGN.md のパスと、読む権限があるかを確かめてから、もう一度実行する'); }
  const r = extract(text);
  if (!r) stop(1, `${file} が front matter(先頭の --- から次の --- まで)を持たない`, 'DESIGN.md を、スキル generating-design-md-and-system-html で作り直してから、もう一度実行する');
  writeJson('値', out, r);
}
// リンクを通ったパスで実行しても動くように、実体のパスで、直接の実行かを見分ける
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main, 'DESIGN.md を読めるかを確かめてから、もう一度実行する');
