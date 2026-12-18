#!/usr/bin/env node
// 目的: シナリオの JSON から、render-scenarios-html.js でシナリオの HTML を作り、書く先に同じ中身のファイルがあれば書かず、違う中身のファイルがあれば --yes があるときだけ上書きする。
// 引数: "<シナリオの JSON のパス>" "<シナリオの HTML のパス>" [--yes](既にある違う中身の HTML を上書きする)
// 読むもの: 引数の JSON、書く先の HTML、render-scenarios-html.js
// 書くもの: シナリオの HTML(同じ中身があるとき、上書きの確認が要るときは書かない)。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)。標準出力に、JSON を 1 つ出す(欄 変更なし、上書きするパス)
// 終了コード: 0 は書けたか、同じ中身で書かなかった。1 は render-scenarios-html.js が失敗した(理由とユーザーが次にすることを標準エラーに出す)。2 は引数の誤り。3 は既にある違う中身の HTML があり、--yes がないので書かなかった
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const yi = args.indexOf('--yes');
const yes = yi >= 0;
if (yes) args.splice(yi, 1);
const [jsonPath, htmlPath] = args;
if (args.length !== 2 || !jsonPath || !htmlPath) {
  process.stderr.write('理由: 引数が、node write-html.mjs <シナリオの JSON のパス> <シナリオの HTML のパス> [--yes] の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
  process.exit(2);
}
const render = path.join(path.dirname(fileURLToPath(import.meta.url)), 'render-scenarios-html.js');
let failed = false;
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-html-'));
try {
  const made = path.join(tmp, 'out.html');
  try { execFileSync(process.execPath, [render, jsonPath, made], { stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) {
    process.stderr.write(String(e.stderr || `理由: render-scenarios-html.js が失敗した\nユーザーが次にすること: シナリオの JSON の形を確かめてから、もう一度実行する\n`));
    failed = true; // 一時フォルダを消してから終わるため、ここでは終了せずに印を付ける
  }
  if (!failed) {
  const text = fs.readFileSync(made);
  const exists = fs.existsSync(htmlPath);
  const same = exists && fs.readFileSync(htmlPath).equals(text);
  if (exists && !same && !yes) { process.stdout.write(JSON.stringify({ 上書きするパス: [htmlPath] }) + '\n'); process.exitCode = 3; }
  else {
    if (!same) { fs.mkdirSync(path.dirname(path.resolve(htmlPath)), { recursive: true }); fs.writeFileSync(htmlPath, text); }
    process.stdout.write(JSON.stringify({ 書いた: htmlPath, 変更なし: same }) + '\n');
  }
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
if (failed) process.exitCode = 1;
