#!/usr/bin/env node
// 目的: step 2-1 と step 3-1 が使う部品として、依頼の文面と開発標準の文書から、部品の仕組みのタグの名前を読み取り、文書を読めないときと名前が 0 件のときの理由を決める
// 引数: "<開発標準の文書のパス>"
// 読むもの: <開発標準の文書のパス>
// 書くもの: なし(標準出力に {"パス", "読み取ったタグ", "読み取れない理由"} の 1 行の JSON。読み取れない理由は、読めたときは null)
// 終了コード: 0 は出した。2 は呼び出しの誤り
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HTML_TAGS } from './parse-markup.mjs';

// 部品の仕組みのタグを説明する文書の行が持つ見出しの語。
const LABELS = ['部品の仕組みのタグ', '独自タグ', '独自のタグ', 'カスタムタグ', 'カスタム要素', 'コンポーネントタグ', '部品タグ'];
const CUSTOM_FORM = /^[A-Za-z][\w.]*[-:][\w:.-]*$/;
const NAME = /^[A-Za-z][\w:.-]*$/;

export function decode(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('shift_jis').decode(buf); }
}

export const isTagName = (s) => NAME.test(s) && !HTML_TAGS.has(s.toLowerCase());
export const hasLabel = (text) => LABELS.some((l) => text.includes(l));

// 文字列の中の「<名前」の形のうち、名前が「x-button」「ui:card」のように「-」か「:」を持つものを、出てきた順に返す。
export function openTagNames(text) {
  const names = [];
  for (const m of text.matchAll(/<([A-Za-z][\w.:-]*)(?=[\s/>]|$)/g)) if (CUSTOM_FORM.test(m[1]) && isTagName(m[1])) names.push(m[1]);
  return names;
}

// 見出しの語を持つ行と、そのあとの箇条書きと表の行にある、`名前` と `<名前>` の形のタグの名前を返す。
function labelledNames(text) {
  const names = [];
  let on = false;
  for (const line of text.split(/\r?\n/)) {
    // 見出しの語を持つ行のあとは、次の見出しの行か、箇条書きと表と空行のどれでもない行まで読む。
    if (/^#/.test(line) || (on && !hasLabel(line) && !/^\s*(?:[-*+|]|\d+[.)]|```)/.test(line) && line.trim() !== '')) on = false;
    if (hasLabel(line)) on = true;
    if (!on) continue;
    for (const m of line.matchAll(/`<?\/?([A-Za-z][\w:.-]*)[^`]*`/g)) if (isTagName(m[1])) names.push(m[1]);
  }
  return names;
}

export function tagsFromText(text) {
  return [...new Set([...openTagNames(text), ...labelledNames(text)])];
}

// 開発標準の文書を読み、部品の仕組みのタグの名前を返す。読めないときと 0 件のときは、理由を持つ。
export function readDocument(file) {
  let text;
  try { text = decode(fs.readFileSync(file)); } catch (e) {
    return { パス: file, 読み取ったタグ: [], 読み取れない理由: e.code === 'ENOENT' ? '開発標準の文書がない' : `開発標準の文書を読めない(${e.code ?? e.message})` };
  }
  const tags = tagsFromText(text);
  return { パス: file, 読み取ったタグ: tags, 読み取れない理由: tags.length === 0 ? '開発標準の文書に、部品の仕組みのタグの名前が書かれていない' : null };
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) { process.stderr.write('理由: read-component-tags.mjs の引数が 1 つでない。\nユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/read-component-tags.mjs" "<開発標準の文書のパス>" の形で、もう一度実行する。\n'); return 2; }
  process.stdout.write(JSON.stringify(readDocument(argv[0])) + '\n');
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
