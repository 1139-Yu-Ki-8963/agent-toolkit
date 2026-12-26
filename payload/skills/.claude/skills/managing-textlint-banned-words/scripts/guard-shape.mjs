#!/usr/bin/env node
// 目的: スクリプトが止まるときに「理由: 」と「ユーザーが次にすること: 」の 2 行を標準エラーに出して終わる関数と、一時フォルダの JSON を形のファイルで確かめてから読み書きする関数を持つ部品
// 引数: なし(import して使う)
// 読むもの: 呼び出し元が渡した一時フォルダの JSON、references/変更の内容.schema.json、references/語の項目.schema.json、references/試験の結果.schema.json、references/番号と形の一覧.schema.json、references/見送った項目.schema.json、load-ajv.mjs が読む Ajv 一式
// 書くもの: writeShaped() が、呼び出し元が渡したパスの JSON を書く
// 終了コード: 該当なし(import して使う部品)。呼び出し元は、1 は JSON が形に合わない、2 は引数か Ajv 一式の不足、5 は読めないか書けない、で終わる
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSchemaShape, describeError } from './check-shape.mjs';
import { loadAjv } from './load-ajv.mjs';

const REFERENCES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');

export class Stop extends Error {
  constructor(code, reason, next) {
    super(reason);
    this.code = code;
    this.next = next;
  }
}

export function stop(code, reason, next) {
  throw new Stop(code, reason, next);
}

// 形に合うときは空の配列を、外れのときは外れの行の配列を返す
export function shapeProblems(name, data) {
  const schema = JSON.parse(fs.readFileSync(path.join(REFERENCES, `${name}.schema.json`), 'utf8'));
  const own = checkSchemaShape(schema);
  if (own.length) return own;
  let tools;
  try {
    tools = loadAjv();
  } catch (e) {
    return stop(2, `Ajv 一式を読めない(${e.message})`, 'スキルの前提ツールを入れ直してから、もう一度実行する');
  }
  const ajv = new tools.Ajv({ strict: true, allErrors: true });
  tools.addFormats(ajv);
  tools.ajvKeywords(ajv);
  const validate = ajv.compile(schema);
  return validate(data) ? [] : validate.errors.map(describeError);
}

function assertShape(name, data, file) {
  const lines = shapeProblems(name, data);
  if (lines.length) stop(1, `${file} が形のファイル ${name}.schema.json に合わない(${lines.join(' / ')})`, '外れの行の直し方のとおりに JSON を直してから、もう一度実行する');
}

// ファイルがないときは null を返す
export function readJson(file) {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return stop(5, `${file} を読めないか、JSON として解析できない(${e.message})`, 'ファイルのパスと、権限と、JSON の形を確かめてから、もう一度実行する');
  }
}

export function readShaped(name, file) {
  const data = readJson(file);
  if (data !== null) assertShape(name, data, file);
  return data;
}

export function writeText(file, text) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  } catch (e) {
    stop(5, `${file} に書けない(${e.message})`, 'フォルダに書けるかを確かめてから、もう一度実行する');
  }
}

export function writeShaped(name, file, data) {
  assertShape(name, data, file);
  writeText(file, `${JSON.stringify(data, null, 2)}\n`);
}

// 直接実行されたときだけ main を動かす。リンクを通ったパスで実行しても動くように、実体のパスで比べる
export async function runWhenDirect(url, main) {
  if (!(process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(url))) return;
  try {
    process.exitCode = (await main(process.argv.slice(2))) ?? 0;
  } catch (e) {
    const known = e instanceof Stop;
    console.error(`理由: ${known ? e.message : `スクリプトが途中で止まった(${e.message})`}`);
    console.error(`ユーザーが次にすること: ${known ? e.next : 'スキルのフォルダのファイルがそろっているかを確かめてから、もう一度実行する'}`);
    process.exitCode = known ? e.code : 9;
  }
}
