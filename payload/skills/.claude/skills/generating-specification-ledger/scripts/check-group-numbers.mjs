#!/usr/bin/env node
// 目的: 組の一覧の候補の番号が、承認の候補の一覧にある番号であることを、つながりの一覧に沿って確かめる部品
// 引数: なし(import して checkGroupNumbers を呼ぶ)
// 読むもの: ../references/組の一覧.つながり.json と、引数で受けるフォルダの 承認の候補の一覧.json
// 書くもの: なし
// 終了コード: 該当なし(import して使う部品)
import fs from 'node:fs';
import { checkLinks } from './check-links.mjs';

const LINK_LIST = new URL('../references/組の一覧.つながり.json', import.meta.url);

// 戻り値: 外れた箇所の文の一覧。組ごとの番号の配列を、1 件 1 番号の形に並べ直してから確かめる
export function checkGroupNumbers(groupsJson, dir) {
  const list = JSON.parse(fs.readFileSync(LINK_LIST, 'utf8'));
  const { 配列, 欄 } = list.番号の元;
  const items = groupsJson[配列.slice(1)].flatMap((g) => g[欄].map((n) => ({ [欄]: n })));
  return checkLinks(list, { 番号の一覧: items }, dir);
}
