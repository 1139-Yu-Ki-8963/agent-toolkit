#!/usr/bin/env node
// 目的: 「仕様管理票を作りました」のチャットへの表示の行を、標準出力に出す。見出し「仕様管理票を作りました」と、書いたファイル 3 つのパス、要確認の件数、仕様の件数の行を持つ
// 引数: "<仕様管理のフォルダ>" <要確認の件数> <仕様の件数> ["<変更なしのファイルのパス>"...](step 7-1 の変更なしの一覧のパスを 0 個以上)
// 読むもの: なし
// 書くもの: 標準出力に 6 行(1 行目は太字の見出し、2 行目から 4 行目が書いたファイル 3 つ、5 行目が要確認の件数、6 行目が仕様の件数)。変更なしのファイルの行は、パスの後ろに「(変更なし)」を添える。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は表示を出した。2 は引数の誤り(件数が 0 以上の整数でない。変更なしのパスが 3 つのファイルのどれでもないときも 2)
import { guard, isMain } from './ledger-db.mjs';

export function resultLines(dir, needs, total, unchanged = []) {
  // OS と渡されたパスの書き方によらず、同じ形のパスを表示するため、パスの終わりの区切り(「/」か「\」)を除き、「\」を「/」にそろえて、表示のパスの区切りを「/」にする
  const base = String(dir).replace(/[\\/]+$/, '').split('\\').join('/');
  // 書き出す 3 つのファイルのどれに「(変更なし)」を添えるかを名前で決めるため、パスから、ファイルの名前(最後の「/」より後ろ)だけを取り出す
  const same = new Set(unchanged.map((p) => String(p).split('\\').join('/').split('/').pop()));
  const mark = (name) => `${base}/${name}${same.has(name) ? '(変更なし)' : ''}`;
  return ['**仕様管理票を作りました**', `- spec.db: ${mark('spec.db')}`, `- spec.sql: ${mark('spec.sql')}`, `- 仕様管理票.html: ${mark('仕様管理票.html')}`, `- 要確認の件数: ${needs} 件`, `- 仕様の件数: ${total} 件`];
}

function main() {
  const [dir, needs, total, ...unchanged] = process.argv.slice(2);
  // 変更なしのパスは、書き出す 3 つのファイルの名前で終わるものだけを受ける。ほかの名前は引数の誤りとする
  const names = ['spec.db', 'spec.sql', '仕様管理票.html'];
  // Windows の形のパスでもファイルの名前を取り出せるように、「\」を「/」にそろえてから、ファイルの名前を見る
  const badSame = unchanged.some((p) => !names.includes(String(p).split('\\').join('/').split('/').pop()));
  // 件数の引数は数字だけを受け、値が入っていない呼び出しを止める
  if (!dir || badSame || !/^[0-9]+$/.test(needs ?? '') || !/^[0-9]+$/.test(total ?? '')) {
    console.error('理由: 表示を出すスクリプトの引数が、"<仕様管理のフォルダ>" と 0 以上の整数 2 つ(要確認の件数、仕様の件数)と、書き出す 3 つのファイルのパス(変更なしの一覧。0 個以上)の形でない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" "<仕様管理のフォルダ>" <要確認の件数> <仕様の件数> ["<変更なしのファイルのパス>"...] の形で、もう一度実行する');
    process.exit(2);
  }
  console.log(resultLines(dir, Number(needs), Number(total), unchanged).join('\n'));
}
if (isMain(import.meta.url)) guard(main);
