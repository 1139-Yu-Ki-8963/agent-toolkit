#!/usr/bin/env node
// 目的: 検証計画書を読む部品と、ほかのスクリプトが共通で使う部品(パスの確かめ、控えとの比べ、コマンドの実行、状態のファイル、段階の合否)を持つ
// 引数: なし
// 読むもの: 呼んだスクリプトが渡すパスのファイルとフォルダ、回のフォルダの 採点.json と 出力の一覧.json、流す担当の会話の記録があるかを見るフォルダ(環境変数 CLAUDE_CONFIG_DIR のフォルダか、ないときはホームの .claude の、projects の下の、環境変数 CLAUDE_CODE_SESSION_ID のセッションの subagents)
// 書くもの: 呼んだスクリプトが渡すパスのファイルとフォルダ、前の版の状態を移すときの 採点.json と 出力の一覧.json。中止のときは、検証用のフォルダに書いたファイルのパスを標準出力に出す
// 終了コード: 直接は実行しない。呼んだスクリプトを、中止のときは 1(呼んだスクリプトが別の番号を決めたときはその番号)、結果を直すときは 1、引数の誤りのときは 2 で終える
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { identity, linkProblems, readJson, shapeProblems, writeJson, writeJsonIfChanged } from './data.mjs';

export { linkProblems, readJson, shapeProblems, writeJson, writeJsonIfChanged } from './data.mjs';

export const CHAPTERS = ['目的', 'この計画書を読む AI の役割', '進め方', '守ること', '対象', '前提条件と責務', '確かめる順', '段階', '期待値と合否の条件', '流す回数の上限と止める条件', '依頼の文と回答の文', '計画の直しの記録'];
export const NONE = 'なし';
export const QUESTION_HEADING = '質問されたら、次のとおり答える。';

export class PlanError extends Error {}

