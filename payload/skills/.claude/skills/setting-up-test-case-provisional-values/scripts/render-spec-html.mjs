#!/usr/bin/env node
// 目的: render-html.js でテスト仕様書の HTML を書き、書く先に同じ中身のファイルがあって書かなかったかどうかを、標準出力の JSON の欄「変更なし」で出す(step 8-1)
// 引数: "<新しい版のパス>" "<テスト仕様書の HTML のパス>" [--yes](既にある違う中身の HTML を上書きする)
// 読むもの: 新しい版のパス、テスト仕様書の HTML のパスにある今のファイル、render-html.js が読むもの
// 書くもの: テスト仕様書の HTML(render-html.js が書く。同じ中身のときと、違う中身で --yes がないときは書かない)。標準出力に、終了コードが 0 か 3 のときだけ、欄「変更なし」(true か false)を持つ JSON を 1 つ
// 終了コード: 0 は書けた。3 は今のファイルと同じ中身で書かなかった。4 は既にある違う中身の HTML があり、--yes がない(上書きを聞く step へ進む)。1 は render-html.js が止まった(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)。2 は引数の誤り
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};
const argv = process.argv.slice(2);
const yes = argv.includes('--yes');
const args = argv.filter((a) => a !== '--yes');
if (args.length !== 2 || !args[0] || !args[1]) {
  stop(2, '引数が、2 個のパスと任意の --yes の形でない。', 'node "<SKILL.md があるフォルダ>/scripts/render-spec-html.mjs" "<新しい版のパス>" "<テスト仕様書の HTML のパス>" [--yes] の形で、もう一度実行する。');
}
const render = path.join(path.dirname(fileURLToPath(import.meta.url)), 'render-html.js');
const r = spawnSync(process.execPath, [render, ...args, ...(yes ? ['--yes'] : [])], { encoding: 'utf8' });
if (r.error) stop(1, `render-html.js を実行できない(${r.error.code ?? r.error.message})。`, 'node が使えるかを確かめてから、もう一度実行する。');
// render-html.js は、同じ中身で書かなかったときだけ、終了コード 3 で終わる。実行者が「変更なし」を JSON の欄で読めるように、0 と 3 のときに欄を出し、終了コードはそのまま返す。
if (r.status === 0 || r.status === 3) {
  console.log(JSON.stringify({ '変更なし': r.status === 3 }));
  process.exit(r.status);
}
process.stderr.write(r.stderr);
process.exit(r.status ?? 1);
