#!/usr/bin/env node
// 目的: シナリオの JSON の見出しの一覧(節.読んだ範囲.見出しの分け方)と、行の範囲から、SKILL.md の step 3-1 の途中の結果(結合と総合の「見出しの分け方」)を書く。同じ名前の見出しが 2 つ以上あっても、AI が手で対応させずに、行の範囲がずれないようにする
// 引数: <シナリオの JSON のパス> <途中の結果の JSON を書くパス>
// 読むもの: 引数のシナリオの JSON
// 書くもの: 途中の結果の JSON(形は references/途中の結果.schema.json の step 3-1)
// 終了コード: 0 は書けた。1 は読めないか、見出しの行が行の範囲を持たない(標準エラーに「理由:」と「ユーザーが次にすること:」の行)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const args = process.argv.slice(2);
if (args.length !== 2) die(2, '引数が、node scenario-headings.mjs <シナリオの JSON のパス> <途中の結果の JSON を書くパス> の形でない', '引数をこの形にそろえて、もう一度実行する');
const [src, out] = args;
let rows;
try { rows = JSON.parse(fs.readFileSync(src, 'utf8'))['節']['読んだ範囲']['見出しの分け方']; } catch (e) { die(1, `${src} から見出しの一覧を読めない(${e.code || e.message})`, 'シナリオの JSON のパスを確かめてから、もう一度実行する'); }
if (!Array.isArray(rows)) die(1, `${src} に見出しの一覧(節.読んだ範囲.見出しの分け方)がない`, 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する');
if (rows.some((r) => !r['行の範囲'])) die(1, `${src} の節「読んだ範囲」の欄「見出しの分け方」に、行の範囲がない(古い版で作ったシナリオの JSON)`, 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する');

const list = rows.map((r) => ({
  ファイル: r['ファイル'],
  見出し: r['見出し'],
  本文の行の範囲: r['行の範囲'],
  分け方: r['分け方'],
  参照の種類: r['分け方'] === '参照' && r['決め手になった文'] === '対象の名前も、リンクのつながりもない' ? '指されていない参照' : 'なし',
  決め手になった文: r['決め手になった文'],
}));
const result = { 版: '1', step: '3-1', 対象の名前: 'なし', 範囲の見出しが0件か: list.some((r) => r['分け方'] === '範囲') ? 'いいえ' : 'はい', 見出しの分け方: list };
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
process.stdout.write(`書いた: ${out}(見出し ${list.length} 件)\n`);
