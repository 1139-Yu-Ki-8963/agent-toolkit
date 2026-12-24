#!/usr/bin/env node
// 目的: step 8-3 で、決めてもらう指摘(直し方の案が 2 つ以上あり、選べる表示の指摘)ごとに、勧める案の番号と理由を、一覧の JSON の結果の properties の 勧める案 と 勧める理由 に書き足し、書いた直後に check-list-json.mjs で一覧の JSON が形に合うかを確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/確定した入力.json、DESIGN.mdの規則の一覧.json、勧める案.json(rank-options.js が書く)、一覧の JSON(指摘の一覧.json か調べ直しの結果.json)、references/ の形のファイル(確定した入力.schema.json、DESIGN.mdの規則の一覧.schema.json、勧める案.schema.json、指摘の一覧.schema.json)、references/指摘の一覧.つながり.json
// 書くもの: 一覧の JSON(勧める案と勧める理由を足す)。標準出力の最後の行に {"指摘の数", "決めてもらうことの数"} の JSON。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書けた。1 は書いた一覧の JSON が確かめに合わない(書く前の中身に戻す)か、一時フォルダの JSON が形に合わない。2 は呼び出しの誤りか、ファイルを読めないか、書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel, readRanks, recommendReason, ListError } from './list-report.mjs';
import { SELECTABLE_LABELS, sarifText } from './list-sarif.mjs';
import { checkListJson } from './check-list-json.mjs';
import { readShaped, reportStop } from './json-files.mjs';

// 理由を 1 行に収めるため、改行を空白にする。
const oneLine = (s) => String(s).replace(/\s*\r?\n\s*/g, ' ');

function write(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${oneLine(reason)}\nユーザーが次にすること: ${oneLine(next)}\n`); return code; };
  const [tmp, ...rest] = argv;
  if (!tmp || rest.length > 0) return stop(2, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/write-recommendations.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  let model;
  let ranks;
  try {
    // list-report.mjs は形を確かめずに読むので、読ませる前に、このスクリプトが確かめる
    readShaped(path.join(tmp, '確定した入力.json'), '確定した入力', 'step 2-4 の resolve-inputs.mjs');
    readShaped(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), 'DESIGN.mdの規則の一覧', 'step 4-2 の read-design-md.mjs');
    readShaped(path.join(tmp, '勧める案.json'), '勧める案', 'step 8-2 の rank-options.js');
    model = buildModel(tmp);
    ranks = readRanks(tmp);
  } catch (e) {
    if (!(e instanceof ListError)) throw e;
    return stop(2, `${e.message}。`, '理由の step で、そのファイルを書いたかを確かめてから、もう一度実行する。');
  }
  const before = fs.readFileSync(model.listFile, 'utf8');
  let decided = 0;
  try {
    model.list.forEach((f, i) => {
      if (f.decision_needed !== true || !SELECTABLE_LABELS.has(f.display)) return;
      const rank = ranks.find((r) => r.number === f.number);
      if (!rank) throw new ListError(`勧める案.json に指摘 ${f.number} の recommended がない`);
      const p = model.sarif.runs[0].results[i].properties;
      p.勧める案 = rank.recommended;
      p.勧める理由 = recommendReason(rank);
      decided += 1;
    });
  } catch (e) {
    if (!(e instanceof ListError)) throw e;
    return stop(2, `${e.message}。`, 'step 8-2 の rank-options.js を実行し直してから、もう一度実行する。');
  }
  try {
    fs.writeFileSync(model.listFile, sarifText(model.sarif));
  } catch (e) {
    return stop(2, `${model.listFile} を書けない(${e.code ?? e.message})。`, '結果のフォルダに書けるかを確かめてから、もう一度実行する。');
  }
  const checked = checkListJson(model.listFile, model.input['DESIGN.md のパス'], model.input.プロジェクトのフォルダ);
  if (checked.code !== 0) {
    fs.writeFileSync(model.listFile, before);
    return stop(1, `勧める案を足した ${model.listFile} が一覧の JSON の確かめに合わない(${checked.lines.slice(0, 3).map(oneLine).join(' / ')})。`, 'このスクリプトか形のファイル(references/指摘の一覧.schema.json)の誤りなので、その理由の行を添えて知らせる。');
  }
  process.stdout.write(`${JSON.stringify({ 指摘の数: model.list.length, 決めてもらうことの数: decided })}\n`);
  return 0;
}

export function main(argv) {
  try { return write(argv); } catch (e) { return reportStop(e, 'write-recommendations.mjs'); }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
