#!/usr/bin/env node
// 目的: 検証計画書を読む部品と、ほかのスクリプトが共通で使う部品(パスの確かめ、控えとの比べ、コマンドの実行、状態のファイル、段階の合否)を持つ
// 引数: なし
// 読むもの: 呼んだスクリプトが渡すパスのファイルとフォルダ
// 書くもの: 呼んだスクリプトが渡すパスのファイルとフォルダ
// 終了コード: なし
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const CHAPTERS = ['目的', 'この計画書を読む AI の役割', '進め方', '守ること', '対象', '前提条件と責務', '確かめる順', '段階', '期待値と合否の条件', '流す回数の上限と止める条件', '依頼の文と回答の文', '計画の直しの記録'];
export const NONE = 'なし';
export const QUESTION_HEADING = '質問されたら、次のとおり答える。';

export class PlanError extends Error {}

export const stop = (reason, todo) => {
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${todo}\n`);
  process.exit(1);
};
export const usage = (message) => {
  process.stderr.write(`理由: 呼び出しの誤り。${message}\nユーザーが次にすること: 引数を SKILL.md の step のコマンドの形にして、もう一度実行する。\n`);
  process.exit(2);
};
// 想定していない例外も、中止の 2 行の形で出す
process.on('uncaughtException', (e) => stop(e.message, '標準エラーの理由が指すファイルとフォルダを直してから、もう一度実行する。'));

export const print = (value) => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
export const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
};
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

// コマンドの引数に使える 4 つの名前だけを値に置き換え、ほかの山かっこは残す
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

// 今の中身と違うときだけ書く。書いたときは true を返す
export function writeIfChanged(file, text) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return false;
  writeText(file, text);
  return true;
}

export const copiedDir = (plan, skill) => path.join(plan.題材, '.claude', 'skills', skill);

// ---- 検証計画書の読み取り ----

// 前に逆斜線のない縦線だけで列に区切り、打ち消した縦線は文字に戻す
export const splitRow = (line) => line.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, '|'));
// 値をバッククォートで囲んで書いた行も、同じ値として読む
const unwrap = (text) => text.trim().replace(/^`(.*)`$/, '$1').trim();

export function chapterRanges(lines) {
  // 「## 番号. 名前」の形の見出しを、章の区切りにする
  const heads = lines.map((l, i) => ({ i, m: /^## (\d+)\. (.+?)\s*$/.exec(l) })).filter((h) => h.m);
  const found = heads.map((h) => `${h.m[1]}. ${h.m[2]}`);
  const want = CHAPTERS.map((title, i) => `${i + 1}. ${title}`);
  if (found.join('\n') !== want.join('\n')) throw new PlanError(`章の見出しが、検証計画の雛形の 12 の章と順に合わない(${want.filter((w) => !found.includes(w)).join('、') || '順か数が違う'})。`);
  return heads.map((h, n) => [h.i + 1, n + 1 < heads.length ? heads[n + 1].i : lines.length]);
}

// 表を 1 つ読む。見出しの列の名前が一致しないときは、形の違いとする
function table(lines, columns, where) {
  const rows = lines.filter((l) => l.trim().startsWith('|'));
  if (rows.length < 2 || splitRow(rows[0]).join('|') !== columns.join('|')) throw new PlanError(`${where}の表の列が「${columns.join('、')}」でない。`);
  return rows.slice(2).map((row) => {
    const cells = splitRow(row);
    if (cells.length !== columns.length) throw new PlanError(`${where}の表の行の列の数が違う(${row.slice(0, 80)})。`);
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
  const target = chapter(5);
  // 章 5 の「- 名前: 値」の行を、全角と半角のコロンのどちらでも読む
  const values = (name) => target.map((l) => new RegExp(`^- ${name}\\s*[::]\\s*(.+)$`).exec(l)?.[1].trim()).filter(Boolean);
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
    return { 名前: m[1], 元の置き場: toPath(m[2], '元のskillの置き場') };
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
    流す担当のモデル: value('流す担当のモデル'),
  };
  const names = skills.map((s) => s.名前);
  const known = (list, where) => {
    if (list.length === 0 || list.some((n) => !names.includes(n))) throw new PlanError(`${where}の skill が章 5 の元のskillにない(${list.join('、')})。`);
    return list;
  };

  plan.段階 = table(chapter(8), ['段階', 'skill', '題材の範囲', '流す前に置くコマンド'], '章 8 ').map((r) => {
    const list = known(skillList(r.skill), '章 8 ');
    return { キー: stageKey(r.段階, list), 段階: r.段階, skill: list, 範囲: r.題材の範囲, 流す前のコマンド: command(r.流す前に置くコマンド, `章 8 の段階 ${r.段階}`) };
  });
  if (plan.段階.length === 0 || new Set(plan.段階.map((s) => s.キー)).size !== plan.段階.length) throw new PlanError('章 8 の段階の行がないか、同じ段階と skill の行が 2 つある。');

  plan.条件 = table(chapter(9), ['番号', 'skill', '段階', '期待値', '合否の条件', '決まり方', '確かめるコマンド', '流す回数', '合格に要る「はい」の回数'], '章 9 ').map((r) => {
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
export const emptyState = () => ({ 回: [], 直し: [], 止めた理由: null, 残った流す担当: [], 残ったコピー: [], 決まりの直しの案: [] });
export const loadState = (plan) => (fs.existsSync(stateFile(plan)) ? readJson(stateFile(plan)) : emptyState());
export const saveState = (plan, state) => writeJson(stateFile(plan), state);
export const runDir = (plan, n) => path.join(plan.検証用のフォルダ, 'runs', String(n));

// 段階の合否。「合格」「外れ」「未了」のどれか
export function stageResult(plan, state, stage) {
  const runs = state.回.filter((r) => r.キー === stage.キー && r.有効 && r.結果);
  if (runs.some((r) => r.結果.止まりの外れ.length > 0)) return '外れ';
  const conditions = plan.条件.filter((c) => c.キー === stage.キー);
  const required = requiredRuns(plan, stage);
  let passed = runs.length >= required;
  for (const c of conditions) {
    if (c.決まり方 === '機械') {
      if (runs.some((r) => r.結果.条件[c.番号] !== 'はい')) return '外れ';
      continue;
    }
    const counted = runs.slice(0, c.流す回数);
    const yes = counted.filter((r) => r.結果.条件[c.番号] === 'はい').length;
    if (yes + (c.流す回数 - counted.length) < c.はいの回数) return '外れ';
    if (yes < c.はいの回数) passed = false;
  }
  return passed ? '合格' : '未了';
}

export const requiredRuns = (plan, stage) => Math.max(1, ...plan.条件.filter((c) => c.キー === stage.キー && c.決まり方 === 'AI の判断').map((c) => c.流す回数));

export function latestStatus(plan, state) {
  return plan.段階.map((s) => ({ ...s, 合否: stageResult(plan, state, s) }));
}

// 行が引用の文字を持つかを確かめる。base の外のパスは、ないものとする
export function quoteHolds(base, evidence) {
  if (!evidence || typeof evidence.パス !== 'string' || !Number.isInteger(evidence.行) || typeof evidence.引用 !== 'string' || evidence.引用.trim() === '') return false;
  const full = path.resolve(base, evidence.パス);
  if (!isInside(path.resolve(base), full) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return false;
  // 根拠の行の番号は 1 から数えるので、1 を引く
  const line = fs.readFileSync(full, 'utf8').split(/\r?\n/)[evidence.行 - 1];
  return line !== undefined && line.includes(evidence.引用);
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
  // 指示文の <名前> を、values の同じ名前の値に置き換える。名前がない山かっこは残す
  const filled = block('委任の指示文').replace(/<([^<>\n]+)>/g, (m, name) => (name in values ? values[name] : m));
  return `${filled}\n\nサブエージェントが返す書式:\n\n${block('サブエージェントが返す書式')}\n`;
}
