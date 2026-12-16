#!/usr/bin/env node
// 目的: step 6-1 で、決定の選択と決定の候補と、既にある DESIGN.mdの決定の記録.md と、一時フォルダの既にある DESIGN.md.json、source-<番号>.json、rule-<番号>.json、rules-<番号>.json から、DESIGN.md を AI の判断なしに作れる決定の記録(章「値」「部品」と、決まった形の章)の全文を組み立て、読み直して確かめ、一時フォルダに書く。同じトークンと同じ部品の決定は D 番号を保って書き換え、新しい決定は最も大きい番号の次から振り、今の画面の見た目の現状調査結果にない決定はそのまま残し、選びを外した決定の行は消し、作りが 1 つのまとまりに移った作りの前の区分の行は消さずに残す。プロジェクトの直下の記録と同じ中身のときは、書く一覧を空にする
// 引数: "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<一時フォルダのパス>" ["<決めた日 YYYY-MM-DD。テストのときだけ>"]
// 読むもの: <一時フォルダのパス>/決定の候補.json、既にある DESIGN.md.json、source-<番号>.json、rule-<番号>.json、rules-<番号>.json、<結果のフォルダ>/決定の選択.json、<プロジェクトのフォルダ>/DESIGN.mdの決定の記録.md(あるときだけ)
// 書くもの: <一時フォルダのパス>/DESIGN.mdの決定の記録.md(前の記録にある、決まった形の章のほかの章は、後ろにそのまま残す)、書く一覧.json({"書く一覧": [{"書くパス", "一時フォルダの中のパス"}], "上書きするパス": [...]})。標準出力に JSON の 1 行(値と部品の行の件数、規則の件数、上書きするパス)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた(プロジェクトの直下に同じ名前のファイルがない)。3 は書いた(プロジェクトの直下の記録を上書きする)。4 は書いた(プロジェクトの直下の記録と中身が同じで、書く一覧が空)。1 は選択の版か印か中身が合わないか、組み立てた記録の読み直しが決定と食い違う。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeSpan, parseDecisions } from './read-decisions.mjs';
import { canonical, fnv, redoText, selectionProblems, sha12, targetsOf, CANDIDATES_NAME, REMAKE, RECORD_NAME, SELECTION_NAME } from './choices.mjs';
import { CHAPTERS, componentRule, frontTokensOf, parseRecord, PREFIXES, recordProblems, renderChapters, SECTION_PREFIX, splitChapters } from './decision-record.mjs';
import { EXISTING_NAME } from './read-existing-design.mjs';
import { isRejected, norm } from './check-extracted-rules.mjs';
import ruleDocument from './read-rule-document.js';

const { quoteText } = ruleDocument;
export const LIST_NAME = '書く一覧.json';

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const oneLine = (s) => String(s ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();
const pad2 = (n) => String(n).padStart(2, '0');
// 根拠の引用は、逆引用符と、行の終わりの目印「。決めた日」を持たない形にする。
const quoteOf = (s) => oneLine(s).replace(/`/g, "'").replace(/。決めた日/g, '. 決めた日');
const evidence = (p) => (p ? `${p.file}:${p.line} \`${quoteOf(p.quote)}\`` : 'なし');

export function valueLine(d) {
  return `- ${d.id}: ${d.role}(${d.token})は \`${d.value}\` とする。根拠: ${d.evidence}(使われた回数 ${d.count})。決めた日: ${d.date}。`;
}

export function partLine(d) {
  const of = (k) => d.builds.filter((b) => b.kind === k).map((b) => codeSpan(b.build)).join('、') || 'なし';
  const list = d.builds.filter((b) => b.kind === '基本' || b.kind === '変種').map((b) => `${codeSpan(b.build)}(${b.kind})`).join('、');
  const head = list ? `${list} のどれかの作りにしなければならない` : '使う作りがない';
  return `- ${d.id}: ${d.tag} の部品 ${d.group}は、${head}(画面専用: ${of('画面専用')}、使わない: ${of('使わない')})。根拠: ${d.evidence}。決めた日: ${d.date}。`;
}

// 章の本文の行のうち、D 番号の行を、replace で置き換える(null は消す)。章がないときは作り、追加する行は章の終わりに置く。
function updateSection(lines, title, replace, added) {
  let start = lines.findIndex((l) => l.trimEnd() === `## ${title}`);
  if (start < 0) {
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push('', `## ${title}`, '');
    start = lines.length - 2;
  }
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l));
  if (end < 0) end = lines.length;
  const body = lines.slice(start + 1, end).flatMap((l) => {
    const m = l.match(/^- (D\d+): /);
    if (!m || !replace.has(m[1])) return [l];
    return replace.get(m[1]) === null ? [] : [replace.get(m[1])];
  }).filter((l) => l !== '');
  return [...lines.slice(0, start + 1), '', ...body, ...added, '', ...lines.slice(end)];
}

