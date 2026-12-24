#!/usr/bin/env node
// 目的: 検査結果と書いた結果の記録から、画面ごとの違反と要確認の件数、ログインした利用者、パスワードの欄がある画面の注意、書いた 2 ファイルのパス、前の回の結果があるときの増減を、チャットに出す文面にして標準出力に出す
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/inputs.json、<一時フォルダ>/raw.json、<一時フォルダ>/result.json、<一時フォルダ>/write-status.json、<一時フォルダ>/previous.json(inputs.json に前の回の結果があるときだけ)、references/ の検査の入力、axe-core の生の結果、アクセシビリティの検査結果、書いた結果の記録の .schema.json
// 書くもの: なし(標準出力に文面を出す)
// 終了コード: 0 は文面を出した。2 は呼び出しの誤りか、JSON を読めないか、形に合わない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTmpArgs, readChecked, runMain } from './temp-json.mjs';

const KEY = 'fileQuote/v1';

// fingerprint.mjs の compare は、同じ指紋の 2 件目からを数えない。1 つの要素を 2 つの規則が指すと指紋が同じになるので、ここでは 1 件ごとに状態を付ける。
// 規則が同じ件を先に対応させ、残った件どうしは、同じ要素の指摘が別の規則に変わったとみなす
export function compareResults(prev, cur) {
  const left = new Map();
  for (const r of prev.runs[0].results) left.set(r.partialFingerprints[KEY], [...(left.get(r.partialFingerprints[KEY]) ?? []), r]);
  const take = (r, same) => {
    const list = left.get(r.partialFingerprints[KEY]) ?? [];
    const i = list.findIndex((p) => !same || p.ruleId === r.ruleId);
    return i < 0 ? null : list.splice(i, 1)[0];
  };
  const count = { 新しく出た: 0, 変わらない: 0, 変わった: 0, なくなった: 0 };
  const rest = [];
  for (const r of cur.runs[0].results) {
    const p = take(r, true);
    if (!p) rest.push(r);
    else count[p.message.text === r.message.text && p.level === r.level ? '変わらない' : '変わった'] += 1;
  }
  for (const r of rest) count[take(r, false) ? '変わった' : '新しく出た'] += 1;
  for (const list of left.values()) count.なくなった += list.length;
  return count;
}

export function summarize(result, status, comparison, raw = null) {
  const run = result.runs[0];
  const c = run.properties.件数;
  const lines = ['**アクセシビリティの検査結果(axe-core)**'];
  lines.push(`- 件数: 違反 ${c.違反} 件、要確認 ${c.要確認} 件、開けなかった画面 ${c.開けなかった画面} 件`);
  const how = (id) => {
    const r = raw?.screens.find((x) => x.id === id);
    return (r?.user ? `。利用者 ${r.user} でログインして開いた` : '')
      + (r?.password ? '。パスワードの欄がある画面を、ログインで変わらないまま検査した(ログインの画面なら、頼んだ画面を検査できていない)' : '');
  };
  for (const s of run.properties.画面) {
    lines.push(s.開けた
      ? `- ${s.id} ${s.url}: 違反 ${s.違反の数} 件、要確認 ${s.要確認の数} 件(実行した規則 ${s.実行した規則の数} 件)${how(s.id)}`
      : `- ${s.id} ${s.url}: 開けなかった(${s.理由})`);
  }
  if (comparison) {
    lines.push(`- 前の回との比較: 新しく出た ${comparison.新しく出た} 件、変わらない ${comparison.変わらない} 件、変わった ${comparison.変わった} 件、なくなった ${comparison.なくなった} 件`);
  }
  const mark = (x) => (x.status === '変更なし' ? '(変更なし)' : '');
  lines.push(`- 結果の JSON: ${status.json.path}${mark(status.json)}`);
  lines.push(`- 結果の HTML: ${status.html.path}${mark(status.html)}`);
  return lines.join('\n');
}

function main() {
  const { tmp } = parseTmpArgs(process.argv.slice(2), 'node scripts/show-summary.mjs --tmp "<一時フォルダ>"');
  const at = (name) => path.join(tmp, name);
  const inputs = readChecked('検査の入力', at('inputs.json'));
  const raw = readChecked('axe-core の生の結果', at('raw.json'));
  const result = readChecked('アクセシビリティの検査結果', at('result.json'));
  const status = readChecked('書いた結果の記録', at('write-status.json'));
  let comparison = null;
  if (inputs.前の回の結果) comparison = compareResults(readChecked('アクセシビリティの検査結果', at('previous.json')), result);
  console.log(summarize(result, status, comparison, raw));
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main);
