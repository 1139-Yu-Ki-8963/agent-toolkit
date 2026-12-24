#!/usr/bin/env node
// 目的: step 2-1 で依頼の文から読み取った項目と、step 2-3 が書いた依頼の文のファイルから、プロジェクトのフォルダ、結果の置き場、結果のフォルダ、書く先のフォルダ、DESIGN.md のパスと版、直さないと決めた箇所の一覧と、調べ直しのときの回と前の回の突き合わせの入力を決め、確定した入力の JSON を標準出力に出す。--request-file を付けたときは、依頼の文の語の有無で、終わり方、直した画面のファイル、調べ直しか、入口のファイルかを決める。終わり方は、語「報告まで」があれば「報告まで」、なくて語「修正まで」か「直すまで」があれば「修正まで」とする。直した画面のファイルは「直したファイル: 」のあとの、読点で区切ったパスとする。「直したファイル: 」か語「調べ直」があれば調べ直しとする。調べる範囲がファイルのパスで、語「入口」があるときだけ、入口のファイルとする。依頼の文にない項目には、最初の突き合わせでは開始時の入力の表の既定の値(調べる範囲は「プロジェクト全体」、終わり方は「報告まで」、DESIGN.md のパスは <プロジェクトのフォルダ>/DESIGN.md)を入れ、調べ直しでは、DESIGN.md のパス、調べる範囲、画面のパスを、前の回の 調べ直し-<回>/調べ直しの結果.json(前の回が最初の突き合わせのときは 指摘の一覧.json)の runs[0].properties から読む。直したファイルが「なし」の調べ直しでも、依頼の文に調べる範囲がなければ、前の回の範囲を調べる範囲にする。--temp を付けたときは、すべてを決めて形を確かめたあとに、一時フォルダの中身(依頼の文のファイルと、直したあとの調べ直しで使い回すときの前の回の中間のファイル)を空にしてから、確定した入力.json を書く
// 引数: [--request-file "<依頼の文のファイル>"] [--cwd "<スキルを呼んだ作業のフォルダ>"] [--design "<DESIGN.md のパス>"] [--range "<調べる範囲>"] [--screen "<画面のパス>"]... [--end 報告まで|修正まで] [--results "<結果のフォルダ>"] [--project "<プロジェクトのフォルダ>"] [--fixed "<直したファイル>"]... [--fixed-none] [--recheck] [--after-fix] [--entry] [--temp "<一時フォルダのパス>"](最初の実行でも、直したあとの調べ直しでも使える。名前が checking-ui-against-design-md- で始まる、あるフォルダ)(依頼の文にない項目は付けない。--request-file は、--end、--fixed、--fixed-none、--recheck、--entry、--after-fix と一緒に使えない。--cwd がないときは、カレントのフォルダを、スキルを呼んだ作業のフォルダとする)
// 読むもの: --request-file のファイル(一時フォルダを空にする前に読む)、git rev-parse --show-toplevel の出力、<DESIGN.md のパス>、<結果のフォルダ>/指摘の一覧.json と 調べ直し-<回>/調べ直しの結果.json(調べ直しのとき)、<プロジェクトのフォルダ>/ui-check-results/直さないと決めた箇所の一覧.json(あるときだけ。形は共通の確かめで確かめる。空のファイルは 0 件)、references/ の形のファイル(確定した入力.schema.json、直さないと決めた箇所の一覧.schema.json)
// 書くもの: --temp を付けたときだけ、<一時フォルダのパス>/確定した入力.json(ほかの中身は消す)。どちらのときも、標準出力に確定した入力の JSON(中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は確定した入力を出した。--after-fix を付けると、終わり方を「直した行の直しまで」にする(--fixed を付けたときだけ使え、--end と一緒には使えない)。1 は中止(--temp のフォルダは空にしない。DESIGN.md がない、結果のフォルダが既にあるか、前の回の指摘の一覧がない、ファイルを読めない、決めた入力が形に合わない)。2 は呼び出しの誤り(一緒に使えない引数、依頼の文のファイルを読めないか空、--cwd のフォルダがない、--temp のフォルダがないか、名前が違うときを含む)か、一時フォルダに書けない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { allRecords, readRecords } from './not-fix-records.mjs';
import { StopError, joinProblems, reportStop, shapeProblems, writeShaped } from './json-files.mjs';

// Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
const slash = (p) => p.split(path.sep).join('/');

export function parseArgs(argv) {
  const a = { design: null, range: null, urls: [], end: null, results: null, project: null, fixed: [], fixedNone: false, recheck: false, afterFix: false, entry: false, temp: null, requestFile: null, cwd: null };
  const one = (i) => {
    if (argv[i + 1] === undefined) throw new StopError(2, `${argv[i]} のあとに値がない`, 'node "<SKILL.md があるフォルダ>/scripts/resolve-inputs.mjs" に、値を持つ引数を「--<名前> "<値>"」の形で渡して、もう一度実行する。');
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--design') a.design = one(i++);
    else if (k === '--range') a.range = one(i++);
    else if (k === '--screen') a.urls.push(one(i++));
    else if (k === '--end') a.end = one(i++);
    else if (k === '--results') a.results = one(i++);
    else if (k === '--project') a.project = one(i++);
    else if (k === '--fixed') a.fixed.push(one(i++));
    else if (k === '--temp') a.temp = one(i++);
    else if (k === '--request-file') a.requestFile = one(i++);
    else if (k === '--cwd') a.cwd = one(i++);
    else if (k === '--fixed-none') a.fixedNone = true;
    else if (k === '--recheck') a.recheck = true;
    else if (k === '--after-fix') a.afterFix = true;
    else if (k === '--entry') a.entry = true;
    else throw new StopError(2, `知らない引数 ${k} がある`, 'step 2-1 で読み取った項目だけを、決まった引数の名前で渡して、もう一度実行する。');
  }
  if (a.requestFile !== null) {
    // 依頼の文から決める値を、引数でも受けると、どちらに従うかが決まらないので、一緒に使わせない
    const both = Object.entries({ '--end': a.end !== null, '--fixed': a.fixed.length > 0, '--fixed-none': a.fixedNone, '--recheck': a.recheck, '--entry': a.entry, '--after-fix': a.afterFix }).filter(([, used]) => used).map(([k]) => k);
    if (both.length > 0) throw new StopError(2, `--request-file は、${both.join('、')} と一緒には使えない`, `${both.join('、')} を外すか、--request-file を外して、もう一度実行する。`);
  }
  if (a.end !== null && a.end !== '報告まで' && a.end !== '修正まで') throw new StopError(2, `--end の値 ${a.end} が「報告まで」か「修正まで」でない`, '--end に「報告まで」か「修正まで」を渡して、もう一度実行する。');
  if (a.afterFix && a.fixed.length === 0) throw new StopError(2, '--after-fix は、--fixed を付けたときだけ使える', '--fixed に直したファイルを付けるか、--after-fix を外して、もう一度実行する。');
  if (a.afterFix && a.end !== null) throw new StopError(2, '--after-fix は、--end と一緒には使えない', '--after-fix か --end のどちらかを外して、もう一度実行する。');
  return a;
}

