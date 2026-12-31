#!/usr/bin/env node
// 目的: assets/ の設定の JSON を、読む直前に references/ の同じ名前の形のファイルで確かめてから読む部品(合否と止まる文は 共通/scripts/決まり/まとめ.sql/受け渡し.sql が決める)
// 引数: なし(部品。実行しない)
// 読むもの: assets/<名前>.json、references/<名前>.schema.json
// 書くもの: なし
// 終了コード: なし(形に合わないとき、読めないときは、AssetError を投げる)
import スキル from './スキル.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from './shared/確かめる.mjs';

const SKILL = スキル.dir();

// reason は止まった理由、next はユーザーが次にすること。message は、2 つを「理由: 」と「ユーザーが次にすること: 」の形で並べた文。
export class AssetError extends Error {
  constructor(reason, next) { super(`理由: ${reason} ユーザーが次にすること: ${next}`); this.reason = reason; this.next = next; }
}

// 値を、最初に使うときに 1 回だけ作って覚える関数を返す。部品を import しただけでは設定の JSON を読まないので、前提ツールを入れる前の step のスクリプトが止まらない。
export const once = (make) => {
  let made = null;
  return () => { made ??= { value: make() }; return made.value; };
};

export function readAsset(name) {
  const inputs = { 形: スキル.part(path.join(SKILL, 'references', `${name}.schema.json`)), 道: スキル.part(path.join(SKILL, 'assets', `${name}.json`)), 呼び名: `assets/${name}.json`, 次: 'スキルを入れ直してから、もう一度実行する。' };
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり/まとめ.sql/受け渡し.sql'), inputs: Object.fromEntries(Object.entries(inputs).map(([k, 値]) => [k, { 値 }])) });
  if (p) throw new AssetError(p.理由, p.直し方);
  return 出す物.中身;
}
