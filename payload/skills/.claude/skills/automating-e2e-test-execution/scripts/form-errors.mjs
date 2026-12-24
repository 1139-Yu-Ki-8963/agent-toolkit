#!/usr/bin/env node
// 目的: このスキルの references/<形の名前>.schema.json で、渡された値の形を確かめ、外れの行の配列を返す部品
// 引数: なし(関数 formErrors を import して使う)
// 読むもの: このスキルの references/<形の名前>.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし(外れの行の配列を返す)
// 終了コード: なし(import して使う。形のファイルか Ajv 一式を読めないときは、Error を投げる)
import fs from 'node:fs';
import { loadAjv } from './load-ajv.mjs';
import { describeError } from './check-shape.mjs';

const compiled = new Map();
// 合うときは空の配列を返す。1 回の実行で同じ形を何度も読まないように、作った確かめを覚える
export function formErrors(name, data) {
  if (!compiled.has(name)) {
    const { Ajv, addFormats } = loadAjv();
    const ajv = new Ajv({ strict: true, allErrors: true });
    addFormats(ajv);
    compiled.set(name, ajv.compile(JSON.parse(fs.readFileSync(new URL(`../references/${encodeURIComponent(name)}.schema.json`, import.meta.url), 'utf8'))));
  }
  const validate = compiled.get(name);
  return validate(data) ? [] : validate.errors.map(describeError);
}
