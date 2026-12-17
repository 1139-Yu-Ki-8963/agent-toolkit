#!/usr/bin/env node
// 目的: step 2-1 で読み取った依頼の内容から、プロジェクトのフォルダ、結果の置き場、結果のフォルダ、書く先のフォルダ、DESIGN.md のパスと版、直さないと決めた箇所の一覧と、調べ直しのときの回と前の回の照合の入力を決め、確定した入力の JSON を標準出力に出す。依頼の文にない項目には、最初の照合では開始時の入力の表の既定の値(調べる範囲は「プロジェクト全体」、終わり方は「報告まで」、DESIGN.md のパスは <プロジェクトのフォルダ>/DESIGN.md)を入れ、調べ直しでは、DESIGN.md のパス、調べる範囲、画面の URL を、前の回の 調べ直し-<回>/調べ直しの結果.md(前の回が最初の照合のときは 指摘の一覧.md)の章「照合の入力」から読む。直したファイルが「なし」の調べ直しでも、依頼の文に調べる範囲がなければ、前の回の範囲を調べる範囲にする
// 引数: [--design "<DESIGN.md のパス>"] [--range "<調べる範囲>"] [--url "<画面の URL>"]... [--end 報告まで|修正まで] [--results "<結果のフォルダ>"] [--project "<プロジェクトのフォルダ>"] [--fixed "<直したファイル>"]... [--fixed-none] [--recheck] [--after-fix] [--entry](依頼の文にない項目は付けない。カレントのフォルダは、スキルを呼んだ作業のフォルダとする)
// 読むもの: git rev-parse --show-toplevel の出力、<DESIGN.md のパス>、<結果のフォルダ>/指摘の一覧.md と 調べ直し-<回>/調べ直しの結果.md(調べ直しのとき)、<プロジェクトのフォルダ>/ui-check-results/直さないと決めた箇所の一覧.json(あるときだけ。空のファイルは 0 件)
// 書くもの: なし(標準出力に確定した入力の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は確定した入力を出した。--after-fix を付けると、終わり方を「直した行の直しまで」にする(--fixed を付けたときだけ使え、--end と一緒には使えない)。1 は中止(DESIGN.md がない、結果のフォルダが既にあるか、前の回の指摘の一覧がない、ファイルを読めない)。2 は呼び出しの誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const slash = (p) => p.split(path.sep).join('/');
class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}

