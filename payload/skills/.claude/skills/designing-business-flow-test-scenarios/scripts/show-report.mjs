#!/usr/bin/env node
// 目的: シナリオの JSON から、シナリオの件数、網羅の ○ と × と全件の数、前の回との差、足りない箇所と仮に決めた点の件数、読んだ業務の資料のファイルの数を数え、チャットに出す報告「シナリオを作りました」の文面を作る。
// 引数: "<シナリオの JSON のパス>" "<シナリオの HTML のパス>"
// 読むもの: 引数の JSON
// 書くもの: なし(標準出力に、報告の文面 9 行を出す)
// 終了コード: 0 は出せた。1 は JSON を読めない。2 は引数の誤り
import fs from 'node:fs';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [jsonPath, htmlPath] = process.argv.slice(2);
if (process.argv.length !== 4 || !jsonPath || !htmlPath) die(2, '引数が、node show-report.mjs <シナリオの JSON のパス> <シナリオの HTML のパス> の形でない', '引数をこの形にそろえて、もう一度実行する');
let j;
try { j = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { die(1, `${jsonPath} を JSON として読めない(${e.code || e.message})`, '前の step が JSON を書いたかを確かめてから、もう一度実行する'); }
const sec = j['節'];
const st = sec['今回の状態'];
const cover = sec['網羅'];
const yes = cover.filter((r) => r['網羅'] === '○').length;
const no = cover.filter((r) => r['網羅'] === '×').length;
const first = st['前の回'] === 'なし';
const diff = first
  ? 'なし(この工程の 1 回目)'
  : `消えた指摘 ${st['消えた指摘'].length} 件、増えた指摘 ${st['増えた指摘'].length} 件、残った指摘 ${st['残った指摘'].length} 件、仮に決めた点 ${st['仮に決めた点の件数']['前の回']} 件 → ${st['仮に決めた点の件数']['今回']} 件`;
const lines = [
  'シナリオを作りました',
  `- シナリオの JSON: ${jsonPath}`,
  `- シナリオの HTML: ${htmlPath}`,
  `- シナリオ: ${j['シナリオ'].length} 件(追加したシナリオ: ${st['追加したシナリオ'].length > 0 ? st['追加したシナリオ'].join('、') : 'なし'})`,
  `- 網羅: 確かめている ${yes} 件、確かめていない ${no} 件、全 ${cover.length} 件(${jsonPath} の \`節.網羅\`)`,
  `- 前の回との差: ${diff}`,
  `- 足りない箇所: ${sec['足りない箇所'].length} 件(${jsonPath} の \`節.足りない箇所\`)`,
  `- 仮に決めた点: ${sec['仮に決めた点'].length} 件(${jsonPath} の \`節.仮に決めた点\`)`,
  `- 読んだ範囲: 業務の資料の ${sec['読んだ範囲']['ファイル'].length} ファイルの、業務の流れの見出しだけを読んだ(${jsonPath} の \`節.読んだ範囲\`)`,
];
process.stdout.write(lines.join('\n') + '\n');
