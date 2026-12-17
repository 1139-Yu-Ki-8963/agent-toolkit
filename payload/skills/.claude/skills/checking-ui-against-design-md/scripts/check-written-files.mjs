#!/usr/bin/env node
// 目的: step 8-5 で、スクリプトが最終の置き場に直接書いた一覧のファイル(指摘の一覧.json、指摘の一覧.md、指摘の一覧.html。調べ直しは調べ直しの結果の 3 ファイル)を確かめる。ファイルを書くツールに掛かる hook は、スクリプトが書くファイルには動かないので、hook が確かめている中身を、このスクリプトが確かめる。確かめる中身は、書く先のパスにファイルがあること、パスが .md で終わるファイルのリンク先のファイルがあること(hook の検査 checkLinks。バッククォートの中の文字は、リンクとして読まない)、パスが .md で終わるファイルが禁止語の辞書 ai-words-dict.json の語を持たないこと(hook の検査 checkBannedWords)。textlint か辞書がない環境では、禁止語の確かめを飛ばしたことと理由を標準出力に出し、一時フォルダの 書いたあとの確かめ.json に残して、終了コード 0 で続ける
// 引数: "<一時フォルダのパス>"。環境変数 TEXTLINT_JS は textlint.js のパス(決めないときは textlint の標準の置き場)、TEXTLINT_DIR は .textlintrc.json と ai-words-dict.json を置くフォルダ(決めないときは、禁止語の確かめを飛ばす)
// 読むもの: <一時フォルダのパス>/確定した入力.json、書いたファイル、md のリンク先のファイルの有無、textlint と辞書(あるときだけ)
// 書くもの: <一時フォルダのパス>/書いたあとの確かめ.json({"禁止語の確かめ": "合格" か "飛ばした", "理由": 飛ばした理由か空の文字列})。標準出力に、禁止語の確かめを飛ばしたときの 1 行「禁止語の確かめ: 飛ばした(<理由>)」と、書いたファイルの数の 1 行。確かめに合わないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて合格(禁止語の確かめを飛ばしたときを含む)。1 は合わないファイルがある。2 は呼び出しの誤りか、読めないファイル
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const slash = (p) => String(p).split(path.sep).join('/');

// hook の検査 checkLinks と同じ中身。角括弧の文字列に丸括弧のリンク先を続けた形のうち、リンク先から「#」以降を除いた値が、空でなく、「<英字>:」で始まらず、「/」で始まらないものを、そのファイルのフォルダからの相対パスとして確かめる。一覧の Markdown は、違反しているコードの引用をバッククォートの中に持つので、コードの中は読まない
export function brokenLinks(text, file) {
  const plain = text.replace(/(`+)[\s\S]*?\1/g, ' ');
  const broken = [];
  for (const m of plain.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const target = m[1].split('#')[0];
    if (target === '' || /^[a-z]+:/i.test(target) || target.startsWith('/')) continue;
    let decoded = target;
    try { decoded = decodeURI(target); } catch { decoded = target; }
    if (!fs.existsSync(path.resolve(path.dirname(file), decoded))) broken.push(m[1]);
  }
  return broken;
}

// hook の検査 checkBannedWords と同じ中身。textlint か辞書がないときは、{ skipped: <理由> } を返す。合格のときは { output: '' }、禁止語があるときは { output: <textlint の出力> }
export function bannedWords(file, env = process.env) {
  const bin = env.TEXTLINT_JS || '/run/current-system/sw/share/textlint/node_modules/textlint/bin/textlint.js';
  const dir = env.TEXTLINT_DIR;
  if (!dir) return { skipped: '環境変数 TEXTLINT_DIR(.textlintrc.json と禁止語の辞書を置くフォルダ)が決まっていない' };
  const rc = path.join(dir, '.textlintrc.json');
  const dict = path.join(dir, 'ai-words-dict.json');
  if (!fs.existsSync(bin)) return { skipped: `textlint が ${slash(bin)} にない` };
  if (!fs.existsSync(rc) || !fs.existsSync(dict)) return { skipped: `禁止語の辞書 ${slash(dict)} か ${slash(rc)} がない` };
  const r = spawnSync(process.execPath, [bin, '--config', rc, file], { encoding: 'utf8', cwd: dir });
  return { output: r.status === 0 ? '' : `${r.stdout}${r.stderr}`.trim() };
}

export function checkFiles(files, env = process.env) {
  const problems = [];
  let skipped = null;
  for (const file of files) {
    if (!fs.existsSync(file)) { problems.push(`${slash(file)} の検査「書く先のファイルがある」に合わない(ファイルがない)`); continue; }
    if (!file.endsWith('.md')) continue;
    const broken = brokenLinks(fs.readFileSync(file, 'utf8'), file);
    if (broken.length > 0) problems.push(`${slash(file)} の検査「checkLinks」に合わない(リンク先のファイルがない: ${broken.join('、')})`);
    const words = bannedWords(file, env);
    if (words.skipped !== undefined) skipped = words.skipped;
    else if (words.output !== '') problems.push(`${slash(file)} の検査「checkBannedWords」に合わない(${words.output.split('\n').slice(0, 3).join(' / ')})`);
  }
  return { problems, skipped };
}

export function main(argv, env = process.env) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const [tmp, ...rest] = argv;
  if (!tmp || rest.length > 0) return stop(2, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/check-written-files.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  let input;
  try { input = JSON.parse(fs.readFileSync(path.join(tmp, '確定した入力.json'), 'utf8')); } catch { return stop(2, `${slash(tmp)}/確定した入力.json を読めない。`, 'step 2-3 で確定した入力を書いた一時フォルダのパスを渡して、もう一度実行する。'); }
  const re = input.調べ直しか === '調べ直し';
  const dir = re ? input.書く先のフォルダ : input.結果のフォルダ;
  const base = re ? '調べ直しの結果' : '指摘の一覧';
  const files = ['json', 'md', 'html'].map((e) => path.join(dir, `${base}.${e}`));
  const { problems, skipped } = checkFiles(files, env);
  if (problems.length > 0) return stop(1, `${problems.join('。')}。`, '指摘のファイルのパスと検査の名前を、スキルを直す人に伝え、スキルを直してから、もう一度実行する。');
  fs.writeFileSync(path.join(tmp, '書いたあとの確かめ.json'), JSON.stringify({ 禁止語の確かめ: skipped === null ? '合格' : '飛ばした', 理由: skipped ?? '' }));
  if (skipped !== null) process.stdout.write(`禁止語の確かめ: 飛ばした(${skipped})\n`);
  process.stdout.write(`確かめた: ${files.length} ファイル\n`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
