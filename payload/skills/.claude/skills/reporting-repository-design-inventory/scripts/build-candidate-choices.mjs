#!/usr/bin/env node
// 目的: step 3-4 で、確かめた部品の候補が 11 件以上のときに、人が候補の場所と引用と理由を見る 1 ファイルの HTML(部品の候補の選択.html)を結果のフォルダに書く。HTML は見るだけで、入力欄と保存のボタンを持たない。答えは、チャットで受ける
// 引数: "<確かめた部品の候補.json のパス>" "<結果のフォルダ>"
// 読むもの: <確かめた部品の候補.json のパス>、その候補が挙げるプロジェクトのファイル、<結果のフォルダ>/画面の見た目の現状調査結果.json、references/画面の見た目の現状調査結果.schema.json(inventory-file.mjs 経由)、references/確かめた部品の候補.schema.json と確かめた部品の候補.つながり.json、スキルのフォルダの assets/部品の候補の選択の雛形.html(出力の決まった形)と assets/skill-output.css(出力の <style> の先頭に入れる)と assets/skill-output-theme.js(出力の <head> の中に入れる)
// 書くもの: <結果のフォルダ>/部品の候補の選択.html。標準出力に {"HTML のパス", "候補の件数"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、読むファイルを読めないか形に合わないか、書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fillTemplate } from './build-report.mjs';
import { ChoiceError, HTML_NAME, projectOf, readChecked } from './choice-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(HERE, '..', 'assets');

// 引用の中の記号が、HTML の要素や属性として働かないようにする。
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderHtml(list) {
  const items = list.map((c) => `<li data-number="${c.番号}"><b>候補 ${c.番号}: <code>${esc(c.名前)}</code></b><br>場所: <code>${esc(c.ファイル)}:${c.行}</code><br>引用: <code>${esc(c.引用.slice(0, 300))}</code><br>部品と見た理由: ${esc(c.部品と見た理由)}</li>`).join('');
  return fillTemplate(fs.readFileSync(path.join(ASSETS, '部品の候補の選択の雛形.html'), 'utf8'), {
    '共通の CSS': fs.readFileSync(path.join(ASSETS, 'skill-output.css'), 'utf8'),
    '切り替えのボタンの JS': fs.readFileSync(path.join(ASSETS, 'skill-output-theme.js'), 'utf8'),
    候補の件数: String(list.length),
    候補の一覧: items,
  });
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a)) return stop(2, 'build-candidate-choices.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/build-candidate-choices.mjs" "<確かめた部品の候補.json のパス>" "<結果のフォルダ>" の形で、もう一度実行する。');
  try {
    const { list } = readChecked(argv[0], projectOf(argv[1]));
    const out = path.join(argv[1], HTML_NAME);
    fs.writeFileSync(out, renderHtml(list));
    // Windows でもパスの区切りを「/」にそろえるため、OS の区切りを置き換える。
    process.stdout.write(JSON.stringify({ 'HTML のパス': out.split(path.sep).join('/'), 候補の件数: list.length }) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof ChoiceError) return stop(e.code, e.reason, e.next);
    return stop(2, `build-candidate-choices.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
