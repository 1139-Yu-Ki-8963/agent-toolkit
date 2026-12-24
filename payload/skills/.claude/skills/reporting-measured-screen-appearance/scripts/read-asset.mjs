#!/usr/bin/env node
// 目的: assets/ の設定の JSON を、読む直前に references/ の同じ名前の形のファイルで確かめてから読む部品
// 引数: なし(部品。実行しない)
// 読むもの: assets/<名前>.json、references/<名前>.schema.json
// 書くもの: なし
// 終了コード: なし(形に合わないとき、読めないとき、Ajv を読めないときは、AssetError を投げる)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as runShape } from './check-shape.mjs';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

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
  const file = path.join(SKILL, 'assets', `${name}.json`);
  const { code, lines } = runShape(path.join(SKILL, 'references', `${name}.schema.json`), file);
  const why = lines.slice(0, 3).join('、');
  if (code === 1) throw new AssetError(`assets/${name}.json が形のファイルに合わない(${why})。`, 'スキルを入れ直してから、もう一度実行する。');
  if (code !== 0) throw new AssetError(`assets/${name}.json を形のファイルで確かめられない(${why})。`, 'スキルの前提ツールのインストールを行ってから、もう一度実行する。');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
