#!/usr/bin/env node
// 目的: step 6-1 の「使う人が実行するコマンド」の表示を、一時フォルダの集めたアカウントの一覧と出力先のフォルダから作って標準出力に出す。表示の行の決まりは assets/進め役/使う人が実行するコマンドの表示.md
// 引数: "<一時フォルダのパス>" "<出力先のフォルダ>"
// 読むもの: <一時フォルダのパス>/集めたアカウントの一覧.json
// 書くもの: なし(標準出力に表示の行)
// 終了コード: 0 は表示を出した。2 は呼び出しの誤りか、一覧を読めない(標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { headLines } from './merge-accounts.mjs';

// 出力先のフォルダの末尾の / を外して、ファイルの名前をつなぐ(依頼の形 projects/sample-shop/e2e/ のときに // にしないため)
const join = (dir, name) => `${String(dir).replace(/[\\/]+$/, '')}/${name}`;

export function userCommandLines(list, outDir) {
  const out = [
    '使う人が実行するコマンド',
    `node "${join(outDir, 'fill-users-env.mjs')}" --same`,
    'ほかの受け取り方: --from-file "パスワードのファイルのパス"(E2E_USER_<名前>_ID と _PASSWORD を持つファイルから ID で突き合わせて写す)、--each(利用者ごとに順に聞く)',
    `利用者のファイルの雛形: ${join(outDir, 'users.env.template')}`,
    `集めたアカウントの一覧の HTML: ${join(outDir, 'info/既存のアカウント.html')}`,
    ...headLines(list, false),
  ];
  if (list.scope && list.scope.declared && list.outsideIdCount > 0) out.push(`宣言したファイルの外にある ID の数: ${list.outsideIdCount}(雛形に入れていない)`);
  return out;
}

function main(args) {
  const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
  const [tmp, outDir, ...extra] = args;
  if (!tmp || !outDir || extra.length > 0) stop('引数が、node scripts/show-user-command.mjs "<一時フォルダのパス>" "<出力先のフォルダ>" の形でない。', '2 つのパスを渡して、もう一度実行する。');
  const file = path.join(tmp, '集めたアカウントの一覧.json');
  let list;
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { stop(`${file} を JSON として読めない(${e.code || e.message})。`, '進め役の next.mjs で step 3-10 か 4-3 を実行してから、もう一度実行する。'); }
  if (!list || !Array.isArray(list.accounts) || !list.scope) stop(`${file} が、集めたアカウントの一覧の形(accounts と scope)を持たない。`, '進め役の next.mjs で step 3-10 か 4-3 を実行し直してから、もう一度実行する。');
  console.log(userCommandLines(list, outDir).join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main(process.argv.slice(2));
