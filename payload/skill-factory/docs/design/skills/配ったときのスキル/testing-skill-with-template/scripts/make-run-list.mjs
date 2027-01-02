#!/usr/bin/env node
// 目的: 出力先のフォルダの下に、実行日時(YYYY-MM-DD-HHMM)の名前のフォルダを新しく作ってテスト計画書を写し、スキルの中身のハッシュ値を計算し、テスト計画書の内容の流す行から、シナリオの番号と何回目かと実行のフォルダのパスの組を作って、実行の一覧と未実施の実行の一覧を実行の一覧.json に書く
// 引数: "<一時フォルダのパス>" "<出力先のフォルダ>"(先頭の「~」はホームのフォルダにする。語句「テスト計画書のフォルダ」のときは、テスト計画書のパスから末尾のファイル名を除いたフォルダ) ["<実行日時>"](見本とテストのときだけ渡す。省くと今の日時)
// 読むもの: <一時フォルダのパス>/テスト計画書の内容.json、テスト計画書、テスト対象のスキルのフォルダの下のファイル
// 書くもの: <出力先のフォルダ>/<実行日時>/テスト計画書.md(テストを始めたときのテスト計画書の写し)、<一時フォルダのパス>/実行の一覧.json。標準出力に実行日時のフォルダのパス。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(実行日時のフォルダを作れないか、テスト計画書を写せないか、ハッシュ値を計算できない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { contentHash } from './content-hash.mjs';
import { expandHome } from './read-test-plan.mjs';

const [tmp, outArg, stamp] = process.argv.slice(2);
if (!tmp || !outArg || !fs.existsSync(path.join(tmp, 'テスト計画書の内容.json'))) {
  process.stderr.write('呼び出しの誤り: node scripts/make-run-list.mjs "<一時フォルダのパス>" "<出力先のフォルダ>" の形で、テスト計画書の内容.json がある一時フォルダを渡して実行してください。\n');
  process.exit(2);
}
const plan = JSON.parse(fs.readFileSync(path.join(tmp, 'テスト計画書の内容.json'), 'utf8'));
const outDir = outArg === 'テスト計画書のフォルダ' ? path.dirname(plan.テスト計画書のパス) : expandHome(outArg);
const p = (n) => String(n).padStart(2, '0');
const d = new Date();
const name = stamp || `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
const runDir = path.join(outDir, name);
try {
  // 同じ名前のフォルダがあるときは作らずに止める(スキルが書くのは、新しく作った空のフォルダの下だけとするため)
  fs.mkdirSync(runDir, { recursive: false });
} catch (e) {
  process.stderr.write(`理由: 実行日時のフォルダを作れない(${String(e.message).split('\n')[0]})。\nユーザーが次にすること: 出力先のフォルダと権限を確かめ、同じフォルダが既にあるときは 1 分待ってから、もう一度実行する。\n`);
  process.exit(1);
}

// テストの間にスキルかテスト計画書が変わっても、始めたときの中身と結果を結び付けられるように、ここで計算して写す
let hash;
try {
  hash = contentHash(plan.テスト対象のスキルのフォルダ);
  fs.copyFileSync(plan.テスト計画書のパス, path.join(runDir, 'テスト計画書.md'));
} catch (e) {
  process.stderr.write(`理由: スキルの中身のハッシュ値を計算できないか、テスト計画書を ${runDir} に写せない(${String(e.message).split('\n')[0]})。\nユーザーが次にすること: テスト対象のスキルのフォルダと出力先のフォルダの権限を確かめてから、もう一度実行する。\n`);
  process.exit(1);
}

const runs = [];
const notRun = [];
for (const row of plan.流す行) {
  const scenario = row['シナリオの番号'];
  const times = Number(row['実行の回数'] || '1');
  const situation = row['前提の状況'];
  for (let n = 1; n <= times; n++) {
    // 同じシナリオの 2 回目は、1 回目と同じ実行のフォルダを使う
    const item = { シナリオ: scenario, 何回目: n, 実行のフォルダ: `${path.join(runDir, scenario)}/`, 前提の状況: situation };
    if (situation === 'なし' || Object.hasOwn(plan.前提の状況, situation)) runs.push(item);
    else notRun.push({ シナリオ: scenario, 何回目: n, 理由: '前提の状況の中身がテスト計画書にない' });
  }
}
fs.writeFileSync(path.join(tmp, '実行の一覧.json'), JSON.stringify({ 実行日時のフォルダ: runDir, スキルの中身のハッシュ値: hash, 実行の一覧: runs, 未実施の実行の一覧: notRun }, null, 2) + '\n');
process.stdout.write(`${runDir}\n`);