// 依頼の文のパスの「~」は、ホームのフォルダに置き換える。
const TILDE = '~';
const home = (p) => (p === TILDE ? os.homedir() : p.startsWith(TILDE + path.posix.sep) ? path.join(os.homedir(), p.slice(2)) : p);
const abs = (base, p) => path.resolve(base, home(p));
const gitTop = (dir) => {
  try {
    return execFileSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
};
// 開始日時は、結果のフォルダの名前に使う、ローカルの時刻の YYYY-MM-DD-HHMM とする。
export const startedAt = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};
// 結果の置き場は、git の作業ツリーの外の `<git の最上位のフォルダの親>/ui-check-results/<最上位の名前>/<最上位からプロジェクトのフォルダへの相対パス>/` とする。
export const resultPlace = (project, top = gitTop(project)) => {
  const t = top ? path.resolve(top) : project;
  return path.join(path.dirname(t), 'ui-check-results', path.basename(t), path.relative(t, project));
};
// 依頼の文の語の有無だけで決まる値を決める。入口は、語「入口」の有無だけを返し、調べる範囲がファイルのパスかは resolve が見る
export function readRequest(text) {
  // 「直したファイル: 」のあとから行の終わりまでを取り出すため。1 行で書いた依頼の文も読めるように、行の途中からも探す
  const lists = [...text.matchAll(/直したファイル:([^\r\n]*)/g)].map((m) => m[1].trim().replace(/。$/, '')); // 文の終わりの句点を、パスに入れないため
  const names = lists.flatMap((l) => l.split('、')).map((p) => p.trim()).filter((p) => p !== '');
  const fixed = [...new Set(names.filter((p) => p !== 'なし'))];
  return {
    // 「報告まで」を先に見るのは、両方の語があるときに、画面のファイルを書き換えない側に倒すため
    end: text.includes('報告まで') ? '報告まで' : text.includes('修正まで') || text.includes('直すまで') ? '修正まで' : null,
    fixed,
    fixedNone: fixed.length === 0 && names.includes('なし'),
    recheck: lists.length > 0 || text.includes('調べ直'),
    entryWord: text.includes('入口'),
  };
}
// 依頼の文のファイル(step 2-3 が書く)を読む
function requestText(file) {
  const p = path.resolve(home(file));
  const next = 'step 2-3 で依頼の文を 1 字も変えずに書いたファイルのパスを --request-file に渡して、もう一度実行する。';
  let text;
  try { text = fs.readFileSync(p, 'utf8'); } catch (e) { throw new StopError(2, `依頼の文のファイル ${slash(p)} を読めない(${e.code ?? e.message})`, next); }
  if (text.trim() === '') throw new StopError(2, `依頼の文のファイル ${slash(p)} が空`, next);
  return text;
}
// --cwd のフォルダを、絶対パスで返す
function workFolder(cwd) {
  const dir = path.resolve(home(cwd));
  if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new StopError(2, `--cwd のフォルダ ${slash(dir)} がない`, 'スキルを呼んだ作業のフォルダのパスを --cwd に渡して、もう一度実行する。');
  return dir;
}
const read = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    throw new StopError(1, `${slash(file)} を読めない`, 'そのファイルの権限を確かめてから、もう一度依頼する。');
  }
};
// 指摘の一覧.json と調べ直しの結果.json の runs[0].properties(突き合わせの入力)を読む。
export function readCheckInputs(text) {
  let p;
  try { p = JSON.parse(text).runs[0].properties; } catch { p = null; }
  if (!p || typeof p !== 'object') throw new StopError(1, '前の回の一覧の JSON が SARIF の形(runs[0].properties)でない', 'step 8-1 で書いた指摘の一覧.json か 調べ直しの結果.json かを確かめてから、もう一度依頼する。');
  return {
    プロジェクトのフォルダ: p.プロジェクトのフォルダ,
    'DESIGN.md': p['DESIGN.md のパス'],
    'DESIGN.md の版': p['DESIGN.md の版'],
    範囲: p.範囲,
    入口のファイルか: p.入口のファイルか === true ? '入口のファイル' : '入口のファイルでない',
    画面: Array.isArray(p.画面) ? p.画面 : [],
    照合した画面のファイル: Array.isArray(p.照合した画面のファイル) ? p.照合した画面のファイル : [],
  };
}
// 直さないと決めた箇所の一覧.json(fixing-ui-against-design-md が書く。記録と場所の決まらない記録を持つ)を、共通の確かめ(check-shape.mjs)で確かめて読み、2 種類の記録を並べた配列にする。ファイルがないときと空のときは 0 件とする
export function readNotFixEntries(file) {
  try {
    return allRecords(readRecords(file));
  } catch (e) {
    throw new StopError(1, `${e.message}`, 'fixing-ui-against-design-md が書いた直さないと決めた箇所の一覧.json か確かめ、前の版の形(配列)や壊れた中身なら、消してから、もう一度依頼する。');
  }
}

