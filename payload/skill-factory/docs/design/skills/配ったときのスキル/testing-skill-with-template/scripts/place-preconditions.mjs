#!/usr/bin/env node
// 目的: 実行の一覧の件の前提の状況の見出しから、実行のフォルダに置くファイルの中身(「- 中身:」の全文か、「- 元のファイル:」を読んで「- 変える前の文:」を「- 変えた後の文:」に置き換えたもの)と、「- 状態:」の行のパスと、「- コマンド:」の行を集め、置くファイルを書いて、前提の状況.json に書く
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/テスト計画書の内容.json と 実行の一覧.json、「- 元のファイル:」の行のファイル(先頭の「~」をホームのフォルダにする)
// 書くもの: 実行のフォルダの下の、前提の状況として置くファイル(「- 状態: ある」のパスは、置くファイルにないときだけ、空の中身で書く)、<一時フォルダのパス>/前提の状況.json(作るコマンドの一覧、写さないファイルのパスの一覧、空のフォルダを置くパスの一覧、置いたファイルの一覧)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた(実行の一覧が 0 件のときと、置くものが 0 件のときも 0)。1 は中止(元のファイルを読めない、変える前の文が 1 回だけ出ない、書けない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { expandHome } from './read-test-plan.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp || !fs.existsSync(path.join(tmp, '実行の一覧.json'))) {
  process.stderr.write('呼び出しの誤り: node scripts/place-preconditions.mjs "<一時フォルダのパス>" の形で、実行の一覧.json がある一時フォルダを渡して実行してください。\n');
  process.exit(2);
}
const stop = (reason, todo) => {
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${todo}\n`);
  process.exit(1);
};
const plan = JSON.parse(fs.readFileSync(path.join(tmp, 'テスト計画書の内容.json'), 'utf8'));
const list = JSON.parse(fs.readFileSync(path.join(tmp, '実行の一覧.json'), 'utf8'));

const files = [];
const skip = [];
const empty = [];
const commands = [];
const seen = new Set();
for (const run of list.実行の一覧) {
  // 同じ実行のフォルダを持つ件(実行の回数が 2 のシナリオ)は、何回目かが 1 の件だけを扱う
  if (run.前提の状況 === 'なし' || seen.has(run.実行のフォルダ)) continue;
  seen.add(run.実行のフォルダ);
  const s = plan.前提の状況[run.前提の状況];
  for (const f of s.ファイル) {
    let body = f.中身 ?? '';
    if (f.元のファイル !== undefined) {
      try {
        body = fs.readFileSync(expandHome(f.元のファイル), 'utf8');
      } catch {
        stop(`${f.元のファイル} を読めない。`, 'テスト計画書の前提の状況の「- 元のファイル:」の行のパスを確かめてから、もう一度実行する。');
      }
      for (const { 前, 後 } of f.置き換え) {
        if (body.split(前).length !== 2) stop(`変える前の文「${前.split('\n')[0]}」が、元のファイルに 1 回だけ出ない。`, 'テスト計画書の前提の状況の「- 変える前の文:」と元のファイルを見比べてから、もう一度実行する。');
        body = body.replace(前, () => 後 ?? '');
      }
    } else if (body !== '' && !body.endsWith('\n')) body += '\n';
    files.push({ パス: `${run.実行のフォルダ}${f.パス}`, 中身: body });
  }
  for (const st of s.状態) {
    const p = `${run.実行のフォルダ}${st.パス}`;
    if (st.状態 === 'ない') skip.push(p);
    else if (st.状態 === '読めない') empty.push(p);
    else if (!files.some((x) => x.パス === p)) files.push({ パス: p, 中身: '' });
  }
  for (const c of s.コマンド) commands.push({ 実行のフォルダ: run.実行のフォルダ, コマンド: c });
}

const failed = [];
for (const f of files) {
  try {
    fs.mkdirSync(path.dirname(f.パス), { recursive: true });
    fs.writeFileSync(f.パス, f.中身);
  } catch {
    failed.push(f.パス);
  }
}
if (failed.length > 0) stop(`${failed.join('、')} を書けない。`, '出力先のフォルダの権限と、テスト計画書の前提の状況のファイルのパスを確かめてから、もう一度実行する。');
fs.writeFileSync(path.join(tmp, '前提の状況.json'), JSON.stringify({
  作るコマンドの一覧: commands, 写さないファイルのパスの一覧: skip, 空のフォルダを置くパスの一覧: empty, 置いたファイルの一覧: files.map((f) => f.パス),
}, null, 2) + '\n');