// 章「値」と章「部品」の全文(題名つき)を作る。前の記録の、この 2 章以外の章は引き継がない(決まった形の章は、毎回、今の入力から作り直す)。
export function buildRecord(candidates, sel, oldText, date) {
  const old = oldText ? parseDecisions(oldText) : { values: [], parts: [] };
  const oldChapters = oldText ? splitChapters(oldText).chapters : new Map();
  let last = Math.max(0, ...[...(oldText ?? '').matchAll(/^- D(\d+): /gm)].map((m) => Number(m[1])));
  const nextId = () => `D${++last}`;
  const valueLines = new Map();
  const partLines = new Map();
  const values = [];
  const parts = [];
  const added = { 値: [], 部品: [] };
  // 候補にある値と部品の前の決定は、選びで置き換えるので、いったんすべて消す印を付ける。
  for (const v of candidates.values) for (const id of v.from) valueLines.set(id, null);
  // 作りが 1 つのまとまりに移った作りの前の区分は、次の回が引き継げるように、決定の記録に残す(candidates.drop の行は消さない)。
  for (const g of candidates.parts) { const m = g.from.match(/^決定の記録 (D\d+)$/); if (m) partLines.set(m[1], null); }
  const chosen = candidates.values.flatMap((v) => v.candidates.find((c) => c.id === sel['値'][v.key])?.tokens ?? []);
  for (const { token, role, value, place, count } of chosen) {
    const prev = old.values.find((d) => d.token === token && !values.some((x) => x.id === d.id));
    const id = prev?.id ?? nextId();
    const kept = prev && prev.value === value && prev.role === role;
    const d = { id, role, token, value, evidence: evidence(place), count, date };
    values.push(d);
    // 値と役割が変わらない決定は、決めた日と根拠を変えないように、前の行をそのまま残す。
    if (kept) valueLines.delete(id);
    else if (prev) valueLines.set(id, valueLine(d));
    else added.値.push(valueLine(d));
  }
  for (const g of candidates.parts) {
    const kinds = sel['部品'][g.id] ?? {};
    const adopted = g.variants.filter((v) => kinds[v.id] && kinds[v.id] !== '使わない');
    // 使わない作りも、次の回が前の区分を引き継げるように、決定の記録に書く。
    const order = { 基本: 0, 変種: 1, 画面専用: 2, 使わない: 3 };
    const fromId = g.from.match(/^決定の記録 (D\d+)$/)?.[1];
    const prev = old.parts.find((d) => d.id === fromId);
    // 作り 1 つのまとまりに移った作りは、前の区分のまま行に残す(moved: true)。部品の規則には入れない。
    const carried = (g.moved ?? []).map((name) => prev?.builds.find((b) => b.build === name)).filter(Boolean).map((b) => ({ build: b.build, kind: b.kind, moved: true }));
    const builds = [...g.variants.filter((v) => kinds[v.id]).map((v) => ({ build: v.build, kind: kinds[v.id] })), ...carried].sort((a, b) => order[a.kind] - order[b.kind]);
    if (builds.length === 0) continue;
    const id = prev?.id ?? nextId();
    const base = adopted.find((v) => kinds[v.id] === '基本');
    const d = { id, tag: String(g.tag).toLowerCase(), group: g.id, builds, evidence: evidence((base ?? g.variants[0]).place), date };
    parts.push(d);
    const key = (bs) => bs.map((b) => `${b.kind}:${b.build}`).sort().join('|');
    if (prev && prev.group === g.id && key(prev.builds) === key(builds)) partLines.delete(id);
    else if (prev) partLines.set(id, partLine(d));
    else added.部品.push(partLine(d));
  }
  // ほかのまとまりにまとめられた決定(今の画面の見た目の現状調査結果にある作りがすべて今の決定にある)の行は消す。同じ作りが 2 つの行に残らないようにする。
  const written = new Set(parts.flatMap((d) => d.builds.map((b) => b.build)));
  const present = new Set(candidates.parts.flatMap((g) => g.variants.map((v) => v.build)));
  for (const d of old.parts) {
    const now = d.builds.filter((b) => present.has(b.build));
    if (!partLines.has(d.id) && !parts.some((p) => p.id === d.id) && now.length && now.every((b) => written.has(b.build))) partLines.set(d.id, null);
  }
  let lines = ['# DESIGN.mdの決定の記録', '', '## 値', '', ...(oldChapters.get('値') ?? '').split('\n'), '', '## 部品', '', ...(oldChapters.get('部品') ?? '').split('\n'), ''];
  lines = updateSection(lines, '値', valueLines, added.値);
  lines = updateSection(lines, '部品', partLines, added.部品);
  const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n*$/, '\n');
  return { text, values, parts };
}

