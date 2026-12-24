#!/usr/bin/env node
// 目的: 一時フォルダの JSON と前の回の結果と書いた結果の JSON を、書いた直後と読む直前に、references/ の形のファイルで確かめる部品と、止まるときの理由とユーザーが次にすることを標準エラーに出す部品
// 引数: なし(import して TempError、readChecked、writeChecked、parseTmpArgs、runMain を使う)
// 読むもの: 引数で渡した JSON、references/<形の名前>.schema.json、load-ajv.mjs が読む Ajv 一式
// 書くもの: writeChecked が、引数で渡したパスの JSON
// 終了コード: なし(import して使う部品)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as runShape } from './check-shape.mjs';

const REFERENCES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
export const RETRY = 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す';

// message は止まった理由、next はユーザーが次にすること、code はスクリプトの終了コード
export class TempError extends Error {
  constructor(reason, next, code = 2) { super(reason); this.next = next; this.code = code; }
}

// 原因ごとにユーザーがすることが違うので、読めない、形に合わない、確かめる道具がない、を分けて止める
export function readChecked(form, file, next = RETRY) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new TempError(`${file} を JSON として読めない(${e.message})`, next); }
  const { code, lines } = runShape(path.join(REFERENCES, `${form}.schema.json`), file);
  if (code === 1) throw new TempError(`${file} が、形のファイル ${form}.schema.json に合わない(${lines.slice(0, 3).join('、')})`, next);
  if (code !== 0) throw new TempError(`${file} の形を確かめられない(${lines.join('、')})`, 'スキルをもう一度実行し、前提ツールのインストールの質問で「インストールする」を選ぶ');
  return data;
}

export function writeChecked(form, file, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  readChecked(form, file);
}

// どのスクリプトも、一時フォルダを --tmp で受け取る。形の違う引数は、黙って読み飛ばさずに止める
export function parseTmpArgs(argv, usage, extra = []) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!['--tmp', ...extra].includes(key) || argv[i + 1] === undefined) throw new TempError(`引数「${key}」が、使い方(${usage})に合わない`, RETRY);
    out[key.slice(2)] = argv[i + 1];
  }
  if (!out.tmp) throw new TempError(`引数 --tmp がない(使い方: ${usage})`, RETRY);
  return { ...out, tmp: path.resolve(out.tmp) };
}

// 中止の表示は「理由」と「ユーザーが次にすること」の 1 行ずつを写すので、例外の文に入る改行を空白にして、それぞれを 1 行に収める
const oneLine = (s) => String(s).replace(/\s*\r?\n\s*/g, ' ');

// 書く先に書けないときのような想定していない失敗でも、中止の表示に写す 2 行を必ず出す
export async function runMain(main) {
  try {
    await main();
  } catch (e) {
    const known = e instanceof TempError;
    console.error(`理由: ${oneLine(known ? e.message : `想定していない失敗が起きた(${e.message})`)}`);
    console.error(`ユーザーが次にすること: ${oneLine(known ? e.next : '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する')}`);
    process.exit(known ? e.code : 2);
  }
}
