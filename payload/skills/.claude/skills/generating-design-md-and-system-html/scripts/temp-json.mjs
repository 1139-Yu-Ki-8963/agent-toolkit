#!/usr/bin/env node
// 目的: スキルが作って読み直す JSON(組み立ての記録、検査の結果、直した箇所、最新版の仕様の確かめの記録)を、書いた直後と読む直前に、references/ の同じ名前の形のファイルで確かめる部品。build-design-md.mjs、run-checks.mjs、fix-draft.mjs、check-design-md-spec.js が読み込む
// 引数: なし(部品。実行しない)
// 読むもの: 引数で渡した JSON、references/<形の名前>.schema.json
// 書くもの: writeTemp が、引数で渡した場所の JSON
// 終了コード: なし(読めないとき、形に合わないとき、Ajv を読めないときは、TempError を投げる)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as runShape } from './check-shape.mjs';

const REFERENCES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
export const RETRY = 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。';

// reason は止まった理由、next はユーザーが次にすること、lines は形のファイルの外れの行。message は、2 つを「理由: 」と「ユーザーが次にすること: 」の形で並べた文。kind は、read(ファイルを読めない)、shape(形に合わない)、tool(形のファイルか Ajv を読めない)のどれか。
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

// JSON のファイルを書き、書いた直後に形のファイルで確かめる。
export function writeTemp(formName, file, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  readTemp(formName, file);
}
