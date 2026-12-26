#!/usr/bin/env node
// 目的: step 3-2 で、プロジェクトの直下の DESIGN.md を読み、形(なし、前の版の形、front matter のトークンの形、文章の形)、name と description、DESIGN.md の sha256、出典の一覧(番号、題名、場所、version)、規則の見出し(頭の語、番号、規則の文、出典の番号と引用、消した規則か、部品の決定の番号)、頭の語ごとの最も大きい規則の番号(消した規則も数える)を決めて、一時フォルダの 既にある DESIGN.md.json に書く。前の版の形は、頭の語を今の形(色 は Colors など)に直して数える
// 引数: "<プロジェクトのフォルダ>" "<一時フォルダのパス>"
// 読むもの: <プロジェクトのフォルダ>/DESIGN.md(あるときだけ)、references/既にあるDESIGN.md.schema.json(check-data.mjs 経由)
// 書くもの: <一時フォルダのパス>/既にある DESIGN.md.json({"形", "name", "description", "sha256", "出典", "規則", "最大"})。標準出力に JSON の 1 行({"形", "出典": 件数, "規則": 件数})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた(DESIGN.md がないときも 0)。2 は呼び出しの誤りか、DESIGN.md を読めないか、書けない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMS, writeChecked } from './check-data.mjs';
import { PREFIXES } from './decision-record.mjs';

export const EXISTING_NAME = '既にある DESIGN.md.json';
// 前の版の形の頭の語と、今の形の頭の語。
const OLD_PREFIX = { 色: 'Colors', 文字組み: 'Typography', 余白とレイアウト: 'Layout', 動き: 'Motion', 部品: 'Components', アクセシビリティ: 'Accessibility' };
// 前の作り方の DESIGN.md は、規則を日本語の 6 つの節に置く。今の形として読むと規則が 0 件になるので、節の見出しで見分ける
const OLD_SECTION = /^##\s+(?:色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)\s*$/m;
// 節の見出しが変えられていても見分けるため、「色-01: 」のような前の番号を持つ規則の見出しでも見分ける
const OLD_RULE = /^###\s+(?:色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)-\d{2,}: /m;

