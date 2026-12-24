#!/usr/bin/env node
// 目的: step 6-2 で、突き合わせの束ごとに、references/照合の委任.md の章「突き合わせの委任の指示文」のコードブロックの空欄 14 個(規則ごとの決まりの対象を含む)を埋め、後ろに章「レビュアーが返す書式」の全文を続けた指示文を、レビュアーの番号(1 と 2)ごとに書く
// 引数: "<一時フォルダのパス>"
// 読むもの: このスクリプトの 1 つ上のフォルダの references/照合の委任.md、<一時フォルダのパス>/照合の束の一覧.json、<一時フォルダのパス>/DESIGN.mdの規則の一覧.json(節の名前と、規則ごとの決まりの対象)、<一時フォルダのパス>/確定した入力.json(DESIGN.md のパス、直さないと決めた箇所の一覧)、<一時フォルダのパス>/測った値.json(あるときだけ。写真のパスの一覧)、<一時フォルダのパス>/手順の進め方の値.json(置く先の CSS のファイル)
// 書くもの: <一時フォルダのパス>/指示文/<束の番号>-<レビュアーの番号>.md、レビュアーごとの空のフォルダ <一時フォルダのパス>/作業/<束の番号>-<レビュアーの番号>/。標準出力の最後の行に要約の JSON {"指示文の数", "指示文のファイル": [<パス>]}。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(画面のパスがあるのに 測った値.json がない、照合の委任.md の章がない、空欄が埋まらない、束の一覧の形が違う)。2 は呼び出しの誤りか、読むファイルを読めないか、書けないか、思わぬ誤りで止まった
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REFERENCE = path.join(HERE, '..', 'references', '照合の委任.md');
export const PROMPT_CHAPTER = '突き合わせの委任の指示文';
export const FORMAT_CHAPTER = 'レビュアーが返す書式';
// レビュアーは、束ごとに 2 人とする。
export const CHECKERS = [1, 2];
const NONE = 'なし';

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const slash = (p) => p.split(path.sep).join('/');
const readText = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (e) {
    throw new Stop(2, `${slash(file)} を読めない(${e.code ?? e.message})`, 'そのファイルを書く step を行ったかと、スキルのフォルダにそのファイルがあるかを確かめてから、もう一度実行する。');
  }
};
const readJson = (file) => {
  const text = readText(file);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Stop(2, `${slash(file)} を JSON として読めない(${e.message.split('\n')[0]})`, 'そのファイルを書く step を、もう一度行ってから、実行し直す。');
  }
};

// 「## <名前>」の見出しの行から、次の「## 」の見出しの前までを、章の全文とする。見つからないときは null。
export function chapterOf(text, name) {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => l.trim() === `## ${name}`);
  if (at < 0) return null;
  let end = lines.findIndex((l, i) => i > at && /^##\s/.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(at, end).join('\n').trimEnd();
}

