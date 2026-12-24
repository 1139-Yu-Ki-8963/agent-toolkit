#!/usr/bin/env node
// 目的: step 3-3 で、プロジェクトの直下に DESIGN.mdの決定の記録.json があるとき、読む直前に、形のファイル(references/DESIGN.mdの決定の記録.schema.json)で確かめる(前の決定の引き継ぎが、形の違う項目を黙って落とさないため)。ファイルがないときは、前の決定がないものとして、何もせずに終わる。前の記録が指す番号は、前の画面の見た目の現状調査結果の番号なので、今の画面の見た目の現状調査結果とのつながりは、ここでは確かめない
// 引数: "<プロジェクトのフォルダ>"
// 読むもの: <プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json(あるときだけ)、references/DESIGN.mdの決定の記録.schema.json(check-data.mjs 経由)
// 書くもの: なし(標準出力に JSON の 1 行({"記録": あるか、"値": 件数、"部品": 件数}))。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は読める(記録がないときを含む)。1 は読めない項目がある。2 は呼び出しの誤りか、記録を読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrateRecord, parseDecisions } from './read-decisions.mjs';
import { FORMS, shapeLinesMigrated } from './check-data.mjs';
import { RECORD_NAME } from './choices.mjs';

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 1 || !argv[0]) return stop(2, 'check-existing-record.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-existing-record.mjs" "<プロジェクトのフォルダ>" の形で、もう一度実行する。');
  const file = path.join(path.resolve(argv[0]), RECORD_NAME);
  if (!fs.existsSync(file)) { process.stdout.write(JSON.stringify({ 記録: false, 値: 0, 部品: 0 }) + '\n'); return 0; }
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return stop(2, `${file} を読めない(${e.code ?? e.message})。`, 'そのファイルの権限を確かめてから、もう一度依頼する。'); }
  const bad = shapeLinesMigrated(FORMS.record, file, migrateRecord);
  if (bad.length > 0) return stop(1, `${file} の ${bad.length} 件が、形のファイルと合わない(${bad[0].slice(0, 120)})。`, 'その項目を、標準エラーの直し方のとおりに直すか、前の決定を引き継がないときは、そのファイルを移してから、もう一度依頼する。');
  const r = parseDecisions(text);
  process.stdout.write(JSON.stringify({ 記録: true, 値: r.values.length, 部品: r.parts.length }) + '\n');
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