// 書いた記録を読み直して、決定がそのまま読めるかを確かめる。違う点の一覧を返す。
export function unreadable(text, values, parts) {
  const r = parseDecisions(text);
  const out = [];
  for (const d of values) {
    const x = r.values.find((v) => v.id === d.id);
    if (!x || x.token !== d.token || x.value !== d.value || x.role !== d.role) out.push(d.id);
  }
  for (const d of parts) {
    const x = r.parts.find((p) => p.id === d.id);
    const key = (bs) => bs.map((b) => `${b.kind}:${b.build}`).sort().join('|');
    if (!x || x.group !== d.group || key(x.builds) !== key(d.builds)) out.push(d.id);
  }
  return out;
}

// ルールの文書が 2 つ以上のファイルを持つとき、出典の番号と引用の間に置く相対パス。
export function relativeOf(doc, file) {
  const files = (doc.texts ?? []).map((t) => t.file);
  if (files.length < 2 || !file) return '';
  let base = path.dirname(files[0]);
  while (files.some((f) => path.relative(base, f).startsWith('..'))) base = path.dirname(base);
  return path.relative(base, file).split(path.sep).join('/');
}

// 引用を含むファイル(読んだファイルのうち、本文に引用の字があるもの)の相対パス。見つからないときと、ファイルが 1 つのときは空。
function fileOfQuote(doc, quote) {
  const key = norm(quote);
  const hit = (doc.texts ?? []).find((t) => norm(t.text).includes(key));
  return hit ? relativeOf(doc, hit.file) : '';
}

const labelOf = (doc, c) => `${relativeOf(doc, c.file) || path.basename(String(c.file).replace(/[?#].*$/, '')) || 'ページ'}:${c.line}`.replace(/\s/g, '%20');

