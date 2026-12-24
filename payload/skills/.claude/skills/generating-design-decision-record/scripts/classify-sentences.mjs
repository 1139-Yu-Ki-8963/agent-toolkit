#!/usr/bin/env node
// 目的: step 4-1 で、ルールの文書 1 件の候補の文を、assets/文の振り分けの表.json の 2 つの表で振り分けの案に分けて、一時フォルダの 振り分け-<番号>.json に書く(AI は振り分けを決めない)
// 引数: "<一時フォルダのパス>" <ルールの文書の番号>
// 読むもの: <一時フォルダのパス>/rule-<番号>.json、番号の小さい 振り分け-<番号>.json、スキルのフォルダの assets/文の振り分けの表.json、references/ の 文の振り分けの表.schema.json と ルールの文書の読み取り.schema.json と 文の振り分け.schema.json(read-asset.mjs と check-data.mjs 経由)
// 書くもの: <一時フォルダのパス>/振り分け-<番号>.json({"文": [{番号, file, line, text, weight, 決まりの対象, 案, 順, 重複元}]})。標準出力に JSON の 1 行(文、決まらない、重複の件数)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、表か rule-<番号>.json を読めないか、書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHOICE, UNDECIDED, ruleChoice } from './choices.mjs';
import { FORMS, readChecked, writeChecked } from './check-data.mjs';
import { readAsset } from './read-asset.mjs';


// 「0 件」と「0件」、「16 進」と「16進」を同じに見るため、空白を除き、英字の大文字と小文字をそろえる。
const flat = (s) => String(s).replace(/\s+/g, '').toLowerCase();

// 節の名前と条件の名前が決まった語であることは、形のファイルが確かめる。
export function readTables(json = readAsset('文の振り分けの表')) {
  const rules = json['振り分けの表'].map(({ 順, 条件, 値, 案 }) => ({ 順, 条件, 値, 案 }));
  const sections = json['節の語の表'].map((r) => ({ 節: r['節'], 語: r['当たる語'].map(flat) }));
  return { rules, sections };
}

// 重複を見分けるための、空白、記号、句読点を除いた文字。4.5 と 45、-1 と 1、3 以上の印のように、数の意味を変える小数点、負の号、不等号は残す。
export const bare = (s) => String(s)
  // 行の頭の箇条書きと番号の記号を除く
  .replace(/^\s*(?:[-*+]|\d+\.)\s+/, '')
  // 小数点を、記号を除くあとの行で消えない印に替え、1.5 と 15 を区別する
  .replace(/(\d)\.(?=\d)/g, '$1\u0001')
  // 負の数の符号を、消えない印に替え、-4 と 4 を区別する
  .replace(/[-−](?=\d)/g, '\u0002')
  // 大小の記号を、消えない印に替え、以上と以下を区別する
  .replace(/>=|≥/g, '\u0003').replace(/<=|≤/g, '\u0004').replace(/>/g, '\u0005').replace(/</g, '\u0006')
  // 文字と数字と、上の行の印のほかを除き、記号と空白の写し方の揺れをなくす
  .replace(/[^\p{L}\p{N}\u0001-\u0006]/gu, '');

// 文末の形を見るため、後ろの記号、句読点、丸括弧の注記を外す。
export function tail(s) {
  // 強調とコードの記号を除いて、文の終わりの語で判定する
  let t = String(s).replace(/\*\*|__|`/g, '').trim();
  for (;;) {
    // 終わりの記号と、終わりの括弧の補足を除いて、文の終わりの語を出す
    const next = t.replace(/[\s|。．.、,!?！？:：」』】\]]+$/u, '').replace(/[(（][^()（）]*[)）]$/u, '');
    if (next === t) return t;
    t = next;
  }
}

// 表の行の最後の、中身のある欄。
const lastCell = (s) => String(s).split('|').map((c) => c.trim()).filter(Boolean).pop() ?? '';

// 動詞の言い切りの、文末の字(う段の字)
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
  const doc = readChecked(path.join(tmp, `rule-${n}.json`), FORMS.document);
  const seen = new Map();
  const remember = (s, at) => { const key = bare(s.text); if (!seen.has(key)) seen.set(key, at); };
  // 名前の番号だけを取り出し、先に読んだ文書を元にするため、数の順に並べる
  const earlier = fs.readdirSync(tmp).map((f) => f.match(/^振り分け-(\d+)\.json$/)?.[1]).filter(Boolean).map(Number).filter((m) => m < n).sort((a, b) => a - b);
  for (const m of earlier) for (const s of readChecked(path.join(tmp, classFile(m)), FORMS.classes).文) if (!s.重複元 && s.順 !== 0) remember(s, { doc: m, 番号: s.番号 });
  const out = (doc.candidates ?? []).map((c) => {
    const r = classify(tables, c, seen);
    // 見出しの行は選ばせないので、後ろの同じ文の前の文にしない。
    if (!r.重複元 && !c.見出し行) remember(c, { doc: n, 番号: c.番号 });
    return { 番号: c.番号, file: c.file, line: c.line, text: c.text, weight: c.weight ?? '', 決まりの対象: c.決まりの対象 ?? '', ...r };
  });
  writeChecked(path.join(tmp, classFile(n)), FORMS.classes, { 文: out });
  return { 文: out.length, 決まらない: out.filter((s) => s.案 === UNDECIDED).length, 重複: out.filter((s) => s.重複元).length };
}

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };
  // 番号の引数は、数字だけの形に限る
  if (argv.length !== 2 || !argv[0] || !/^\d+$/.test(argv[1])) return stop('classify-sentences.mjs の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/scripts/classify-sentences.mjs" "<一時フォルダのパス>" <ルールの文書の番号> の形で、もう一度実行する。');
  try {
    process.stdout.write(JSON.stringify(run(argv[0], Number(argv[1]))) + '\n');
    return 0;
  } catch (e) {
    return stop(`文の振り分けができない(${String(e?.message ?? e).split('\n')[0]})。`, 'スキルのフォルダの assets/文の振り分けの表.json と、一時フォルダの rule-<番号>.json を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
