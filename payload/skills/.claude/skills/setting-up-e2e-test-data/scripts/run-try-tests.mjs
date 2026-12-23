#!/usr/bin/env node
// 目的: 突き合わせの下書きの試しのテストのファイルを cases/<工程>/ に書き、試しのテストを e2e で実行し、試しのテストの結果 work/results/try/report.json を、パスワードの字を伏せて出す。--last-failed のときは、書かずに、落ちたテストだけを実行し直す
// 引数: "<e2e のフォルダ>" <工程> --from "<行ごとの種類と扱いの決定の JSON>" か "<e2e のフォルダ>" <工程> --last-failed
// 読むもの: <行ごとの種類と扱いの決定の JSON>(欄「行」の、欄「試しを書く」が true の行の欄「試しのファイルの中身」)、<e2e のフォルダ>/work/results/try/report.json
// 書くもの: <e2e のフォルダ>/cases/<工程>/試し-<ID>.e2e.ts(--from のときだけ)、e2e の実行が書く <e2e のフォルダ>/work/results/try/ と work/.e2e/ と work/logs/。標準出力に、read-masked.mjs --secrets で伏せた report.json の全文
// 終了コード: 0 は実行して report.json を伏せて出した(落ちた試しがあるときも 0)。1 は試しのファイルを書けないか、report.json がないか伏せて読めない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。2 は呼び出しの誤りか、JSON を読めない
// 試しを書く行が 0 本の --from は、work/.e2e/try-files/ を空でも作り、タグ try の代わりにタグ prep の準備の確かめを同じ出力先で実行する
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [e2e, stage, mode, jsonPath] = process.argv.slice(2);
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
if (!e2e || !stage || !['--from', '--last-failed'].includes(mode) || (mode === '--from' && !jsonPath)) {
  stop(2, '引数が足りないか、形が違う', 'node run-try-tests.mjs "<e2e のフォルダ>" <工程> --from "<行ごとの種類と扱いの決定の JSON>" か --last-failed の形で実行し直す');
}

// npm を、シェルを通さずに起動するため。Windows の npm は .cmd なので、node の隣の npm-cli.js を node で起動する。テストは環境変数で偽の npm に差し替える
function npm(args, cwd) {
  const fake = process.env.SETTING_UP_E2E_NPM_CLI;
  if (fake) return spawnSync(process.execPath, [fake, ...args], { cwd, encoding: 'utf8' });
  if (process.platform === 'win32') return spawnSync(process.execPath, [path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...args], { cwd, encoding: 'utf8' });
  return spawnSync('npm', args, { cwd, encoding: 'utf8' });
}
const lastLine = (r) => (`${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? r.error.message : ''}`).trim().split('\n').pop() || '出力なし';

let tag = 'try';
if (mode === '--from') {
  let result;
  try { result = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { stop(2, `${jsonPath} を JSON として読めない(${e.message})`, '決める step で書いた JSON があるかを確かめてから、もう一度実行する'); }
  const rows = Array.isArray(result?.行) ? result.行.filter((x) => x && x.試しを書く === true) : null;
  if (!rows) stop(2, `${jsonPath} が欄「行」の配列を持たない`, '決める step で、リファレンスの「突き合わせの下書きの JSON の形」の章の形で書き直す');
  const noBody = rows.filter((x) => typeof x.試しのファイルの中身 !== 'string' || x.試しのファイルの中身 === '').map((x) => x.ID);
  if (noBody.length > 0) stop(2, `試しを書く行 ${noBody.join('、')} が、欄「試しのファイルの中身」を持たない`, '決める step で、試しを書く行ごとに試しのテストのファイルの中身を書いてから、もう一度実行する');
  // 試しを書く行が 0 本のときは、結果を書かずに止まる代わりに、タグ prep の準備の確かめを同じ出力先で流す
  if (rows.length === 0) tag = 'prep';
  try { fs.mkdirSync(path.join(e2e, 'work', '.e2e', 'try-files'), { recursive: true }); } catch (e) { stop(1, `work/.e2e/try-files/ を作れない(${e.message})`, `${e2e}/work/.e2e/ に書けるかを確かめてから、もう一度依頼する`); }
  const dir = path.join(e2e, 'cases', stage);
  const failed = [];
  for (const x of rows) {
    const file = path.join(dir, `試し-${x.ID}.e2e.ts`);
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, x.試しのファイルの中身); } catch { failed.push(file); }
  }
  if (failed.length > 0) stop(1, `${failed.join('、')} を書けない`, `${dir}/ に書けるかを確かめてから、もう一度依頼する`);
}

const args = ['run', 'e2e', '--', 'run', '--tag', tag, '--output', 'work/results/try', ...(mode === '--last-failed' ? ['--last-failed'] : []), 'lib/', `cases/${stage}/`];
// 落ちた試しがあると e2e の終了コードは 0 でないので、終了コードでは止めず、結果のファイルの有無で見る
const run = npm(args, e2e);
const report = path.join('work', 'results', 'try', 'report.json');
if (!fs.existsSync(path.join(e2e, report))) stop(1, `試しのテストの結果 work/results/try/report.json がない(${lastLine(run)})`, 'e2e のコマンドがサンドボックスの外で実行されるかを確かめてから、もう一度依頼する');
const masked = spawnSync(process.execPath, [path.join(here, 'read-masked.mjs'), '--secrets', e2e, report], { cwd: e2e, encoding: 'utf8' });
if (masked.status !== 0) stop(1, `試しのテストの結果 work/results/try/report.json を伏せて読めない(${lastLine(masked)})`, 'work/results/try/report.json があり、読めるかを確かめてから、もう一度依頼する');
process.stdout.write(masked.stdout);
