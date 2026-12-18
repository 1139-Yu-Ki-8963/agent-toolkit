#!/usr/bin/env node
// 目的: 成果物の表示「仕様のトレーサビリティを作りました」を、書いた仕様のトレーサビリティのフォルダから作って標準出力に出す(「今回承認したもの」は、番号でつないだつながりとして人に聞かずに記録した承認の行を除く)。実行者は、この出力をそのままチャットに表示する
// 引数: "<書いた仕様のトレーサビリティのフォルダ>" "<前のフォルダ または なし>"
// 読むもの: <書いた仕様のトレーサビリティのフォルダ>/ の 記載の一覧.json、つながり.json、承認の記録.json、<前のフォルダ>/承認の記録.json
// 書くもの: なし(標準出力に表示を出す)
// 終了コード: 0 は出した。1 は入力の JSON が形に外れる。2 は引数の誤り
import path from 'node:path';
import { LAYERS, checkShape, fail, loadPrevious, readJson, waitingUpstream } from './ledger-lib.mjs';

if (process.argv.length !== 4) fail('引数が 2 つでない', 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" "<書いた仕様のトレーサビリティのフォルダ>" "<前のフォルダ>" の形で実行する', 2);
const [dest, prevDir] = process.argv.slice(2);
for (const [s, f] of [['記載の一覧', '記載の一覧.json'], ['つながり', 'つながり.json'], ['承認の記録', '承認の記録.json']]) checkShape(s, path.join(dest, f));
const ledger = readJson(path.join(dest, '記載の一覧.json'));
const links = readJson(path.join(dest, 'つながり.json'));
const approvals = readJson(path.join(dest, '承認の記録.json')).承認;
const prev = loadPrevious(prevDir);
const count = (f) => ledger.記載.filter(f).length;
const waiting = waitingUpstream(ledger.記載, links.つながり, links.下流に無いと承認したもの).length;
console.log([
  '**仕様のトレーサビリティを作りました**',
  `- 仕様のトレーサビリティのフォルダ: ${dest}`,
  `- 記載: ${ledger.記載.length} 件(${LAYERS.map((l) => `${l} ${count((e) => e.工程 === l)}`).join('、')})`,
  `- 前の回と比べた状態: 新しく出た ${count((e) => e.前の回と比べた状態 === '新しく出た')}、変わらない ${count((e) => e.前の回と比べた状態 === '変わらない')}、変わった ${count((e) => e.前の回と比べた状態 === '変わった')}、なくなった ${ledger.なくなった記載.length}`,
  `- つながり: ${links.つながり.length} 件(番号 ${links.つながり.filter((l) => l.出どころ === '番号').length}、人が承認した案 ${links.つながり.filter((l) => l.出どころ === '人が承認した案').length})`,
  `- 今回承認したもの: ${approvals.slice(prev ? prev.approvals.承認.length : 0).filter((a) => a.出どころ !== '番号').length} 件`,
  `- 承認を待っている上流の記載: ${waiting} 件`,
  `- 読めなかった資料: ${ledger.読めなかった資料.length} 件`,
].join('\n'));