// 一時フォルダの、ルールの文書ごとの結果から、章「規則」などの元になるデータを作る。
export function assemble({ projectName, candidates, existing, docs, parts }) {
  let next = Math.max(0, ...existing.出典.map((s) => Number(s.id.slice(1))));
  const idFor = (location) => existing.出典.find((s) => s.location === location)?.id ?? `S${++next}`;
  const sources = docs.map((d) => ({ id: idFor(d.source.出典の場所), title: oneLine(d.source.題名), location: d.source.出典の場所, version: d.source.version, state: d.source.状態 }));
  const recordSource = { id: idFor(RECORD_NAME), title: 'DESIGN.mdの決定の記録', location: RECORD_NAME, version: 'なし', state: '決定の記録' };
  sources.push(recordSource);

  const counters = { ...existing.最大 };
  for (const p of PREFIXES) counters[p] ??= 0;
  const rules = [];
  const removed = [];
  const excluded = [];
  const sentences = [];
  const tokens = [];
  const overview = [];
  docs.forEach((d, at) => {
    const sid = sources[at].id;
    if (!d.result || !d.doc) return;
    const byNumber = new Map((d.doc.candidates ?? []).map((c) => [c.番号, c]));
    const matched = new Set();
    for (const r of d.result.規則) {
      const prefix = SECTION_PREFIX[r.置く節];
      const list = r.番号.map((n) => byNumber.get(n)).filter(Boolean);
      const own = list.find((c) => !isRejected(c.text, d.result)) ?? list[0];
      const quote = own ? quoteText(own.text) : oneLine(r.引用);
      const old = d.source.既にある番号 ? existing.規則.find((e) => !e.removed && !matched.has(e) && e.prefix === prefix && e.source === d.source.既にある番号 && norm(e.quote) === norm(quote)) : null;
      if (old) matched.add(old);
      const number = old ? old.number : ++counters[prefix];
      const rejected = list.filter((c) => c !== own).map((c) => ({ source: sid, file: relativeOf(d.doc, c.file), quote: quoteText(c.text), reason: (d.result.食い違う決まりの組 ?? []).find((p) => norm(c.text).includes(norm(p.採らなかった側の引用)) || norm(p.採らなかった側の引用).includes(norm(c.text)))?.理由 ?? '食い違う決まりの採らなかった側' }));
      const id = `${prefix}-${pad2(number)}`;
      rules.push({ prefix, number, text: oneLine(r.規則の文), source: sid, file: own ? relativeOf(d.doc, own.file) : '', quote, weight: r.重さ, place: r.確かめる場所, pass: oneLine(r.合格の例), fail: oneLine(r.違反の例), tokens: r.トークン, origin: old ? `既にある規則 ${id}` : '新規', rejected });
      for (const c of list) sentences.push({ kind: '規則', label: labelOf(d.doc, c), quote: quoteText(c.text), where: id });
    }
    for (const r of d.result.入れなかった決まり) {
      const list = (r.番号 ?? []).map((n) => byNumber.get(n)).filter(Boolean);
      if (list.length === 0) excluded.push({ source: sid, file: '', quote: oneLine(r.引用), reason: oneLine(r.理由) });
      for (const c of list) {
        excluded.push({ source: sid, file: relativeOf(d.doc, c.file), quote: quoteText(c.text), reason: oneLine(r.理由) });
        sentences.push({ kind: '入れなかった決まり', label: labelOf(d.doc, c), quote: quoteText(c.text), where: '入れなかった決まり' });
      }
    }
    const listed = new Set(d.result.トークンの定義.map((t) => t.名前));
    for (const t of d.result.トークンの定義) tokens.push({ name: t.名前, value: t.値, source: sid, file: fileOfQuote(d.doc, t.引用), quote: oneLine(t.引用) });
    // 前の文書の front matter のトークンは、決定的に読めるので、実行者が挙げなかった名前も、すべて足りるように書く。
    for (const t of d.doc.texts ?? []) for (const f of frontTokensOf(t.text)) if (!listed.has(f.name)) { listed.add(f.name); tokens.push({ name: f.name, value: f.value, source: sid, file: relativeOf(d.doc, t.file), quote: f.line }); }
    for (const o of d.result['Overview の文']) overview.push({ source: sid, file: fileOfQuote(d.doc, o.引用), text: oneLine(o.引用) });
    // 版が変わった出典の、新しい版にない決まりの規則は、消す。
    if (d.source.状態 === '版更新') for (const e of existing.規則) if (!e.removed && e.source === d.source.既にある番号 && !matched.has(e)) removed.push(`${e.prefix}-${pad2(e.number)}`);
  });

  // 部品の決定ごとの規則。同じまとまりの番号を持つ既にある規則は、番号を保つ。
  const dropGroups = new Set((candidates.drop ?? []).map((x) => x.group));
  for (const p of parts) {
    if (!p.builds.some((b) => b.kind !== '使わない' && !b.moved)) continue;
    const c = componentRule(p);
    const old = existing.規則.find((e) => e.prefix === 'Components' && !e.removed && e.group === p.group);
    const number = old ? old.number : ++counters.Components;
    rules.push({ prefix: 'Components', number, text: c.text, source: recordSource.id, file: '', quote: `${p.id}: ${p.tag} の部品 ${p.group}`, weight: '直す', place: 'コード', pass: c.pass, fail: c.fail, tokens: [], origin: `部品の決定 ${p.id}`, rejected: [] });
  }
  for (const e of existing.規則) if (e.prefix === 'Components' && !e.removed && dropGroups.has(e.group)) removed.push(`Components-${pad2(e.number)}`);
  rules.sort((a, b) => PREFIXES.indexOf(a.prefix) - PREFIXES.indexOf(b.prefix) || a.number - b.number);

  const read = docs.map((d) => d.source).filter((s) => s.状態 !== '作り直さない' || s.雛形 === '作り直さない');
  const titles = [...new Set(read.map((s) => oneLine(s.題名)))];
  const name = existing.name ?? projectName;
  const tpl = docs.findIndex((d) => d.source.雛形 === '使う' || d.source.雛形 === '作り直さない');
  const template = tpl < 0 ? null : { state: docs[tpl].source.雛形, source: sources[tpl].id, location: docs[tpl].source.出典の場所, version: docs[tpl].source.version };
  return {
    project: { name, description: existing.description ?? (titles.length ? `${titles.join('、')}を元にした、${name} の画面のデザインの決まり` : `${name} の画面のデザインの決まり`), overview },
    sources,
    existing: { form: existing.形, sources: existing.出典, max: existing.最大, sha256: existing.sha256 ?? 'なし' },
    tokens,
    rules,
    removed: [...new Set(removed)],
    excluded,
    sentences,
    template,
    max: counters,
  };
}

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

