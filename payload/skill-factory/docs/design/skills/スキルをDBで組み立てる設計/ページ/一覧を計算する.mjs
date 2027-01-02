#!/usr/bin/env node
// 目的: 一覧のページに埋める値を計算する。計算の部品は非同期に読み込むので、直すコマンド(試し/置き場.mjs。1 つのトランザクションの中で、続けて動く)が、別のプロセスとして呼ぶ。
// 引数: "<入力の JSON>" "<結果の JSON>"。入力は { root, data, conf, videos, linked }。root は、計算の部品(scripts/)と payload を読むフォルダ
// 読むもの: 入力の JSON と root。 書くもの: 結果の JSON。 終了コード: 0 は書いた。1 は計算の途中の失敗。2 は引数の誤り
import fs from 'node:fs';
import { computeList } from './作る.mjs';

const [from, to] = process.argv.slice(2);
if (!from || !to || !fs.existsSync(from)) { console.error('使い方: node 一覧を計算する.mjs "<入力の JSON>" "<結果の JSON>"'); process.exit(2); }
const { root, data, conf, videos, linked } = JSON.parse(fs.readFileSync(from, 'utf8'));
fs.writeFileSync(to, JSON.stringify(await computeList(root, data, conf, videos, linked)));
