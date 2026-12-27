#!/usr/bin/env node
// 目的: 実行者が書いた画面の部品の記入が、調べる画面を 1 件ずつ持ち、「決まらない」の要素を持たず、引用が今のファイルの行にあるかを確かめ、開閉の属性がない部品を押す操作を挙げる
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/調べる範囲.json、<一時フォルダ>/画面の部品の記入.json、記入が指すプロジェクトのファイル、references/画面の部品の記入.schema.json
// 書くもの: なし(標準出力に、開閉の属性がない操作を、1 行に 1 つ出す)
// 終了コード: 0 は合う。1 は外れ(標準エラーに、欄の場所と直し方を 1 行ずつ出す)。6 は合い、開閉の属性がない操作がある。2 は呼び出しの誤りか、読めないファイルか、「決まらない」の要素がある(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { TempError, checkForm, isMain, parseArgs, quoteProblem, readChecked, runMain } from './temp-json.mjs';

// 開閉の属性の書き方が、HTML(role="tab")と JSX(role={'tab'})と設定のオブジェクト(role: 'tab')で違うので、3 つとも受ける
// 開閉の属性は、押すと中身が開くことを、画面のコードが示すもの
export const OPENERS = /aria-haspopup|aria-expanded|role\s*[=:]\s*\{?["'`]tab["'`]|<summary\b/;

// 引用の行を含むタグの始まり(<)から終わり(>)までの文字を返す。1 つのタグが 2 行以上に分かれていても、属性を見つけるため
export function tagAround(lines, at) {
  let from = at;
  while (from > 0 && at - from < 15 && !/<[A-Za-z]/.test(lines[from])) from -= 1;
  let to = at;
  while (to < lines.length - 1 && to - at < 15 && !/>/.test(lines[to])) to += 1;
  return lines.slice(from, to + 1).join('\n');
}

export function checkParts(scope, form) {
  const wrong = [];
  const bare = [];
  const ids = scope.画面の一覧.map((s) => s.id);
  for (const id of ids) if (form.画面.filter((s) => s.id === id).length !== 1) wrong.push(`/画面: ${id} が 1 件でない。直し方: 調べる範囲の画面ごとに 1 件書く`);
  form.画面.forEach((s, n) => {
    if (!ids.includes(s.id)) wrong.push(`/画面/${n}/id: ${s.id} は、調べる範囲にない。直し方: ${ids.join('、')} のどれかにする`);
    for (const key of ['開く部品', '見出し', '入れ子', '上部の帯', 'DESIGNの線']) {
      s[key].forEach((x, k) => {
        const p = quoteProblem(scope.作業フォルダ, x);
        if (p) { wrong.push(`/画面/${n}/${key}/${k}: ${p}`); return; }
        if (key !== '開く部品') return;
        if ((x.操作 === 'キー') !== (x.キー !== null)) wrong.push(`/画面/${n}/開く部品/${k}/キー: 操作が「キー」のときだけキーの名前を書く。直し方: ほかの操作では null にする`);
        // Windows の改行(CRLF)で保存したファイルでも、行の末尾に余分な文字を残さないため、2 つの改行の形で分ける
        const lines = fs.readFileSync(path.resolve(scope.作業フォルダ, x.ファイル), 'utf8').split(/\r?\n/);
        // ポインタを重ねる操作は、保存や送信を起こさないので、属性を求めない
        if (x.操作 !== 'ポインタを重ねる' && !OPENERS.test(tagAround(lines, x.行 - 1))) bare.push(`${s.id} ${x.名前}(${x.操作}。${x.ファイル}:${x.行}「${x.引用.trim().slice(0, 80)}」)`);
      });
    }
  });
  return { wrong, bare };
}

function main() {
  const { tmp } = parseArgs(process.argv.slice(2), 'node scripts/check-parts.mjs --tmp "<一時フォルダ>"', ['tmp']);
  const scope = readChecked('調べる範囲', path.join(tmp, '調べる範囲.json'));
  const file = path.join(tmp, '画面の部品の記入.json');
  if (!fs.existsSync(file)) throw new TempError(`${file} がない`, '記入を書いてから、もう一度実行する', 1);
  let form;
  try { form = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new TempError(`${file} を JSON として読めない(${e.message})`, '記入の書き方を直してから、もう一度実行する', 1); }
  const lines = checkForm('画面の部品の記入', file);
  const { wrong, bare } = lines.length > 0 ? { wrong: lines, bare: [] } : checkParts(scope, form);
  if (wrong.length > 0) throw new TempError('画面の部品の記入が、形か引用の確かめに外れた', '外れの行を確かめてから、もう一度依頼する', 1, wrong);
  const open = form.画面.flatMap((s) => s.決まらない.map((x) => `${s.id} の「${x.要素}」が${x.問い}か(${x.理由})`));
  if (open.length > 0) throw new TempError(`画面の部品の判定が決まらない要素がある: ${open.join('、')}`, '開く部品か決まらないときは、開いてよい部品の名前を依頼の文に書く。ほかのときは、その要素の役割がコードから分かるように直す。そのあと、もう一度依頼する');
  if (bare.length === 0) return 0;
  for (const b of bare) console.log(`- ${b}`);
  return 6;
}

if (isMain(import.meta.url)) runMain(main);
