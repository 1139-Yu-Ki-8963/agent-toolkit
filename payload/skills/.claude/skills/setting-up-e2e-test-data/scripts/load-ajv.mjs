#!/usr/bin/env node
// 目的: Ajv 一式(ajv、ajv-formats、ajv-keywords)を .tools から読み、ほかのスクリプトが import して使えるようにする部品
// 引数: なし(import して loadAjv() を呼ぶ)。環境変数 SKILL_DATA_CHECK_TOOLS で .tools のフォルダを替えられる
// 読むもの: <このファイルの親の親>/.tools/node_modules(環境変数があるときはそのフォルダの node_modules)
// 書くもの: なし
// 終了コード: 0 は、直接実行したときに Ajv 一式を読めた。1 は、読めなかった
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// 戻り値: { Ajv, addFormats, ajvKeywords }。読めないときは、理由とユーザーが次にすることを持つ Error を投げる
export function loadAjv() {
  const tools = process.env.SKILL_DATA_CHECK_TOOLS || path.join(HERE, '..', '.tools');
  const nm = path.join(tools, 'node_modules');
  if (!fs.existsSync(nm)) {
    throw new Error(`理由: ${nm} がない(Ajv を入れていない)。ユーザーが次にすること: スキルの前提ツールのインストールを行う`);
  }
  try {
    // .tools の中の仮のファイルを起点にすると、.tools/node_modules から読まれる
    const req = createRequire(path.join(tools, 'loader.cjs'));
    // CommonJS の module.exports か default のどちらかに本体がある
    const pick = (m) => (m && m.default) || m;
    return {
      Ajv: pick(req('ajv')),
      addFormats: pick(req('ajv-formats')),
      ajvKeywords: pick(req('ajv-keywords')),
    };
  } catch (e) {
    throw new Error(`理由: ${nm} から Ajv 一式を読めない(${e.message})。ユーザーが次にすること: スキルの前提ツールのインストールを行う`);
  }
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    loadAjv();
    console.log('Ajv 一式を読めた');
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
