#!/usr/bin/env node
// 目的: ユーザーの直すずれの答えの文を、画面ごとの fixing-ui-alignment への依頼の文に分けて書く
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/ の 直すずれの答え.txt、調べる範囲.json、書いたファイルの記録.json
// 書くもの: <一時フォルダ>/直しの依頼.json(標準出力に、依頼の番号を 1 行に 1 つ出す)
// 終了コード: 0 は書いた。6 は、直さずに終える答え。8 は、答えがどの画面の一覧を指すかが決まらない。2 は呼び出しの誤りか、読めないファイル(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { TempError, isMain, parseArgs, readChecked, runMain, writeChecked } from './temp-json.mjs';

const HEAD = ' の指摘を直して。';

// 戻り値は、依頼の一覧。直さずに終える答えは null、どの一覧かが決まらない答えは空の一覧
export function requestsOf(answer, lists, project) {
  // 「直さない。」のように句点を付けた答えも、同じ答えとして読む
  if (['直さない', 'あとで'].includes(answer.trim().replace(/。$/, ''))) return null;
  const found = [];
  const before = [];
  // 貼った文の改行が CRLF でも、同じ行に分ける
  for (const row of answer.split(/\r?\n/)) {
    const text = row.trim();
    if (text.endsWith(HEAD)) found.push({ 一覧: path.resolve(project, text.slice(0, -HEAD.length)), rows: [text] });
    else (found.at(-1)?.rows ?? before).push(row);
  }
  const typed = before.join('\n').trim();
  // 番号だけを手で書いた答えは、調べた画面が 1 つのときだけ、その画面の一覧を指すとする
  if (found.length === 0 && typed !== '' && lists.length === 1) found.push({ 一覧: lists[0], rows: [`${lists[0]}${HEAD}`, typed] });
  else if (typed !== '') return [];
  return found.every((x) => lists.includes(x.一覧)) ? found.map((x, i) => ({ 番号: i + 1, 一覧: x.一覧, 文: x.rows.join('\n').trim() })) : [];
}

function main() {
  const { tmp } = parseArgs(process.argv.slice(2), 'node scripts/make-fix-requests.mjs --tmp "<一時フォルダ>"', ['tmp']);
  const file = path.join(tmp, '直すずれの答え.txt');
  if (!fs.existsSync(file)) throw new TempError(`${file} がない`);
  const scope = readChecked('調べる範囲', path.join(tmp, '調べる範囲.json'));
  const lists = readChecked('書いたファイルの記録', path.join(tmp, '書いたファイルの記録.json')).画面.map((s) => s.一覧);
  const got = requestsOf(fs.readFileSync(file, 'utf8'), lists, scope.作業フォルダ);
  if (got === null) return 6;
  if (got.length === 0) throw new TempError('答えが、どの画面の整列の指摘の一覧を指すかが決まらない', 'レポートの「チャットに貼る文をコピー」で作った文を、1 行目から変えずに貼る', 8);
  writeChecked('直しの依頼', path.join(tmp, '直しの依頼.json'), { 依頼: got });
  for (const x of got) console.log(x.番号);
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
