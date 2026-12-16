#!/usr/bin/env node
// 目的: step 5-5 で、決定の選択と決定の候補と、既にある DESIGN.mdの決定の記録.md から、結果のフォルダに 決定の記録の下書きと、DESIGN.md の下書きが使う 決定.json を書く。同じトークンと同じ部品の決定は D 番号を保って書き換え、新しい決定は最も大きい番号の次から振り、今の画面の見た目の現状調査結果にない決定はそのまま残し、選びを外した決定の行は消し、作りが 1 つのまとまりに移った作りの前の区分の行は消さずに残す。章「## 値」と「## 部品」のほかの行と章は残す
// 引数: "<プロジェクトのフォルダ>" "<結果のフォルダ>" ["<決めた日 YYYY-MM-DD。テストのときだけ>"]
// 読むもの: <結果のフォルダ>/決定の候補.json、決定の選択.json、<プロジェクトのフォルダ>/DESIGN.mdの決定の記録.md(あるときだけ)
// 書くもの: <結果のフォルダ>/DESIGN.mdの決定の記録.md、決定.json({"値": [{id, role, token, value}], "部品": [{id, tag, group, builds, 規則の塊}], "版": 決定の記録の下書きの sha256})。標準出力に JSON の 1 行(値と部品の行の件数、版)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は選択の版か印か中身が合わないか、書いた記録を読み直すと決定と違う。2 は呼び出しの誤りか、読めないか書けない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeSpan, parseDecisions } from './read-decisions.mjs';
import { canonical, fnv, selectionProblems, sha12,CANDIDATES_NAME, RECORD_NAME, SELECTION_NAME } from './choices.mjs';

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const AGAIN = 'このスキルをもう一度実行して、選び直す。';
const oneLine = (s) => String(s ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();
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

// 部品の決定 1 件を、DESIGN.md の規則の塊にする。実行者は、山かっこの 2 つの番号だけを埋める。合格の例は、generating-design-system-html が開きタグの作りで部品に結び付けられる形にする。
export function ruleBlock(d) {
  d = { ...d, builds: d.builds.filter((b) => b.kind !== '使わない') };
  const [tag, ...classes] = d.builds[0].build.split('.');
  const open = classes.length ? `<${tag} class="${classes.join(' ')}">` : `<${tag}>`;
  return [
    `### Components-<規則の番号>: ${d.tag} の部品 ${d.group} は、${d.builds.map((b) => codeSpan(b.build)).join('、')} のどれかの作りにする`,
    `- 出典: S<出典の番号> 「${d.id}: ${d.tag} の部品 ${d.group}」`,
    '- 重さ: 直す',
    '- 確かめる場所: コード',
    `- 合格の例: ${codeSpan(open)}`,
    `- 違反の例: \`<${tag} style="color:red">\``,
  ].join('\n');
}

// 章の本文の行のうち、D 番号の行を、replace で置き換える(null は消す)。章がないときは作り、足す行は章の終わりに置く。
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

export function buildRecord(candidates, sel, oldText, date) {
  const old = oldText ? parseDecisions(oldText) : { values: [], parts: [] };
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
    // 作り 1 つのまとまりに移った作りは、前の区分のまま行に残す(moved: true)。部品の規則と 決定.json には入れない。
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
  let lines = (oldText ?? '# DESIGN.mdの決定の記録\n').split(/\r?\n/);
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

export function write(project, result, date) {
  let buf;
  let candidates;
  let sel;
  try {
    buf = fs.readFileSync(path.join(result, CANDIDATES_NAME));
    candidates = JSON.parse(buf);
    sel = JSON.parse(fs.readFileSync(path.join(result, SELECTION_NAME), 'utf8'));
  } catch (e) {
    throw new Stop(2, `決定の候補か選択を読めない(${e.code ?? 'JSON の形でない'})。`, AGAIN);
  }
  if (sel['版'] !== sha12(buf) || sel['確かめの印'] !== fnv(canonical(sel)) || selectionProblems(candidates, sel).length > 0) throw new Stop(1, '選択の版か確かめの印か中身が、決定の候補と合わない。', AGAIN);
  const recordPath = path.join(project, RECORD_NAME);
  const oldText = fs.existsSync(recordPath) ? fs.readFileSync(recordPath, 'utf8') : null;
  const r = buildRecord(candidates, sel, oldText, date);
  const bad = unreadable(r.text, r.values, r.parts);
  if (bad.length > 0) throw new Stop(1, `書く決定の記録の ${bad.join('、')} の行が、決めた形で読み直せない。`, '役割、値、作りに、括弧や逆引用符がないかを確かめて、選び直す。');
  const version = crypto.createHash('sha256').update(r.text).digest('hex');
  fs.writeFileSync(path.join(result, RECORD_NAME), r.text);
  const summary = { 値: r.values.map(({ id, role, token, value }) => ({ id, role, token, value })), 部品: r.parts.filter((d) => d.builds.some((b) => b.kind !== '使わない' && !b.moved)).map(({ id, tag, group, builds: all }) => { const builds = all.filter((b) => b.kind !== '使わない' && !b.moved); return { id, tag, group, builds, 規則の塊: ruleBlock({ id, tag, group, builds }) }; }), 版: version };
  fs.writeFileSync(path.join(result, '決定.json'), JSON.stringify(summary, null, 2) + '\n');
  return { 値: r.values.length, 部品: r.parts.length, 版: version };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length < 2 || argv.length > 3) return stop(2, 'write-decisions.mjs の引数の数が違う。', 'node "<SKILL.md があるフォルダ>/scripts/write-decisions.mjs" "<プロジェクトのフォルダ>" "<結果のフォルダ>" の形で、もう一度実行する。');
  const d = new Date();
  const today = argv[2] ?? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  try {
    process.stdout.write(JSON.stringify(write(path.resolve(argv[0]), argv[1], today)) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof Stop) return stop(e.code, e.reason, e.next);
    return stop(2, `write-decisions.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダに書けるかを確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
