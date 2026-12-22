#!/usr/bin/env node
// 目的: result.json と write-status.json から、画面ごとの違反と要確認の件数(raw.json があるときは、ログインした利用者と、パスワードの欄がある画面の注意も)、書いた 2 ファイルのパス、前の回の結果があるときの増減を、チャットに出す文面にして標準出力に出し、一時フォルダを消す
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/inputs.json、<一時フォルダ>/result.json、<一時フォルダ>/write-status.json、<一時フォルダ>/raw.json(あるときだけ)、前の回の結果 JSON(inputs.json に前の回の結果があるときだけ)
// 書くもの: なし(標準出力に文面を出す)。<一時フォルダ> を消す
// 終了コード: 0 は文面を出して一時フォルダを消した。2 は呼び出しの誤りか、読めないファイル(標準エラーに「理由: 」と「ユーザーが次にすること: 」。一時フォルダは消さない)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare } from './fingerprint.mjs';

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
    const n = (k) => comparison.指摘.filter((x) => x.状態 === k).length;
    lines.push(`- 前の回との比較: 新しく出た ${n('新しく出た')} 件、変わらない ${n('変わらない')} 件、変わった ${n('変わった')} 件、なくなった ${n('なくなった')} 件`);
  }
  const mark = (x) => (x.status === '変更なし' ? '(変更なし)' : '');
  lines.push(`- 結果の JSON: ${status.json.path}${mark(status.json)}`);
  lines.push(`- 結果の HTML: ${status.html.path}${mark(status.html)}`);
  return lines.join('\n');
}

function stop(reason, next) {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
}

function main() {
  const i = process.argv.indexOf('--tmp');
  if (i < 0 || !process.argv[i + 1]) stop('引数 --tmp がない', 'scripts/decide-inputs.mjs が出した一時フォルダを --tmp に渡してから、もう一度実行する');
  const tmp = path.resolve(process.argv[i + 1]);
  let inputs, result, status, comparison = null, raw = null;
  try {
    inputs = JSON.parse(fs.readFileSync(path.join(tmp, 'inputs.json'), 'utf8'));
    result = JSON.parse(fs.readFileSync(path.join(tmp, 'result.json'), 'utf8'));
    status = JSON.parse(fs.readFileSync(path.join(tmp, 'write-status.json'), 'utf8'));
    const rawPath = path.join(tmp, 'raw.json');
    if (fs.existsSync(rawPath)) raw = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
    if (inputs.前の回の結果) comparison = compare(inputs.前の回の結果, path.join(tmp, 'result.json'));
  } catch (e) {
    stop(`${tmp} の入力のファイルを読めない(${e.message})`, 'scripts/write-outputs.mjs まで実行してから、もう一度実行する');
  }
  console.log(summarize(result, status, comparison, raw));
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