// 検証用のフォルダのファイルごとの、書いたか、中身が同じで 1 回も書かなかったかの記録。中止で終わるときも、書いたファイルのパスを標準出力に出す
const saved = new Map();
export const note = (file, wrote) => {
  saved.set(file, wrote || saved.get(file) === true);
};
export const renamed = (from, to) => {
  saved.delete(from);
  saved.set(to, true);
};
const label = (wrote) => (wrote ? '書いたファイル' : '変更なし');
export const savedLines = (head = '') => [...saved].map(([file, wrote]) => `${head}${label(wrote)}: ${file}\n`).join('');
const savedFiles = () => Object.fromEntries([true, false].map((wrote) => [label(wrote), [...saved].filter(([, w]) => w === wrote).map(([file]) => file).join('、')]).filter(([, files]) => files !== ''));
// 中止の終了コード。終了コード 1 を「結果を直す」に使うスクリプトは、読み込んだあとに 5 にする
export const stopCode = { 値: 1 };
export const stop = (reason, todo) => {
  process.stdout.write(savedLines());
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${todo}\n`);
  process.exit(stopCode.値);
};
// AI が決めた結果の外れを、直す所が分かる形で標準エラーに出し、結果を直す終了コード 1 で終わる
export const redo = (problems) => {
  process.stdout.write(savedLines());
  process.stderr.write(`直す箇所:\n${problems.map((t) => `- ${t}`).join('\n')}\n`);
  process.exit(1);
};
// 結果を直すのは 2 回までとし、3 回目の外れで止める
export const REDO_LIMIT = 2;
export const askPlan = (what) => `${what}ように、検証計画書を書いた AI に頼んでから、もう一度依頼する。`;
export const usage = (message) => {
  process.stderr.write(`理由: 呼び出しの誤り。${message}\nユーザーが次にすること: 引数を SKILL.md の step のコマンドの形にして、もう一度実行する。\n`);
  process.exit(2);
};
// 想定していない例外も、中止の 2 行の形で出す
process.on('uncaughtException', (e) => stop(e.message, '標準エラーの理由が指すファイルとフォルダを直してから、もう一度実行する。'));

// JSON を標準出力に出す。検証用のフォルダのファイルを保存したスクリプトでは、欄「書いたファイル」か「変更なし」を加える
export const print = (value) => process.stdout.write(`${JSON.stringify({ ...value, ...savedFiles() }, null, 2)}\n`);
export const writeText = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

// 先頭の記号「~」は、ホームのフォルダに読み替える
export const expandHome = (p) => (p === '~' || p.startsWith(`~${path.posix.sep}`) ? path.join(os.homedir(), p.slice(1)) : p);

export const isInside = (base, target) => {
  const rel = path.relative(base, target);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
};

// base の下の target が、途中にも末尾にもシンボリックリンクを持たず、base の外を指さないことを確かめる
export function assertPlain(base, target) {
  const full = path.resolve(base, target);
  if (!isInside(path.resolve(base), full)) throw new PlanError(`${full} が ${base} の外を指す。`);
  let current = path.resolve(base);
  for (const part of path.relative(current, full).split(path.sep)) {
    current = path.join(current, part);
    let info;
    try {
      info = fs.lstatSync(current);
    } catch {
      return full;
    }
    if (info.isSymbolicLink()) throw new PlanError(`${current} がシンボリックリンクである。`);
  }
  return full;
}

export const hashFile = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// 題材のファイルのパスとハッシュの対応。.git/ とコピーしたskillの置き場は対象の外とし、シンボリックリンクは辿らない
export function snapshot(dir) {
  const result = {};
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name !== '.git' && child !== '.claude/skills') walk(child);
      } else if (entry.isFile()) result[child] = hashFile(path.join(dir, child));
    }
  };
  walk('');
  return result;
}

export function compareBaseline(plan) {
  const want = {};
  // 改行の形が違っても、1 行に 1 ファイルとして読む
  for (const line of fs.readFileSync(plan.控えの一覧のパス, 'utf8').split(/\r?\n/)) {
    if (line.trim() === '') continue;
    // 1 行が、64 桁のハッシュ、空白 2 つ、パスの形かを分けて読む
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (!m) throw new PlanError(`控えの一覧の行が「<sha256>、空白 2 つ、相対パス」の形でない(${line.slice(0, 80)})。`);
    // 先頭の「./」の有無で、同じファイルが違う名前にならないようにする
    want[m[2].replace(/^\.\//, '')] = m[1];
  }
  const have = snapshot(plan.題材);
  return [
    ...Object.keys(want).filter((k) => !(k in have)).map((k) => `${k} がない`),
    ...Object.keys(have).filter((k) => !(k in want)).map((k) => `${k} が控えにない`),
    ...Object.keys(have).filter((k) => k in want && want[k] !== have[k]).map((k) => `${k} の中身が違う`),
  ];
}

// コマンドの引数に使える 4 つの名前だけを値に置き換え、ほかの山かっこは、コマンドの中の文字のことがあるので残す
export const fillArgs = (argv, values) => argv.map((a) => expandHome(a.replace(/<(題材|検証用のフォルダ|回のフォルダ|会話の記録)>/g, (m, name) => values[name] ?? m)));

// コマンドは、シェルを通さずに、名前と引数の配列で実行する
export function runCommand(argv, cwd) {
  const [name, ...args] = argv;
  const r = spawnSync(name === 'node' ? process.execPath : name, args, { cwd, encoding: 'utf8', timeout: 10 * 60 * 1000, maxBuffer: 10 * 1024 * 1024 });
  return { status: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.error ? String(r.error.message) : (r.stderr ?? '') };
}

export function copyTree(from, to, skip = () => false, rel = '') {
  for (const entry of fs.readdirSync(path.join(from, rel), { withFileTypes: true })) {
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    if (skip(child)) continue;
    if (entry.isDirectory()) copyTree(from, to, skip, child);
    else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(path.join(to, child)), { recursive: true });
      fs.copyFileSync(path.join(from, child), path.join(to, child));
    }
  }
}

export function listFiles(dir, skip = () => false, rel = '') {
  if (!fs.existsSync(path.join(dir, rel))) return [];
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((entry) => {
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    if (skip(child)) return [];
    if (entry.isDirectory()) return listFiles(dir, skip, child);
    return entry.isFile() ? [child] : [];
  // ファイルの並びを、実行する環境によらず同じにする
  }).sort();
}

// 今の中身と違うときだけ書き、書いたかを記録する
export function writeIfChanged(file, text) {
  const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text;
  if (!same) writeText(file, text);
  note(file, !same);
}

export const copiedDir = (plan, skill) => path.join(plan.題材, '.claude', 'skills', skill);

// ---- 検証計画書の読み取り ----

// 表のセルの中の縦線は「\|」と書くので、前に逆斜線のない縦線だけで列に区切り、打ち消した縦線は文字に戻す
export const splitRow = (line) => line.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, '|'));
// 値をバッククォートで囲んで書いた行も、同じ値として読む
const unwrap = (text) => text.trim().replace(/^`(.*)`$/, '$1').trim();

export function chapterRanges(lines) {
  // 「## 番号. 名前」の形の見出しを、章の区切りにする
  const heads = lines.map((l, i) => ({ i, m: /^## (\d+)\. (.+?)\s*$/.exec(l) })).filter((h) => h.m);
  const found = heads.map((h) => `${h.m[1]}. ${h.m[2]}`);
  const want = CHAPTERS.map((title, i) => `${i + 1}. ${title}`);
  const lost = want.filter((w) => !found.includes(w));
  if (lost.length > 0) throw new PlanError(`検証計画の雛形の章がない(${lost.join('、')})。`);
  if (found.join('\n') !== want.join('\n')) throw new PlanError(`章の見出しの順か数が、検証計画の雛形の 12 の章と違う(${found.join('、')})。`);
  return heads.map((h, n) => [h.i + 1, n + 1 < heads.length ? heads[n + 1].i : lines.length]);
}

// 雛形が決める欄。章 5 と章 10 の行の名前と、章ごとの表の列の名前。「/」で区切った名前は、どちらか 1 つがあればよい
const TARGET_FIELDS = ['元のskill', 'コピーしたskill', '検証用のフォルダ', '題材', '初めの状態', '初めの状態の控え', '戻し方', '段階ごとの絞り方', '戻すコマンド', '控えの一覧のパス', '外の状態を調べるコマンド', '写さないパス', '流す役のモデル/流す担当のモデル'];
const LIMIT_FIELDS = ['段階ごとの流す回数の上限', '直して流し直す回数の上限', '止める条件'];
const COLUMNS = {
  6: ['skill', '前提条件', '責務'],
  7: ['順', 'skill', '入力', '用意した入力のファイルの置き場'],
  8: ['段階', 'skill', '題材の範囲', '流す前に置くコマンド'],
  9: ['番号', 'skill', '段階', '期待値', '合否の条件', '決まり方', '確かめるコマンド', '流す回数', '合格に要る「はい」の回数'],
  12: ['日時', '直した欄', '前の値', '後の値', '理由'],
};
// 「- 名前: 値」の行の値を、全角と半角のコロンのどちらでも読む
const lineValues = (lines, name) => lines.map((l) => new RegExp(`^- ${name}\\s*[::]\\s*(.+)$`).exec(l)?.[1].trim()).filter(Boolean);

// 雛形の欄のうち、検証計画書にないものの名前を、全件集める
function missingFields(chapter) {
  const lines = (n, names) => names.filter((name) => !name.split('/').some((one) => lineValues(chapter(n), one).length > 0)).map((name) => `章 ${n} の「- ${name.split('/')[0]}: 」`);
  const columns = Object.entries(COLUMNS).flatMap(([n, names]) => {
    const head = chapter(Number(n)).find((l) => l.trim().startsWith('|'));
    const have = head ? splitRow(head) : [];
    return names.filter((name) => !have.includes(name)).map((name) => `章 ${n} の表の列「${name}」`);
  });
  return [...lines(5, TARGET_FIELDS), ...lines(10, LIMIT_FIELDS), ...columns];
}

// 表を 1 つ読む。見出しの列の名前が一致しないときと、値のない欄があるときは、形の違いとする
function table(lines, columns, where) {
  const rows = lines.filter((l) => l.trim().startsWith('|'));
  if (rows.length < 2 || splitRow(rows[0]).join('|') !== columns.join('|')) throw new PlanError(`${where}の表の列が「${columns.join('、')}」でない。`);
  return rows.slice(2).map((row) => {
    const cells = splitRow(row);
    if (cells.length !== columns.length) throw new PlanError(`${where}の表の行の列の数が違う(${row.slice(0, 80)})。`);
    const blank = columns.filter((c, i) => cells[i] === '');
    if (blank.length > 0) throw new PlanError(`${where}の表の行の「${blank.join('、')}」に値がない(${row.slice(0, 80)})。`);
    return Object.fromEntries(columns.map((c, i) => [c, cells[i]]));
  });
}

function command(text, where, required = false) {
  const value = unwrap(text);
  if (value === NONE) {
    if (required) throw new PlanError(`${where}にコマンドがない。`);
    return null;
  }
  let argv;
  try {
    argv = JSON.parse(value);
  } catch {
    argv = null;
  }
  if (!Array.isArray(argv) || argv.length === 0 || argv.some((a) => typeof a !== 'string') || argv[0] === '') throw new PlanError(`${where}のコマンドが、引数の JSON の配列でも「なし」でもない(${value.slice(0, 80)})。`);
  return argv;
}

const number = (text, where) => {
  // 符号や小数を持たない数字だけを、回数として受け付ける
  if (!/^\d+$/.test(text.trim()) || Number(text) < 1) throw new PlanError(`${where}が 1 以上の整数でない(${text})。`);
  return Number(text);
};

// skill の欄は、読点かコンマで区切って 2 つ以上を書ける
export const skillList = (text) => text.split(/[、,]/).map((s) => s.trim()).filter(Boolean);
// skill を書く順が違っても、同じ段階になるように並べる
export const stageKey = (stage, skills) => `${stage}:${[...skills].sort().join(',')}`;

// 見込む質問の表の「なし」の行は、質問がないことを表す
export function parsePlan(text) {
  // 改行の形が違っても、章の行を同じに読む
  const lines = text.split(/\r?\n/);
  const ranges = chapterRanges(lines);
  const chapter = (n) => lines.slice(...ranges[n - 1]);
  const lost = missingFields(chapter);
  if (lost.length > 0) throw new PlanError(`検証計画の雛形の欄がない(${lost.join('、')})。`);
  const values = (name) => lineValues(chapter(5), name);
  const value = (name) => {
    const found = values(name);
    if (found.length !== 1) throw new PlanError(`章 5 に「- ${name}: 」の行が 1 つでない。`);
    return unwrap(found[0]);
  };
  const toPath = (text2, where) => {
    // 括弧の中は説明なので、括弧の前だけをパスにする
    const p = expandHome(unwrap(text2.split(/[(（]/)[0]));
    if (!path.isAbsolute(p)) throw new PlanError(`${where}が、絶対パスでもホームのフォルダからのパスでもない(${p})。`);
    return path.resolve(p);
  };
  const skills = values('元のskill').map((v) => {
    // 名前に使える文字を限り、置き場の外を指す名前を受け付けない
    const m = /^([a-z0-9][a-z0-9-]*)\s*[(（]置き場\s*[::]\s*(.+?)[)）]\s*$/.exec(v);
    if (!m) throw new PlanError(`章 5 の「- 元のskill: 」の行が「<名前>(置き場: <パス>)」の形でない(${v.slice(0, 80)})。`);
    return { 名前: m[1], 元の置き場: toPath(m[2], '元のスキルの置き場') };
  });
  if (skills.length === 0) throw new PlanError('章 5 に「- 元のskill: 」の行がない。');
  const uncopied = value('写さないパス');
  let skip = [];
  if (uncopied !== NONE) {
    // 先頭の「./」と末尾の「/」を除き、相対パスの比べ方をそろえる
    skip = command(uncopied, '写さないパス').map((p) => p.replace(/^\.\//, '').replace(/\/+$/, ''));
  }
  const plan = {
    skills,
    コピーの置き場: values('コピーしたskill').map((v) => toPath(v, 'コピーしたskillの置き場')),
    検証用のフォルダ: toPath(value('検証用のフォルダ'), '検証用のフォルダ'),
    題材: toPath(value('題材'), '題材'),
    戻すコマンド: command(value('戻すコマンド'), '章 5 の戻すコマンド', true),
    控えの一覧のパス: toPath(value('控えの一覧のパス'), '控えの一覧のパス'),
    外の状態を調べるコマンド: command(value('外の状態を調べるコマンド'), '章 5 の外の状態を調べるコマンド'),
    写さないパス: skip,
    // 雛形の名前は「流す役のモデル」。「流す担当のモデル」と書いた計画書も読む
    流す担当のモデル: value(values('流す役のモデル').length > 0 ? '流す役のモデル' : '流す担当のモデル'),
  };
  const names = skills.map((s) => s.名前);
  const known = (list, where) => {
    if (list.length === 0 || list.some((n) => !names.includes(n))) throw new PlanError(`${where}の skill が章 5 の元のスキルにない(${list.join('、')})。`);
    return list;
  };

  plan.段階 = table(chapter(8), COLUMNS[8], '章 8 ').map((r) => {
    const list = known(skillList(r.skill), '章 8 ');
    return { キー: stageKey(r.段階, list), 段階: r.段階, skill: list, 範囲: r.題材の範囲, 流す前のコマンド: command(r.流す前に置くコマンド, `章 8 の段階 ${r.段階}`) };
  });
  if (plan.段階.length === 0 || new Set(plan.段階.map((s) => s.キー)).size !== plan.段階.length) throw new PlanError('章 8 の段階の行がないか、同じ段階と skill の行が 2 つある。');

  plan.条件 = table(chapter(9), COLUMNS[9], '章 9 ').map((r) => {
    const where = `章 9 の番号 ${r.番号} の行`;
    const key = stageKey(r.段階, known(skillList(r.skill), where));
    const stage = plan.段階.find((s) => s.キー === key)
      ?? plan.段階.find((s) => s.段階 === r.段階 && skillList(r.skill).every((n) => s.skill.includes(n)));
    if (!stage) throw new PlanError(`${where}の段階と skill が、章 8 にない。`);
    const base = { 番号: r.番号, キー: stage.キー, skill: skillList(r.skill), 期待値: r.期待値, 合否の条件: r.合否の条件 };
    if (r.決まり方 === '機械') return { ...base, 決まり方: '機械', コマンド: command(r.確かめるコマンド, where, true) };
    if (r.決まり方 !== 'AI の判断') throw new PlanError(`${where}の決まり方が「機械」でも「AI の判断」でもない。`);
    const runs = number(r.流す回数, `${where}の流す回数`);
    const need = number(r['合格に要る「はい」の回数'], `${where}の合格に要る「はい」の回数`);
    if (need > runs) throw new PlanError(`${where}の合格に要る「はい」の回数が、流す回数より多い。`);
    return { ...base, 決まり方: 'AI の判断', 流す回数: runs, はいの回数: need };
  });
  if (new Set(plan.条件.map((c) => c.番号)).size !== plan.条件.length) throw new PlanError('章 9 の番号が重なっている。');
  const bare = plan.段階.find((s) => !plan.条件.some((c) => c.キー === s.キー));
  if (bare) throw new PlanError(`章 9 に、段階 ${bare.段階}(${bare.skill.join('、')})の行がない。`);

  const limit = (name) => {
    // 章 10 の上限の行から、数だけを読む
    const m = chapter(10).map((l) => new RegExp(`^- ${name}\\s*[::]\\s*(\\d+)`).exec(l)).find(Boolean);
    if (!m) throw new PlanError(`章 10 に「- ${name}: <数>」の行がない。`);
    return Number(m[1]);
  };
  plan.上限 = { 段階ごとの流す回数: limit('段階ごとの流す回数の上限'), 直して流し直す回数: limit('直して流し直す回数の上限') };

  const sections = stageSections(chapter(11));
  for (const stage of plan.段階) {
    const section = sections.find((s) => s.キー === stage.キー);
    if (!section) throw new PlanError(`章 11 に「### ${stage.skill.join('、')} の段階 ${stage.段階}」の節がない。`);
    const body = section.lines;
    // 依頼の文の行を、全角と半角のコロンのどちらでも読む
    const request = body.map((l) => /^- 依頼の文\s*[::]\s*(.+)$/.exec(l)?.[1]).find(Boolean);
    if (!request) throw new PlanError(`章 11 の段階 ${stage.段階} に「- 依頼の文: 」の行がない。`);
    stage.依頼の文 = request.trim();
    stage.回答 = table(body, ['skillが聞くと見込む質問', '回答の文'], `章 11 の段階 ${stage.段階} `)
      .map((r) => ({ 質問: r.skillが聞くと見込む質問, 回答: r.回答の文 }))
      .filter((r) => r.質問 !== NONE);
  }
  return plan;
}

