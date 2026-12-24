#!/usr/bin/env node
// 目的: <e2e のフォルダ> の実行の方法の確認のフォルダを消し、npm run prep:check を実行し、--copy-counts を渡したときは件数 work/logs/counts.json を work/results/prep/counts.json に写し、ログインの setup と準備の確かめの report.json を 1 回の read-masked.mjs --secrets で伏せて出す
// 引数: "<e2e のフォルダ>" [--stage <工程>] [--copy-counts] [--browsers-path "<置き場>"](prep:check は lib/ と、--stage を渡したときは cases/<工程>/ だけを実行する。置き場は PLAYWRIGHT_BROWSERS_PATH に渡す)
// 読むもの: <e2e のフォルダ>/work/results/setup/report.json、work/results/prep/report.json、work/logs/counts.json(--copy-counts のときだけ)、secrets/ の 2 つのファイル(read-masked.mjs --secrets が、値を伏せるためだけに読む)
// 書くもの: <e2e のフォルダ>/work/実行の方法の確認/ を消す。prep:check が書くもの(work/results/prep/ と work/.e2e/ と work/logs/ の下)。--copy-counts のときは work/results/prep/counts.json。標準出力に JSON の 1 行({"prep:check の終了コード": <数>})と、行「伏せて読んだ setup と prep:check の報告:」と、伏せて読んだ 2 つの report.json の全文
// 終了コード: 0 は prep:check を実行して報告を出した(prep:check が 0 でないときも 0。落ちたテストは後の step が準備の確かめの違反として扱う)。2 は中止(呼び出しの誤り、フォルダを消せない、report.json がない、件数を写せない、伏せて読めない。標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const abort = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const args = process.argv.slice(2);
const [e2e] = args;
const copyCounts = args.includes('--copy-counts');
const pathAt = args.indexOf('--browsers-path');
const where = pathAt >= 0 ? args[pathAt + 1] : null;
// 位置の引数は e2e のフォルダ 1 つだけで、ほかは決まった旗と、--browsers-path と --stage の値だけとする
const stageAt = args.indexOf('--stage');
const stage = stageAt >= 0 ? args[stageAt + 1] : null;
const known = args.filter((a, i) => i === 0 || a === '--copy-counts' || i === pathAt || (pathAt >= 0 && i === pathAt + 1) || i === stageAt || (stageAt >= 0 && i === stageAt + 1));
if (!e2e || e2e.startsWith('--') || (pathAt >= 0 && !where) || (stageAt >= 0 && (!stage || stage.startsWith('--'))) || known.length !== args.length) abort('run-prep-check-and-mask-reports.mjs の引数が足りないか違う', '"<e2e のフォルダ>" [--stage <工程>] [--copy-counts] [--browsers-path "<置き場>"] の形で、もう一度実行する。');
if (!fs.existsSync(e2e)) abort(`${e2e} がない`, 'アプリのリポジトリのパスを確かめてから、もう一度依頼する。');

// 実行の方法の確認のフォルダは中間成果物なので、試しの終了コードによらず、prep:check の前に消す。
const trial = path.join(e2e, 'work', '実行の方法の確認');
try { fs.rmSync(trial, { recursive: true, force: true }); } catch {
  abort(`${trial}/ を消せない`, `${trial}/ を自分で消してから、もう一度依頼する。`);
}
const env = where ? { ...process.env, PLAYWRIGHT_BROWSERS_PATH: where } : process.env;
// maxBuffer(64 * 1024 * 1024): e2e の実行の出力、伏せた report.json、DB の行は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
const r = spawnSync('npm', ['run', 'prep:check', '--', 'lib/', ...(stage ? [`cases/${stage}/`] : [])], { cwd: e2e, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
// 出力の最後の行を取り出し、失敗の理由に使うため
const last = `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/).pop() || '出力なし';
if (!fs.existsSync(path.join(e2e, 'work', 'results', 'prep', 'report.json'))) abort(`準備の確かめの結果 work/results/prep/report.json がない(${last})`, 'e2e のコマンドを自分のターミナルで実行できるかを確かめてから、もう一度依頼する。');
if (copyCounts) {
  // 件数を数えるサービスが書いた件数を、準備の検査 5 の counts が読む場所に写す。
  try {
    fs.mkdirSync(path.join(e2e, 'work', 'results', 'prep'), { recursive: true });
    fs.copyFileSync(path.join(e2e, 'work', 'logs', 'counts.json'), path.join(e2e, 'work', 'results', 'prep', 'counts.json'));
  } catch (e) {
    // 写しに失敗した例外の文の 1 行目だけを、理由に出すため
    abort(`work/logs/counts.json を work/results/prep/counts.json に写せない(${String(e.message).split(/\r?\n/)[0]})`, `件数を数えるサービスが work/logs/counts.json を書くかと、${path.join(e2e, 'work')}/ に書けるかを確かめてから、もう一度依頼する。`);
  }
}
// 2 つの report.json を 1 回の呼び出しで渡し、2 周目で同じ値を両方のファイルで伏せる。
// maxBuffer(64 * 1024 * 1024): e2e の実行の出力、伏せた report.json、DB の行は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
const m = spawnSync(process.execPath, [path.join(here, 'read-masked.mjs'), '--secrets', e2e, 'work/results/setup/report.json', 'work/results/prep/report.json'], { cwd: e2e, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
// 伏せて読めないときに、エラーの出力の 1 行目だけを理由に出すため
if (m.status !== 0) abort(`ログインの setup と準備の確かめの結果を伏せて読めない(${(m.stderr || m.stdout || '').trim().split(/\r?\n/)[0]})`, `${path.join(e2e, 'work', 'results')}/ の setup と prep の report.json を読めるかを確かめてから、もう一度依頼する。`);
console.log(JSON.stringify({ 'prep:check の終了コード': r.status ?? 1 }));
console.log('伏せて読んだ setup と prep:check の報告:');
process.stdout.write(m.stdout);
// 大きい出力を書いた直後に process.exit で終わらせると、パイプの出力が途中で切れるので、終了コードだけを決めて、残りの出力を書き終えてから終わる
process.exitCode = 0;
