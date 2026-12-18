#!/usr/bin/env node
// 目的: このスキルのスクリプトが import して使う部品。失敗の表示、JSON の読み込み、形のファイルでの確かめ、ファイルのハッシュ、文書のフォルダの下のファイルの一覧を持つ
// 引数: なし(import して使う)
// 読むもの: references/ の形のファイル、引数で渡された JSON とファイル
// 書くもの: なし
// 終了コード: 該当なし(import して使う部品。fail を呼ぶと、渡された終了コードで終わる)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as runShape } from './check-shape.mjs';

export const SKILL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KINDS = ['孤立', '下流に無い', '上流に無い', 'ずれ', '変わったかもしれない', '変わったかもしれない見出し'];
export const LAYERS = ['要件', '基本設計', '詳細設計'];
export const LEDGER_FILES = ['記載の一覧.json', 'つながり.json', '承認の記録.json', '文書の読み方の設定.json'];
// 日時のフォルダの名前(YYYY-MM-DD-HHMMSS の形)。仕様のトレーサビリティと検査の結果のフォルダを、名前の文字の順で新しい順に並べるために使う
export const DATED = /^\d{4}-\d{2}-\d{2}-\d{6}$/;

// 理由とユーザーが次にすることを標準エラーに出して、終了コードで終わる
export function fail(reason, next, code = 1) {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
}

export function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {
    return fail(`${p} を JSON として読めない(${e.message})`, 'ファイルのパスと JSON の書き方を確かめてから、もう一度実行する');
  }
}

// references/<名前>.schema.json で、JSON の形を確かめる。外れたときは、外れの行を理由に入れて止まる
export function shapeCheck(schemaName, jsonPath) {
  const r = runShape(path.join(SKILL_DIR, 'references', `${schemaName}.schema.json`), jsonPath);
  if (r.code !== 0) fail(`${jsonPath} が形のファイル ${schemaName}.schema.json に合わない(${r.lines.join(' / ')})`, '外れの行が指す欄を直してから、もう一度実行する', r.code === 2 ? 2 : 1);
}

export const sha256File = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

// フォルダの下のファイルを、名前が . で始まるものを除いて、絶対パスの一覧にする。ファイルを渡したときは、そのファイル 1 つ
export function listFiles(abs) {
  if (!fs.existsSync(abs)) return [];
  if (fs.statSync(abs).isFile()) return [abs];
  const out = [];
  for (const n of fs.readdirSync(abs).sort()) {
    if (n.startsWith('.')) continue;
    out.push(...listFiles(path.join(abs, n)));
  }
  return out;
}

// HTML に値を埋めるとき、タグや属性として読まれないよう、& < > " を文字の参照に置き換える
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