export function stageSections(lines) {
  // 「### skill の段階 番号」の形の見出しを、段階の節にする
  const heads = lines.map((l, i) => ({ i, m: /^### (.+?) の段階 (\S+)\s*$/.exec(l) })).filter((h) => h.m);
  return heads.map((h, n) => {
    const end = n + 1 < heads.length ? heads[n + 1].i : lines.length;
    return { キー: stageKey(h.m[2], skillList(h.m[1])), 開始: h.i, 終了: end, lines: lines.slice(h.i + 1, end) };
  });
}

export function loadPlan(file) {
  try {
    return parsePlan(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw e instanceof PlanError ? e : new PlanError(`${file} を読めない(${e.message})。`);
  }
}

export function firstMessage(stage) {
  if (stage.回答.length === 0) return `${stage.依頼の文}\n`;
  return `${[stage.依頼の文, QUESTION_HEADING, ...stage.回答.map((r) => `${r.質問}: ${r.回答}`)].join('\n')}\n`;
}

// ---- 一時フォルダと状態のファイル ----

export function work(tmp) {
  if (!tmp || !fs.existsSync(path.join(tmp, '計画.json'))) usage('計画.json がある一時フォルダを 1 つ目の引数に渡してください。');
  const plan = readJson(path.join(tmp, '計画.json'));
  return { tmp: path.resolve(tmp), plan, file: (name) => path.join(path.resolve(tmp), name) };
}

export const stateFile = (plan) => path.join(plan.検証用のフォルダ, '状態.json');
export const emptyState = () => ({ 回: [], 直し: [], 止めた理由: null, 残った流す担当: [], 残ったコピー: [], 決まりの直しの案: [], 直したコピーの確かめ: null, 完了: false });
// 検証計画書と回の状況にある文は写さず、番号と識別だけを残す
export const missId = (runNumber, m) => ({ 識別: identity('外れ', runNumber, m.番号, m.内容), 番号: m.番号 });
// 条件ごとの答え。識別は、採点.json の同じ条件の項目と同じ値にする
export const conditionId = (runNumber, 番号) => identity('採点', runNumber, 番号);
export const answerList = (runNumber, answers) => Object.entries(answers).map(([番号, 答え]) => ({ 識別: conditionId(runNumber, 番号), 番号, 答え }));
export const answerOf = (r, 番号) => r.結果.条件.find((c) => c.番号 === 番号)?.答え;
export const runId = (r) => ({ 識別: identity('回', r.番号, r.キー), 番号: r.番号, キー: r.キー, 段階: r.段階, skill: r.skill });
// 文字列の一覧を、1 件ごとに識別と番号を持つ項目の一覧にする。key は中身の欄の名前
export const itemList = (key, values) => values.map((v, i) => ({ 識別: identity(key, v), 番号: i + 1, [key]: v }));
export const addItem = (key, items, value) => itemList(key, [...new Set([...items.map((x) => x[key]), value])]);
// 直しの 1 件に、識別と番号と、前の文があったファイルのパスと行を付ける。lineOf は、前の文が始まる行を返す。misses は、その回の外れの一覧
export function fixId(plan, f, i, lineOf, misses) {
  const pathOf = (name) => (name === '検証計画書' ? plan.検証計画書のパス : path.join(plan.題材, '.claude', 'skills', name));
  return {
    識別: identity('直し', f.回, f.直し), 番号: i + 1, 回: f.回,
    原因: f.原因.map((c) => ({ 識別: identity('原因', f.回, c.番号, c.原因), 外れの識別: misses.find((m) => m.番号 === c.番号).識別, 番号: c.番号, 原因: c.原因 })),
    直し: f.直し.map((d, n) => ({ 識別: identity('直しの文', f.回, d.ファイル, d.前の文, d.後の文), 番号: n + 1, ファイル: d.ファイル, パス: pathOf(d.ファイル), 行: lineOf(d), 前の文: d.前の文, 後の文: d.後の文, 理由: d.理由 })),
  };
}
export function saveState(plan, state) {
  note(stateFile(plan), writeJsonIfChanged(stateFile(plan), state, { 番号: plan.検証用のフォルダ }));
}
export function loadState(plan) {
  const file = stateFile(plan);
  if (!fs.existsSync(file)) return emptyState();
  // 識別を持たない前の版の状態は、識別と番号と足りない欄を加え、根拠と手順と違う動きを回のフォルダの 採点.json に移してから読む
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (Object.keys(emptyState()).some((k) => !(k in old)) || [...(old.回 ?? []), ...(old.直し ?? [])].some((x) => !x.識別)) {
    const next = { ...emptyState(), ...old };
    // 移すときは、相手の 計画.json と 外れの一覧.json がまだないので、形だけを確かめる。状態から 採点.json へのつながりは、下の saveState が確かめる
    const moved = (target, value) => {
      writeJson(target, value);
      note(target, true);
    };
    for (const r of next.回.filter((x) => x.結果)) {
      const record = path.join(runDir(plan, r.番号), '採点.json');
      const rows = Object.entries(r.結果.条件).map(([番号, 合否]) => ({ 識別: conditionId(r.番号, 番号), 番号, 合否, 根拠: r.根拠?.[番号] ?? 'なし' }));
      if (rows.length > 0 && !fs.existsSync(record)) moved(record, { 回の識別: runId(r).識別, 条件: rows, 外れ: r.外れ.map((m) => missId(r.番号, m)), 手順と違う動き: itemList('文', r.手順と違う動き ?? []) });
    }
    // 前の版の 出力の一覧.json は、パスの文字列だけの一覧なので、今の形に移す
    for (const r of next.回) {
      const outputs = path.join(runDir(plan, r.番号), '出力の一覧.json');
      const list = fs.existsSync(outputs) ? JSON.parse(fs.readFileSync(outputs, 'utf8')) : null;
      if (list && !('写しの確かめ' in list)) moved(outputs, { 書いたか変えたファイル: itemList('パス', list.書いたか変えたファイル), 消えたファイル: itemList('パス', list.消えたファイル), 写しの確かめ: null });
    }
    // 前の版は行を持たないので、行は null にする
    saveState(plan, { ...next, 回: next.回.map((r) => ({ ...runId(r), 有効: r.有効, 結果: r.結果 && { 条件: answerList(r.番号, r.結果.条件), 止まりの外れ: itemList('文', r.結果.止まりの外れ) }, 外れ: r.外れ.map((m) => missId(r.番号, m)) })), 直し: next.直し.map((f, i) => fixId(plan, f, i, () => null, next.回.find((r) => r.番号 === f.回).外れ.map((m) => missId(f.回, m)))), 残った流す担当: itemList('流す担当の ID', next.残った流す担当), 残ったコピー: itemList('パス', next.残ったコピー), 決まりの直しの案: itemList('文', next.決まりの直しの案) });
  }
  return readJson(file);
}
export const runDir = (plan, n) => path.join(plan.検証用のフォルダ, 'runs', String(n));

// 回ごとの、条件の番号ごとの根拠と、手順と違う動き。採点.json から読む
export function runRecords(plan, state) {
  return Object.fromEntries(state.回.map((r) => {
    const file = path.join(runDir(plan, r.番号), '採点.json');
    if (!r.結果 || !fs.existsSync(file)) return [r.番号, { 根拠: {}, 手順と違う動き: [], 写しの確かめ: null }];
    const record = readJson(file);
    const outputs = path.join(runDir(plan, r.番号), '出力の一覧.json');
    const checked = fs.existsSync(outputs) ? readJson(outputs).写しの確かめ : null;
    return [r.番号, { 根拠: Object.fromEntries(record.条件.map((c) => [c.番号, c.根拠])), 手順と違う動き: record.手順と違う動き.map((m) => m.文), 写しの確かめ: checked }];
  }));
}

// 段階の合否。「合格」「外れ」「未了」のどれか
export function stageResult(plan, state, stage) {
  const runs = state.回.filter((r) => r.キー === stage.キー && r.有効 && r.結果);
  if (runs.some((r) => r.結果.止まりの外れ.length > 0)) return '外れ';
  const conditions = plan.条件.filter((c) => c.キー === stage.キー);
  const required = requiredRuns(plan, stage);
  let passed = runs.length >= required;
  for (const c of conditions) {
    if (c.決まり方 === '機械') {
      if (runs.some((r) => answerOf(r, c.番号) !== 'はい')) return '外れ';
      continue;
    }
    const counted = runs.slice(0, c.流す回数);
    const yes = counted.filter((r) => answerOf(r, c.番号) === 'はい').length;
    if (yes + (c.流す回数 - counted.length) < c.はいの回数) return '外れ';
    if (yes < c.はいの回数) passed = false;
  }
  return passed ? '合格' : '未了';
}

export const requiredRuns = (plan, stage) => Math.max(1, ...plan.条件.filter((c) => c.キー === stage.キー && c.決まり方 === 'AI の判断').map((c) => c.流す回数));

export function latestStatus(plan, state) {
  return plan.段階.map((s) => ({ ...s, 合否: stageResult(plan, state, s) }));
}

// 判定者の返り値の前後のコードブロックの印を除いて書き直し、形と番号のつながりの外れを返す
export function judgeProblems(file, bases) {
  // 返り値の全体をコードブロックで囲む判定者がいて、そのままでは JSON として読めないので、前後の印だけを除く
  const text = fs.readFileSync(file, 'utf8').replace(/^\s*\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60\s*$/g, '');
  writeText(file, text);
  const problems = shapeProblems(file);
  return problems.length === 0 && bases ? linkProblems(file, bases) : problems;
}

// 流す担当の会話の記録を、セッション ID と流す担当の ID で探す
export function findTranscript(agentId, sessionId = process.env.CLAUDE_CODE_SESSION_ID) {
  // ID は「agent-」の付く形と付かない形の両方を受ける
  const id = String(agentId).replace(/^agent-/, '');
  // ID はファイルのパスに入るので、パスの区切りを持つ値を受け付けない
  if (!/^[A-Za-z0-9_-]+$/.test(id) || !/^[A-Za-z0-9_-]+$/.test(sessionId ?? '')) return null;
  const projects = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
  if (!fs.existsSync(projects)) return null;
  for (const project of fs.readdirSync(projects)) {
    const file = path.join(projects, project, sessionId, 'subagents', `agent-${id}.jsonl`);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

export const transcriptBlocks = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return [];
  }
  const content = entry?.message?.content;
  if (entry.type === 'user' && typeof content === 'string') return [{ role: 'user', type: 'text', text: content }];
  return Array.isArray(content) && (entry.type === 'assistant' || entry.type === 'user') ? content.map((b) => ({ role: entry.type, ...b })) : [];
});

export const skillCalled = (file, name) => transcriptBlocks(file).some((b) => b.role === 'assistant' && b.type === 'tool_use' && b.name === 'Skill'
  && (b.input?.skill === name || String(b.input?.skill ?? '').endsWith(`:${name}`)));

// 指示文のリファレンスから、章「委任の指示文」と「サブエージェントが返す書式」のコードブロックを取り出して、空欄を埋める
export function fillInstruction(referenceFile, values) {
  // 改行の形が違っても、章の行を同じに読む
  const lines = fs.readFileSync(referenceFile, 'utf8').split(/\r?\n/);
  const block = (chapterName) => {
    const start = lines.indexOf(`## ${chapterName}`);
    const open = lines.findIndex((l, i) => i > start && l.startsWith('```'));
    const close = lines.findIndex((l, i) => i > open && l.startsWith('```'));
    if (start < 0 || open < 0 || close < 0) throw new PlanError(`${referenceFile} に章「${chapterName}」のコードブロックがない。`);
    return lines.slice(open + 1, close).join('\n');
  };
  // 指示文の <名前> を、values の同じ名前の値に置き換える。値のない山かっこは、サブエージェントが自分で埋める欄なので残す
  const filled = block('委任の指示文').replace(/<([^<>\n]+)>/g, (m, name) => (name in values ? values[name] : m));
  return `${filled}\n\nサブエージェントが返す書式:\n\n${block('サブエージェントが返す書式')}\n`;
}
