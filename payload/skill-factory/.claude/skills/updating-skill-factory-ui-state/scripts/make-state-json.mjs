#!/usr/bin/env node
// 目的: step 3-1 で確かめた「state.json のキーの値」を、assets/state.json の雛形.json のキーの並びと欄の並びに並べ、artifacts の要素だけを 1 件 1 行にし、ほかの配列とオブジェクトを 1 行に「, 」で区切って並べた、字下げが空白 2 つの JSON にして、「state.json の中身」を一時フォルダに書く
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/state.json のキーの値.json、../assets/state.json の雛形.json
// 書くもの: <一時フォルダのパス>/state.json の中身.json。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(キーの値を読めない、キーが雛形と合わない、一時フォルダに書けない)。2 は引数の誤りか、雛形を読めない
import fs from 'node:fs';
import path from 'node:path';
import { TEMPLATE_PATH, buildStateText } from './lib-state.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [tmp, ...extra] = process.argv.slice(2);
if (!tmp || extra.length > 0) {
  stop(2, 'state.json の中身を作るスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/make-state-json.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
}
let template;
try { template = fs.readFileSync(TEMPLATE_PATH, 'utf8'); } catch {
  stop(2, `${TEMPLATE_PATH} を読めない。`, 'スキルのフォルダに assets/state.json の雛形.json があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。');
}
const valuesPath = path.join(tmp, 'state.json のキーの値.json');
let values;
try { values = JSON.parse(fs.readFileSync(valuesPath, 'utf8')); } catch (e) {
  stop(1, `${valuesPath} を読めない(${e.code ?? e.message})。`, 'step 3-1 からもう一度実行する。');
}
let text;
try { text = buildStateText(values, template); } catch (e) {
  stop(1, `state.json のキーの値のキーが、state.json の雛形のキーと合わない(${e.message})。`, 'step 3-1 からもう一度実行する。');
}
try {
  fs.writeFileSync(path.join(tmp, 'state.json の中身.json'), text);
} catch {
  stop(1, `${tmp} に state.json の中身を書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
}
process.exit(0);