// 値を囲む同じ引用符の組だけを除く
const unquote = (v) => String(v ?? '').trim().replace(/^(["'])(.*)\1$/, '$2');

// 先頭の front matter の行の一覧(なければ null)。
function frontLines(text) {
  // 先頭の BOM を除き、改行が CRLF でも LF でも同じ行に分ける
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if ((lines[0] ?? '').trim() !== '---') return null;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  return end < 0 ? null : lines.slice(1, end);
}

export function formOf(text) {
  const front = frontLines(text);
  if (front) {
    const has = (re) => front.some((l) => re.test(l));
    // 配列の spacing は、「spacing: [」か、「spacing:」の次の行が「- 」で始まる形。
    const listSpacing = has(/^spacing:\s*\[/) || front.some((l, i) => /^spacing:\s*$/.test(l) && /^\s*-\s/.test(front[i + 1] ?? ''));
    const oldFront = has(/^(?:sources|radii):/) || listSpacing || (has(/^typography:/) && has(/^\s+(?:font-family:\s*\S|sizes:)/));
    if (oldFront || OLD_SECTION.test(text) || OLD_RULE.test(text)) return '前の版の形';
    // 字下げのない「名前:」の行があるときは、front matter にトークンを持つ形とする
    return front.some((l) => /^[^\s#-][^:]*:/.test(l)) ? 'front matter のトークンの形' : '文章の形';
  }
  return OLD_SECTION.test(text) || OLD_RULE.test(text) ? '前の版の形' : '文章の形';
}

// 出典の一覧。前の版の形の front matter の sources は、id、title、location、version を持つ項目の一覧とし、ほかは、本文の章 Sources の行とする。
export function sourcesOf(text, form) {
  const out = [];
  const front = frontLines(text);
  if (form === '前の版の形' && front) {
    // 出典の一覧を持つ front matter の行を探す
    const at = front.findIndex((l) => /^sources:/.test(l));
    if (at >= 0) {
      let cur = null;
      for (const l of front.slice(at + 1)) {
        // 字下げのない行は、次の項目なので、出典の一覧の終わりとする
        if (/^\S/.test(l)) break;
        // 出典の 4 つの項目の名前と値を取り出す
        const m = l.match(/^\s*(?:-\s+)?(id|title|location|version):\s*(.*)$/);
        if (!m) continue;
        // 「- 」で始まる id の行で、次の出典を始める
        if (m[1] === 'id' && /^\s*-\s/.test(l)) { cur = { id: '', title: '', location: '', version: '' }; out.push(cur); }
        if (cur) cur[m[1]] = unquote(m[2]);
      }
    }
  }
  // 改行が CRLF でも LF でも同じ行に分ける
  const body = text.split(/\r?\n/);
  // 文章の形の DESIGN.md で、出典の章の見出しを探す
  const start = body.findIndex((l) => /^##\s+Sources\s*$/.test(l));
  if (start >= 0) {
    for (const l of body.slice(start + 1)) {
      // 次の章の見出しを、出典の章の終わりとする
      if (/^##\s/.test(l)) break;
      // 出典の行を、番号、題名、場所、version の 4 つに分ける
      const m = l.match(/^- (S\d+): (.*)\(場所: (.*)、version: (.*)\)\s*$/);
      if (m) out.push({ id: m[1], title: m[2], location: m[3], version: m[4] });
    }
  }
  // 決めた形の番号(S と数字)を持つ出典だけを引き継ぐ
  return out.filter((s) => /^S\d+$/.test(s.id));
}

export function rulesOf(text, form) {
  const out = [];
  // 改行が CRLF でも LF でも同じ行に分ける
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    // 規則の見出しを、頭の語、番号、規則の文の 3 つに分ける
    const h = lines[i].match(/^###\s+(\S+?)-(\d{2,}): (.*?)\s*$/);
    if (!h) continue;
    const prefix = form === '前の版の形' ? (OLD_PREFIX[h[1]] ?? h[1]) : h[1];
    if (!PREFIXES.includes(prefix)) continue;
    let source = '';
    let quote = '';
    for (const l of lines.slice(i + 1)) {
      // 次の見出しを、規則の終わりとする
      if (/^#{1,6}\s/.test(l)) break;
      // 出典の行から、出典の番号と引用を取り出す(間の相対パスは読み飛ばす)
      const m = l.match(/^- 出典: (S\d+) (?:[^「]*? )?「(.*)」\s*$/);
      if (m) { source = m[1]; quote = m[2]; break; }
    }
    // 部品の決定から作った部品の規則は、出典の文が「D<番号>: 」で始まる。その決定の番号で、今の部品の決定と結び付ける。
    const decision = prefix === 'Components' ? quote.match(/^(D\d+): /)?.[1] ?? '' : '';
    out.push({ prefix, number: Number(h[2]), text: h[3], source, quote, removed: h[3] === '(消した規則)', decision });
  }
  return out;
}

export function read(project) {
  const file = path.join(project, 'DESIGN.md');
  if (!fs.existsSync(file)) return { 形: 'なし', name: null, description: null, sha256: 'なし', 出典: [], 規則: [], 最大: Object.fromEntries(PREFIXES.map((p) => [p, 0])) };
  const text = fs.readFileSync(file, 'utf8');
  const form = formOf(text);
  const front = frontLines(text) ?? [];
  // 先頭のメタデータは 1 行に 1 欄の形だけを使うので、YAML の道具を入れずに、行の頭の欄の名前で値を取り出す
  const field = (k) => { const m = front.map((l) => l.match(new RegExp(`^${k}:\\s*(.*)$`))).find(Boolean); return m ? unquote(m[1]) || null : null; };
  const rules = rulesOf(text, form);
  const max = Object.fromEntries(PREFIXES.map((p) => [p, Math.max(0, ...rules.filter((r) => r.prefix === p).map((r) => r.number))]));
  return { 形: form, name: field('name'), description: field('description'), sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), 出典: sourcesOf(text, form), 規則: rules, 最大: max };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a)) return stop(2, 'read-existing-design.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/read-existing-design.mjs" "<プロジェクトのフォルダ>" "<一時フォルダのパス>" の形で、もう一度実行する。');
  let r;
  try { r = read(path.resolve(argv[0])); } catch (e) { return stop(2, `${path.join(argv[0], 'DESIGN.md')} を読めない(${e.code ?? e.message})。`, 'そのファイルの権限を確かめてから、もう一度依頼する。'); }
  try { writeChecked(path.join(argv[1], EXISTING_NAME), FORMS.existing, r); } catch (e) { return stop(2, `${path.join(argv[1], EXISTING_NAME)} を書けない(${e.code ?? e.message})。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。'); }
  process.stdout.write(JSON.stringify({ 形: r.形, 出典: r.出典.length, 規則: r.規則.length }) + '\n');
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
