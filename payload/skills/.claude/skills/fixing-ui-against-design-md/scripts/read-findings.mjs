#!/usr/bin/env node
// 目的: 指摘の一覧のフォルダから直す対象の json(直下の 調べ直し-<回> のうち回の数が最も大きいフォルダに 調べ直しの結果.json があればそのファイル、なければ 指摘の一覧.json)を決め、読む直前に共通の確かめ(形、規則の番号が DESIGN.md にあること)と SARIF の場所の引用の確かめを行い、勧める案を読む md と、直さないと決めた箇所の一覧があるかを決める(step 2-4)
// 引数: "<指摘の一覧のフォルダ>" "<直さないと決めた箇所の一覧のパス>" "<プロジェクトのフォルダ>"
// 読むもの: <指摘の一覧のフォルダ> の直下のフォルダの名前、直す対象の json、<指摘の一覧のフォルダ>/指摘の一覧.md(読めるかだけ)、直す対象の json が 調べ直しの結果.json のときの同じフォルダの 調べ直しの結果.md(あるかだけ)、<直さないと決めた箇所の一覧のパス>(あるときに形だけ)、SARIF の DESIGN.md のパスのファイルと、場所が指す画面のファイル
// 書くもの: なし(標準出力に {"直す対象の json": "<パス>", "件数": <結果の数>, "勧める案を読む md": ["<指摘の一覧.md のパス>", "<あるときの 調べ直しの結果.md のパス>"], "直さないと決めた箇所の一覧": "<パスか「なし」>"} の 1 行の JSON。終了コード 1 と 2 のときは、標準エラーに外れの行と、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は読めた(結果が 0 件のときを含む)。1 は読めないファイルがあるか、形かつながりの確かめに外れた。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { findTarget, readSarif } = require('./sarif-findings.js');
const V = require('./verify-data.js');

const stop = (code, reason, next, lines = []) => { for (const l of lines) console.error(l); console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const argv = process.argv.slice(2);
if (argv.length !== 3 || !argv[0] || !argv[1] || !argv[2]) stop(2, 'read-findings.mjs の引数が、指摘の一覧のフォルダと直さないと決めた箇所の一覧のパスとプロジェクトのフォルダの 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/read-findings.mjs" "<指摘の一覧のフォルダ>" "<直さないと決めた箇所の一覧のパス>" "<プロジェクトのフォルダ>" の形で、もう一度実行する。');
const [folder, skipPath, project] = argv;
const NEXT = 'checking-ui-against-design-md で照合し、指摘の一覧のフォルダを確かめてから、もう一度依頼する。';
const bad = (what, lines) => stop(1, `${what} を読めないか、指摘の一覧の形かつながりと違う。`, NEXT, lines);

const target = findTarget(folder);
const sarif = readSarif(target);
if (sarif === null) bad(target, []);

// 形の確かめ
const shapeResult = V.shape('指摘の一覧.schema.json', target);
if (shapeResult.code !== 0) bad(target, shapeResult.lines);

// つながりの確かめ(規則の番号が DESIGN.md にあること)。DESIGN.md を、実際のファイルにつなぐ
const design = V.designPath(sarif, project);
if (design === null || !fs.existsSync(design)) bad(`DESIGN.md(${design ?? '指摘の一覧の DESIGN.md のパス'})`, []);
const linkResult = V.withBase({ design }, (base) => V.links('指摘の一覧.つながり.json', target, base));
if (linkResult.code !== 0) bad(target, linkResult.lines);

// SARIF の場所の引用が、画面のファイルのその行にあること(共通のスクリプトが確かめられない入れ子の場所の引用)
const quoteLines = V.sarifQuotes(sarif, project);
if (quoteLines.length) bad(target, quoteLines);

const listMd = path.join(folder, '指摘の一覧.md');
try { fs.readFileSync(listMd, 'utf8'); } catch { bad(listMd, []); }
const mds = [listMd];
if (path.basename(target) === '調べ直しの結果.json') {
  // 調べ直しで新しく出た指摘の勧める案は、調べ直しの結果.md にだけある
  const again = path.join(path.dirname(target), '調べ直しの結果.md');
  if (fs.existsSync(again)) mds.push(again);
}

let skip = 'なし';
if (fs.existsSync(skipPath)) {
  const r = V.shape('直さないと決めた箇所の一覧.schema.json', skipPath);
  if (r.code !== 0) bad(skipPath, r.lines);
  skip = skipPath;
}
console.log(JSON.stringify({ '直す対象の json': target, 件数: sarif.runs[0].results.length, '勧める案を読む md': mds, 直さないと決めた箇所の一覧: skip }));
