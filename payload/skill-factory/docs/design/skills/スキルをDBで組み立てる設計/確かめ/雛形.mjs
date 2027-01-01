// 目的: SKILL.md の雛形の文書を、DB の表(template_doc_line)に入れる部品と、DB から書き出す部品。
//       文書の中の、章の見出し、表の見出し、決まった文は、参照記号(⟪章:…⟫ など)にして持ち、書き出すときに、今の雛形の表の値に置き換える。
// 読むもの: 呼び出し側が渡した DB と、雛形の文書の文字
// 書くもの: 呼び出し側が渡した DB の表 template_doc_line
import { loadTemplate, q } from './lib.mjs';

const row = (cells) => `| ${cells.join(' | ')} |`; const sep = (n) => `|${'---|'.repeat(n)}`;
const TOKEN = /⟪([^:⟫|]+):([^⟫|]*)(?:\|no=([^⟫]*))?⟫/g;
// 文書の 1 行(参照記号を持つ)を、今の雛形の値の文字に戻す
export function expand(T, text) {
  return text.replace(TOKEN, (m, kind, key, no) => {
    if (kind === '章') return T.H(key);
    if (kind === '章の名前' || kind === '置き場') return T.by.get(key)?.heading ?? (() => { throw new Error(`雛形に、章「${key}」がない`); })();
    if (kind === '表の見出し') return row(T.head(key));
    if (kind === '表の区切り') return sep(T.head(key).length);
    if (kind === '文') return no == null ? T.txt(key) : T.txt(key).replace('{no}', no);
    throw new Error(`知らない参照記号: ${m}`);
  });
}
// 雛形の文書を、行に分けて、参照記号に置き換える。返すのは、表 template_doc_line に入れる行と、参照記号に置き換えた箇所の数
export function tokenizeDoc(db, form, doc) {
  const T = loadTemplate(db, form); const L = doc.split('\n'); const secs = T.sec.filter((x) => x.doc === 'SKILL.md' && x.level > 0); const stat = { 章: 0, 章の名前: 0, 置き場: 0, 表の見出し: 0, 表の区切り: 0, 文: 0 };
  const isPhases = (x) => x.content === 'phase の並び'; const starts = (x, line) => (isPhases(x) ? line.startsWith(`${T.H(x.section_key)} 1 `) : line === T.H(x.section_key));
  const first = L.findIndex((line) => starts(secs[0], line)); if (first < 0) throw new Error(`雛形の文書に、最初の章の見出し ${T.H(secs[0].section_key)} がない`);
  const end = L.findIndex((line, i) => i > first && /^````$/.test(line)); if (end < 0) throw new Error('雛形の本文の終わり(````)がない');
  // 章のかたまりの始まりの行を決める。章は、雛形の並び順で 1 回ずつ出る
  const startOf = new Map(); let from = first; for (const x of secs) { const at = L.findIndex((line, i) => i >= from && i < end && starts(x, line)); if (at < 0) throw new Error(`雛形の文書に、章 ${x.section_key} の見出しがない`); startOf.set(x.section_key, at); from = at + 1; }
  const ownerAt = (i) => { let key = null; for (const x of secs) if (startOf.get(x.section_key) <= i) key = x.section_key; return key; };
  const multi = [...T.text].filter(([, v]) => v.includes('\n')); const single = [...T.text].filter(([k, v]) => !v.includes('\n') && !v.includes('{no}') && v.startsWith('- '));
  const numbered = [...T.text].filter(([, v]) => v.includes('{no}')).map(([k, v]) => [k, ...v.split('{no}')]);
  const slot = T.sec.find((x) => x.content === '章の中の箇条書き'); const names = secs.filter((x) => !isPhases(x)).sort((a, b) => b.heading.length - a.heading.length);
  const out = []; const push = (i, text) => { const part = i < first ? 1 : i < end ? 2 : 3; out.push({ part, section_key: part === 2 ? ownerAt(i) : null, text }); };
  for (let i = 0; i < L.length; i++) {
    let line = L[i]; const part2 = i >= first && i < end; const key = part2 ? ownerAt(i) : null;
    const m = part2 ? multi.find(([, v]) => v.split('\n').every((x, k) => L[i + k] === x)) : null;
    if (m) { push(i, `⟪文:${m[0]}⟫`); stat.文++; i += m[1].split('\n').length - 1; continue; }
    if (part2 && secs.some((x) => !isPhases(x) && line === T.H(x.section_key))) { push(i, `⟪章:${secs.find((x) => line === T.H(x.section_key)).section_key}⟫`); stat.章++; continue; }
    if (part2 && T.cols.has(key) && line === row(T.head(key))) { push(i, `⟪表の見出し:${key}⟫`); stat.表の見出し++; continue; }
    if (part2 && T.cols.has(key) && line === sep(T.head(key).length) && out.at(-1)?.text === `⟪表の見出し:${key}⟫`) { push(i, `⟪表の区切り:${key}⟫`); stat.表の区切り++; continue; }
    const s1 = part2 ? single.find(([, v]) => line === v) : null; if (s1) { push(i, `⟪文:${s1[0]}⟫`); stat.文++; continue; }
    const n1 = part2 ? numbered.find(([, a, b]) => line.startsWith(a) && line.endsWith(b) && line.length > a.length + b.length) : null;
    if (n1) { push(i, `⟪文:${n1[0]}|no=${line.slice(n1[1].length, line.length - n1[2].length)}⟫`); stat.文++; continue; }
    if (part2 && slot && line === `- ${slot.heading}:`) { push(i, `- ⟪置き場:${slot.section_key}⟫:`); stat.置き場++; continue; }
    // 文の中の、かぎかっこで囲んだ章の名前
    for (const x of names) line = line.split(`「${x.heading}」`).map((seg, k, arr) => { if (k < arr.length - 1) stat.章の名前++; return seg; }).join(`「⟪章の名前:${x.section_key}⟫」`);
    push(i, line);
  }
  return { rows: out, stat, lines: L.length - (doc.endsWith('\n') ? 1 : 0) };
}
export function importDoc(db, form, doc) {
  const { rows, stat, lines } = tokenizeDoc(db, form, doc); db.prepare('DELETE FROM template_doc_line WHERE form = ?').run(form); const seq = {};
  const ins = db.prepare('INSERT INTO template_doc_line(form, part, section_key, seq, text) VALUES(?,?,?,?,?)');
  for (const r of rows) ins.run(form, r.part, r.section_key, (seq[r.part] = (seq[r.part] ?? 0) + 1), r.text);
  return { stat, lines, rows: rows.length };
}
// 雛形の文書を、DB から書き出す。章のかたまりは、今の雛形の章の並び順で出す
export function exportDoc(db, form) {
  const T = loadTemplate(db, form);
  const lines = q(db, `SELECT d.text FROM template_doc_line d LEFT JOIN template_section s ON s.form = d.form AND s.section_key = d.section_key WHERE d.form = ? ORDER BY d.part, CASE WHEN d.part = 2 THEN s.seq ELSE 0 END, d.seq`, form);
  return lines.map((r) => expand(T, r.text)).join('\n');
}
