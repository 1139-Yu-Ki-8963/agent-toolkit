#!/usr/bin/env node
// 目的: step 4-2 で、一時フォルダのテスト計画書の下書きを、出力先のフォルダの テスト計画書.md の今の中身と比べ、ファイルがないときと、--overwrite を付けて中身が違うときだけ、書く中身を一時フォルダの中に作り、書く先と一時フォルダの中のパスの組の一覧を出す。書く先には書かない(書く先へは step 4-4 がファイルを書くツールで書く)。中身が違い、--overwrite がないときは、中身を作らずに上書きするパスと、今のファイルが章「シナリオテストの表」を持つかを出す
// 引数: "<一時フォルダのパス>" "<出力先のフォルダ>" [--overwrite]
// 読むもの: <一時フォルダのパス>/テスト計画書の下書き.md、<出力先のフォルダ>/テスト計画書.md(あるとき)
// 書くもの: <一時フォルダのパス>/書く中身/テスト計画書.md と <一時フォルダのパス>/書く一覧.json(どちらも、作る前に前の実行のものを消す。終了コード 0 のときだけ作る)。終了コード 0 と 3 のときは、標準出力に JSON {"書く一覧": [{"書く先", "中身のパス", "既にある"}], "変更なし": [<パス>]}。終了コード 4 のときは、標準出力に JSON {"上書きするパス", "シナリオテストの表"}。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書く一覧(1 件)を出した。1 は中止(下書きか今のファイルを読めない、一時フォルダに書けない)。2 は引数の誤り。3 は中身が同じで、書く一覧が 0 件。4 は中身が違い、--overwrite がないので、書く中身を作らなかった
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const overwrite = args.includes('--overwrite');
const [tmp, outArg, ...extra] = args.filter((a) => a !== '--overwrite');
if (!tmp || !outArg || extra.length > 0) {
  console.error('引数が足りない。node scripts/write-test-plan.mjs "<一時フォルダのパス>" "<出力先のフォルダ>" [--overwrite] の形で実行してください。');
  process.exit(2);
}
const stop = (reason, todo) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${todo}`);
  process.exit(1);
};
const draft = path.join(tmp, 'テスト計画書の下書き.md');
// 書く先は、ファイルを書くツールが絶対パスを求めるので、絶対パスにする
const target = path.resolve(outArg.replace(/\/+$/, ''), 'テスト計画書.md');
// 中身のパスも、ファイルを読むツールが絶対パスを求めるので、絶対パスにする
const contentDir = path.resolve(tmp, '書く中身');
const listFile = path.join(tmp, '書く一覧.json');
let body;
try { body = fs.readFileSync(draft, 'utf8'); } catch { stop(`${draft} を読めない。`, 'step 4-1 からもう一度実行して、テスト計画書の下書きを書いてから、もう一度実行する。'); }
// 前の実行の書く中身と書く一覧が残ると、step 4-5 が古い一覧で確かめるので、比べる前に消す
try {
  fs.rmSync(contentDir, { recursive: true, force: true });
  fs.rmSync(listFile, { force: true });
} catch { stop(`${contentDir} を消せない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)の権限を確かめてから、もう一度実行する。'); }
const exists = fs.existsSync(target);
if (exists) {
  let now;
  try { now = fs.readFileSync(target, 'utf8'); } catch { stop(`${target} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。'); }
  if (now === body) {
    process.stdout.write(JSON.stringify({ 書く一覧: [], 変更なし: [target] }) + '\n');
    process.exit(3);
  }
  if (!overwrite) {
    const scenario = now.split(/\r?\n/).some((l) => l.trim() === '## シナリオテストの表') ? 'ある' : 'ない';
    process.stdout.write(JSON.stringify({ 上書きするパス: target, シナリオテストの表: scenario }) + '\n');
    process.exit(4);
  }
}
const result = { 書く一覧: [{ 書く先: target, 中身のパス: path.join(contentDir, 'テスト計画書.md'), 既にある: exists }], 変更なし: [] };
try {
  fs.mkdirSync(contentDir, { recursive: true });
  fs.writeFileSync(result.書く一覧[0].中身のパス, body);
  fs.writeFileSync(listFile, JSON.stringify(result));
} catch { stop(`${contentDir} に書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。'); }
process.stdout.write(JSON.stringify(result) + '\n');
