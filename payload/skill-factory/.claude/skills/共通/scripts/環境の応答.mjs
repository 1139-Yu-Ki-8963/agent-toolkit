#!/usr/bin/env node
// 目的: 起動済みのテスト専用の環境が応答するかを、HTTP の GET 1 回で聞く。決まり 決まり/まとめ.sql/check-users-env.sql の --事実 で動かし、応答の有無だけを渡す(合否は決まりが決める)
// 引数: なし(書き出す.mjs が、値 e2e と、道 下書き を渡す)
// 読むもの: 準備情報の下書き。環境の形が「起動済みのテスト専用の環境を使う」のときは、その URL
// 書くもの: なし
import fs from 'node:fs';
import path from 'node:path';

export default async (values, base, paths) => {
  let env;
  try { env = JSON.parse(fs.readFileSync(path.resolve(base, paths.下書き), 'utf8')).categories.環境.shape; } catch { return {}; }
  if (!env?.shape || !fs.existsSync(path.resolve(base, values.e2e ?? '')) || env.shape.value === '実行のたびに立てて止める') return {};
  // 待ちの上限 10 秒: 1 回の GET が、これを超えて返らないときは、応答しない環境として扱う
  let ok = false;
  try { ok = (await fetch(env.runningUrl?.value, { signal: AbortSignal.timeout(10000) })).ok; } catch { /* 応答がない */ }
  return { 応答: { ok } };
};
