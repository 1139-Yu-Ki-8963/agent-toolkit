#!/usr/bin/env node
// 目的: 実行の方法の確認の決定の 3 つのファイルを <e2e のフォルダ>/work/実行の方法の確認/ に書き、<e2e のフォルダ> で、実行の方法の確認の設定 work/実行の方法の確認/e2e.config.ts で試し-最初の画面.e2e.ts を実行し、終了コードと、合格した試しのテストの題名と、落ちたテストの題名を、パスワードの字を伏せて出す
// 引数: "<e2e のフォルダ>" "<実行の方法の確認の決定の JSON>" [--browsers-path "<置き場>"](置き場は PLAYWRIGHT_BROWSERS_PATH に渡す)
// 読むもの: 実行の方法の確認の決定の JSON と、その形のファイルと Ajv 一式、<e2e のフォルダ>/work/実行の方法の確認/results/実行の方法/report.json、<e2e のフォルダ>/secrets/ の 2 つのファイル(read-masked.mjs --secrets が、値を伏せるためだけに読む)
// 書くもの: <e2e のフォルダ>/work/実行の方法の確認/ の下の 3 つのファイル(中間成果物なので、今の中身と比べずに書く)。e2e の実行が書くもの(<e2e のフォルダ>/work/実行の方法の確認/results/ と logs/ の下)。標準出力に JSON の 1 行({"実行の方法の確認の結果": {"終了コード": <数>, "report.json": "ある" か "ない", "合格した試しのテストの題名": [...], "落ちたテスト": [...]}})と、そのあとに read-masked.mjs で伏せて読んだ report.json の全文
// 終了コード: 0 は試しを実行して結果を出した(試しが落ちたときも 0。落ちたテストの扱いは後の step が決める)。2 は中止(呼び出しの誤りか、決定の JSON が形に合わないか、3 つのファイルを書けないか、伏せて読めない。標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { formErrors } from './form-errors.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const masker = path.join(here, 'read-masked.mjs');
const abort = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const args = process.argv.slice(2);
const [e2e, decisionFile] = args;
const pathAt = args.indexOf('--browsers-path');
const where = pathAt >= 0 ? args[pathAt + 1] : null;
if (!e2e || e2e.startsWith('--') || !decisionFile || decisionFile.startsWith('--') || (pathAt >= 0 && !where)) abort('run-other-config-trial.mjs の引数が足りない', '"<e2e のフォルダ>" "<実行の方法の確認の決定の JSON>" [--browsers-path "<置き場>"] の形で、もう一度実行する。');
if (!fs.existsSync(e2e)) abort(`${e2e} がない`, 'アプリのリポジトリのパスを確かめてから、もう一度依頼する。');

let decision;
try { decision = JSON.parse(fs.readFileSync(decisionFile, 'utf8')); } catch (e) { abort(`${decisionFile} を読めない(${e.message})`, '実行の方法の確認のファイルを決める step からやり直す。'); }
const bad = formErrors('実行の方法の確認の決定', decision);
if (bad.length > 0) abort(`実行の方法の確認の決定が、形に合わない(${bad.join('、')})`, '実行の方法の確認のファイルを決める step からやり直す。');
const trialDir = path.join(e2e, 'work', '実行の方法の確認');
try {
  for (const [rel, text] of Object.entries(decision.中身)) {
    fs.mkdirSync(path.dirname(path.join(trialDir, rel)), { recursive: true });
    fs.writeFileSync(path.join(trialDir, rel), text);
  }
} catch (e) { abort(`${trialDir} に書けない(${e.code})`, `${path.join(e2e, 'work')} に書けるかを確かめてから、もう一度依頼する。`); }

const env = where ? { ...process.env, PLAYWRIGHT_BROWSERS_PATH: where } : process.env;
// テストのファイルの引数と --output は、設定のフォルダ work/実行の方法の確認/ から見たパスで渡す(e2e は設定のフォルダを根にするため)。
// maxBuffer(64 * 1024 * 1024): e2e の実行の出力、伏せた report.json、DB の行は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
const r = spawnSync('npm', ['run', 'e2e', '--', 'run', '--config', 'work/実行の方法の確認/e2e.config.ts', 'tests/試し-最初の画面.e2e.ts', '--output', 'results/実行の方法'], { cwd: e2e, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
const code = r.status ?? 1;
const rel = 'work/実行の方法の確認/results/実行の方法/report.json';
const reportPath = path.join(e2e, rel);
const result = { '終了コード': code, 'report.json': 'ない', '合格した試しのテストの題名': [], '落ちたテスト': [] };
let masked = '';
if (fs.existsSync(reportPath)) {
  result['report.json'] = 'ある';
  let rows = [];
  try { rows = JSON.parse(fs.readFileSync(reportPath, 'utf8')).run.results.filter((x) => x.selected && x.kind === 'test'); } catch { rows = []; }
  const passed = rows.filter((x) => x.status === 'passed').map((x) => x.titlePath[x.titlePath.length - 1]);
  const failed = rows.filter((x) => x.status !== 'passed').map((x) => `${x.titlePath.join(' > ')}: ${x.status}`);
  // 題名もパスワードの字を持ちうるので、read-masked.mjs --stdin に通してから出す。
  const lines = [...passed, ...failed];
  if (lines.length > 0) {
    const m = spawnSync(process.execPath, [masker, '--stdin', '--secrets', e2e], { input: `${lines.join('\n')}\n`, encoding: 'utf8' });
    // 伏せる処理の標準エラーの 1 行目だけを、失敗の理由に出すため
    if (m.status !== 0) abort(`実行の方法の確認の結果を伏せて読めない(${(m.stderr || '').trim().split(/\r?\n/)[0]})`, `${reportPath} を読めるかを確かめてから、もう一度依頼する。`);
    // 伏せた出力の行の頭の行番号とタブを外し、中身だけを取り出すため
    const out = m.stdout.split(/\r?\n/).map((l) => /^\s*\d+\t(.*)$/.exec(l)).filter(Boolean).map((x) => x[1]);
    result['合格した試しのテストの題名'] = out.slice(0, passed.length);
    result['落ちたテスト'] = out.slice(passed.length);
  }
  // maxBuffer(64 * 1024 * 1024): e2e の実行の出力、伏せた report.json、DB の行は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
  const full = spawnSync(process.execPath, [masker, '--secrets', e2e, rel], { cwd: e2e, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  // 結果のファイルを伏せて読めないときに、標準エラーの 1 行目だけを理由に出すため
  if (full.status !== 0) abort(`実行の方法の確認の結果を伏せて読めない(${(full.stderr || '').trim().split(/\r?\n/)[0]})`, `${reportPath} を読めるかを確かめてから、もう一度依頼する。`);
  masked = full.stdout;
}
console.log(JSON.stringify({ '実行の方法の確認の結果': result }));
if (masked) process.stdout.write(masked);
// 大きい出力を書いた直後に process.exit で終わらせると、パイプの出力が途中で切れるので、終了コードだけを決めて、残りの出力を書き終えてから終わる
process.exitCode = 0;
