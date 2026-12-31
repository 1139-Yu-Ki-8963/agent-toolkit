#!/usr/bin/env node
// 目的: Ajv 一式(ajv、ajv-formats、ajv-keywords)が .tools/ にそろうかを、確かめる.mjs が読めるかで決め、Ajv を使うテストが飛ばす理由を出す部品
// 引数: なし(import して AJV_SKIP を使う)
// 読むもの: 確かめる.mjs が読む .tools/node_modules(環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダ)
// 書くもの: なし
// 終了コード: 該当なし(import して使う部品)
import { loadAjv } from '../../../共通/scripts/shared/確かめる.mjs';

// Ajv 一式を読めるときは false、読めないときは理由「道具(.tools/)がない」。node:test の { skip: AJV_SKIP } にそのまま渡せる
export const AJV_SKIP = (() => {
  try {
    loadAjv();
    return false;
  } catch {
    return '道具(.tools/)がない';
  }
})();
