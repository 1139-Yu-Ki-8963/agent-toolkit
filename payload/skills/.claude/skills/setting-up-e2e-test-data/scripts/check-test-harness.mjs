#!/usr/bin/env node
// 目的: テストケースの JSON を読む前に、setting-up-e2e-test-harness が作る E2E テストを実行する仕組みが、アプリのリポジトリの e2e/ にあるかを確かめる。
// 引数: "<アプリのリポジトリのパス>"
// 読むもの: <アプリのリポジトリのパス>/e2e/info/準備情報.json(JSON として読めるかだけ)。ほかのファイルとフォルダは、開かずに、あるかだけを見る
// 書くもの: ないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行
// 終了コード: 0 は仕組みのファイルがそろっている。1 は足りないファイルがあるので中止する。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';

// 仕組みのファイルのうち、このスキルが読むか、なければ先へ進めないものだけを見る(古い名前のファイルは見ない。書く先を集める step が移す手順を出す)
export const REQUIRED = ['info/準備情報.json', 'e2e.config.ts', 'package.json', 'lib/users.mjs', 'lib/準備の確かめ.e2e.ts', 'node_modules'];

export function missingParts(repo) {
  const e2e = path.join(repo, 'e2e');
  const missing = REQUIRED.filter((rel) => !fs.existsSync(path.join(e2e, rel)));
  const info = path.join(e2e, 'info', '準備情報.json');
  if (!missing.includes('info/準備情報.json')) {
    try { JSON.parse(fs.readFileSync(info, 'utf8')); } catch { missing.unshift('info/準備情報.json(JSON として読めない)'); }
  }
  return missing.map((rel) => `e2e/${rel}`);
}

const [repo, ...extra] = process.argv.slice(2);
if (!repo || extra.length > 0) {
  console.error('理由: 引数の形が違う。');
  console.error('ユーザーが次にすること: node scripts/check-test-harness.mjs "<アプリのリポジトリのパス>" の形で実行する。');
  process.exit(2);
}
const missing = missingParts(repo);
if (missing.length > 0) {
  console.error(`理由: ${missing.join('、')} がない。`);
  console.error('ユーザーが次にすること: setting-up-e2e-test-harness で、E2E テストを実行する仕組みを作ってから、もう一度依頼する。');
  process.exit(1);
}
process.exit(0);
