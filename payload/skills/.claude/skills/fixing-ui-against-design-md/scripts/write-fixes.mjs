#!/usr/bin/env node
// 目的: 直しの案の JSON の files のうち status が「書く」の画面のファイルごとに、apply-fixes.js を --write で実行して直しの組を書き、書けたかを確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json と、その files の edits が指す直しの組の json、files の path の画面のファイル。apply-fixes.js の出力(子のプロセスで実行する)
// 書くもの: files の status が「書く」の画面のファイル(apply-fixes.js が書く)。標準出力に、書いたファイルごとの「書いた: <パス>」の行。止まるときは、標準エラーに「理由: 」(書けないファイルで止まったときは、それまでに書いたファイルのパスを持つ)と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は「書く」のファイルをすべて書いた(0 件を含む)。1 は書けないファイルがあった。2 は呼び出しの誤りか、直しの案の JSON を読めない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [tmp, ...rest] = process.argv.slice(2);
if (!tmp || rest.length) stop(2, 'write-fixes.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/write-fixes.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const planPath = path.join(tmp, '直しの案.json');
let plan;
try { plan = JSON.parse(fs.readFileSync(planPath, 'utf8')); } catch { stop(2, `${planPath} を読めないか、JSON として読めない。`, 'step 3-2 から、もう一度返事をする。'); }
if (!plan || !Array.isArray(plan.files) || plan.files.some((f) => !f || typeof f.path !== 'string' || !['書く', '変更なし'].includes(f.status) || (f.status === '書く' && typeof f.edits !== 'string'))) {
  stop(2, `${planPath} の files が、path と status(「書く」か「変更なし」)と、「書く」のときの edits を持つ配列でない。`, 'step 3-2 から、もう一度返事をする。');
}
// 途中のファイルで止まったときに、中止の表示の「中止までの成果物」に書けるように、それまでに書いたファイルを覚える
const written = [];
for (const f of plan.files.filter((x) => x.status === '書く')) {
  const r = spawnSync(process.execPath, [path.join(HERE, 'apply-fixes.js'), f.path, f.edits, '--write'], { encoding: 'utf8' });
  let out = null;
  // apply-fixes.js は、標準出力の 1 行に結果の JSON を出す
  try { out = JSON.parse((r.stdout || '').trim().split('\n').at(-1)); } catch { out = null; }
  if (r.status !== 0 || !out || out.written !== true) {
    stop(1, `${f.path} を書けないか、step 3-2 のあとにファイルの中身が変わった(apply-fixes.js の終了コード ${r.status}。それまでに書いたファイル: ${written.length ? written.join('、') : 'なし'})。`, 'ファイルの権限と中身を確かめてから、もう一度返事をする。');
  }
  written.push(f.path);
  console.log(`書いた: ${f.path}`);
}
process.exit(0);
