#!/usr/bin/env node
// 目的: 準備のファイルの中身を決める step で決め直した準備情報の下書きを、build-preparation-info.mjs --compare --from で形で確かめて今の中身と比べ、形に合えば、中身が違うか、ない書く先だけを書き直す(info/準備情報.json は下書きに識別と番号を補ったもの、reports/準備情報.html は作り直し)。この実行で書いた準備情報の書き直しなので、上書きを聞かない
// 引数: "<準備情報の下書きの JSON>" "<e2e のフォルダ>"
// 読むもの: <準備情報の下書きの JSON>、<e2e のフォルダ>/info/準備情報.json と reports/準備情報.html(build-preparation-info.mjs が読む)
// 書くもの: <e2e のフォルダ>/info/準備情報.json と reports/準備情報.html(中身が違うか、ないときだけ)。標準出力に、形に合うときは JSON(compared、written、warnings)、形に合わないときは形に合わない欄ごとの行
// 終了コード: 0 は形に合い、書き終えた。1 は下書きが形に合わない(何も書かない)。2 は build-preparation-info.mjs を実行できないか、書けない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePreparationInfo } from './build-preparation-info.mjs';

const builder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'build-preparation-info.mjs');
const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const [draft, dir, ...extra] = process.argv.slice(2);
if (!draft || !dir || extra.length > 0) stop('write-prep-info-redraft.mjs の引数の形が違う', 'node write-prep-info-redraft.mjs "<準備情報の下書きの JSON>" "<e2e のフォルダ>" の形で実行し直す。');
const first = (r) => `${r.stderr || r.stdout}`.split('\n').find((l) => l.trim()) ?? '';
const cmp = spawnSync(process.execPath, [builder, '--compare', '--from', draft, dir], { encoding: 'utf8' });
if (cmp.status === 1) {
  // 形に合わない欄の行を、やり直しの step が「準備の確かめの違反」にするため、標準出力に写す
  for (const l of cmp.stderr.split('\n')) if (l.trim()) console.log(l);
  process.exit(1);
}
if (cmp.status !== 0) stop(`build-preparation-info.mjs を実行できない(${first(cmp)})。`, 'スキルのフォルダに scripts/build-preparation-info.mjs があり、このスキルのツールのフォルダに eta と minisearch があるかを、章「前提ツール」のコマンドで確かめてから、もう一度依頼する。');
const compared = {};
const warnings = [];
for (const l of cmp.stdout.split('\n')) {
  // 比べた結果の行を、結果(同じ、違う、ない)とパスに分けるため
  const m = l.match(/^(同じ|違う|ない): (.+)$/);
  if (m) compared[m[2]] = m[1];
  else if (l.startsWith('警告: ')) warnings.push(l.slice(4));
}
const info = path.join(dir, 'info', '準備情報.json');
const html = path.join(dir, 'reports', '準備情報.html');
const stateOf = (p) => Object.entries(compared).find(([k]) => path.resolve(k) === path.resolve(p))?.[1] ?? 'ない';
const written = [];
if (stateOf(info) !== '同じ') {
  try { writePreparationInfo(draft, info); written.push('info/準備情報.json'); }
  catch { stop(`${info} を書けない。`, `${dir} に書けるかを確かめてから、もう一度依頼する。`); }
}
if (stateOf(html) !== '同じ') {
  const b = spawnSync(process.execPath, [builder, dir], { encoding: 'utf8' });
  if (b.status !== 0) stop(`E2E テスト準備情報を作れない(${first(b)})。`, 'このスキルのツールのフォルダに eta と minisearch があるかを、章「前提ツール」のコマンドで確かめてから、もう一度依頼する。');
  written.push('reports/準備情報.html');
}
console.log(JSON.stringify({ compared: { 'info/準備情報.json': stateOf(info), 'reports/準備情報.html': stateOf(html) }, written, warnings }, null, 2));
process.exit(0);