export function parseArgs(argv) {
  const a = { design: null, range: null, urls: [], end: null, results: null, project: null, fixed: [], fixedNone: false, recheck: false, afterFix: false, entry: false };
  const one = (i) => {
    if (argv[i + 1] === undefined) throw new Stop(2, `${argv[i]} のあとに値がない`, 'node "<SKILL.md があるフォルダ>/scripts/resolve-inputs.mjs" に、値を持つ引数を「--<名前> "<値>"」の形で渡して、もう一度実行する。');
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--design') a.design = one(i++);
    else if (k === '--range') a.range = one(i++);
    else if (k === '--url') a.urls.push(one(i++));
    else if (k === '--end') a.end = one(i++);
    else if (k === '--results') a.results = one(i++);
    else if (k === '--project') a.project = one(i++);
    else if (k === '--fixed') a.fixed.push(one(i++));
    else if (k === '--fixed-none') a.fixedNone = true;
    else if (k === '--recheck') a.recheck = true;
    else if (k === '--after-fix') a.afterFix = true;
    else if (k === '--entry') a.entry = true;
    else throw new Stop(2, `知らない引数 ${k} がある`, 'step 2-1 の「依頼の内容」の項目だけを、決まった引数の名前で渡して、もう一度実行する。');
  }
  if (a.end !== null && a.end !== '報告まで' && a.end !== '修正まで') throw new Stop(2, `--end の値 ${a.end} が「報告まで」か「修正まで」でない`, '--end に「報告まで」か「修正まで」を渡して、もう一度実行する。');
  if (a.afterFix && a.fixed.length === 0) throw new Stop(2, '--after-fix は、--fixed を付けたときだけ使える', '--fixed に直したファイルを付けるか、--after-fix を外して、もう一度実行する。');
  if (a.afterFix && a.end !== null) throw new Stop(2, '--after-fix は、--end と一緒には使えない', '--after-fix か --end のどちらかを外して、もう一度実行する。');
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
const read = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    throw new Stop(1, `${slash(file)} を読めない`, 'そのファイルの権限を確かめてから、もう一度依頼する。');
  }
};
// 指摘の一覧.md と調べ直しの結果.md の章「照合の入力」の「- <名前>: <値>」の行を読む。
export function readCheckInputs(text) {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => l.trim() === '## 照合の入力');
  const out = {};
  for (let i = at + 1; at >= 0 && i < lines.length && !lines[i].startsWith('## '); i++) {
    const m = lines[i].match(/^- ([^:]+): (.*)$/);
    if (m) out[m[1].trim()] = m[2].trim();
  }
  return out;
}
const list = (v) => (!v || v === 'なし' ? [] : v.split('、').map((x) => x.trim()).filter(Boolean));
// 直さないと決めた箇所の一覧.json(fixing-ui-against-design-md が書く配列。1 件は 指摘の番号、ファイル、行、引用、規則、理由)を読む。ファイルが空か空白だけのときは 0 件とする。
export function readNotFixEntries(text, file = '直さないと決めた箇所の一覧.json') {
  if (text.trim() === '') return [];
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Stop(1, `${file} が JSON の形でない`, 'fixing-ui-against-design-md が書いた直さないと決めた箇所の一覧.json か確かめ、壊れていれば消してから、もう一度依頼する。');
  }
  if (!Array.isArray(data)) throw new Stop(1, `${file} の最上位が配列でない`, 'fixing-ui-against-design-md が書いた直さないと決めた箇所の一覧.json か確かめ、壊れていれば消してから、もう一度依頼する。');
  return data;
}

