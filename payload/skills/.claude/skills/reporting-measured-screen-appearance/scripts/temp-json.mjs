#!/usr/bin/env node
// 目的: 一時フォルダの JSON(元の結果の指紋、権限の材料、画面の権限、測定の一覧、測定の生の結果、測定の結果)を、書いた直後と読む直前に、references/ の同じ名前の形のファイルで確かめ、権限の材料、画面の権限、測定の一覧の引用が、アプリのリポジトリのファイルのその行にあることを、同じ名前のつながりの一覧で確かめる部品。check-prerequisites.mjs、collect-access-sources.mjs、check-screen-access.mjs、measure-screens.mjs、build-augmented.mjs、check-augmented.mjs が読み込む
// 引数: なし(部品。実行しない)
// 読むもの: 引数で渡した JSON、references/<形の名前>.schema.json、references/<形の名前>.つながり.json、つながりの一覧の引用が指すアプリのリポジトリのファイル
// 書くもの: writeTemp が、引数で渡した一時フォルダの JSON
// 終了コード: なし(読めないとき、形に合わないとき、Ajv を読めないときは、TempError を投げる)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLinks } from './check-links.mjs';
import { run as runShape } from './check-shape.mjs';

const REFERENCES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
export const RETRY = 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。';

// reason は止まった理由、next はユーザーが次にすること、lines は形のファイルの外れの行。message は、2 つを「理由: 」と「ユーザーが次にすること: 」の形で並べた文。kind は、read(ファイルを読めない)、shape(形に合わない)、link(引用がファイルのその行にない)、tool(形のファイルか Ajv を読めない)のどれか。
export class TempError extends Error {
  constructor(kind, reason, next, lines = []) { super(`理由: ${reason} ユーザーが次にすること: ${next}`); this.kind = kind; this.reason = reason; this.next = next; this.lines = lines; }
}

// JSON のファイルを、形のファイルで確かめてから読む。
export function readTemp(formName, file) {
  const name = path.basename(file);
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new TempError('read', `${name} を読めない(${String(e.message).split('\n')[0]})。`, RETRY); }
  const { code, lines } = runShape(path.join(REFERENCES, `${formName}.schema.json`), file);
  const why = lines.slice(0, 3).join('、');
  if (code === 1) throw new TempError('shape', `${name} が形のファイル ${formName}.schema.json に合わない(${why})。`, RETRY, lines);
  if (code !== 0) throw new TempError('tool', `${name} を形のファイル ${formName}.schema.json で確かめられない(${why})。`, 'スキルの前提ツールのインストールを行ってから、もう一度依頼する。', lines);
  return data;
}

// 配列の場所(* は、配列の全要素)に当たるものを、場所つきで集める。先が 1 件のオブジェクトのときも、1 件として集める。欄がないか null のところは、引用がないので集めない
function itemsAt(node, [t, ...rest], at = '') {
  if (node === undefined || node === null) return [];
  if (t === undefined) return Array.isArray(node) ? node.map((v, i) => ({ at: `${at}/${i}`, v })) : [{ at, v: node }];
  return t === '*' ? node.flatMap((v, i) => itemsAt(v, rest, `${at}/${i}`)) : itemsAt(node[t], rest, `${at}/${t}`);
}

// つながりの一覧が指す引用が、project のファイルのその行にあるかを、共通の確かめ(check-links.mjs の checkLinks)で確かめ、外れの行を返す。引用は配列の中の配列にもあるので、1 つの配列に集めてから渡す
export function quoteProblems(formName, data, project) {
  const { つながり } = JSON.parse(fs.readFileSync(path.join(REFERENCES, `${formName}.つながり.json`), 'utf8'));
  return つながり.flatMap((link) => {
    const items = itemsAt(data, link.配列.split('/').slice(1));
    // 外れの行の頭は、集めた配列の中の番号なので、元の JSON の場所に直す
    return checkLinks({ つながり: [{ ...link, 配列: '/行' }] }, { 行: items.map((x) => x.v) }, project).map((l) => l.replace(/^\/行\/(\d+)/, (_, i) => items[Number(i)].at));
  });
}

// JSON のファイルを書き、書いた直後に形のファイルで確かめる。project を渡したときは、つながりの一覧の引用も確かめる。
export function writeTemp(formName, file, data, project) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  readTemp(formName, file);
  if (project === undefined) return;
  const lines = quoteProblems(formName, data, project);
  if (lines.length > 0) throw new TempError('link', `${path.basename(file)} の引用が、アプリのリポジトリのファイルの行と合わない(${lines.slice(0, 3).join('、')})。`, 'アプリのリポジトリの文書を、実行の間に変えずに、もう一度依頼する。', lines);
}
