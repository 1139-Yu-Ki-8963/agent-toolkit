#!/usr/bin/env node
// 目的: 試しのテストを最後に全件実行し、件数のファイル work/logs/counts.json を work/results/try/counts.json に写し、cases/<工程>/ の試しのテストのファイルを、import のパスの頭を ../../../lib/ に書き直して work/.e2e/try-files/ の今の中身と比べて書き、cases/<工程>/ の試しのテストのファイルを消す。この実行の前からあり中身が違う try-files のファイルがあるときは、書かずに止める
// 引数: "<e2e のフォルダ>" <工程> [--write] [--written "<e2e のフォルダからの try-files のパス>"]...(--write は、全件の実行と件数の写しをせずに、比べて書いて消すだけを、上書きするファイルがあっても行う。--written は、この実行で既に書いた try-files のパスで、上書きするファイルに数えない)
// 読むもの: <e2e のフォルダ>/work/results/try/report.json(あるかだけ)、<e2e のフォルダ>/work/logs/counts.json、<e2e のフォルダ>/cases/<工程>/試し-*、<e2e のフォルダ>/work/.e2e/try-files/ の 試し-<工程>-<ID> と 試し-<ID> のファイル
// 書くもの: この工程の旧い名前の try-files のファイル(試し-<ID>)は、新しい名前に置き換えて消す。e2e の実行が書く <e2e のフォルダ>/work/results/try/ と work/.e2e/ と work/logs/、<e2e のフォルダ>/work/results/try/counts.json、<e2e のフォルダ>/work/.e2e/try-files/試し-<工程>-*。<e2e のフォルダ>/cases/<工程>/試し-* を消す。標準出力に、比べた結果(パスごとの「同じ」「違う」「ない」)と、書いたパスと、消したパスの JSON(工程が決まらない試しのファイルがあるときは、欄「工程が決まらない試しのファイル」と、標準エラーの「案内: 」の行も出す)
// 終了コード: 0 は書いて消した(中身が同じファイルは書かない)。4 はこの実行の前からあり中身が違う try-files のファイルがある(書かず、消さず、標準出力の JSON の欄「上書きするファイル」にパスの一覧)。1 は report.json か counts.json がないか、書けないか消せない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。2 は呼び出しの誤り
// 試しのテストが 0 本のときは、work/.e2e/try-files/ を空でも作り、全件の実行を、タグ try の代わりにタグ prep の準備の確かめにする
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { tryFileOwner, TRY_UNKNOWN } from './e2e-layout.mjs';

const argv = process.argv.slice(2);
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [e2e, stage] = argv;
const write = argv.includes('--write');
const written = argv.flatMap((a, i) => (a === '--written' && argv[i + 1] ? [argv[i + 1]] : []));
if (!e2e || !stage || e2e.startsWith('--') || stage.startsWith('--')) stop(2, '引数が足りない', 'node finish-try-tests.mjs "<e2e のフォルダ>" <工程> [--write] [--written "<パス>"] の形で実行し直す');

// npm を、シェルを通さずに起動するため。Windows の npm は .cmd なので、node の隣の npm-cli.js を node で起動する。テストは環境変数で偽の npm に差し替える
function npm(args, cwd) {
  const fake = process.env.SETTING_UP_E2E_NPM_CLI;
  if (fake) return spawnSync(process.execPath, [fake, ...args], { cwd, encoding: 'utf8' });
  if (process.platform === 'win32') return spawnSync(process.execPath, [path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...args], { cwd, encoding: 'utf8' });
  return spawnSync('npm', args, { cwd, encoding: 'utf8' });
}
const lastLine = (r) => (`${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? r.error.message : ''}`).trim().split('\n').pop() || '出力なし';

const casesDir = path.join(e2e, 'cases', stage);
// 名前が「試し-」で始まるファイルを選び、名前の順に処理するために並べ替える
const names = fs.existsSync(casesDir) ? fs.readdirSync(casesDir).filter((f) => f.startsWith('試し-')).sort() : [];
// work/.e2e/try-files/ は、試しのテストが 0 本でも作る
try { fs.mkdirSync(path.join(e2e, 'work', '.e2e', 'try-files'), { recursive: true }); } catch (e) { stop(1, `work/.e2e/try-files/ を作れない(${e.message})`, `${e2e}/work/.e2e/ に書けるかを確かめてから、もう一度依頼する`); }

