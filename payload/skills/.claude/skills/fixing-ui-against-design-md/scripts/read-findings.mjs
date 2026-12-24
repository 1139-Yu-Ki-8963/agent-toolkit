#!/usr/bin/env node
// 目的: 指摘の一覧のフォルダから直す対象の json(直下の 調べ直し-<回> のうち回の数が最も大きいフォルダに 調べ直しの結果.json があればそのファイル、なければ 指摘の一覧.json)を決め、読む直前に共通の確かめ(形、規則の番号が DESIGN.md にあること)と SARIF の場所の引用の確かめを行い、勧める案を読む md と、直さないと決めた箇所の一覧があるかを決める(step 2-4)
// 引数: "<指摘の一覧のフォルダ>" "<直さないと決めた箇所の一覧のパス>" "<プロジェクトのフォルダ>"
// 読むもの: <指摘の一覧のフォルダ> の直下のフォルダの名前、直す対象の json、<直さないと決めた箇所の一覧のパス>(あるときに形だけ)、SARIF の DESIGN.md のパスのファイルと、場所が指す画面のファイル。形の確かめのための references/ の 指摘の一覧.schema.json、直さないと決めた箇所の一覧.schema.jsonと、つながりの一覧 指摘の一覧.つながり.json(check-shape.mjs と check-links.mjs が読む)。部品の sarif-findings.js、verify-data.js、checked-json.js
// 書くもの: なし(標準出力に {"直す対象の json": "<パス>", "件数": <結果の数>, "直さないと決めた箇所の一覧": "<パスか「なし」>"} の 1 行の JSON。終了コード 1 と 2 のときは、標準エラーに外れの行と、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は読めた(結果が 0 件のときを含む)。1 は読めないファイルがあるか、形かつながりの確かめに外れた。2 は呼び出しの誤りか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { onUnexpected, stop } from './checked-json.js';

const require = createRequire(import.meta.url);
const { findTarget, readSarif } = require('./sarif-findings.js');
const V = require('./verify-data.js');

onUnexpected('read-findings.mjs');
const argv = process.argv.slice(2);
if (argv.length !== 3 || !argv[0] || !argv[1] || !argv[2]) stop(2, 'read-findings.mjs の引数が、指摘の一覧のフォルダと直さないと決めた箇所の一覧のパスとプロジェクトのフォルダの 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/read-findings.mjs" "<指摘の一覧のフォルダ>" "<直さないと決めた箇所の一覧のパス>" "<プロジェクトのフォルダ>" の形で、もう一度実行する。');
const [folder, skipPath, project] = argv;
const REDO = 'checking-ui-against-design-md で突き合わせ直し、新しい指摘の一覧のフォルダで、もう一度依頼する。';

const target = findTarget(folder);
const sarif = readSarif(target);
if (sarif === null) stop(1, `${target} がないか、JSON として読めない。`, `指摘の一覧のフォルダのパスが正しいかを確かめ、正しいときは ${REDO}`);

// 形の確かめ
const shapeResult = V.shape('指摘の一覧.schema.json', target);
if (shapeResult.code !== 0) stop(1, `${target} が、指摘の一覧の形と違う。`, REDO, shapeResult.lines);

// つながりの確かめ(規則の番号が DESIGN.md にあること)。DESIGN.md を、実際のファイルにつなぐ
const design = V.designPath(sarif, project);
if (design === null || !fs.existsSync(design)) stop(1, design === null ? `${target} が、DESIGN.md のパスを持たない。` : `DESIGN.md ${design} がない。`, design === null ? REDO : 'DESIGN.md をそのパスに戻すか、checking-ui-against-design-md で突き合わせ直してから、もう一度依頼する。');
const linkResult = V.withBase({ design }, (base) => V.links('指摘の一覧.つながり.json', target, base));
if (linkResult.code !== 0) stop(1, `${target} の規則の番号が、DESIGN.md ${design} と合わない。`, `DESIGN.md が突き合わせのあとに変わったかを確かめ、${REDO}`, linkResult.lines);

// SARIF の場所の引用が、画面のファイルのその行にあること(共通のスクリプトが確かめられない入れ子の場所の引用)
const quoteLines = V.sarifQuotes(sarif, project);
if (quoteLines.length) stop(1, `${target} の引用が、画面のファイルの中身と合わない。`, `画面のファイルが突き合わせのあとに変わったかを確かめ、${REDO}`, quoteLines);

let skip = 'なし';
if (fs.existsSync(skipPath)) {
  const r = V.shape('直さないと決めた箇所の一覧.schema.json', skipPath);
  if (r.code !== 0) stop(1, `直さないと決めた箇所の一覧 ${skipPath} を読めないか、形が違う。`, `${skipPath} を、上の行の場所と直し方のとおりに直してから、もう一度依頼する。`, r.lines);
  skip = skipPath;
}
console.log(JSON.stringify({ '直す対象の json': target, 件数: sarif.runs[0].results.length, 直さないと決めた箇所の一覧: skip }));
