#!/usr/bin/env node
// 目的: 「図の要素」を、図の描き方の雛形の章の置き方の式と SVG の共通の決まりで並べた「SVG の中身」にして、一時フォルダに書く(step 4-1)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/図の描き方.json、<一時フォルダのパス>/図の要素.json
// 書くもの: <一時フォルダのパス>/SVG の中身.svg。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(図の描き方か図の要素を読めない、置き方がない、一時フォルダに書けない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { renderFigure } from './lib-figure.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [tmp, ...extra] = process.argv.slice(2);
if (!tmp || extra.length > 0) {
  stop(2, 'SVG の中身を作るスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/draw-figure.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
}
let how;
let el;
try {
  how = JSON.parse(fs.readFileSync(path.join(tmp, '図の描き方.json'), 'utf8'));
  el = JSON.parse(fs.readFileSync(path.join(tmp, '図の要素.json'), 'utf8'));
} catch (e) {
  stop(1, `${tmp} の 図の描き方.json か 図の要素.json を読めない(${e.code ?? e.message})。`, 'step 3-1 から、もう一度実行する。');
}
let svg;
try { svg = renderFigure(how.雛形の章, el); } catch (e) {
  stop(1, `SVG の中身を作れない(${e.message})。`, 'step 3-2 で書いた図の要素を確かめてから、step 3-2 から、もう一度実行する。');
}
try {
  fs.writeFileSync(path.join(tmp, 'SVG の中身.svg'), svg);
} catch {
  stop(1, `${tmp} に SVG の中身を書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
}
process.exit(0);