if (!write) {
  // 試しのテストが 0 本のときは、タグ try の代わりに、タグ prep の準備の確かめを同じ出力先で流す
  const tag = names.length === 0 ? 'prep' : 'try';
  // 落ちた試しがあると e2e の終了コードは 0 でないので、終了コードでは止めず、結果のファイルの有無で見る
  const run = npm(['run', 'e2e', '--', 'run', '--tag', tag, '--output', 'work/results/try', 'lib/', `cases/${stage}/`], e2e);
  if (!fs.existsSync(path.join(e2e, 'work', 'results', 'try', 'report.json'))) stop(1, `試しのテストの結果 work/results/try/report.json がない(${lastLine(run)})`, 'e2e のコマンドを自分のターミナルで実行できるかを確かめてから、もう一度依頼する');
  const counts = path.join(e2e, 'work', 'logs', 'counts.json');
  if (!fs.existsSync(counts)) stop(1, `件数を数えるサービスが work/logs/counts.json を書いていない(${lastLine(run)})`, 'e2e のコマンドを自分のターミナルで実行できるかと、件数を数えるサービスが起動するかを確かめてから、もう一度依頼する');
  // 準備の検査の counts は、起動の時刻がこの実行の中かを見るので、中身を変えずにそのまま写す
  try { fs.mkdirSync(path.join(e2e, 'work', 'results', 'try'), { recursive: true }); fs.copyFileSync(counts, path.join(e2e, 'work', 'results', 'try', 'counts.json')); } catch (e) { stop(1, `work/results/try/counts.json を書けない(${e.message})`, `${e2e}/work/results/ に書けるかを確かめてから、もう一度依頼する`); }
}

// cases/<工程>/ から 1 段深い work/.e2e/try-files/ に移すので、引用符の直後の ../../lib/ を ../../../lib/ に直す
const moved = (s) => s.replace(/(['"])\.\.\/\.\.\/lib\//g, (m, q) => `${q}../../../lib/`);
const compared = [];
const bodies = new Map();
try {
  for (const f of names) {
    // try-files の名前は工程を持つ。ほかの工程の同じ ID のファイルを上書きしないため
    const rel = `work/.e2e/try-files/${f.replace(/^試し-/u, `試し-${stage}-`)}`;
    const body = moved(fs.readFileSync(path.join(casesDir, f), 'utf8'));
    const target = path.join(e2e, rel);
    const now = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
    compared.push({ パス: rel, 結果: now === null ? 'ない' : now === body ? '同じ' : '違う' });
    bodies.set(rel, body);
    // この工程の旧い名前のファイルは、新しい名前のファイルに置き換える。中身が違うときは、置き換えてよいかを先に聞く。
    const oldRel = `work/.e2e/try-files/${f}`;
    const oldFile = path.join(e2e, oldRel);
    const old = fs.existsSync(oldFile) ? fs.readFileSync(oldFile, 'utf8') : null;
    if (old !== null && tryFileOwner(f, old)?.stage === stage) compared.push({ パス: oldRel, 結果: old === body ? '同じ' : '違う', 旧い名前: true });
  }
} catch (e) { stop(1, `試しのテストのファイルを try-files の今の中身と比べられない(${e.message})`, `${casesDir}/ と work/.e2e/try-files/ を読めるかを確かめてから、もう一度依頼する`); }

// 工程が決まらない旧い名前のファイルは、書き換えも消しもせず、ここで知らせる
const tryDir = path.join(e2e, 'work', '.e2e', 'try-files');
const unknown = fs.readdirSync(tryDir, { withFileTypes: true })
  // try-files の中で、名前が試しのテストの形で、持ち主の工程が決まらないファイルを選ぶため
  .filter((d) => d.isFile() && /^試し-.+\.e2e\.[a-z]+$/u.test(d.name) && !tryFileOwner(d.name, fs.readFileSync(path.join(tryDir, d.name), 'utf8')))
  // 知らせるパスの順が実行のたびに変わらないように、名前の順に並べ替える
  .map((d) => `work/.e2e/try-files/${d.name}`).sort();
for (const p of unknown) console.error(`案内: ${p}: ${TRY_UNKNOWN}`);
const notice = unknown.length > 0 ? { 工程が決まらない試しのファイル: unknown } : {};

const overwrite = compared.filter((x) => x.結果 === '違う' && !written.includes(x.パス)).map((x) => x.パス);
if (!write && overwrite.length > 0) {
  console.log(JSON.stringify({ 上書きするファイル: overwrite, 比べた結果: compared, ...notice }, null, 2));
  process.exit(4);
}
const wrote = [];
try {
  for (const x of compared) {
    if (x.旧い名前 || x.結果 === '同じ') continue;
    fs.mkdirSync(path.join(e2e, 'work', '.e2e', 'try-files'), { recursive: true });
    fs.writeFileSync(path.join(e2e, x.パス), bodies.get(x.パス));
    wrote.push(x.パス);
  }
} catch (e) { stop(1, `試しのテストのファイルを work/.e2e/try-files/ に書けない(${e.message})`, `${e2e}/work/.e2e/ に書けるかを確かめてから、もう一度依頼する`); }
const removed = [];
try {
  for (const x of compared.filter((c) => c.旧い名前)) { fs.rmSync(path.join(e2e, x.パス)); removed.push(x.パス); }
  for (const f of names) { fs.rmSync(path.join(casesDir, f)); removed.push(`cases/${stage}/${f}`); }
} catch (e) { stop(1, `${casesDir}/ の試しのテストのファイルを消せない(${e.message})`, `${casesDir}/ の、名前が「試し-」で始まるファイルを消せるかを確かめてから、もう一度依頼する`); }
console.log(JSON.stringify({ 比べた結果: compared, 書いた: wrote, 消した: removed, ...notice }, null, 2));
