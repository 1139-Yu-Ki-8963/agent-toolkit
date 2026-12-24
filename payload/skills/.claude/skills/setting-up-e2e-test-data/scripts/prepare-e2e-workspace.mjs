#!/usr/bin/env node
// 目的: 作業のフォルダの用意の書く先(作業のフォルダ work/.e2e/、git の除外のファイル、前の突き合わせの写し、工程を渡したときだけ記録 cases/<工程>/記録.json)を集め、今の中身と比べる。--write のときは、比べた結果が「同じ」でない書く先だけを書く
// 引数: <--compare か --write> "<アプリのリポジトリのパス>" ["<工程>"]
// 読むもの: このスクリプトと同じフォルダの find-legacy-kit.mjs と prepare-e2e-folder.mjs と test-cases.mjs が読むもの、1 つ上の assets/記録の初め.json、<アプリのリポジトリのパス>/e2e/cases/<工程>/記録.json、git のコマンドの出力
// 書くもの: --compare のときはなし。--write のときは、prepare-e2e-folder.mjs --only が書く e2e/work/.e2e/、git の除外のファイルの追加する行、前の突き合わせの写しと、記録 cases/<工程>/記録.json(ないときだけ、欄「節」が空の雛形を書く。今の記録.json が記録の形に合うときは「同じ」として書かない)。どちらも、書く先の一覧と比べた結果の JSON を標準出力に出し、中止するときは「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を標準エラーに出す
// 終了コード: --compare は、0 は書く先がすべて「同じ」、5 は「違う」か「ない」の書く先がある。--write は、0 は書けた。1 は中止(見分けられない、比べられない、書けない)。2 は呼び出しの誤り
// 前の形の一式と古い名前のファイル(assets/e2e-layout.json の renamed の from)は、止めずに、find-legacy-kit.mjs が出す移す手順を、出力の JSON の欄「移す手順」に入れる。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateRecord } from './test-cases.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const [mode, ...rest] = process.argv.slice(2);
const usage = () => { console.error('理由: 呼び出しの誤り: 引数が足りないか違う。\nユーザーが次にすること: node prepare-e2e-workspace.mjs <--compare か --write> "<アプリのリポジトリのパス>" ["<工程>"] の形で実行し直す'); process.exit(2); };
if (!['--compare', '--write'].includes(mode) || ![1, 2].includes(rest.length) || rest.some((a) => !a)) usage();
const [appPath, stage] = rest;
const abort = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(1); };
const firstLine = (r) => `${r.stderr || ''}${r.stdout || ''}`.split('\n').find((l) => l.trim()) ?? '';
const node = (script, args) => spawnSync(process.execPath, [path.join(here, script), ...args], { encoding: 'utf8' });
const git = (args) => spawnSync('git', ['-C', appPath, ...args], { encoding: 'utf8' });
const e2e = path.join(appPath, 'e2e');
const stageArgs = stage === undefined ? [] : [stage];

// 前の形の一式と古い名前のファイルの移す手順と、置き場ごとの扱い(上書き、上書きしない、新しく作る)を得るため
const legacy = node('find-legacy-kit.mjs', [e2e, '--places', ...stageArgs]);
if (legacy.status !== 0) abort(`前の形の一式を見分けられない(${firstLine(legacy)})。`, 'スキルのフォルダに scripts/find-legacy-kit.mjs と assets/e2e-layout.json があるかを確かめてから、もう一度依頼する。');
const lout = legacy.stdout.split('\n');
const legacyKit = lout.includes('前の形の一式: ある') ? 'ある' : 'ない';
const renamed = lout.includes('古い名前のファイル: ある') ? 'ある' : 'ない';
const moves = lout.filter((l) => l.startsWith('移す手順: ')).map((l) => l.slice('移す手順: '.length));
// 「書く先: <扱い>: <パス>」の行から、扱いとパスを取り出すため
const places = lout.filter((l) => l.startsWith('書く先: ')).map((l) => { const [, how, p] = l.match(/^書く先: ([^:]+): (.*)$/); return { 扱い: how, パス: p }; });

