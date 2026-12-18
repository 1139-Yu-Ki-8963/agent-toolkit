#!/usr/bin/env node
// 目的: 前の仕様のトレーサビリティの文書の読み方の設定を、今回の文書にそのまま使えるかを確かめ、使えるときは一時フォルダに写す(工程ごとの文書の指定が同じで、基準のフォルダが同じで、確かめが外れない)
// 引数: "<前のフォルダ または なし>" "<基準のフォルダ>" "<一時フォルダ>" --要件 "<パス>" --基本設計 "<パス>" --詳細設計 "<パス>"(文書は工程ごとに 1 つ以上)
// 読むもの: <前のフォルダ>/文書の読み方の設定.json と、その設定が指す文書
// 書くもの: <一時フォルダ>/文書の読み方の設定.json(使えるときだけ)。環境変数 TMPDIR の下の一時フォルダ ledger-cfg-(確かめのために作り、終わる前に消す)
// 終了コード: 0 は使える(写した)。5 は使えない(前の設定がないか、文書の指定か基準のフォルダが違うか、確かめが外れる)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { checkReadingConfig, fail, loadPrevious, parseDocArgs, writeJson } from './ledger-lib.mjs';

const { docs, rest } = parseDocArgs(process.argv.slice(2));
if (rest.length !== 3) fail('引数の数が違う', 'node "<SKILL.md があるフォルダ>/scripts/reuse-config.mjs" "<前のフォルダ>" "<基準のフォルダ>" "<一時フォルダ>" --要件 "<パス>" ... の形で実行する', 2);
const [prevDir, base, tmp] = rest;
const prev = loadPrevious(prevDir);
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
if (!prev || path.resolve(prev.config.基準のフォルダ) !== path.resolve(base)) process.exit(5);
if (!prev.config.工程.every((l) => same(l.文書, docs[l.名前]))) process.exit(5);
if (checkReadingConfig(prev.config).length > 0) process.exit(5);
fs.mkdirSync(tmp, { recursive: true });
writeJson(path.join(tmp, '文書の読み方の設定.json'), prev.config);
