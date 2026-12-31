// 目的: 準備の検査の決まりの SQL が、自分では得られない事実(lib/users.mjs の利用者の名前、DB の表の一覧)を渡す。合否は、決まりが決める
// 引数: なし(決まりの行「-- 事実: 準備の検査/事実.mjs」を見て、決まり/e2eを動かす.json の行 check が 書き出す.mjs の --事実 に渡す)。値「確かめ」が確かめの名前、値「引数」が確かめごとの引数の JSON の配列
// 読むもの: カレントの e2e のフォルダの下の、確かめの名前ごとのファイル。secrets/ の 2 つのファイルは、決まりが 決まり/まとめ.sql/秘密.sql で読む
// 書くもの: なし
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { countFacts } from '../e2e-code-scan.mjs';

const FACTS = {
  counts: async (args) => ({ 件数の事実: await countFacts(...args) }),
  // lib/users.mjs の users の名前。コードを動かすので、ここで読む。読み込めないときは、見ない
  async accounts() {
    try {
      const { users } = await import(pathToFileURL(path.resolve('lib/users.mjs')).href);
      if (Array.isArray(users)) return { 利用者の名前: users.map((u) => u?.name ?? null) };
    } catch { /* 5 つの export の確かめだけを違反にする */ }
    return {};
  },
};
export default (values) => FACTS[values.確かめ](JSON.parse(values.引数));
