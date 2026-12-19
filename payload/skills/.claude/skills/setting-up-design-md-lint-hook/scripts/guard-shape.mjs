#!/usr/bin/env node
// 目的: このスキルが書く JSON と読む JSON を、references/<名前>.schema.json の形のファイルで確かめる部品。書いた直後と読む直前に、各スクリプトが呼ぶ
// 引数: なし(import して guard() か guardOrExit() を呼ぶ)
// 読むもの: references/<形の名前>.schema.json、.tools の Ajv(load-ajv.mjs が読む)
// 書くもの: なし(外れのときだけ、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す)
// 終了コード: 該当なし(import して使う部品)。guardOrExit() は、外れのとき終了コード 1 で終わる
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAjv } from './load-ajv.mjs';
import { checkSchemaShape, describeError } from './check-shape.mjs';

const REF = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');

// 形に合うときは空の配列、外れのときは外れの行の配列を返す。形のファイルか Ajv を読めないときは、その旨の行を返す
export function guard(name, data) {
  let schema;
  try { schema = JSON.parse(fs.readFileSync(path.join(REF, `${name}.schema.json`), 'utf8')); }
  catch (e) { return [`形のファイル references/${name}.schema.json を読めない(${e.message})`]; }
  const problems = checkSchemaShape(schema);
  if (problems.length) return problems;
  try {
    const { Ajv, addFormats, ajvKeywords } = loadAjv();
    const ajv = new Ajv({ strict: true, allErrors: true });
    addFormats(ajv);
    ajvKeywords(ajv);
    const validate = ajv.compile(schema);
    return validate(data) ? [] : validate.errors.map(describeError);
  } catch (e) { return [e.message]; }
}

export function guardOrExit(name, data, where) {
  const lines = guard(name, data);
  if (!lines.length) return;
  console.error(`理由: ${where}の JSON(${name})が形のファイルに合わない(${lines.slice(0, 3).join(' / ')})。\nユーザーが次にすること: 外れの箇所を確かめてから、もう一度実行する。Ajv を使えないときは、スキルの前提ツールをインストールする。`);
  process.exit(1);
}
