#!/usr/bin/env node
// 目的: 直しの記録から、直した文の意味を比べる査読者への指示文と、直したファイルを規約集と比べるレビュアーへの指示文を作る
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス> の 確かめた依頼.json、多数の判定.json、仕分けの結果.json、直しの記録.json と、references/委任の指示文.md
// 書くもの: <一時フォルダのパス> の 査読の指示文.md と 突き合わせの指示文.md
// 終了コード: 0 は書いた。1 は中止。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { argsOf, readJson, promptOf, filesOf, skipRowsOf } from './common.mjs';

const [tmp] = argsOf(['一時フォルダのパス']);
const request = readJson(tmp, '確かめた依頼.json');
const { 直し: pairs, 保留に移した対: moved } = readJson(tmp, '直しの記録.json');
const skip = skipRowsOf(request, readJson(tmp, '仕分けの結果.json').仕分けの結果, readJson(tmp, '多数の判定.json').多数の判定, moved);
const files = filesOf(pairs);
// 複数の行の文も、改行を残したまま渡せるように、1 件を JSON の 1 行で書く
const records = pairs.map((p, i) => JSON.stringify({ 番号: String(i + 1), ファイル: p.ファイル, 前の文: p.前の文, 後の文: p.後の文, 根拠: p.根拠 }));
const put = (name, text) => fs.writeFileSync(path.join(tmp, name), text);
put('査読の指示文.md', promptOf('査読の指示文', [['<直しの記録>', records], ['<直したファイルのパスの一覧>', files]]));
put('突き合わせの指示文.md', promptOf('突き合わせの指示文', [['<規約集のパスの一覧>', request.規約集のパスの一覧], ['<直したファイルのパスの一覧>', files], ['<直さないと決めた箇所の一覧>', skip.length === 0 ? ['なし'] : skip]]));
