#!/usr/bin/env node
// 目的: スキルのデータファイル(data.json)から、渡された step に要る文(手順、その phase の合格の条件、その step が読む文書の章)だけを出す。
// 引数: "<data.json のパス>" <step の番号 | すべて | 一覧> [--章 "<文書のパス>#<章の見出し>"]
// 読むもの: <data.json>、このスクリプトと同じフォルダの 文書.json(2 本以上のスキルが使う文書)
// 書くもの: なし(標準出力に、文を出す)
// 終了コード: 0 は出した。2 は引数の誤りか、ない step、ない章
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const LIMIT = 400; // 1 回に出す、文書の行の数の上限。超えるときは、章の見出しだけを出し、章ごとに出し直してもらう
const a = process.argv.slice(2); const at = a.indexOf('--章'); const chapterArg = at >= 0 ? a[at + 1] : null; const [file, what] = a.filter((x, i) => at < 0 || (i !== at && i !== at + 1));
const fail = (m) => { console.error(m); process.exit(2); };
if (!file || !what || (at >= 0 && !chapterArg)) fail('使い方: node step.mjs "<data.json のパス>" <step の番号 | すべて | 一覧> [--章 "<文書のパス>#<章の見出し>"]');
let D; try { D = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { fail(`データファイルを読めない: ${file}`); }
const sharedFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '文書.json'); let shared = null;
const doc = (p) => { const d = D.文書[p]; if (!d) fail(`文書 ${p} が、データファイルにない`); if (!d.共通) return d; shared ??= JSON.parse(fs.readFileSync(sharedFile, 'utf8')); return shared[p] ?? fail(`共通の文書 ${p} が、${sharedFile} にない`); };
// 章の行。見出しが空のときは、文書の全部。章は、その下の、深い見出しの章も含む
const chapter = (p, title) => { const cs = doc(p).章; if (!title) return cs.flatMap((c) => c.行); const i = cs.findIndex((c) => c.見出し === title); if (i < 0) fail(`文書 ${p} に、章「${title}」がない`);
  let j = i + 1; while (j < cs.length && cs[j].深さ > cs[i].深さ) j++; return cs.slice(i, j).flatMap((c) => c.行); };
const out = []; const say = (...l) => out.push(...l);
const refs = (list) => { const total = list.reduce((n, r) => n + chapter(r.文書, r.章).length, 0);
  for (const r of list) { const name = r.章 ? `${r.文書} の章「${r.章}」` : `${r.文書}(全部)`; say('', `### ${name}(${r.種類})`, '');
    if (total > LIMIT) say(`この章は、${chapter(r.文書, r.章).length} 行ある。読むときは、次を実行する: node step.mjs "<data.json のパス>" ${what} --章 "${r.文書}#${r.章 ?? ''}"`); else say(...chapter(r.文書, r.章)); } };
if (what === '一覧') { for (const s of D.step) say(`${s.番号} ${s.名前} [${s.種別}]${s.実行 === 'スクリプト' ? '(手順の進め方のスクリプトが行う)' : ''}`); }
else if (chapterArg != null) { const k = chapterArg.indexOf('#'); const p = k < 0 ? chapterArg : chapterArg.slice(0, k); say(...chapter(p, k < 0 ? '' : chapterArg.slice(k + 1))); }
else if (what === 'すべて') {
  say(`# ${D.スキル} の、どの step でも使う文`, '', '## 使い方の例', '', ...D.使い方の例, '', '## 前提ツール', '', ...D.ツール.map((t) => `- ${t.tool}(${t.class}。版 ${t.version}。実行する step: ${t.steps})`), '', '## 中間成果物', '', ...D.中間成果物.map((x) => `- ${x.名前}: 置き場 ${x.置き場}。作る step ${x.作る}。消す step ${x.消す}`), '', '## どの step でも読む文書'); refs(D.全体の文書);
} else {
  const s = D.step.find((x) => x.番号 === what) ?? fail(`step ${what} が、データファイルにない。一覧は、node step.mjs "<data.json のパス>" 一覧 で出す。`); const ph = D.phase.find((p) => p.番号 === s.phase);
  say(`# step ${s.番号} ${s.名前} [${s.種別}]`, '', ...s.手順, '', `## phase ${ph.番号}(${ph.名前})の合格の条件`, '', ...ph.合格の条件.map((c) => `- ${c}`));
  if (s.文書.length) { say('', '## この step が読む文書'); refs(s.文書); }
  if (s.スクリプト.length) say('', '## この step が使うスクリプト', '', ...s.スクリプト.map((x) => `- ${x}`));
}
console.log(out.join('\n'));
