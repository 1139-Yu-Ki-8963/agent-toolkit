#!/usr/bin/env node
// 目的: JSON を、書いた直後と読む直前に references/ の形のファイルで確かめる部品と、引数を読む部品と、止まるときの理由とユーザーが次にすることを標準エラーに出す部品
// 引数: なし(import して TempError、readChecked、checkForm、writeChecked、quoteProblem、sha256、parseArgs、runMain、isMain を使う)
// 読むもの: 引数で渡した JSON、references/<形の名前>.schema.json、load-ajv.mjs が読む Ajv 一式
// 書くもの: writeChecked が、引数で渡したパスの JSON
// 終了コード: なし(import して使う部品)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as runShape } from './check-shape.mjs';

const REFERENCES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
export const RETRY = 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す';
export const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// message は止まった理由、next はユーザーが次にすること、code は終了コード、lines は理由の前に出す外れの行
export class TempError extends Error {
  constructor(reason, next = RETRY, code = 2, lines = []) { super(reason); this.next = next; this.code = code; this.lines = lines; }
}

// 形の外れの行を返す。形を確かめられないときだけ止まる
export function checkForm(form, file) {
  const { code, lines } = runShape(path.join(REFERENCES, `${form}.schema.json`), file);
  if (code > 1) throw new TempError(`${file} の形を確かめられない(${lines.join('、')})`, 'スキルをもう一度実行し、前提ツールのインストールの質問で「インストールする」を選ぶ');
  return lines;
}

export function readChecked(form, file, next = RETRY) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new TempError(`${file} を JSON として読めない(${e.message})`, next); }
  const lines = checkForm(form, file);
  if (lines.length > 0) throw new TempError(`${file} が、形のファイル ${form}.schema.json に合わない(${lines.slice(0, 3).join('、')})`, next);
  return data;
}

export function writeChecked(form, file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  readChecked(form, file);
}

// 引用が、プロジェクトのファイルのその行にあるかを見て、外れの文か null を返す
export function quoteProblem(project, at) {
  const file = path.resolve(project, at.ファイル);
  const inside = path.relative(project, file);
  if (inside.startsWith('..') || path.isAbsolute(inside)) return `ファイル ${at.ファイル} が、作業フォルダの外にある。直し方: 作業フォルダからの相対パスで書く`;
  let lines;
  // Windows の改行(CRLF)で保存したファイルでも、行の末尾に余分な文字を残さないため、2 つの改行の形で分ける
  try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch { return `ファイル ${at.ファイル} を読めない。直し方: 作業フォルダからの相対パスで書く`; }
  if ((lines[at.行 - 1] ?? '').includes(at.引用)) return null;
  const found = lines.findIndex((l) => l.includes(at.引用)) + 1;
  return `${at.ファイル}:${at.行} に引用「${at.引用}」がない。直し方: ${found > 0 ? `行を ${found} にする` : 'その行の文字を、そのまま写す'}`;
}

// names は受け取る引数の名前。値はどれも配列で返す(同じ引数を 2 回以上渡せるようにするため)
export function parseArgs(argv, usage, names) {
  const out = Object.fromEntries(names.map((n) => [n, []]));
  for (let i = 0; i < argv.length; i += 2) {
    // 引数の名前の先頭の「--」を除いて、names の名前と比べる
    const name = argv[i].replace(/^--/, '');
    if (!names.includes(name) || !argv[i].startsWith('--') || argv[i + 1] === undefined) throw new TempError(`引数「${argv[i]}」が、使い方(${usage})に合わない`);
    out[name].push(argv[i + 1]);
  }
  if (out.tmp.length !== 1) throw new TempError(`引数 --tmp が 1 つでない(使い方: ${usage})`);
  return { ...out, tmp: path.resolve(out.tmp[0]) };
}

// 中止の表示は「理由」と「ユーザーが次にすること」を 1 行ずつ写すので、改行を空白にして 1 行に収める
const oneLine = (s) => String(s).replace(/\s*\r?\n\s*/g, ' ');

export async function runMain(main) {
  try {
    process.exitCode = (await main()) ?? 0;
  } catch (e) {
    const known = e instanceof TempError;
    for (const l of e.lines ?? []) console.error(l);
    console.error(`理由: ${oneLine(known ? e.message : `想定していない失敗が起きた(${e.message})`)}`);
    console.error(`ユーザーが次にすること: ${oneLine(known ? e.next : '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する')}`);
    process.exitCode = known ? e.code : 2;
  }
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
export const isMain = (url) => Boolean(process.argv[1]) && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(url);