export function resolve(a, cwd = process.cwd(), now = new Date()) {
  const started = startedAt(now);
  const recheck = a.recheck || a.fixed.length > 0 || a.fixedNone;
  let project;
  if (a.project) project = abs(cwd, a.project);
  else if (recheck && a.results && path.isAbsolute(home(a.results))) {
    const first = path.join(home(a.results), '指摘の一覧.json');
    project = fs.existsSync(first) ? readCheckInputs(read(first)).プロジェクトのフォルダ || null : null;
  }
  if (!project) project = gitTop(cwd) || cwd;
  project = path.resolve(project);
  const place = resultPlace(project);
  // 依頼の文から決めるときは、調べる範囲がファイルのパスのときだけ、語「入口」を使う
  const entry = a.entry || (a.entryWord === true && a.range !== null && fs.statSync(path.resolve(project, a.range), { throwIfNoEntry: false })?.isFile() === true);
  // 依頼の文に調べる範囲があるときは、入口のファイルかも依頼の文で決まるので、前の回の値を使わない
  const entryDecided = entry || (a.entryWord !== undefined && a.range !== null);
  const out = {
    'DESIGN.md のパス': null, 調べる範囲: a.range, 入口のファイルか: entry ? '入口のファイル' : '入口のファイルでない',
    '画面のパスの一覧': a.urls, 終わり方: a.afterFix ? '直した行の直しまで' : a.end || '報告まで', プロジェクトのフォルダ: slash(project), 開始日時: started,
    結果の置き場: slash(place), 結果のフォルダ: null, 書く先のフォルダ: null, 直さないと決めた箇所の一覧: [],
    直した画面のファイルの一覧: a.fixed, 調べ直しか: recheck ? '調べ直し' : '最初の照合', 調べ直しの回: null,
    '前の回の一覧の json': null, '前の回の DESIGN.md の版': null, 前の回の照合した画面のファイルの一覧: [], 'DESIGN.md の版': null,
  };
  if (!recheck) {
    const results = a.results ? abs(project, a.results) : path.join(place, started);
    if (fs.existsSync(results)) throw new StopError(1, `結果のフォルダ ${slash(results)} が既にある`, '別の結果のフォルダを書くか、1 分おいてから、もう一度依頼する。');
    out.結果のフォルダ = slash(results);
    out.書く先のフォルダ = slash(results);
    if (out.調べる範囲 === null) out.調べる範囲 = 'プロジェクト全体';
  } else {
    let results = a.results ? abs(project, a.results) : null;
    if (!results && fs.existsSync(place)) {
      // 途中で止まった回のフォルダを前の回と取り違えないように、指摘の一覧.json を持つフォルダだけを見る。名前は日時の形なので、文字の順が新しさの順になる
      const names = fs.readdirSync(place).filter((n) => fs.existsSync(path.join(place, n, '指摘の一覧.json'))).sort();
      if (names.length > 0) results = path.join(place, names.at(-1));
    }
    if (!results || !fs.existsSync(path.join(results, '指摘の一覧.json'))) throw new StopError(1, `前の回の指摘の一覧がない(${results ? slash(results) : slash(place)})`, '前の回の結果のフォルダを書いて、もう一度依頼する。');
    // 回の数の最大値を決めるため、「調べ直し-<回>」の名前のフォルダだけを読む。
    const rounds = fs.readdirSync(results).map((n) => n.match(/^調べ直し-(\d+)$/)).filter((m) => m && fs.existsSync(path.join(results, m[0], '調べ直しの結果.json'))).map((m) => Number(m[1]));
    const prev = rounds.length > 0 ? Math.max(...rounds) : null;
    const round = prev === null ? 2 : prev + 1;
    out.結果のフォルダ = slash(results);
    out.調べ直しの回 = round;
    out.書く先のフォルダ = slash(path.join(results, `調べ直し-${round}`));
    out['前の回の一覧の json'] = slash(prev === null ? path.join(results, '指摘の一覧.json') : path.join(results, `調べ直し-${prev}`, '調べ直しの結果.json'));
    const inputs = readCheckInputs(read(out['前の回の一覧の json']));
    out['前の回の DESIGN.md の版'] = inputs['DESIGN.md の版'] || null;
    if (inputs['入口のファイルか'] && !entryDecided) out.入口のファイルか = inputs['入口のファイルか'];
    out.前の回の照合した画面のファイルの一覧 = inputs['照合した画面のファイル'].map((p) => slash(abs(project, p)));
    if (a.design === null && inputs['DESIGN.md']) a = { ...a, design: inputs['DESIGN.md'] };
    if (out.調べる範囲 === null) out.調べる範囲 = inputs['範囲'] || 'プロジェクト全体';
    if (a.urls.length === 0) out['画面のパスの一覧'] = inputs['画面'];
  }
  const design = a.design ? abs(project, a.design) : path.join(project, 'DESIGN.md');
  if (!fs.existsSync(design)) throw new StopError(1, `DESIGN.md ${slash(design)} がない`, `generating-design-decision-record で、画面の見た目の現状調査結果とルールの文書から決定の記録を決め、そのあとに generating-design-md-and-system-html で ${slash(path.join(project, 'DESIGN.md'))} を作ってから、もう一度依頼する。`);
  out['DESIGN.md のパス'] = slash(design);
  out['DESIGN.md の版'] = crypto.createHash('sha256').update(fs.readFileSync(design)).digest('hex');
  const notFix = path.join(project, 'ui-check-results', '直さないと決めた箇所の一覧.json');
  if (fs.existsSync(notFix)) out.直さないと決めた箇所の一覧 = readNotFixEntries(notFix);
  return out;
}

