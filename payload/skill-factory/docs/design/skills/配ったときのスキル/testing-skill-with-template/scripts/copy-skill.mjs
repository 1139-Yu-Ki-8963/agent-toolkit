#!/usr/bin/env node
// 目的: テスト対象のスキルのファイルを、実行の一覧の実行のフォルダごとの skills/<テスト対象のスキルの名前>/ に写し、空のフォルダを置くパスに空のフォルダを作る。前提の状況として置いたファイルは上書きせずに残す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/テスト計画書の内容.json、実行の一覧.json、前提の状況.json、テスト対象のスキルのフォルダの下のファイル
// 書くもの: 実行のフォルダの下の skills/<テスト対象のスキルの名前>/ と、空のフォルダを置くパスのフォルダ。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は写した(実行の一覧が 0 件のときも 0)。1 は中止(写せない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

// テスト対象のスキルのフォルダの直下のうち、作業のフォルダの成果物と、名前が「.」で始まるものは写さない
const EXCLUDED = ['tests', 'ui', '要件定義書.md', '分割設計書.md', '構成の案.md', '依頼の一覧.md'];

const [tmp] = process.argv.slice(2);
if (!tmp || !fs.existsSync(path.join(tmp, '前提の状況.json'))) {
  process.stderr.write('呼び出しの誤り: node scripts/copy-skill.mjs "<一時フォルダのパス>" の形で、前提の状況.json がある一時フォルダを渡して実行してください。\n');
  process.exit(2);
}
const read = (name) => JSON.parse(fs.readFileSync(path.join(tmp, name), 'utf8'));
const plan = read('テスト計画書の内容.json');
const list = read('実行の一覧.json');
const pre = read('前提の状況.json');
const src = plan.テスト対象のスキルのフォルダ;
// 「- 状態: ない」のパスは写さず、「- 状態: 読めない」のパスは、写さずに空のフォルダを作る
const excluded = new Set([...pre.写さないファイルのパスの一覧, ...pre.空のフォルダを置くパスの一覧].map((p) => path.resolve(p)));
try {
  const top = fs.readdirSync(src).filter((n) => !n.startsWith('.') && !EXCLUDED.includes(n));
  for (const dest of [...new Set(list.実行の一覧.map((r) => path.join(r.実行のフォルダ, 'skills', plan.テスト対象のスキルの名前)))]) {
    fs.mkdirSync(dest, { recursive: true });
    for (const n of top) {
      fs.cpSync(path.join(src, n), path.join(dest, n), {
        recursive: true,
        force: false,
        errorOnExist: false,
        filter: (from, to) => !path.basename(from).startsWith('.') && !excluded.has(path.resolve(to)),
      });
    }
  }
  if (list.実行の一覧.length > 0) for (const d of pre.空のフォルダを置くパスの一覧) fs.mkdirSync(d, { recursive: true });
} catch (e) {
  process.stderr.write(`理由: テスト対象のスキルを実行のフォルダに写せない(${String(e.message).split('\n')[0]})。\nユーザーが次にすること: テスト対象のスキルのフォルダと出力先のフォルダの権限を確かめてから、もう一度実行する。\n`);
  process.exit(1);
}
