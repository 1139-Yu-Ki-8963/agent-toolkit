#!/usr/bin/env node
// 目的: 実行者が書いた隠す箇所の記入 masks-answer.json を、形、安定しない画面すべてへの答え、隠す箇所の根拠の引用(ファイルの行に引用があること)、セレクタの文字で確かめ、確かめた記入を masks.json に書く
// 引数: --tmp "<一時フォルダ>" --repo "<アプリのリポジトリ>"
// 読むもの: <一時フォルダ>/masks-answer.json、<一時フォルダ>/result/結果.json、references/隠す箇所の記入.schema.json と .つながり.json、根拠のファイル(<アプリのリポジトリ>の下)
// 書くもの: <一時フォルダ>/masks.json と、<一時フォルダ>/masks-rounds.json(隠す箇所を決めて合った回数。確かめに合ったときだけ)
// 終了コード: 0 は合った。1 は直せる外れ(外れの行を標準エラーに出す)。2 は引数の誤りか、ファイルを読めない。3 は、答えが「いいえ」か「決まらない」か、隠す箇所を 2 回決めても安定しない画面が残る(中止する)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKILL_DIR, STATUS, die, readChecked, shapeLines, writeJson } from './vrt-lib.mjs';

// 隠す箇所を決めて合った回数の上限。2 回決めても写真が安定しない画面は、隠す箇所では直らない。
export const MAX_ROUNDS = 2;
import { run as runLinks } from './check-links.mjs';

// CSS の規則を壊す文字を持つセレクタを外れとする。隠す箇所のセレクタは、一時のテストが CSS に差し込むため。
const BAD_SELECTOR = /[{};@\\]|\/\*/;

// 答えと安定しない画面の一覧を突き合わせ、外れの行の配列を返す。
export function coverage(answer, unstableUrls) {
  const out = [];
  for (const url of unstableUrls) {
    const n = answer.answers.filter((a) => a.url === url).length;
    if (n !== 1) out.push(`外れ: answers: 安定しない画面 ${url} への答えが ${n} 件。直し方: 1 件にする`);
  }
  for (const a of answer.answers) if (!unstableUrls.includes(a.url)) out.push(`外れ: answers: ${a.url} は安定しない画面でない。直し方: 答えを消す`);
  for (const a of answer.answers) {
    const n = answer.masks.filter((m) => m.url === a.url).length;
    if (a.answer === 'はい' && n === 0) out.push(`外れ: masks: ${a.url} の答えが「はい」なのに、隠す箇所がない。直し方: 隠す要素のセレクタと根拠を足す`);
    if (a.answer !== 'はい' && n > 0) out.push(`外れ: masks: ${a.url} の答えが「${a.answer}」なのに、隠す箇所がある。直し方: 隠す箇所を消す`);
  }
  for (const m of answer.masks) {
    if (BAD_SELECTOR.test(m.selector) || m.selector.trim() !== m.selector) out.push(`外れ: masks: セレクタ ${m.selector} が、CSS の規則を壊す文字を持つ。直し方: 要素を指す CSS のセレクタだけにする`);
  }
  return out;
}

function main(argv) {
  const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const tmp = get('--tmp');
  const repo = get('--repo');
  if (!tmp || !repo) die(2, '引数が足りない', 'node check-masks.mjs --tmp "<一時フォルダ>" --repo "<アプリのリポジトリ>" の形で実行する');
  const answerFile = path.join(tmp, 'masks-answer.json');
  const resultFile = path.join(tmp, 'result', '結果.json');
  if (!fs.existsSync(answerFile) || !fs.existsSync(resultFile)) die(2, `${answerFile} か ${resultFile} がない`, '隠す箇所の記入を書いてから、もう一度実行する');
  const roundsFile = path.join(tmp, 'masks-rounds.json');
  const rounds = fs.existsSync(roundsFile) ? readChecked('隠す箇所の決めの回数', roundsFile).rounds : 0;
  if (rounds >= MAX_ROUNDS) {
    console.error(`理由: 隠す箇所を ${MAX_ROUNDS} 回決めても、写真が安定しない画面が残る`);
    console.error('ユーザーが次にすること: 結果.json の、状態が「安定しない」の項目の備考を読み、動き続ける部品、書体の読み込みの遅れ、外部の画像の読み込みの遅れのどれが原因かを確かめて直してから、もう一度実行する');
    process.exit(3);
  }
  const shape = shapeLines('隠す箇所の記入', answerFile);
  if (shape.length) { console.error(shape.map((l) => `外れ: ${l}`).join('\n')); process.exit(1); }
  const answer = readChecked('隠す箇所の記入', answerFile);
  const unstable = [...new Set(readChecked('比べた結果', resultFile).items.filter((i) => i.status === STATUS.unstable).map((i) => i.url))];
  const bad = coverage(answer, unstable);
  const links = runLinks(path.join(SKILL_DIR, 'references', '隠す箇所の記入.つながり.json'), answerFile, repo);
  if (links.code === 2) die(2, links.lines[0], '隠す箇所の記入の根拠のファイルとリポジトリのパスを確かめる');
  bad.push(...links.lines.map((l) => `外れ: ${l}`));
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  const stop = answer.answers.filter((a) => a.answer !== 'はい');
  if (stop.length) {
    console.error(`理由: 安定しない画面 ${stop.map((a) => `${a.url}(${a.answer})`).join('、')} に、実行のたびに値が変わる表示を描く要素を見つけられない(動きや書体や読み込みの遅れが原因の恐れ)`);
    console.error('ユーザーが次にすること: その画面の写真が揺れる原因を、画面のコードと e2e/work/.e2e の記録で確かめ、直してから、もう一度実行する');
    process.exit(3);
  }
  writeJson(path.join(tmp, 'masks.json'), answer);
  writeJson(roundsFile, { rounds: rounds + 1 });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2));
