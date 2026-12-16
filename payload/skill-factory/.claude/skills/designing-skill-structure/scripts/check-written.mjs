#!/usr/bin/env node
// 目的: step 9-6 で、step 9-5 がファイルを書くツールで書いた書く一覧の 1 件ごとに、書く先の中身が一時フォルダの中の中身と 1 字も違わないかを確かめ、確かめた書く先を、この実行で書いたファイルの一覧に追加する
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/書く一覧.json、書く一覧の書く先のファイルと、一時フォルダの中のパスのファイル、<一時フォルダのパス>/書いたファイルの一覧.json(あるときだけ)
// 書くもの: <一時フォルダのパス>/書いたファイルの一覧.json(すべて一致したときだけ)
// 終了コード: 0 はすべての書く先が一時フォルダの中の中身と一致した(書く一覧が 0 件のときを含む)。1 は読めないか、一致しない書く先がある。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [tmp, ...extra] = process.argv.slice(2);
if (!tmp || extra.length > 0) stop(2, 'check-written.mjs の引数が、一時フォルダのパス 1 つでない。', 'スキルの step のとおりに引数を渡して、もう一度実行する。');

const readJson = (p) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return stop(1, `${p} を読めない。`, 'スキルをもう一度実行する。');
  }
};
const list = readJson(path.join(tmp, '書く一覧.json'))['書く一覧'];
const differ = [];
for (const f of list) {
  let written;
  let expected;
  try {
    expected = fs.readFileSync(f.中身のパス);
  } catch {
    stop(1, `${f.中身のパス} を読めない。`, 'スキルをもう一度実行する。');
  }
  try {
    written = fs.readFileSync(f.書く先);
  } catch {
    differ.push(f.書く先);
    continue;
  }
  // 改行や末尾の空白の違いも見落とさないように、文字でなくバイトの並びで比べる。
  if (!written.equals(expected)) differ.push(f.書く先);
}
if (differ.length > 0) stop(1, `${differ.join('、')} の中身が、一時フォルダの中の書く中身と違うか、ない。`, 'そのファイルの権限と、出力先のフォルダに書けるかを確かめてから、もう一度実行する。');

const recordPath = path.join(tmp, '書いたファイルの一覧.json');
const record = fs.existsSync(recordPath) ? readJson(recordPath) : [];
try {
  fs.writeFileSync(recordPath, JSON.stringify([...new Set([...record, ...list.map((f) => f.書く先)])]));
} catch {
  stop(1, `${recordPath} に書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
}