const ex = git(['rev-parse', '--git-path', 'info/exclude']);
if (ex.status !== 0) abort(`git の除外のファイルのパスを決められない(${firstLine(ex)})。`, `${appPath} で git のコマンドが実行されるかを確かめてから、もう一度依頼する。`);
// 出力が相対のパスのときは、アプリのリポジトリのパスからのパスにするため
const excludePath = path.resolve(appPath, ex.stdout.trim());
const dirs = git(['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']);
if (dirs.status !== 0) abort(`git の除外のファイルが効く範囲を決められない(${firstLine(dirs)})。`, `${appPath} で git のコマンドが実行されるかを確かめてから、もう一度依頼する。`);
const [gitDir, commonDir] = dirs.stdout.trim().split('\n').map((s) => s.trim());
// 2 行が違うときは worktree で、除外のファイルは本体のリポジトリにあり、本体とすべての worktree に効くため
const scope = gitDir === commonDir ? 'このリポジトリだけ' : `本体のリポジトリ ${path.dirname(commonDir)} の作業のフォルダと、そのすべての worktree`;

const cmp = node('prepare-e2e-folder.mjs', ['--compare', appPath, ...stageArgs]);
if (cmp.status !== 0) abort(`作業のフォルダか git の除外のファイルを今の中身と比べられない(${firstLine(cmp)})。`, `${appPath} と git の除外のファイルを読めるかを確かめてから、もう一度依頼する。`);
const cout = cmp.stdout.split('\n');
const addLines = cout.filter((l) => l.startsWith('追加する行: ')).map((l) => l.slice('追加する行: '.length));
const names = ['work', 'exclude', 'prev'];
// 「同じ」「違う」「ない」で始まる行を選び、比べた結果とパスを取り出すため
const results = cout.filter((l) => /^(同じ|違う|ない): /.test(l)).map((l, i) => { const [, r, p] = l.match(/^(同じ|違う|ない): (.*)$/); return { 書く先の名前: names[i], 結果: r, パス: p }; });

// 記録の初めの中身は、このスキルの assets/記録の初め.json の山かっこを工程で埋めたもの。今の記録.json が記録の形に合い、欄「工程」が渡した工程と同じときは、前の節を残すので「同じ」とする。工程を渡さないときは、記録を持たない。
const recordPath = stage === undefined ? undefined : path.join(e2e, 'cases', stage, '記録.json');
let record;
if (recordPath !== undefined) {
  record = `${JSON.stringify(JSON.parse(fs.readFileSync(path.join(here, '..', 'assets', '記録の初め.json'), 'utf8').replace('<工程>', () => stage)), null, 2)}\n`;
  let state = 'ない';
  if (fs.existsSync(recordPath)) {
    let now;
    try { now = JSON.parse(fs.readFileSync(recordPath, 'utf8')); } catch { abort(`${recordPath} を JSON として読めない。`, `${recordPath} を直すか別の場所に写してから、もう一度依頼する。`); }
    const bad = validateRecord(now);
    if (bad.length > 0 || now.工程 !== stage) abort(`${recordPath} が記録の形に合わない(${bad.slice(0, 3).join('、') || `欄「工程」が ${stage} でない`})。`, `${recordPath} を直すか別の場所に写してから、もう一度依頼する。`);
    state = '同じ';
  }
  results.push({ 書く先の名前: 'record', 結果: state, パス: recordPath });
}
for (const r of results) r.前からあった = r.結果 !== 'ない';

const out = () => console.log(JSON.stringify({ 作業のフォルダのパス: e2e, 'git の除外のファイルのパス': excludePath, 'git の除外のファイルが効く範囲': scope, 書く先: places, 前の形の一式: legacyKit, 古い名前のファイル: renamed, 移す手順: moves, 追加する行: addLines, 書く先の比べた結果: results }, null, 2));
if (mode === '--compare') {
  out();
  process.exit(results.some((r) => r.結果 !== '同じ') ? 5 : 0);
}
for (const r of results) {
  if (r.結果 === '同じ') continue;
  if (r.書く先の名前 === 'record') {
    try { fs.mkdirSync(path.dirname(recordPath), { recursive: true }); fs.writeFileSync(recordPath, record); } catch { abort(`${recordPath} を書けない。`, `${e2e}/ に書けるかを確かめてから、もう一度依頼する。`); }
  } else {
    const w = node('prepare-e2e-folder.mjs', ['--only', r.書く先の名前, appPath, ...stageArgs]);
    if (w.status !== 0) abort(`作業のフォルダか git の除外のファイルか前の突き合わせの写しを書けない(${firstLine(w)})。`, `${appPath} と git の除外のファイルに書けるかを確かめてから、もう一度依頼する。`);
  }
  r.この実行で書いた = true;
}
out();
process.exit(0);
