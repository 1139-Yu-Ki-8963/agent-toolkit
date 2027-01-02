#!/usr/bin/env node
// 目的: 中身を変えずに写した .md の、リンク先のファイルの有無と禁止語を調べ、外れの一覧を作る部品を持つ
// 引数: なし
// 読むもの: 呼んだスクリプトが渡すパスのファイル、そのリンク先のファイルの有無、環境変数 TEXTLINT_JS の textlint と、環境変数 TEXTLINT_DIR の .textlintrc.json と、禁止語の辞書の ai-words-dict.json か banned-words.sql(あるときだけ)
// 書くもの: なし(禁止語の検査を飛ばしたときは、標準エラーに 1 行を出す)
// 終了コード: なし
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { identity } from './data.mjs';

// リンク先の「#」以降を除き、空と、「<英字>:」か「/」で始まるものを除いた、相対パスのリンク先だけを調べる
export function brokenLinks(file) {
  // 同じファイルの中の見出し、外の URL、絶対パスは、写したフォルダの中に相手のファイルを持たないので、除いて調べる
  const targets = [...fs.readFileSync(file, 'utf8').matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1].split('#')[0]).filter((t) => t !== '' && !/^[a-z]+:/i.test(t) && !t.startsWith('/'));
  return targets.filter((t) => {
    let name = t;
    try {
      name = decodeURI(t);
    } catch {
      name = t;
    }
    return !fs.existsSync(path.resolve(path.dirname(file), name));
  });
}

// 禁止語を持つファイルの一覧。辞書か textlint がないときと、textlint が結果を返さないときは null
function bannedWords(files) {
  const { TEXTLINT_JS: bin, TEXTLINT_DIR: dir } = process.env;
  if (!bin || !dir || ![bin, path.join(dir, '.textlintrc.json')].every((f) => fs.existsSync(f)) || !['banned-words.sql', 'ai-words-dict.json'].some((f) => fs.existsSync(path.join(dir, f)))) return null;
  // 辞書が banned-words.sql のフォルダでは、検査の規則も同じフォルダの .js にあり、--rulesdir で渡さないと、1 件も調べずに終わる
  const rules = fs.readdirSync(dir).includes('banned-words.sql') ? ['--rulesdir', dir] : [];
  try {
    return files.filter((f) => JSON.parse(spawnSync(process.execPath, [bin, '--config', path.join(dir, '.textlintrc.json'), ...rules, '--format', 'json', f], { cwd: dir, encoding: 'utf8' }).stdout).some((r) => r.messages.length > 0));
  } catch {
    return null;
  }
}

// 証拠として中身を変えずに写したファイルの、.md のリンク先と禁止語の外れを集める。外れは、止めずに検証の報告に出す
export function checkCopies(files) {
  const documents = files.filter((f) => f.写し.endsWith('.md'));
  if (documents.length === 0) return { 外れ: [], 禁止語の確かめ: '対象なし' };
  const words = bannedWords(documents.map((d) => d.写し));
  if (words === null) process.stderr.write('検査を飛ばした: 禁止語(辞書か textlint がないか、textlint が結果を返さなかった)\n');
  const rows = documents.flatMap((d) => [
    ...brokenLinks(d.調べる場所).map((t) => [d.写し, 'リンク先のファイルがない: ' + t]),
    ...((words ?? []).includes(d.写し) ? [[d.写し, '禁止語がある']] : []),
  ]);
  return { 外れ: rows.map(([file, what], n) => ({ 識別: identity('写し', file, what), 番号: n + 1, パス: file, 確かめ: what })), 禁止語の確かめ: words === null ? '飛ばした' : 'した' };
}