// 一時フォルダの source-<番号>.json があるルールの文書を、番号の順に集める。
export function collectDocs(tmp) {
  const numbers = fs.readdirSync(tmp).map((f) => f.match(/^source-(\d+)\.json$/)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
  return numbers.map((n) => {
    const doc = path.join(tmp, `rule-${n}.json`);
    const res = path.join(tmp, `rules-${n}.json`);
    return { number: n, source: readJson(path.join(tmp, `source-${n}.json`)), doc: fs.existsSync(doc) ? readJson(doc) : null, result: fs.existsSync(res) ? readJson(res) : null };
  });
}

export function write(project, result, tmp, date) {
  let buf;
  let candidates;
  let sel;
  let existing;
  try {
    buf = fs.readFileSync(path.join(tmp, CANDIDATES_NAME));
    candidates = JSON.parse(buf);
    sel = JSON.parse(fs.readFileSync(path.join(result, SELECTION_NAME), 'utf8'));
    existing = readJson(path.join(tmp, EXISTING_NAME));
  } catch (e) {
    throw new Stop(2, `決定の候補か選択か既にある DESIGN.md.json を読めない(${e.code ?? 'JSON の形でない'})。`, REMAKE);
  }
  const wrong = selectionProblems(candidates, sel);
  if (sel['版'] !== sha12(buf) || sel['確かめの印'] !== fnv(canonical(sel)) || wrong.length > 0) throw new Stop(1, '選択の版か確かめの印か中身が、決定の候補と合わない。', redoText(result, targetsOf(candidates, wrong)));
  const recordPath = path.join(project, RECORD_NAME);
  const oldText = fs.existsSync(recordPath) ? fs.readFileSync(recordPath, 'utf8') : null;
  const r = buildRecord(candidates, sel, oldText, date);
  const bad = unreadable(r.text, r.values, r.parts);
  if (bad.length > 0) throw new Stop(1, `書く決定の記録の ${bad.join('、')} の行が、決めた形で読み直せない。`, redoText(result, [...r.values.filter((d) => bad.includes(d.id)).map((d) => `値 ${d.value}(${d.role})`), ...r.parts.filter((d) => bad.includes(d.id)).map((d) => `部品 ${d.group}`)]));
  const data = assemble({ projectName: path.basename(path.resolve(project)), candidates, existing, docs: collectDocs(tmp), parts: r.parts });
  // 決めた章のほかの章(人が書いたメモなど)は、決めた章の後ろに、そのまま残す。
  const kept = oldText ? [...splitChapters(oldText).chapters].filter(([name]) => !CHAPTERS.includes(name)).map(([name, body]) => `## ${name}\n\n${body}\n`) : [];
  const text = `${r.text}\n${renderChapters(data)}${kept.length ? `\n${kept.join('\n')}` : ''}`.replace(/\n{3,}/g, '\n\n');
  const problems = recordProblems(parseRecord(text));
  if (problems.length > 0) throw new Stop(1, `組み立てた決定の記録が、決めた形と合わない(${problems.slice(0, 10).join('。')})。`, redoText(result, problems.flatMap((p) => {
    const m = p.match(/規則 ([A-Za-z]+)-(\d+)/);
    const hit = m && data.rules.find((x) => x.prefix === m[1] && x.number === Number(m[2]));
    return hit ? [`文「${hit.quote}」`] : [];
  })));
  const staged = path.join(tmp, RECORD_NAME);
  fs.writeFileSync(staged, text);
  const same = oldText === text;
  const list = same ? [] : [{ 書くパス: recordPath, 一時フォルダの中のパス: staged }];
  const overwrite = !same && oldText !== null ? [recordPath] : [];
  fs.writeFileSync(path.join(tmp, LIST_NAME), JSON.stringify({ 書く一覧: list, 上書きするパス: overwrite }, null, 2) + '\n');
  return { 値と部品の行: r.values.length + r.parts.length, 規則: data.rules.length, 残した章: kept.length, 上書きするパス: overwrite, 変更なし: same };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length < 3 || argv.length > 4) return stop(2, 'write-decisions.mjs の引数の数が違う。', 'node "<SKILL.md があるフォルダ>/scripts/write-decisions.mjs" "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<一時フォルダのパス>" の形で、もう一度実行する。');
  const d = new Date();
  const today = argv[3] ?? `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  try {
    const r = write(path.resolve(argv[0]), argv[1], argv[2], today);
    process.stdout.write(JSON.stringify(r) + '\n');
    return r.変更なし ? 4 : r.上書きするパス.length > 0 ? 3 : 0;
  } catch (e) {
    if (e instanceof Stop) return stop(e.code, e.reason, e.next);
    return stop(2, `write-decisions.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '一時フォルダと結果のフォルダに書けるかを確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
