#!/usr/bin/env node
// 目的: <e2e のフォルダ> で npm run e2e -- run lib/auth.setup.e2e.ts --output work/results/setup を実行し、ログインの setup の終了コードを出す。結果の work/results/setup/report.json がないときは中止する
// 引数: "<e2e のフォルダ>" [--browsers-path "<置き場>"](置き場は PLAYWRIGHT_BROWSERS_PATH に渡す)
// 読むもの: <e2e のフォルダ>/work/results/setup/report.json(あるかだけ)
// 書くもの: e2e の実行が書くもの(<e2e のフォルダ>/work/results/setup/ と work/.e2e/ と work/logs/ の下)。標準出力に JSON({"setup の終了コード": <数>, "実行の方法の確認の結果": <setup が 0 でないときは「実行していない」、ほかは null>})
// 終了コード: 0 は setup が 0 で終わった。5 は setup が 0 でなく終わった(中止しない。後の step が準備の確かめの違反として扱う)。2 は中止(呼び出しの誤りか、report.json がない。標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const abort = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const args = process.argv.slice(2);
const e2e = args[0];
const pathAt = args.indexOf('--browsers-path');
const where = pathAt >= 0 ? args[pathAt + 1] : null;
if (!e2e || e2e.startsWith('--') || (pathAt >= 0 && !where)) abort('run-login-setup.mjs の引数が足りない', '"<e2e のフォルダ>" [--browsers-path "<置き場>"] の形で、もう一度実行する。');
if (!fs.existsSync(e2e)) abort(`${e2e} がない`, 'アプリのリポジトリのパスを確かめてから、もう一度依頼する。');

const env = where ? { ...process.env, PLAYWRIGHT_BROWSERS_PATH: where } : process.env;
// maxBuffer(64 * 1024 * 1024): e2e の実行の出力、伏せた report.json、DB の行は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
const r = spawnSync('npm', ['run', 'e2e', '--', 'run', 'lib/auth.setup.e2e.ts', '--output', 'work/results/setup'], { cwd: e2e, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
// 出力の最後の行を取り出し、失敗の理由に使うため
const last = `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/).pop() || '出力なし';
if (!fs.existsSync(path.join(e2e, 'work', 'results', 'setup', 'report.json'))) abort(`ログインの setup の結果 work/results/setup/report.json がない(${last})`, 'e2e のコマンドを自分のターミナルで実行できるかを確かめてから、もう一度依頼する。');
const code = r.status ?? 1;
console.log(JSON.stringify({ 'setup の終了コード': code, '実行の方法の確認の結果': code === 0 ? null : '実行していない' }));
process.exit(code === 0 ? 0 : 5);
