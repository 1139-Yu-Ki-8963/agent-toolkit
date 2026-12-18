#!/usr/bin/env node
// 目的: 文書の読み方の設定に従って記載を切り出し(文書がフォルダのときは、全階層を探し、名前が「.」で始まるものを除き、拡張子が .md .markdown .txt のファイルだけを読み、ほかの拡張子のファイルを読めなかった資料に入れる)、前の仕様のトレーサビリティがあれば記載ごとの前の回と比べた状態(新しく出た、変わらない、変わった)と、なくなった記載と、同じ見出しの道筋の中の、なくなった記載と新しく出た記載が 1 件ずつの「変わったかもしれない」組(共通の部品 pair-changed.mjs が決める。仕様でない記載は組にしない)を決め、仕様のトレーサビリティの下書きと文書のハッシュを書く
// 引数: "<一時フォルダ>" "<前のフォルダ または なし>"
// 読むもの: <一時フォルダ>/文書の読み方の設定.json、設定が指す文書、<前のフォルダ>/記載の一覧.json
// 書くもの: <一時フォルダ>/記載の一覧の下書き.json、<一時フォルダ>/文書のハッシュ.json(標準出力に件数の JSON)。環境変数 LEDGER_NOW があるときは、その日時を作った日時にする
// 終了コード: 0 は書いた。1 は文書がないか、番号が重複する。2 は引数の誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { checkShape, fail, isoLocal, loadPrevious, readJson, writeJson } from './ledger-lib.mjs';
import { extractEntries } from './extract-entries.mjs';
import { pairChanged } from './pair-changed.mjs';

if (process.argv.length !== 4) fail('引数が 2 つでない', 'node "<SKILL.md があるフォルダ>/scripts/build-entries.mjs" "<一時フォルダ>" "<前のフォルダ>" の形で実行する', 2);
const [tmp, prevDir] = process.argv.slice(2);
const config = readJson(path.join(tmp, '文書の読み方の設定.json'), '文書の読み方の設定');
let ex;
try { ex = extractEntries(config); } catch (e) { fail(e.message, '設定の「文書」のパスを確かめてから、もう一度実行する', 1); }
if (ex.番号の重複.length) fail(`同じ番号が 2 回以上ある(${ex.番号の重複.map((d) => `${d.番号}(${d.文書}:${d.行})`).join('、')})`, '文書の番号の重複を直してから、もう一度実行する', 1);
const prev = loadPrevious(prevDir);
const prevMap = new Map((prev ? prev.ledger.記載 : []).map((e) => [e.キー, e]));
const curKeys = new Set(ex.記載.map((e) => e.キー));
const 記載 = ex.記載.map((e) => ({ ...e, 前の回と比べた状態: !prevMap.has(e.キー) ? (prev ? '新しく出た' : '新しく出た') : prevMap.get(e.キー).中身の指紋 === e.中身の指紋 ? '変わらない' : '変わった' }));
const strip = ({ 前の回と比べた状態, ...r }) => r;
const なくなった記載 = (prev ? prev.ledger.記載 : []).filter((e) => !curKeys.has(e.キー)).map(strip);
// 番号の無い記載(キーが K- で始まる)は、中身が変わるとキーが変わる。同じ文書と見出しの道筋の、なくなった記載と新しく出た記載が 1 件ずつのときだけ組にする(組の決め方は、検査のスキルと同じ共通の部品 pair-changed.mjs)
const 変わったかもしれない組 = pairChanged(なくなった記載, prev ? 記載.filter((e) => e.前の回と比べた状態 === '新しく出た') : []).組;
const ledger = { 版: '1', 作った日時: isoLocal(), 指紋の作り方の版: 'contentHash/v1', 基準のフォルダ: config.基準のフォルダ, 記載, なくなった記載, 変わったかもしれない組, 読めなかった資料: ex.読めなかった資料 };
writeJson(path.join(tmp, '記載の一覧の下書き.json'), ledger);
checkShape('記載の一覧', path.join(tmp, '記載の一覧の下書き.json'));
// 読んだ文書と読めなかった資料のハッシュを残す。書いたあとの確かめで、設計の文書が書き換わっていないことを比べる
const files = [...new Set([...記載.map((e) => e.文書), ...ex.読めなかった資料.map((r) => r.パス)])].sort();
const ハッシュ = files.map((f) => ({ パス: f, ハッシュ: crypto.createHash('sha256').update(fs.readFileSync(path.resolve(config.基準のフォルダ, f))).digest('hex') }));
writeJson(path.join(tmp, '文書のハッシュ.json'), { 版: '1', ハッシュ });
checkShape('文書のハッシュ', path.join(tmp, '文書のハッシュ.json'));
const count = (s) => 記載.filter((e) => e.前の回と比べた状態 === s).length;
console.log(JSON.stringify({ 記載の件数: 記載.length, 新しく出た: count('新しく出た'), 変わらない: count('変わらない'), 変わった: count('変わった'), なくなった: なくなった記載.length, 変わったかもしれない組: 変わったかもしれない組.length, 読めなかった資料: ex.読めなかった資料.length }));
