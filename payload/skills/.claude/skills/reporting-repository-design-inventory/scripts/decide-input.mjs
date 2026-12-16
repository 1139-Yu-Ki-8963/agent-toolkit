#!/usr/bin/env node
// 目的: step 2-1 で、部品の仕組みのタグの名前と開発標準の文書のパス(どちらも依頼の文面から読み取る任意の入力)と、プロジェクトのフォルダ(依頼の文面にある、実在するフォルダの絶対パスのうち最初のもの。なければ作業フォルダで git rev-parse --show-toplevel を実行した出力。それも 0 以外で終わるときは作業フォルダ)と、結果のフォルダ(<プロジェクトのフォルダ>/design-inventory-results/<YYYY-MM-DD-HHMM>/)と、開始日時を決める
// 引数: "<作業フォルダ>" "<依頼の文面>" ["<日時 YYYY-MM-DDTHH:MM。テストのときだけ>"]
// 読むもの: <依頼の文面> にあるパスが指すフォルダがあるか、作業フォルダの git の状態
// 書くもの: なし(標準出力に {"プロジェクトのフォルダ", "結果のフォルダ", "開始日時", "部品の仕組みのタグ"(名前の配列。なければ []), "開発標準の文書"(パスか null)} の 1 行の JSON。パスの区切りは /。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は決めた。1 はプロジェクトのフォルダがフォルダでない。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hasLabel, isTagName, openTagNames } from './read-component-tags.mjs';

const slash = (p) => p.split(path.sep).join('/');
const pad = (n) => String(n).padStart(2, '0');

// 依頼の文面から、実在するフォルダの絶対パスのうち最初のものを返す。ないときは null。
export function folderInRequest(request) {
  for (const m of request.matchAll(/\/[^\s"'`「」()()、。,]+/g)) {
    const p = m[0].replace(/[.:;]+$/, '');
    if (fs.statSync(p, { throwIfNoEntry: false })?.isDirectory()) return p;
  }
  return null;
}

const DOC_STANDARD_WORDS = ['開発標準', 'コーディング規約', 'ガイドライン', '部品の仕組み'];

// 依頼の文面から、部品の仕組みのタグの名前を読み取る。「<名前」の形で書かれたものと、「部品の仕組みのタグ」などの語と同じ文にある、バッククォートで囲んだ名前と、「-」「:」「_」を持つ名前。
export function tagsInRequest(request) {
  const names = [...openTagNames(request)];
  for (const sentence of request.split(/[。\n]/)) {
    if (!hasLabel(sentence)) continue;
    for (const m of sentence.matchAll(/`<?\/?([A-Za-z][\w:.-]*)[^`]*`/g)) if (isTagName(m[1])) names.push(m[1]);
    for (const m of sentence.matchAll(/<([A-Za-z][\w:.-]*)(?=[\s/>]|$)/g)) if (isTagName(m[1])) names.push(m[1]);
    const bare = sentence.replace(/`[^`]*`/g, ' ').replace(/\S*\/\S*/g, ' ');
    for (const m of bare.matchAll(/(?<![\w:.-])[A-Za-z][\w:.-]*[-:_][\w:.-]*/g)) if (isTagName(m[0])) names.push(m[0]);
  }
  return [...new Set(names)];
}

// 依頼の文面から、開発標準の文書のパスを読み取る。「開発標準」などの語があり、拡張子が文書の種類のパスがあるときだけ。実在するパスは絶対パスにし、ないパスは書かれたまま返す。ないときは null。
export function documentInRequest(request, project, work) {
  if (!DOC_STANDARD_WORDS.some((w) => request.includes(w))) return null;
  for (const m of request.matchAll(/[^\s"'`「」()()、。,]+\.(?:md|mdx|txt|adoc|rst|html?)(?![\w.])/gi)) {
    const token = m[0];
    if (/^https?:/i.test(token)) continue;
    const candidates = path.isAbsolute(token) ? [token] : [path.resolve(project, token), path.resolve(work, token)];
    const hit = candidates.find((c) => fs.statSync(c, { throwIfNoEntry: false })?.isFile());
    if (hit) return slash(hit);
    if (token.includes('/')) return token;
  }
  return null;
}

export function decide(work, request, nowText) {
  let project = folderInRequest(request);
  if (project === null) {
    const g = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: work, encoding: 'utf8' });
    project = g.status === 0 && g.stdout.trim() !== '' ? g.stdout.trim() : work;
  }
  const abs = path.resolve(project);
  if (!fs.statSync(abs, { throwIfNoEntry: false })?.isDirectory()) return null;
  const d = nowText ? new Date(nowText) : new Date();
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}${pad(d.getMinutes())}`;
  return { プロジェクトのフォルダ: slash(abs), 結果のフォルダ: `${slash(abs)}/design-inventory-results/${day}-${time}`, 開始日時: `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}`, 部品の仕組みのタグ: tagsInRequest(request), 開発標準の文書: documentInRequest(request, abs, work) };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length < 2 || argv.length > 3) return stop(2, 'decide-input.mjs の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/scripts/decide-input.mjs" "<作業フォルダ>" "<依頼の文面>" の形で、もう一度実行する。');
  const r = decide(path.resolve(argv[0]), argv[1], argv[2]);
  if (!r) return stop(1, 'プロジェクトのフォルダを決められない。', '画面のファイルがあるプロジェクトのフォルダの絶対パスを依頼の文に書いて、もう一度依頼する。');
  process.stdout.write(JSON.stringify(r) + '\n');
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
