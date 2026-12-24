#!/usr/bin/env node
// 目的: step 6-2 で、突き合わせの束ごとに、references/照合の委任.md の章「委任の指示文」のコードブロックの空欄 14 個(規則ごとの決まりの対象を含む)を埋め、後ろに章「サブエージェントが返す書式」の全文を続けた指示文を、レビュアーの番号(1 と 2)ごとに書く
// 引数: "<一時フォルダのパス>"
// 読むもの: このスクリプトの 1 つ上のフォルダの references/照合の委任.md、<一時フォルダのパス>/照合の束の一覧.json、<一時フォルダのパス>/DESIGN.mdの規則の一覧.json(節の名前と、規則ごとの決まりの対象)、<一時フォルダのパス>/確定した入力.json(DESIGN.md のパス、直さないと決めた箇所の一覧)、<一時フォルダのパス>/測った値.json(あるときだけ。写真のパスの一覧)、<一時フォルダのパス>/手順の進め方の値.json(置く先の CSS のファイル)、references/ の形のファイル(照合の束の一覧.schema.json、DESIGN.mdの規則の一覧.schema.json、確定した入力.schema.json、測った値.schema.json、手順の進め方の値.schema.json)
// 書くもの: <一時フォルダのパス>/指示文/<束の番号>-<レビュアーの番号>.md、レビュアーごとの空のフォルダ <一時フォルダのパス>/作業/<束の番号>-<レビュアーの番号>/。標準出力の最後の行に要約の JSON {"指示文の数", "指示文のファイル": [<パス>]}。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(画面のパスがあるのに 測った値.json がない、照合の委任.md の章がない、空欄が埋まらない、読む JSON の形が違う)。2 は呼び出しの誤りか、読むファイルを読めないか、書けないか、思わぬ誤りで止まった
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StopError, readShaped, readShapedIfAny, reportStop } from './json-files.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REFERENCE = path.join(HERE, '..', 'references', '照合の委任.md');
export const PROMPT_CHAPTER = '委任の指示文';
export const FORMAT_CHAPTER = 'サブエージェントが返す書式';
// レビュアーは、束ごとに 2 人とする。
export const CHECKERS = [1, 2];
const NONE = 'なし';

// Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
const slash = (p) => p.split(path.sep).join('/');
const readText = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (e) {
    throw new StopError(2, `${slash(file)} を読めない(${e.code ?? e.message})`, 'そのファイルを書く step を行ったかと、スキルのフォルダにそのファイルがあるかを確かめてから、もう一度実行する。');
  }
};
// 「## <名前>」の見出しの行から、次の「## 」の見出しの前までを、章の全文とする。見つからないときは null。
export function chapterOf(text, name) {
  // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => l.trim() === `## ${name}`);
  if (at < 0) return null;
  // 章の終わりは、次の「## 」の見出しの行とする(「### 」は、章の中の見出しなので当てない)。
  let end = lines.findIndex((l, i) => i > at && /^##\s/.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(at, end).join('\n').trimEnd();
}

// 章の中の最初のコードブロック(「```」の行から次の「```」の行の前まで)の中身を返す。見つからないときは null。
export function codeBlockOf(chapter) {
  const lines = chapter.split('\n');
  // 指示文は、章の最初のコードブロックなので、「```」で始まる行を探す。
  const open = lines.findIndex((l) => /^```/.test(l.trim()));
  if (open < 0) return null;
  const close = lines.findIndex((l, i) => i > open && l.trim() === '```');
  if (close < 0) return null;
  return lines.slice(open + 1, close).join('\n');
}

// 章の説明の文「空欄は、`<…>`、… の 14 個。」から、空欄の名前を順に取る。コードブロックの中のほかの山かっこ(「<番号の頭の語>」など)は空欄でないので、この文に並ぶ名前だけを空欄とする。
export function blanksOf(chapter) {
  // 空欄の名前は、章の「空欄は、」で始まる文が並べるので、その文を取り出す。
  const m = chapter.match(/空欄は、([^。]*)/);
  if (!m) return [];
  // 指示文には、レビュアーが書く「<パス>」の形の文も並ぶ。埋める空欄だけを取り違えずに数えるため、章の説明が逆引用符で囲んだ名前だけを空欄とする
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

export function makePrompts(tmp, reference) {
  const doc = readText(reference);
  const promptChapter = chapterOf(doc, PROMPT_CHAPTER);
  const formatChapter = chapterOf(doc, FORMAT_CHAPTER);
  const missing = [[PROMPT_CHAPTER, promptChapter], [FORMAT_CHAPTER, formatChapter]].filter(([, c]) => c === null).map(([n]) => `章「${n}」`);
  const template = promptChapter === null ? null : codeBlockOf(promptChapter);
  if (promptChapter !== null && template === null) missing.push(`章「${PROMPT_CHAPTER}」のコードブロック`);
  const blanks = promptChapter === null ? [] : blanksOf(promptChapter);
  if (promptChapter !== null && blanks.length === 0) missing.push(`章「${PROMPT_CHAPTER}」の空欄の名前を並べた文`);
  if (missing.length > 0) throw new StopError(1, `${slash(reference)} に、${missing.join('、')}がない`, 'スキルのフォルダの references/照合の委任.md を、スキルを入れ直して元の中身に戻してから、もう一度実行する。');

  const bundles = readShaped(path.join(tmp, '照合の束の一覧.json'), '照合の束の一覧', 'step 5-5 の make-bundles.mjs');
  const design = readShaped(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), 'DESIGN.mdの規則の一覧', 'step 4-2 の read-design-md.mjs');
  const input = readShaped(path.join(tmp, '確定した入力.json'), '確定した入力', 'step 2-4 の resolve-inputs.mjs');
  const leader = readShapedIfAny(path.join(tmp, '手順の進め方の値.json'), '手順の進め方の値', 'step 5-3 から始める next.mjs') ?? {};
  const measuredFile = path.join(tmp, '測った値.json');
  // 測った値.json は、画面のパスがあって step 6-1 を行ったときだけある。画面のパスがあるのにないときは、写真なしの指示文を作らずに中止する。
  if (input.画面のパスの一覧.length > 0 && !fs.existsSync(measuredFile)) {
    throw new StopError(1, `画面のパスがあるのに ${slash(measuredFile)} がない(画面の写真を撮れていない)`, 'step 6-1 の photograph-screens.mjs を成功させてから、もう一度実行する。');
  }
  const measured = readShapedIfAny(measuredFile, '測った値', 'step 6-1 の photograph-screens.mjs');
  const ruleList = design.rules;
  // 節の名前は、DESIGN.md の節の見出しの「## 」のあとの全文(例: Elevation & Depth)で書く。見出しの全文がない一覧のときは、頭の語のまま書く。
  const titleOf = new Map(ruleList.map((r) => [r.section, r.section_title]));
  const sectionOf = new Map(ruleList.map((r) => [r.id, titleOf.get(r.section)]));
  // 規則ごとの決まりの対象(DESIGN.md の行「決まりの対象」の値。行がない規則は「なし」)。
  const scopeById = new Map(ruleList.map((r) => [r.id, r.scope || NONE]));
  // 測った値は、画面のパスと幅の 1 組ごとに 1 件なので、同じ写真を 1 行にまとめる。
  const photos = [...new Set((measured ?? []).map((m) => slash(m.photo)))];
  const notFix = input.直さないと決めた箇所の一覧;
  const target = leader['置く先の CSS のファイル'];

  const written = [];
  const outDir = path.join(tmp, '指示文');
  for (const b of bundles) {
    const first = b.number === 1;
    const common = {
      '<DESIGN.md のパス>': input['DESIGN.md のパス'],
      '<節の名前と規則の番号の一覧>': bySection(b.code_rules, sectionOf),
      '<画面のファイルのパスの一覧>': lineOr(b.files.map((f) => `${f.file}(当てる節: ${f.sections.map((x) => titleOf.get(x) ?? x).join('、')})`)),
      '<下調べで当たった箇所>': lineOr(hitLines(b.hits)),
      '<規則ごとの決まりの対象>': lineOr(scopeOfRules([...b.code_rules, ...(Array.isArray(b.screen_rules) ? b.screen_rules : [])], scopeById)),
      '<部品の規則の対象の要素>': lineOr(scopeLines(b.scoped)),
      '<直さないと決めた箇所の一覧>': lineOr(notFix.map(notFixLine)),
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
        throw new StopError(1, `突き合わせの委任の指示文の空欄が埋まらない(${parts.join(' / ')})`, '手順の進め方の値.json の「置く先の CSS のファイル」(step 5-4)、確定した入力.json(step 2-4)、照合の束の一覧.json(step 5-5)を書いた step を、もう一度行ってから、実行し直す。');
      }
      const filled = fill(template, Object.fromEntries(blanks.map((n) => [n, values[n]])));
      const left = blanks.filter((n) => filled.includes(n));
      if (left.length > 0) throw new StopError(1, `突き合わせの委任の指示文の空欄が埋まらない(束 ${b.number} のレビュアー ${k} の指示文に ${left.join('、')} が残る)`, 'references/照合の委任.md と、空欄に書き込む値を確かめてから、もう一度実行する。');
      const file = path.join(outDir, `${b.number}-${k}.md`);
      try {
        fs.mkdirSync(outDir, { recursive: true });
        fs.mkdirSync(work, { recursive: true });
        fs.writeFileSync(file, `${filled}\n\n${formatChapter}\n`);
      } catch (e) {
        throw new StopError(2, `${slash(file)} を書けない(${e.code ?? e.message})`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
      }
      written.push(slash(file));
    }
  }
  return written;
}

export function main(argv, reference = REFERENCE) {
  try {
    if (argv.length !== 1) throw new StopError(2, 'make-check-prompts.mjs の引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/make-check-prompts.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
    const written = makePrompts(argv[0], reference);
    process.stdout.write(JSON.stringify({ 指示文の数: written.length, 指示文のファイル: written }) + '\n');
    return 0;
  } catch (e) {
    return reportStop(e, 'make-check-prompts.mjs');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
