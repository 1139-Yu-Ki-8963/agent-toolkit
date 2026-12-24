#!/usr/bin/env node
// 目的: このスキルが書く JSON と読む JSON を、references/<形の名前>.schema.json の形のファイルで確かめる部品。writeJson() は書いた直後に、readJson() は中身を使う前に確かめる
// 引数: なし(import して guard()、guardOrExit()、readJson()、writeJson() のどれかを呼ぶ)
// 読むもの: references/<形の名前>.schema.json、.tools の Ajv(load-ajv.mjs が読む)、readJson() と writeJson() に渡されたパスの JSON
// 書くもの: writeJson() に渡されたパスの JSON(外れのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す)
// 終了コード: 該当なし(import して使う部品)。guardOrExit()、readJson()、writeJson() は、外れか、読めない JSON のとき、渡された終了コード(渡されないときは 1)で終わる
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAjv } from './load-ajv.mjs';
import { checkSchemaShape, describeError } from './check-shape.mjs';
import { stop } from './stop-with-reason.mjs';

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

export function guardOrExit(name, data, where, code = 1) {
  const lines = guard(name, data);
  if (!lines.length) return;
  stop(code, `${where}の JSON(${name})が形のファイルに合わない(${lines.slice(0, 3).join(' / ')})`, '外れの箇所を確かめてから、もう一度実行する。Ajv を使えないときは、スキルの前提ツールをインストールする');
}

export function readJson(name, file, code = 1) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { stop(code, `${file} を JSON として読めない(${e.message})`, 'スキルをもう一度最初から実行する'); }
  guardOrExit(name, data, '読んだファイル', code);
  return data;
}

// 途中で切れたファイルも見つけられるように、渡された値でなく、書いたファイルを読み直して確かめる
export function writeJson(name, file, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  readJson(name, file);
}
