#!/usr/bin/env node
// 目的: 読んだ JSON の中身が references の形のファイルに合うかを Ajv で確かめ、外れの種類と、外れた決まりの場所と、選べる値と、文の一覧を返す
// 引数: なし(ほかのスクリプトが import する)
// 読むもの: references/<形の名前>.schema.json、.tools/node_modules の Ajv
// 書くもの: なし
// 終了コード: なし
import fs from 'node:fs';
import { checkSchemaShape, describeError } from './check-shape.mjs';
import { loadAjv } from './load-ajv.mjs';

// 定義は先頭に BOM を持つことがあり、直しを当てたあとの中身はファイルにないので、check-shape.mjs のコマンドでなく、読んだ値を渡して確かめる
export function shapeErrors(data, name) {
  const schema = JSON.parse(fs.readFileSync(new URL(`../references/${name}.schema.json`, import.meta.url), 'utf8'));
  const broken = checkSchemaShape(schema);
  if (broken.length) return broken.map((text) => ({ kind: '形のファイルの不備', text }));
  const { Ajv } = loadAjv();
  const validate = new Ajv({ strict: true, allErrors: true }).compile(schema);
  return validate(data) ? [] : validate.errors.map((e) => ({ kind: e.keyword, rule: e.schemaPath, choices: e.params.allowedValues, text: describeError(e) }));
}

// load-ajv.mjs の Error は、理由と次にすることを 1 行に持つので、2 つに分けて標準エラーの 2 行にそろえる
export function reasonLines(e, next) {
  // 理由の中にも句点が入ることがあるので、句点でなく、決まった 2 つの見出しの間を取り出す
  const m = e.message.match(/^理由: (.*)。ユーザーが次にすること: (.*)$/s);
  return m ? `理由: ${m[1]}\nユーザーが次にすること: ${m[2]}` : `理由: ${e.message}\nユーザーが次にすること: ${next}`;
}
