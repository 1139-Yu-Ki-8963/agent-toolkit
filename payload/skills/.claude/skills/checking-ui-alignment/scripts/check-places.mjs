#!/usr/bin/env node
// 目的: 実行者が書いた直す場所の記入が、「決まらない」の答えを持たず、決まった候補を 1 件ずつ持ち、引用が今のファイルの行にあるかを確かめる
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/調べる範囲.json、<一時フォルダ>/決まった候補の一覧.json、<一時フォルダ>/直す場所の記入.json、記入が指すプロジェクトのファイル
// 書くもの: なし
// 終了コード: 0 は合う。1 は外れ(標準エラーに、欄の場所と直し方を 1 行ずつ出す)。2 は呼び出しの誤りか、読めないファイルか、「決まらない」の答えがある(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { TempError, checkForm, isMain, parseArgs, quoteProblem, readChecked, runMain } from './temp-json.mjs';

export function checkPlaces(project, settled, form) {
  const wrong = [];
  const numbers = [...settled.指摘, ...settled.人が決める件];
  for (const n of numbers) if (form.件.filter((x) => x.番号 === n).length !== 1) wrong.push(`/件: 番号 ${n} が 1 件でない。直し方: 決まった候補ごとに 1 件書く`);
  form.件.forEach((x, k) => {
    if (!numbers.includes(x.番号)) wrong.push(`/件/${k}/番号: ${x.番号} は、決まった候補にない。直し方: その件を消す`);
    if ((x.答え === 'はい') !== (x.場所 !== null) || (x.答え === 'はい') !== (x.決まらない理由 === null)) wrong.push(`/件/${k}: 答えと、場所と、決まらない理由が合わない。直し方: 答えが「はい」のときは場所を書いて決まらない理由を null に、ほかのときは場所を null にして決まらない理由を書く`);
    const p = x.場所 && quoteProblem(project, x.場所);
    if (p) wrong.push(`/件/${k}/場所: ${p}`);
  });
  return wrong;
}

function main() {
  const { tmp } = parseArgs(process.argv.slice(2), 'node scripts/check-places.mjs --tmp "<一時フォルダ>"', ['tmp']);
  const scope = readChecked('調べる範囲', path.join(tmp, '調べる範囲.json'));
  const settled = readChecked('決まった候補の一覧', path.join(tmp, '決まった候補の一覧.json'));
  const file = path.join(tmp, '直す場所の記入.json');
  if (!fs.existsSync(file)) throw new TempError(`${file} がない`, '記入を書いてから、もう一度実行する', 1);
  let form;
  try { form = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new TempError(`${file} を JSON として読めない(${e.message})`, '記入の書き方を直してから、もう一度実行する', 1); }
  const lines = checkForm('直す場所の記入', file);
  const wrong = lines.length > 0 ? lines : checkPlaces(scope.作業フォルダ, settled, form);
  if (wrong.length > 0) throw new TempError('直す場所の記入が、形か引用の確かめに外れた', '外れの行を確かめてから、もう一度依頼する', 1, wrong);
  const open = form.件.filter((x) => x.答え === '決まらない').map((x) => `番号 ${x.番号}(${x.決まらない理由})`);
  if (open.length > 0) throw new TempError(`直す場所の判定が決まらない: ${open.join('、')}`, '理由の行が挙げたファイルを読めるようにしてから、もう一度依頼する');
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