// step 2-2 が mktemp で作る一時フォルダの名前の頭。ほかのフォルダを空にしないために、名前で見分ける
export const TEMP_PREFIX = 'checking-ui-against-design-md-';

// --temp のフォルダが、空にしてよい一時フォルダかを確かめ、絶対パスを返す。keep は、消してはいけないフォルダとファイル
export function checkTemp(temp, keep = []) {
  const dir = path.resolve(temp);
  const next = 'step 2-2 で作った一時フォルダのパスを --temp に渡して、もう一度実行する。';
  if (!path.basename(dir).startsWith(TEMP_PREFIX)) throw new StopError(2, `--temp のフォルダ ${slash(dir)} の名前が ${TEMP_PREFIX} で始まらない`, next);
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
  // リンクは、名前が合っていても、指す先が一時フォルダと限らないので、受けない
  if (!stat || !stat.isDirectory()) throw new StopError(2, `--temp のフォルダ ${slash(dir)} がない`, next);
  const inside = keep.find((p) => p && !path.relative(dir, path.resolve(p)).startsWith('..') && !path.isAbsolute(path.relative(dir, path.resolve(p))));
  if (inside) throw new StopError(2, `--temp のフォルダ ${slash(dir)} の中に、突き合わせに使う ${slash(inside)} がある`, next);
  return dir;
}

function emptyFolder(dir) {
  try {
    for (const n of fs.readdirSync(dir)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
  } catch (e) {
    throw new StopError(2, `一時フォルダ ${slash(dir)} を空にできない(${e.code ?? e.message})`, 'フォルダの権限を確かめてから、もう一度実行する。');
  }
}

function main(argv) {
  try {
    const args = parseArgs(argv);
    const a = args.requestFile === null ? args : { ...args, ...readRequest(requestText(args.requestFile)) };
    const out = resolve(a, a.cwd === null ? process.cwd() : workFolder(a.cwd));
    const bad = shapeProblems('確定した入力', out);
    if (bad.length > 0) throw new StopError(1, `確定した入力が、形のファイル 確定した入力.schema.json に合わない(${joinProblems(bad)})`, '依頼の文の空の値と、前の回の一覧の JSON の中身を確かめてから、もう一度依頼する。');
    // 引数がおかしいときと、止まるときに、依頼の文のファイルと前の回の中間のファイルを残すため、すべての確かめに合格してから空にする
    if (a.temp !== null) {
      const dir = checkTemp(a.temp, [out.プロジェクトのフォルダ, out.結果のフォルダ, out['DESIGN.md のパス']]);
      emptyFolder(dir);
      writeShaped(path.join(dir, '確定した入力.json'), '確定した入力', out, 'resolve-inputs.mjs');
    }
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    return 0;
  } catch (e) {
    return reportStop(e, 'resolve-inputs.mjs');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
