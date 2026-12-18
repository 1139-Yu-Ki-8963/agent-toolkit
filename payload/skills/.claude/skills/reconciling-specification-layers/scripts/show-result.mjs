#!/usr/bin/env node
// 目的: 書いた結果のフォルダから、成果物の表示「検査の結果の表示」を、assets/手順の進め方/検査の結果の表示.md の型の 14 行(孤立、下流に無い、上流に無い、ずれ、変わったかもしれない、変わったかもしれない見出しの件数を含む)で標準出力に出す
// 引数: "<結果のフォルダ>" "<作業のフォルダ>"
// 読むもの: 結果のフォルダの 検査の結果.json
// 書くもの: なし(標準出力に表示を出す)
// 終了コード: 0 は出した。1 は検査の結果.json を読めない。2 は引数の誤り
import path from 'node:path';
import { fail, readJson, KINDS } from './ledger-common.mjs';

const [dir, work] = process.argv.slice(2);
if (process.argv.length !== 4 || !dir || !work) fail('引数が足りない', 'node scripts/show-result.mjs "<結果のフォルダ>" "<作業のフォルダ>" の形で実行する', 2);
const r = readJson(path.join(dir, '検査の結果.json'));
// スキルが決めたパスは、作業のフォルダからの相対パスで書く
const rel = (p) => path.relative(path.resolve(work), path.resolve(p)).split(path.sep).join('/');
const n = (k) => r.指摘.filter((f) => f.前の回と比べた状態 === k).length;
const tally = (k) => r.工程の間のつながりの表.filter((x) => x.届いた先 === k).length;
const lines = [
  '**仕様のトレーサビリティの検査の結果**',
  `- 合否: ${r.合否}`,
  ...KINDS.map((k) => `- ${k}: ${r.件数[k]} 件`),
  `- 影響の範囲: ずれた記載と、変わったかもしれない記載と見出しの古いキー ${r.影響の範囲.length} 件から、下流の記載 ${new Set(r.影響の範囲.flatMap((x) => x.下流のキー)).size} 件`,
  `- 承認済みの下流なし: ${r.承認済みの下流なし.length} 件`,
  `- 承認済みの上流なし: ${r.承認済みの上流なし.length} 件`,
  `- 要件の到達: 詳細設計まで ${tally('詳細設計まで')} 件、基本設計まで ${tally('基本設計まで')} 件、届いていない ${tally('届いていない')} 件`,
  `- 前の回との違い: 新しく出た ${n('新しく出た')} 件、変わらない ${n('変わらない')} 件、変わった ${n('変わった')} 件、なくなった ${r.前の回との違い.なくなった指紋.length} 件`,
  `- 検査の報告: ${rel(path.join(dir, '検査の報告.html'))}`,
];
process.stdout.write(lines.join('\n') + '\n');
