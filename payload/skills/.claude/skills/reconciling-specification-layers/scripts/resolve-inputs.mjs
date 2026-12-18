#!/usr/bin/env node
// 目的: 依頼の文面から仕様のトレーサビリティのフォルダと出力先のフォルダを読み取り、ないときは既定の場所(作業のフォルダの下の 仕様のトレーサビリティ/ のいちばん新しい日時のフォルダ、仕様のトレーサビリティの検査/)にして、検査の日時を決める。仕様のトレーサビリティがないときは止まる
// 引数: "<スキルを呼んだ作業のフォルダ>" "<依頼の文面>" [--日時 <YYYY-MM-DD-HHMMSS>]
// 読むもの: 作業のフォルダの下のフォルダの名前と、記載の一覧.json の有無
// 書くもの: なし(標準出力に、仕様のトレーサビリティのフォルダ、出力先のフォルダ、検査の日時を持つ JSON を出す)
// 終了コード: 0 は決まった。1 は仕様のトレーサビリティがない(標準エラーに、仕様のトレーサビリティを作るスキルを先に流す理由を出す)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fail, DATED } from './ledger-common.mjs';

const args = process.argv.slice(2);
const di = args.indexOf('--日時');
const fixed = di >= 0 ? args.splice(di, 2)[1] : null;
if (args.length !== 2 || (fixed !== null && !DATED.test(fixed ?? ''))) {
  fail('引数が足りないか、形が違う', 'node scripts/resolve-inputs.mjs "<スキルを呼んだ作業のフォルダ>" "<依頼の文面>" の形で実行する', 2);
}
const [work, request] = args;
const base = path.resolve(work);
const abs = (p) => path.resolve(base, p);
const isDir = (p) => fs.existsSync(p) && fs.statSync(p).isDirectory();
// 日時のフォルダのうち、記載の一覧.json を持つ、名前がいちばん新しいもの
const latestLedger = (dir) => {
  if (!isDir(dir)) return null;
  if (fs.existsSync(path.join(dir, '記載の一覧.json'))) return dir;
  const names = fs.readdirSync(dir).filter((n) => DATED.test(n) && fs.existsSync(path.join(dir, n, '記載の一覧.json'))).sort();
  return names.length ? path.join(dir, names[names.length - 1]) : null;
};

// 「出力先のフォルダ: X」「出力先は X」の X。区切りの文字(空白、括弧、読点)までを 1 つの語とする
const out = request.match(/出力先(?:のフォルダ)?(?:は|:|：)?\s*([^\s「」『』"'`、。,]+)/);
const outDir = out ? abs(out[1]) : path.join(base, '仕様のトレーサビリティの検査');
// 依頼の文面を、空白、かぎ括弧、引用符、読点、句点、コンマで語に分け、パスらしい語を仕様のトレーサビリティのフォルダの候補にする(出力先に指定した語は除く)
const tokens = request.split(/[\s「」『』"'`、。,]+/).filter((t) => t && (!out || t !== out[1]));
let ledger = null;
for (const t of tokens) {
  const found = latestLedger(abs(t));
  if (found) { ledger = found; break; }
}
if (!ledger) ledger = latestLedger(path.join(base, '仕様のトレーサビリティ'));
if (!ledger) {
  fail('依頼にも既定の場所(作業のフォルダの下の 仕様のトレーサビリティ/)にも、仕様のトレーサビリティ(記載の一覧.json を持つフォルダ)がない', '仕様のトレーサビリティを作るスキル generating-specification-ledger を先に流してから、もう一度実行する', 1);
}
const pad = (n, w = 2) => String(n).padStart(w, '0');
const d = new Date();
const stamp = fixed ?? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
process.stdout.write(JSON.stringify({ 仕様のトレーサビリティのフォルダ: ledger, 出力先のフォルダ: outDir, 検査の日時: stamp }) + '\n');
