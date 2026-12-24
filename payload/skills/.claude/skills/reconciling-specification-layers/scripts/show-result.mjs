#!/usr/bin/env node
// 目的: 「検査の結果」のチャットへの表示の行を、標準出力に出す。太字の見出し「仕様管理票を検査しました」(完了の 1 行)と、書いた 4 つのファイル(spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json)のパス、要確認の件数、仕様の件数の行を持つ。書く前の中身と同じだったファイルは、パスの後ろに「(変更なし)」を添える
// 引数: "<仕様管理のフォルダ>" <要確認の件数> <仕様の件数> [<変更なしのパス> ...]
// 読むもの: なし
// 書くもの: 標準出力に 7 行(1 行目は太字の見出し)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は表示を出した。1 は想定していない誤り。2 は引数の誤り(件数が 0 以上の整数でない)
import { guard, isMain } from './ledger-db.mjs';

const NAMES = ['spec.db', 'spec.sql', '仕様管理票.html', '検査の指摘.sarif.json'];
export function resultLines(dir, needs, total, unchanged = []) {
  // 末尾の区切りを除き、Windows の区切り(\)を / にそろえて、表示のパスの区切りを / にする
  const base = String(dir).replace(/[\\/]+$/, '').split('\\').join('/');
  // 変更なしのパスも同じ区切りにそろえて、フォルダのパスと文字で比べられるようにする
  const same = unchanged.map((p) => String(p).split('\\').join('/'));
  // 変更なしのパスの一覧にこのファイルがあるときだけ、パスの後ろに「(変更なし)」を添える
  const mark = (name) => (same.some((p) => p === `${base}/${name}` || p.endsWith(`/${name}`)) ? '(変更なし)' : '');
  return ['**仕様管理票を検査しました**', ...NAMES.map((n) => `- ${n}: ${base}/${n}${mark(n)}`), `- 要確認の件数: ${needs} 件`, `- 仕様の件数: ${total} 件`];
}

function main() {
  const [dir, needs, total, ...unchanged] = process.argv.slice(2);
  // 件数の 2 つの引数が 0 以上の整数でないときに、誤った件数を表示しないために、数字だけの文かを見る
  if (!dir || !/^[0-9]+$/.test(needs ?? '') || !/^[0-9]+$/.test(total ?? '')) {
    console.error('理由: 表示を出すスクリプトの引数が、"<仕様管理のフォルダ>" と 0 以上の整数 2 つ(要確認の件数、仕様の件数)で始まる形でない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" "<仕様管理のフォルダ>" <要確認の件数> <仕様の件数> [<変更なしのパス> ...] の形で、もう一度実行する');
    process.exit(2);
  }
  console.log(resultLines(dir, Number(needs), Number(total), unchanged).join('\n'));
}
if (isMain(import.meta.url)) guard(main);
