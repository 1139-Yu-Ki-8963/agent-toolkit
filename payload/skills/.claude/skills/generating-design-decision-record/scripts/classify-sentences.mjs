#!/usr/bin/env node
// 目的: step 4-5 で、ルールの文書 1 件の候補の文を、リファレンス 文の振り分けの表.md の 2 つの表で振り分けの案に分けて、一時フォルダの 振り分け-<番号>.json に書く(AI は振り分けを決めない)
// 引数: "<一時フォルダのパス>" <ルールの文書の番号>
// 読むもの: <一時フォルダのパス>/rule-<番号>.json、番号の小さい 振り分け-<番号>.json、スキルのフォルダの references/文の振り分けの表.md
// 書くもの: <一時フォルダのパス>/振り分け-<番号>.json({"文": [{番号, file, line, text, weight, 決まりの対象, 案, 順, 重複元}]})。標準出力に JSON の 1 行(文、決まらない、重複の件数)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、表か rule-<番号>.json を読めないか、書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHOICE, UNDECIDED, ruleChoice } from './choices.mjs';
import { SECTIONS } from './check-extracted-rules.mjs';

const TABLE_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '文の振り分けの表.md');

// 章の表の、区切りの行より後ろの行を、欄の配列にする。
export function tableOf(md, chapter) {
  const lines = md.split('\n');
  const start = lines.indexOf(`## ${chapter}`);
  if (start < 0) throw new Error(`章「${chapter}」がない`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  const rows = (end < 0 ? rest : rest.slice(0, end)).filter((l) => l.startsWith('|')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  return rows.slice(2);
}

const words = (cell) => cell.split('、').map((w) => w.trim()).filter(Boolean);
// 「0 件」と「0件」、「16 進」と「16進」を同じに見るため、空白を除き、英字の大文字と小文字をそろえる。
const flat = (s) => String(s).replace(/\s+/g, '').toLowerCase();

export function readTables(md = fs.readFileSync(TABLE_FILE, 'utf8')) {
  const rules = tableOf(md, '振り分けの表').map(([順, 条件, , 値, 案]) => ({ 順: Number(順), 条件, 値: 値 === 'なし' ? [] : words(値), 案 }));
  const sections = tableOf(md, '節の語の表').map(([節, 語]) => ({ 節: 節.replace(/[(（].*$/, ''), 語: words(語).map(flat) }));
  for (const s of sections) if (!SECTIONS.includes(s.節)) throw new Error(`節の語の表の節「${s.節}」が、DESIGN.md の節でない`);
  return { rules, sections };
}

// 重複を見分けるための、空白、記号、句読点を除いた文字。4.5 と 45、-1 と 1、3 以上の印のように、数の意味を変える小数点、負の号、不等号は残す。
export const bare = (s) => String(s)
  .replace(/^\s*(?:[-*+]|\d+\.)\s+/, '')
  .replace(/(\d)\.(?=\d)/g, '$1\u0001')
  .replace(/[-−](?=\d)/g, '\u0002')
  .replace(/>=|≥/g, '\u0003').replace(/<=|≤/g, '\u0004').replace(/>/g, '\u0005').replace(/</g, '\u0006')
  .replace(/[^\p{L}\p{N}\u0001-\u0006]/gu, '');

// 文末の形を見るため、後ろの記号、句読点、丸括弧の注記を外す。
export function tail(s) {
  let t = String(s).replace(/\*\*|__|`/g, '').trim();
  for (;;) {
    const next = t.replace(/[\s|。．.、,!?！？:：」』】\]]+$/u, '').replace(/[(（][^()（）]*[)）]$/u, '');
    if (next === t) return t;
    t = next;
  }
}

// 表の行の最後の、中身のある欄。
const lastCell = (s) => String(s).split('|').map((c) => c.trim()).filter(Boolean).pop() ?? '';

const VERB_END = /[うくぐすつぬぶむる]$/;

const sectionOf = (tables, c) => {
  for (const target of [c.text, ...(c.見出し ?? [])].map(flat)) {
    const hit = tables.sections.find((s) => s.語.some((w) => target.includes(w)));
    if (hit) return hit.節;
  }
  return null;
};

const TESTS = {
  見出しの行: (c) => Boolean(c.見出し行),
  点検の問い: (c, r) => !c.weight && r.値.some((w) => tail(c.表 ? lastCell(c.text) : c.text).endsWith(w)),
  画面の外: (c, r) => r.値.some((w) => flat(c.text).includes(flat(w))),
  背景: (c, r) => {
    if (c.weight || c.表) return false;
    const t = tail(c.text);
    if (r.値.some((w) => t.endsWith(w))) return true;
    // 「です」は文末が「す」だが動詞でないので、先に外す。
    return !(/(ない|こと)$/.test(t) || (VERB_END.test(t) && !/です$/.test(t)));
  },
};

// 1 文の案を返す。seen は、先に読んだ文の「除いた文字」→ {doc, 番号}。
export function classify(tables, c, seen = new Map()) {
  for (const r of tables.rules) {
    if (r.条件 === '重複') {
      const key = bare(c.text);
      if ([...key].length >= Number(r.値[0]) && seen.has(key)) return { 案: null, 順: r.順, 重複元: seen.get(key) };
    } else if (r.条件 === '節の語') {
      const s = sectionOf(tables, c);
      if (s) return { 案: ruleChoice(s), 順: r.順, 重複元: null };
    } else if (r.条件 === '決まらない') {
      return { 案: UNDECIDED, 順: r.順, 重複元: null };
    } else {
      if (!TESTS[r.条件]) throw new Error(`振り分けの表の条件「${r.条件}」を知らない`);
      if (TESTS[r.条件](c, r)) {
        if (!CHOICE.has(r.案)) throw new Error(`振り分けの表の案「${r.案}」が、選べる振り分けにない`);
        return { 案: r.案, 順: r.順, 重複元: null };
      }
    }
  }
  throw new Error('振り分けの表に「決まらない」の行がない');
}

export const classFile = (n) => `振り分け-${n}.json`;

export function run(tmp, n, tables = readTables()) {
  const doc = JSON.parse(fs.readFileSync(path.join(tmp, `rule-${n}.json`), 'utf8'));
  const seen = new Map();
  const remember = (s, at) => { const key = bare(s.text); if (!seen.has(key)) seen.set(key, at); };
  const earlier = fs.readdirSync(tmp).map((f) => f.match(/^振り分け-(\d+)\.json$/)?.[1]).filter(Boolean).map(Number).filter((m) => m < n).sort((a, b) => a - b);
  for (const m of earlier) for (const s of JSON.parse(fs.readFileSync(path.join(tmp, classFile(m)), 'utf8')).文) if (!s.重複元 && s.順 !== 0) remember(s, { doc: m, 番号: s.番号 });
  const out = (doc.candidates ?? []).map((c) => {
    const r = classify(tables, c, seen);
    // 見出しの行は選ばせないので、後ろの同じ文の前の文にしない。
    if (!r.重複元 && !c.見出し行) remember(c, { doc: n, 番号: c.番号 });
    return { 番号: c.番号, file: c.file, line: c.line, text: c.text, weight: c.weight ?? '', 決まりの対象: c.決まりの対象 ?? '', ...r };
  });
  fs.writeFileSync(path.join(tmp, classFile(n)), JSON.stringify({ 文: out }, null, 2) + '\n');
  return { 文: out.length, 決まらない: out.filter((s) => s.案 === UNDECIDED).length, 重複: out.filter((s) => s.重複元).length };
}

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };
  if (argv.length !== 2 || !argv[0] || !/^\d+$/.test(argv[1])) return stop('classify-sentences.mjs の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/scripts/classify-sentences.mjs" "<一時フォルダのパス>" <ルールの文書の番号> の形で、もう一度実行する。');
  try {
    process.stdout.write(JSON.stringify(run(argv[0], Number(argv[1]))) + '\n');
    return 0;
  } catch (e) {
    return stop(`文の振り分けができない(${String(e?.message ?? e).split('\n')[0]})。`, 'スキルのフォルダの references/文の振り分けの表.md と、一時フォルダの rule-<番号>.json を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