// 章の中の最初のコードブロック(「```」の行から次の「```」の行の前まで)の中身を返す。見つからないときは null。
export function codeBlockOf(chapter) {
  const lines = chapter.split('\n');
  const open = lines.findIndex((l) => /^```/.test(l.trim()));
  if (open < 0) return null;
  const close = lines.findIndex((l, i) => i > open && l.trim() === '```');
  if (close < 0) return null;
  return lines.slice(open + 1, close).join('\n');
}

// 章の説明の文「空欄は、`<…>`、… の 14 個。」から、空欄の名前を順に取る。コードブロックの中のほかの山かっこ(「<番号の頭の語>」など)は空欄でないので、この文に並ぶ名前だけを空欄とする。
export function blanksOf(chapter) {
  const m = chapter.match(/空欄は、([^。]*)/);
  if (!m) return [];
  return [...m[1].matchAll(/`(<[^`]+>)`/g)].map((x) => x[1]);
}

// 空欄を値で埋める。値は、2 行以上のときも、そのまま埋める(元の step 6-2 の書き込み方)。
export function fill(template, values) {
  return template.split('\n').map((line) => {
    let out = line;
    for (const [name, value] of Object.entries(values)) {
      if (!out.includes(name)) continue;
      const v = String(value);
      // 値の中の「$&」のような字を置き換えの記号として読まないため、split と join で置き換える。同じ空欄が 1 行に 2 回あってもすべて埋める。
      out = out.split(name).join(v);
    }
    return out;
  }).join('\n');
}

// 同じファイルの同じ行に 2 つ以上の規則が当たったときは、規則の番号を読点で並べた 1 行にまとめる。
export function hitLines(hits) {
  const groups = new Map();
  for (const h of hits) {
    const key = JSON.stringify([h.file, h.line]);
    if (!groups.has(key)) groups.set(key, { file: h.file, line: h.line, text: h.text, ids: [] });
    const g = groups.get(key);
    if (!g.ids.includes(h.rule_id)) g.ids.push(h.rule_id);
  }
  return [...groups.values()].map((g) => `${g.ids.join('、')}: ${g.file} の ${g.line} 行目: ${g.text}`);
}
// 部品の規則ごとに、束のファイルの対象の要素を 1 行ずつ並べる。対象の要素が 0 件の規則は、「対象の要素なし」の 1 行にする。部品の規則がないときは「なし」。
export function scopeLines(scoped) {
  const out = [];
  for (const s of Array.isArray(scoped) ? scoped : []) {
    const head = `${s.rule_id}(${s.description})`;
    if (s.targets.length === 0) out.push(`${head}: 対象の要素なし`);
    else for (const x of s.targets) out.push(`${head}: ${x.file} の ${x.line} から ${x.line_end} 行目の <${x.tag}${x.classes.length > 0 ? ` class="${x.classes.join(" ")}"` : ""}>`);
  }
  return out;
}
const lineOr = (list) => (list.length === 0 ? NONE : list.join('\n'));
// 直さないと決めた箇所の一覧.json の 1 件を、1 行にする(ファイルがない件は、ファイルを書かない)。
export function notFixLine(e) {
  const where = e.ファイル ? `${e.ファイル}${e.行 === undefined || e.行 === null ? '' : `:${e.行}`} ` : '';
  return `${where}引用: ${e.引用} 規則: ${e.規則} 理由: ${e.理由}`;
}
// 規則の番号の一覧を、規則ごとの「<規則の番号>: <決まりの対象>」の 1 行にする。同じ規則の番号は 1 回だけ並べる。
export function scopeOfRules(ids, scopeById) {
  return [...new Set(ids)].map((id) => `${id}: ${scopeById.get(id) ?? NONE}`);
}
// 規則の番号の一覧を、規則の一覧の節ごとに「<節の名前>: <番号>、<番号>」の 1 行にする。節の並びは、番号の一覧に出た順とする。
export function bySection(ids, sectionOf) {
  const groups = new Map();
  for (const id of ids) {
    const s = sectionOf.get(id);
    if (s === undefined) return null;
    if (!groups.has(s)) groups.set(s, []);
    groups.get(s).push(id);
  }
  return lineOr([...groups].map(([s, list]) => `${s}: ${list.join('、')}`));
}

function checkBundles(bundles) {
  const bad = [];
  if (!Array.isArray(bundles) || bundles.length === 0) return ['突き合わせの束の一覧が 1 件以上の配列でない'];
  bundles.forEach((b, k) => {
    const where = `${k + 1} 件目の束`;
    if (!b || !Number.isInteger(b.number) || b.number < 1) bad.push(`${where}の number が 1 以上の整数でない`);
    if (!Array.isArray(b?.code_rules)) bad.push(`${where}の code_rules が配列でない`);
    if (!Array.isArray(b?.screen_rules) && b?.screen_rules !== NONE) bad.push(`${where}の screen_rules が配列か「なし」でない`);
    if (!Array.isArray(b?.files) || b.files.length === 0 || b.files.some((f) => !f || typeof f.file !== 'string' || !Array.isArray(f.sections))) bad.push(`${where}の files が、file と sections を持つ組の 1 件以上の配列でない`);
    if (!Array.isArray(b?.hits)) bad.push(`${where}の hits が配列でない`);
    if (b?.scoped !== undefined && (!Array.isArray(b.scoped) || b.scoped.some((s) => !s || typeof s.rule_id !== "string" || typeof s.description !== "string" || !Array.isArray(s.targets)))) bad.push(`${where}の scoped が、rule_id と description と targets の配列を持つ組の配列でない`);
  });
  return bad;
}

export function makePrompts(tmp, reference) {
  const doc = readText(reference);
  const promptChapter = chapterOf(doc, PROMPT_CHAPTER);
  const formatChapter = chapterOf(doc, FORMAT_CHAPTER);
  const missing = [[PROMPT_CHAPTER, promptChapter], [FORMAT_CHAPTER, formatChapter]].filter(([, c]) => c === null).map(([n]) => `章「${n}」`);
  const template = promptChapter === null ? null : codeBlockOf(promptChapter);
  if (promptChapter !== null && template === null) missing.push(`章「${PROMPT_CHAPTER}」のコードブロック`);
  const blanks = promptChapter === null ? [] : blanksOf(promptChapter);
  if (promptChapter !== null && blanks.length === 0) missing.push(`章「${PROMPT_CHAPTER}」の空欄の名前を並べた文`);
  if (missing.length > 0) throw new Stop(1, `${slash(reference)} に、${missing.join('、')}がない`, 'スキルのフォルダの references/照合の委任.md を、スキルを入れ直して元の中身に戻してから、もう一度実行する。');

  const bundles = readJson(path.join(tmp, '照合の束の一覧.json'));
  const bad = checkBundles(bundles);
  if (bad.length > 0) throw new Stop(1, `突き合わせの束の一覧の形が違う(${bad.join(' / ')})`, 'step 5-5 の make-bundles.mjs を、もう一度実行してから、実行し直す。');
  const design = readJson(path.join(tmp, 'DESIGN.mdの規則の一覧.json'));
  const input = readJson(path.join(tmp, '確定した入力.json'));
  const valuesFile = path.join(tmp, '手順の進め方の値.json');
  const leader = (fs.existsSync(valuesFile) ? readJson(valuesFile) : null) ?? {};
  const measuredFile = path.join(tmp, '測った値.json');
  // 測った値.json は、画面のパスがあって step 6-1 を行ったときだけある。画面のパスがあるのにないときは、写真なしの指示文を作らずに中止する。
  if (Array.isArray(input?.画面のパスの一覧) && input.画面のパスの一覧.length > 0 && !fs.existsSync(measuredFile)) {
    throw new Stop(1, `画面のパスがあるのに ${slash(measuredFile)} がない(画面の写真を撮れていない)`, 'step 6-1 の photograph-screens.mjs を成功させてから、もう一度実行する。');
  }
  const measured = fs.existsSync(measuredFile) ? readJson(measuredFile) : null;
  const ruleList = Array.isArray(design?.rules) ? design.rules : [];
  // 節の名前は、DESIGN.md の節の見出しの「## 」のあとの全文(例: Elevation & Depth)で書く。見出しの全文がない一覧のときは、頭の語のまま書く。
  const titleOf = new Map(ruleList.map((r) => [r.section, r.section_title || r.section]));
  const sectionOf = new Map(ruleList.map((r) => [r.id, titleOf.get(r.section)]));
  // 規則ごとの決まりの対象(DESIGN.md の行「決まりの対象」の値。行がない規則は「なし」)。
  const scopeById = new Map(ruleList.map((r) => [r.id, typeof r.scope === 'string' && r.scope !== '' ? r.scope : NONE]));
  // 測った値は、画面のパスと幅の 1 組ごとに 1 件で、photo が配列のこともあるので、平らにしてから、同じ写真を 1 行にまとめる。
  const photos = Array.isArray(measured) ? [...new Set(measured.flatMap((m) => (Array.isArray(m?.photo) ? m.photo : [m?.photo])).filter((p) => typeof p === 'string' && p !== '').map(slash))] : [];
  const notFix = input?.直さないと決めた箇所の一覧;
  const target = leader['置く先の CSS のファイル'];

  const written = [];
  const outDir = path.join(tmp, '指示文');
  for (const b of bundles) {
    const first = b.number === 1;
    const common = {
      '<DESIGN.md のパス>': input?.['DESIGN.md のパス'],
      '<節の名前と規則の番号の一覧>': bySection(b.code_rules, sectionOf),
      '<画面のファイルのパスの一覧>': lineOr(b.files.map((f) => `${f.file}(当てる節: ${f.sections.map((x) => titleOf.get(x) ?? x).join('、')})`)),
      '<下調べで当たった箇所>': lineOr(hitLines(b.hits)),
      '<規則ごとの決まりの対象>': lineOr(scopeOfRules([...b.code_rules, ...(Array.isArray(b.screen_rules) ? b.screen_rules : [])], scopeById)),
      '<部品の規則の対象の要素>': lineOr(scopeLines(b.scoped)),
      '<直さないと決めた箇所の一覧>': Array.isArray(notFix) ? lineOr(notFix.map(notFixLine)) : undefined,
      '<画面で確かめる規則の番号の一覧か「なし」>': b.screen_rules === NONE ? NONE : bySection(b.screen_rules, sectionOf),
      '<測った値のパスか「なし」>': first && measured !== null ? slash(measuredFile) : NONE,
      '<写真のパスの一覧か「なし」>': first && measured !== null ? lineOr(photos) : NONE,
      '<CSS の変数の一覧のパス>': slash(path.join(tmp, 'CSSの変数.json')),
      '<置く先の CSS のファイルか「なし」>': typeof target === 'string' && target !== '' ? target : undefined,
    };
    for (const k of CHECKERS) {
      const work = path.join(tmp, '作業', `${b.number}-${k}`);
      const values = { ...common, '<作業用のフォルダのパス>': slash(work), '<返り値を書くファイルのパス>': slash(path.join(tmp, '照合', `${b.number}-${k}.json`)) };
      // 照合の委任.md の空欄のうち、値を決められないものと、このスクリプトが知らない名前のものは、埋まらない空欄とする。
      const unfilled = blanks.filter((n) => typeof values[n] !== 'string' || values[n] === '');
      const absent = blanks.filter((n) => !template.includes(n));
      if (unfilled.length > 0 || absent.length > 0) {
        const parts = [];
        if (unfilled.length > 0) parts.push(`束 ${b.number} の空欄 ${unfilled.join('、')} の値が決まらない`);
        if (absent.length > 0) parts.push(`空欄 ${absent.join('、')} がコードブロックにない`);
        throw new Stop(1, `突き合わせの委任の指示文の空欄が埋まらない(${parts.join(' / ')})`, '手順の進め方の値.json の「置く先の CSS のファイル」(step 5-4)、確定した入力.json(step 2-3)、照合の束の一覧.json(step 5-5)を書いた step を、もう一度行ってから、実行し直す。');
      }
      const filled = fill(template, Object.fromEntries(blanks.map((n) => [n, values[n]])));
      const left = blanks.filter((n) => filled.includes(n));
      if (left.length > 0) throw new Stop(1, `突き合わせの委任の指示文の空欄が埋まらない(束 ${b.number} のレビュアー ${k} の指示文に ${left.join('、')} が残る)`, 'references/照合の委任.md と、空欄に書き込む値を確かめてから、もう一度実行する。');
      const file = path.join(outDir, `${b.number}-${k}.md`);
      try {
        fs.mkdirSync(outDir, { recursive: true });
        fs.mkdirSync(work, { recursive: true });
        fs.writeFileSync(file, `${filled}\n\n${formatChapter}\n`);
      } catch (e) {
        throw new Stop(2, `${slash(file)} を書けない(${e.code ?? e.message})`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
      }
      written.push(slash(file));
    }
  }
  return written;
}

export function main(argv, reference = REFERENCE) {
  try {
    if (argv.length !== 1) throw new Stop(2, 'make-check-prompts.mjs の引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/make-check-prompts.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
    const written = makePrompts(argv[0], reference);
    process.stdout.write(JSON.stringify({ 指示文の数: written.length, 指示文のファイル: written }) + '\n');
    return 0;
  } catch (e) {
    // 決めていない誤り(読んだ JSON が思わぬ形のときなど)も、中止の 2 行で止める。
    if (!(e instanceof Stop)) e = new Stop(2, `make-check-prompts.mjs が思わぬ誤りで止まった(${String(e?.message ?? e).split('\n')[0]})`, '一時フォルダの、このスクリプトが読むファイルの形を確かめてから、もう一度実行する。');
    process.stderr.write(`理由: ${e.reason}。\nユーザーが次にすること: ${e.next}\n`);
    return e.code;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
