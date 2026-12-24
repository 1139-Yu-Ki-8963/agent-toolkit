#!/usr/bin/env node
// 目的: スクリプトが最終の置き場に直接書いた DESIGN.md を確かめる。ファイルを書くツールに掛かる hook は、スクリプトが書くファイルには動かないので、hook が確かめている中身を、このスクリプトが確かめる。確かめる中身は、書く先のパスにファイルがあること、パスが .md で終わるファイルのリンク先のファイルがあること(hook の検査 checkLinks)、パスが .md で終わるファイルが禁止語の辞書 ai-words-dict.json の語を持たないこと(hook の検査 checkBannedWords。textlint か辞書がない環境では、検査を飛ばしたことと理由を標準出力の「禁止語の確かめ: 飛ばした(<理由>)」の行に出して続ける。黙って飛ばさない)
// 引数: "<書いたファイルのパス>"(1 つ以上)。環境変数 TEXTLINT_JS は textlint.js のパス、TEXTLINT_DIR は .textlintrc.json と ai-words-dict.json を置くフォルダ(TEXTLINT_JS か TEXTLINT_DIR を決めないときは、禁止語の検査を飛ばす)
// 読むもの: 引数のファイル、そのファイルのリンク先のファイルの有無、textlint と辞書(あるときだけ)
// 書くもの: なし(標準出力に、結果の表示の 2 行「書いたファイルの確かめ: 合格(<件数> ファイル)」と「禁止語の確かめ: 通った」か「禁止語の確かめ: 飛ばした(<理由>)」か「禁止語の確かめ: 対象なし(.md のファイルがない)」。確かめに合わないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 はすべて合格(禁止語の確かめを飛ばしたときも 0 で、飛ばしたことを標準出力に出す)。1 は合わないファイルがある。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// hook の検査 checkLinks と同じ中身。角括弧の文字列に丸括弧のリンク先を続けた形のうち、リンク先から「#」以降を除いた値が、空でなく、「<英字>:」で始まらず、「/」で始まらないものを、そのファイルのフォルダからの相対パスとして確かめる。
export function brokenLinks(text, file) {
  const broken = [];
  // Markdown のリンク「[文](先)」の先だけを取る。題名の付いたリンクは、空白の前までを先とする。
  for (const m of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const target = m[1].split('#')[0];
    // URL と絶対パスは、プロジェクトの中のファイルを指さないので、有無を確かめない。
    if (target === '' || /^[a-z]+:/i.test(target) || target.startsWith('/')) continue;
    let decoded = target;
    try { decoded = decodeURI(target); } catch { decoded = target; }
    if (!fs.existsSync(path.resolve(path.dirname(file), decoded))) broken.push(m[1]);
  }
  return broken;
}

// hook の検査 checkBannedWords と同じ中身。textlint か辞書がないときは、飛ばす理由の文字列を持つ { skipped } を返す。
export function bannedWords(file, env = process.env) {
  const bin = env.TEXTLINT_JS;
  const dir = env.TEXTLINT_DIR;
  if (!bin) return { skipped: '環境変数 TEXTLINT_JS(textlint.js のパス)を決めていない' };
  if (!dir) return { skipped: '環境変数 TEXTLINT_DIR(.textlintrc.json と ai-words-dict.json を置くフォルダ)を決めていない' };
  const rc = path.join(dir, '.textlintrc.json');
  if (!fs.existsSync(bin)) return { skipped: `textlint がない(${bin})` };
  if (!fs.existsSync(rc)) return { skipped: `.textlintrc.json がない(${rc})` };
  if (!fs.existsSync(path.join(dir, 'ai-words-dict.json'))) return { skipped: `禁止語の辞書がない(${path.join(dir, 'ai-words-dict.json')})` };
  const r = spawnSync(process.execPath, [bin, '--config', rc, file], { encoding: 'utf8', cwd: dir });
  return r.status === 0 ? '' : `${r.stdout}${r.stderr}`.trim();
}

export function checkFiles(files, env = process.env) {
  const problems = [];
  const skipped = [];
  const checked = [];
  for (const file of files) {
    if (!fs.existsSync(file)) { problems.push(`${file} の検査「書く先のファイルがある」に合わない(ファイルがない)`); continue; }
    if (!file.endsWith('.md')) continue;
    const broken = brokenLinks(fs.readFileSync(file, 'utf8'), file);
    if (broken.length > 0) problems.push(`${file} の検査「checkLinks」に合わない(リンク先のファイルがない: ${broken.join('、')})`);
    checked.push(file);
    const words = bannedWords(file, env);
    if (typeof words === 'object') skipped.push(words.skipped);
    else if (words !== '') problems.push(`${file} の検査「checkBannedWords」に合わない(${words.split('\n').slice(0, 3).join(' / ')})`);
  }
  return { problems, skipped, checked };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length < 1 || argv.some((a) => !a)) return stop(2, 'check-written-files.mjs に、書いたファイルのパスが渡されていない。', 'node "<SKILL.md があるフォルダ>/scripts/check-written-files.mjs" "<書いたファイルのパス>" の形で、もう一度実行する。');
  const { problems, skipped, checked } = checkFiles(argv.map((a) => path.resolve(a)));
  if (problems.length > 0) return stop(1, `${problems.join('。')}。`, '指摘のファイルのパスと検査の名前を、スキルを直す人に伝え、スキルを直してから、もう一度実行する。');
  const banned = checked.length === 0 ? '禁止語の確かめ: 対象なし(.md のファイルがない)' : skipped.length > 0 ? `禁止語の確かめ: 飛ばした(${[...new Set(skipped)].join('、')})` : '禁止語の確かめ: 通った';
  process.stdout.write(`書いたファイルの確かめ: 合格(${argv.length} ファイル)\n${banned}\n`);
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
