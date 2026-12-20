#!/usr/bin/env node
// 目的: 実行者が書いた依頼の記入 request.json を、形のファイルと、依頼の文 request.txt の引用で確かめ、既定の値を入れた確定した依頼 confirmed-request.json を書く
// 引数: --tmp "<一時フォルダ>" [--cwd "<アプリのリポジトリが依頼にないときに使うフォルダ>"。既定は今のフォルダ]
// 読むもの: <一時フォルダ>/request.txt、<一時フォルダ>/request.json、references/依頼の記入.schema.json
// 書くもの: <一時フォルダ>/confirmed-request.json(標準出力にも同じ中身を出す)
// 終了コード: 0 は確定した。1 は依頼の記入の外れ(外れの行を標準エラーに出す)。2 は引数の誤りか、ファイルを読めない。3 は、動作か配色の問いの答えが「決まらない」(中止する)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SCHEMES, DEFAULT_WIDTHS, die, readJson, shapeLines, writeJson } from './vrt-lib.mjs';

// 空白の連続を 1 つの空白にして比べる。依頼の文の改行の違いで、引用が外れないようにするため。
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

// 依頼の記入の値と引用を確かめ、外れの行の配列を返す。値が「ない」か空の配列のときは、引用も「ない」とする。
export function checkQuotes(req, text) {
  const out = [];
  const body = norm(text);
  const fields = [
    ['repo', req.repo.answer === 'ない'], ['screens', req.screens.answers.length === 0], ['mode', req.mode.answer === 'ない'],
    ['widths', req.widths.answers.length === 0], ['schemes', req.schemes.answers.length === 0], ['user', req.user.answer === 'ない'],
  ];
  for (const [name, absent] of fields) {
    const quote = req[name].quote;
    if (absent && quote !== 'ない') out.push(`外れ: ${name}.quote: 値がないのに引用が「ない」でない。直し方: 引用を「ない」にする`);
    if (!absent && (quote === 'ない' || !body.includes(norm(quote)))) out.push(`外れ: ${name}.quote: 引用が依頼の文にない。直し方: 依頼の文の文字をそのまま写す`);
  }
  for (const u of req.screens.answers) if (!u.startsWith('/')) out.push(`外れ: screens.answers: 「${u}」が / で始まらない。直し方: アプリの公開パス(例: /orders)で書く`);
  return out;
}

// 確定した依頼を作る。依頼にない値は、既定の値にする。
export function confirm(req, cwd) {
  return {
    repo: req.repo.answer === 'ない' ? path.resolve(cwd) : path.resolve(req.repo.answer),
    screens: [...new Set(req.screens.answers)],
    mode: req.mode.answer === 'ない' ? '比べる' : req.mode.answer,
    widths: req.widths.answers.length ? [...new Set(req.widths.answers)].sort((a, b) => b - a) : DEFAULT_WIDTHS,
    schemes: req.schemes.answers.length ? [...new Set(req.schemes.answers)] : DEFAULT_SCHEMES,
    user: req.user.answer === 'ない' ? '既定' : req.user.answer,
  };
}

function main(argv) {
  const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const tmp = get('--tmp');
  if (!tmp) die(2, '引数 --tmp がない', 'node read-request.mjs --tmp "<一時フォルダ>" の形で実行する');
  const jsonFile = path.join(tmp, 'request.json');
  const textFile = path.join(tmp, 'request.txt');
  if (!fs.existsSync(jsonFile) || !fs.existsSync(textFile)) die(2, `${tmp} に request.json か request.txt がない`, '依頼の記入を書いてから、もう一度実行する');
  let req;
  try { req = readJson(jsonFile); } catch (e) { die(2, `request.json を読めない(${e.message})`, 'JSON の書き方を直してから、もう一度実行する'); }
  const lines = shapeLines('依頼の記入', jsonFile);
  if (lines.length) { console.error(lines.map((l) => `外れ: ${l}`).join('\n')); process.exit(1); }
  const bad = checkQuotes(req, fs.readFileSync(textFile, 'utf8'));
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  const undecided = [req.mode.answer === '決まらない' && '動作', req.schemes.answers.includes('決まらない') && '配色'].filter(Boolean);
  if (undecided.length) {
    console.error(`理由: 依頼の文が、${undecided.join('と')}を決めていない(問いの答えが「決まらない」)`);
    console.error('ユーザーが次にすること: 動作は「比べる」「基準を作る」「基準を作り直す」のどれか、配色は明るい配色か暗い配色かを依頼に書いてから、もう一度実行する');
    process.exit(3);
  }
  const confirmed = confirm(req, get('--cwd') || process.cwd());
  const out = path.join(tmp, 'confirmed-request.json');
  writeJson(out, confirmed);
  const again = shapeLines('確定した依頼', out);
  if (again.length) die(2, `確定した依頼が形に合わない(${again[0]})`, 'スクリプトの不具合なので、作者に伝える');
  console.log(JSON.stringify(confirmed, null, 2));
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2));
