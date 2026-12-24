#!/usr/bin/env node
// 目的: このスキルのスクリプトが一時フォルダで受け渡す JSON(書く先、読むファイルの一覧、利用者の一覧、書いた結果)を、書いた直後と読む直前に、references/ の形のファイルで確かめる部品。確かめは check-shape.mjs の run に渡す
// 引数: なし(ほかのスクリプトが import して writeShaped と readShaped を呼ぶ)。直接実行すると、何もせず終了コード 0 で終わる
// 読むもの: 呼び出し側が渡す JSON のファイル、../references/<形の名前>.schema.json、load-ajv.mjs が読む Ajv 一式
// 書くもの: 呼び出し側が渡す JSON のファイル(writeShaped のとき)
// 終了コード: 0 は正常。2 は、stopOnShapeError が、JSON のファイルが形に合わないか、ないか、書けないか、確かめられないと決めた。ほかの終了コードは、呼び出し側のスクリプトが決める
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from './check-shape.mjs';

const REFERENCES = path.join(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))), '..', 'references');

// 形に外れたか、ファイルを読めないか書けないときに投げる誤り。reason と next は、中止の表示の「理由:」と「ユーザーが次にすること:」の文
export class ShapeError extends Error {
  constructor(reason, next) {
    super(reason);
    this.reason = reason;
    this.next = next;
  }
}

function check(file) {
  const name = path.basename(file, '.json');
  const r = run(path.join(REFERENCES, `${name}.schema.json`), file);
  if (r.code !== 0) throw new ShapeError(`${file} が形の確かめに合わないか、確かめられない(${r.lines.join('、')})`, '前提ツール(ajv、ajv-formats、ajv-keywords)が入っているかと、一時フォルダのファイルを手で変えていないかを確かめてから、もう一度依頼する。');
}

// 値を JSON のファイルに書き、書いた直後に形を確かめる。形の名前は、ファイルの名前から .json を除いたもの
export function writeShaped(file, value) {
  try { fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n'); } catch (e) {
    throw new ShapeError(`${file} を書けない(${e.code || e.name})`, '一時フォルダがあって、書ける権限があるかと、ディスクに空きがあるかを確かめてから、もう一度依頼する。');
  }
  check(file);
}

// 形を確かめてから、JSON のファイルの値を返す
export function readShaped(file) {
  if (!fs.existsSync(file)) throw new ShapeError(`${file} がない`, '前の step がこのファイルを書いたかを確かめてから、もう一度依頼する。');
  check(file);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// ShapeError を標準エラーの 2 行にして、終了コード 2 で終わる。ほかの誤りは、そのまま投げる
export function stopOnShapeError(fn) {
  try { return fn(); } catch (e) {
    if (!(e instanceof ShapeError)) throw e;
    console.error(`理由: ${e.reason}。`);
    console.error(`ユーザーが次にすること: ${e.next}`);
    return process.exit(2);
  }
}
