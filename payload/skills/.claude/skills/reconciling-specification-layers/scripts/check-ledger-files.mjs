#!/usr/bin/env node
// 目的: 仕様のトレーサビリティのフォルダの 4 つの JSON(記載の一覧、つながり、承認の記録、文書の読み方の設定)を、形のファイルで確かめ、仕様のトレーサビリティのキーの重複と、つながり.json(つながりと下流に無いと承認したもの)が指すキーが仕様のトレーサビリティにあるかを、つながりの一覧(references/<形の名前>.つながり.json)と check-links.mjs で確かめる。承認の記録.json は、追記だけの履歴で、今はない記載を指してよいので、指すキーを確かめない。文書の読み方の設定.json の根拠の引用は、今の文書と合わなくても止めず、標準エラーに注記を出す
// 引数: "<仕様のトレーサビリティのフォルダ>"
// 読むもの: 仕様のトレーサビリティのフォルダの 記載の一覧.json、つながり.json、承認の記録.json、文書の読み方の設定.json と、references/ の形のファイルとつながりの一覧
// 書くもの: なし(外れた箇所を、理由とユーザーが次にすることの 2 行で標準エラーに出す。根拠の引用が今の文書と合わないときは、「注記:」で始まる行を出す)
// 終了コード: 0 は合う。1 は形かつながりの外れ、読めない JSON。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { run as runLinks } from './check-links.mjs';
import { fail, readJson, shapeCheck, SKILL_DIR } from './ledger-common.mjs';

const [dir] = process.argv.slice(2);
if (process.argv.length !== 3 || !dir) fail('引数が足りない', 'node scripts/check-ledger-files.mjs "<仕様のトレーサビリティのフォルダ>" の形で実行する', 2);
const files = { 記載の一覧: '記載の一覧.json', つながり: 'つながり.json', 承認の記録: '承認の記録.json', 文書の読み方の設定: '文書の読み方の設定.json' };
for (const [schema, name] of Object.entries(files)) {
  const p = path.join(dir, name);
  if (!fs.existsSync(p)) fail(`仕様のトレーサビリティのフォルダに ${name} がない`, '仕様のトレーサビリティを作るスキル generating-specification-ledger で仕様のトレーサビリティを作り直してから、もう一度実行する');
  shapeCheck(schema, p);
}
const ledger = readJson(path.join(dir, files.記載の一覧));
const keys = new Set();
const problems = [];
for (const e of ledger.記載) {
  if (keys.has(e.キー)) problems.push(`仕様のトレーサビリティのキー ${e.キー} が重複している`);
  keys.add(e.キー);
}
// つながりが指す上流と下流のキーが仕様のトレーサビリティの記載にあるか(つながりの一覧に沿って check-links.mjs が確かめる)。承認の記録は、追記だけの履歴で、今はない記載を指してよいので、ここでは確かめない
for (const name of ['つながり']) {
  const r = runLinks(path.join(SKILL_DIR, 'references', `${name}.つながり.json`), path.join(dir, files[name]), dir);
  problems.push(...r.lines);
}
// 設定の根拠の引用を、基準のフォルダの文書と比べる。仕様のトレーサビリティを作ったあとに文書が変わるのは、この検査を使う場面なので、合わないときは止めずに注記を出す
const config = readJson(path.join(dir, files.文書の読み方の設定));
if (fs.existsSync(config.基準のフォルダ)) {
  const notes = runLinks(path.join(SKILL_DIR, 'references', '文書の読み方の設定.つながり.json'), path.join(dir, files.文書の読み方の設定), path.resolve(config.基準のフォルダ));
  for (const line of notes.lines) console.error(`注記: 文書の読み方の設定の根拠が、今の文書と合わない(${line})`);
}
if (problems.length) fail(`仕様のトレーサビリティのフォルダの JSON が食い違う(${problems.join(' / ')})`, '仕様のトレーサビリティを作るスキル generating-specification-ledger で仕様のトレーサビリティを作り直してから、もう一度実行する');