export function resolve(a, cwd = process.cwd(), now = new Date()) {
  const started = startedAt(now);
  const recheck = a.recheck || a.fixed.length > 0 || a.fixedNone;
  let project;
  if (a.project) project = abs(cwd, a.project);
  else if (recheck && a.results && path.isAbsolute(home(a.results))) {
    const md = path.join(home(a.results), '指摘の一覧.md');
    project = fs.existsSync(md) ? readCheckInputs(read(md))['プロジェクトのフォルダ'] || null : null;
  }
  if (!project) project = gitTop(cwd) || cwd;
  project = path.resolve(project);
  const place = resultPlace(project);
  const out = {
    'DESIGN.md のパス': null, 調べる範囲: a.range, 入口のファイルか: a.entry ? '入口のファイル' : '入口のファイルでない',
    '画面の URL の一覧': a.urls, 終わり方: a.afterFix ? '直した行の直しまで' : a.end || '報告まで', プロジェクトのフォルダ: slash(project), 開始日時: started,
    結果の置き場: slash(place), 結果のフォルダ: null, 書く先のフォルダ: null, 直さないと決めた箇所の一覧: [],
    直した画面のファイルの一覧: a.fixed, 調べ直しか: recheck ? '調べ直し' : '最初の照合', 調べ直しの回: null,
    '前の回の一覧の json': null, '前の回の DESIGN.md の版': null, 前の回の照合した画面のファイルの一覧: [], 'DESIGN.md の版': null,
  };
  if (!recheck) {
    const results = a.results ? abs(project, a.results) : path.join(place, started);
    if (fs.existsSync(results)) throw new Stop(1, `結果のフォルダ ${slash(results)} が既にある`, '別の結果のフォルダを書くか、1 分おいてから、もう一度依頼する。');
    out.結果のフォルダ = slash(results);
    out.書く先のフォルダ = slash(results);
    if (out.調べる範囲 === null) out.調べる範囲 = 'プロジェクト全体';
  } else {
    let results = a.results ? abs(project, a.results) : null;
    if (!results && fs.existsSync(place)) {
      // 日時の名前のフォルダのうち、指摘の一覧.json を持ち、名前が最も新しいものを、前の回の結果のフォルダとする。
      const names = fs.readdirSync(place).filter((n) => fs.existsSync(path.join(place, n, '指摘の一覧.json'))).sort();
      if (names.length > 0) results = path.join(place, names.at(-1));
    }
    if (!results || !fs.existsSync(path.join(results, '指摘の一覧.json'))) throw new Stop(1, `前の回の指摘の一覧がない(${results ? slash(results) : slash(place)})`, '前の回の結果のフォルダを書いて、もう一度依頼する。');
    const rounds = fs.readdirSync(results).map((n) => n.match(/^調べ直し-(\d+)$/)).filter((m) => m && fs.existsSync(path.join(results, m[0], '調べ直しの結果.json'))).map((m) => Number(m[1]));
    const prev = rounds.length > 0 ? Math.max(...rounds) : null;
    const round = prev === null ? 2 : prev + 1;
    out.結果のフォルダ = slash(results);
    out.調べ直しの回 = round;
    out.書く先のフォルダ = slash(path.join(results, `調べ直し-${round}`));
    out['前の回の一覧の json'] = slash(prev === null ? path.join(results, '指摘の一覧.json') : path.join(results, `調べ直し-${prev}`, '調べ直しの結果.json'));
    const prevMd = prev !== null && fs.existsSync(path.join(results, `調べ直し-${prev}`, '調べ直しの結果.md')) ? path.join(results, `調べ直し-${prev}`, '調べ直しの結果.md') : path.join(results, '指摘の一覧.md');
    const inputs = readCheckInputs(read(prevMd));
    // 前の回の版の値は、括弧の中の、さらに前の回の版を除く。
    out['前の回の DESIGN.md の版'] = (inputs['DESIGN.md の版'] || '').replace(/[((].*$/, '').trim() || null;
    if (inputs['入口のファイルか'] && !a.entry) out.入口のファイルか = inputs['入口のファイルか'];
    out.前の回の照合した画面のファイルの一覧 = list(inputs['照合した画面のファイル']).map((p) => slash(abs(project, p)));
    if (a.design === null && inputs['DESIGN.md']) a = { ...a, design: inputs['DESIGN.md'] };
    if (out.調べる範囲 === null) out.調べる範囲 = inputs['範囲'] || 'プロジェクト全体';
    if (a.urls.length === 0) out['画面の URL の一覧'] = list(inputs['画面']);
  }
  const design = a.design ? abs(project, a.design) : path.join(project, 'DESIGN.md');
  if (!fs.existsSync(design)) throw new Stop(1, `DESIGN.md ${slash(design)} がない`, `generating-design-decision-record で、画面の見た目の現状調査結果とルールの文書から決定の記録を決め、そのあとに generating-design-md-and-system-html で ${slash(path.join(project, 'DESIGN.md'))} を作ってから、もう一度依頼する。`);
  out['DESIGN.md のパス'] = slash(design);
  out['DESIGN.md の版'] = crypto.createHash('sha256').update(fs.readFileSync(design)).digest('hex');
  const notFix = path.join(project, 'ui-check-results', '直さないと決めた箇所の一覧.json');
  if (fs.existsSync(notFix)) out.直さないと決めた箇所の一覧 = readNotFixEntries(read(notFix), slash(notFix));
  return out;
}

function main(argv) {
  try {
    const a = parseArgs(argv);
    process.stdout.write(JSON.stringify(resolve(a), null, 2) + '\n');
    return 0;
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    process.stderr.write(`理由: ${e.reason}。\nユーザーが次にすること: ${e.next}\n`);
    return e.code;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
