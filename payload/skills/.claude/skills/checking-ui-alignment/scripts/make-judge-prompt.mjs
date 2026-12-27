#!/usr/bin/env node
// 目的: 判定者に渡す指示文に、判定する候補と写真のパスを入れて書く
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/ずれの候補の一覧.json、references/整列の判定.md の章「委任の指示文」
// 書くもの: <一時フォルダ>/判定者の指示文.md
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、読めないファイル(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, labelOf, nameOf, plansOf } from './alignment-list.mjs';
import { TempError, isMain, parseArgs, readChecked, runMain } from './temp-json.mjs';

const REFERENCE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '整列の判定.md');

export function promptFor(candidates, tmp) {
  // 章「委任の指示文」の、````text で囲んだ中身だけを取り出す
  const body = /## 委任の指示文[\s\S]*?````text\n([\s\S]*?)````/.exec(fs.readFileSync(REFERENCE, 'utf8'))?.[1];
  if (!body) throw new TempError('references/整列の判定.md に、委任の指示文がない', 'スキルを入れ直してから、もう一度依頼する');
  const rows = candidates.map((c) => [
    `- 番号 ${c.番号}: ${nameOf(c)}`,
    `  - 画面: ${c.画面のパス}${c.開いた部品 ? `(「${c.開いた部品}」を開いた状態)` : ''}`,
    `  - 容器: ${labelOf(c.容器)}(${c.容器.セレクタ})`,
    `  - 測った値: ${describe(c)}`,
    ...(plansOf(c).length > 0 ? [`  - 線の案: ${plansOf(c).map((p, i) => `案 ${i + 1} ${p}`).join('。')}`] : []),
    `  - 写真: ${c.幅ごと.filter((w) => w.写真).map((w) => `幅 ${w.幅}px ${path.join(tmp, '写真', w.写真)}`).join('、') || 'なし'}`,
  ].join('\n'));
  // 画面の文字の中の $& などが置き換えの記号として働かないように、関数で返す
  return body.replace('<候補の一覧>', () => rows.join('\n'));
}

function main() {
  const { tmp } = parseArgs(process.argv.slice(2), 'node scripts/make-judge-prompt.mjs --tmp "<一時フォルダ>"', ['tmp']);
  const { 候補 } = readChecked('ずれの候補の一覧', path.join(tmp, 'ずれの候補の一覧.json'));
  fs.writeFileSync(path.join(tmp, '判定者の指示文.md'), promptFor(候補, tmp));
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
