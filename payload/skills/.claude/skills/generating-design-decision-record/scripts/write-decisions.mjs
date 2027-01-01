#!/usr/bin/env node
// 目的: step 6-1 と step 6-3 で、決定の選択(形のファイルとつながりの一覧で確かめる)と、承認の記録の承認と、決定の候補と、既にある DESIGN.mdの決定の記録.json と、一時フォルダの既にある DESIGN.md.json、source-<番号>.json、rule-<番号>.json、rules-<番号>.json から、DESIGN.md を AI の判断なしに作れる決定の記録(JSON。形は ../共通/references/DESIGN.mdの決定の記録.schema.json)の全文を組み立て、一時フォルダの 決定の記録の組み立て.json に書いて、形のファイルとつながりの一覧で確かめる。--write を渡したときだけ、プロジェクトの直下の最終の置き場に直接書く(一時フォルダに作って写さない)。同じトークンと同じ作りの決定と、同じ使いみちの画面に出た見た目の決定(選んだ見た目を、規則の文と一緒に書く)は決定の番号を保って書き換え、新しい決定は最も大きい番号の次から振り、今の画面の見た目の現状調査結果の番号を指せない前の決定は外し、作りが 1 つのまとまりに移った決定の前の区分は、今のまとまりの番号に直して残す。プロジェクトの直下の記録と同じ中身のときは、書かない
// 引数: "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<一時フォルダのパス>" ["<決めた日 YYYY-MM-DD。テストのときだけ>"] [--write]
// 読むもの: <一時フォルダのパス>/決定の候補.json、既にある DESIGN.md.json、source-<番号>.json、rule-<番号>.json、rules-<番号>.json、<結果のフォルダ>/決定の選択.json と 承認の記録.json、<プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json(あるときだけ)、<一時フォルダのパス>/画面の見た目の現状調査結果の場所.json が指す 画面の見た目の現状調査結果.json、根拠が指す画面のファイル、references/ の 決定の選択.schema.json と 決定の選択.つながり.json と DESIGN.mdの決定の記録.schema.json と DESIGN.mdの決定の記録.つながり.json と 承認の記録.schema.json と 決定の候補.schema.json と 既にあるDESIGN.md.schema.json と ルールの文書の出典.schema.json と ルールの文書の読み取り.schema.json と 決まりの取り出しの結果.schema.json と 画面の見た目の現状調査結果の場所.schema.json(read-decisions.mjs 経由)
// 書くもの: <一時フォルダのパス>/決定の記録の組み立て.json。--write のときだけ、<プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json。標準出力に JSON の 1 行(値と部品の決定の件数、規則の件数、上書きするパス、変更なしか、書いたか)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は組み立てた(プロジェクトの直下に同じ名前のファイルがない。--write のときは、新しく書いたか、上書きした)。3 は組み立てた(プロジェクトの直下の記録と中身が同じで、書かない)。4 は組み立てた(プロジェクトの直下の記録を上書きするので、承認が要る。--write のときは出さない)。1 は選択の形かつながりか版か確認用のコードか中身が合わないか、組み立てた記録が形かつながりか決まった形と食い違う。2 は呼び出しの誤りか、読めないか書けない。5 は今の選択の承認が、承認の記録にない
// 2 つ以上の step が使う理由: 引数の違い
import fs from 'node:fs';
import path from 'node:path';
import { evidenceHolds, migrateRecord, parseDecisions, shapeLines, shapeLinesMigrated, readPlace, readTemp, linkedLines, selectionStop } from './read-decisions.mjs';
import { candidateOf, canonical, fnv, kindsByGroup, redoText, rerunText, selectionFaults, sha64, valuesByRole, CANDIDATES_NAME, REMAKE, RECORD_NAME, SELECTION_NAME } from './choices.mjs';
import { readApprovals } from './approval-record.mjs';
import { componentRule, componentSource, frontTokensOf, lookRule, lookSource, PREFIXES, recordProblems, renderRecord, SECTION_PREFIX } from './decision-record.mjs';
import { norm } from './rule-examples.mjs';
import ruleDocument from './read-rule-document.js';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const { quoteText } = ruleDocument;

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
// 外れの行があるときは止まる。合否と、行の先頭 count 件を持つ文は、決まり 決まり/まとめ.sql/つながりの行.sql が決める
function stopOnLines(lines, 場面, head, count, next) {
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(import.meta.dirname, '決まり/まとめ.sql/つながりの行.sql'), inputs: { 読み: { 中身: { 行: lines, 誤り: null, 頭: head, 件: count, 場面 } } } });
  if (p) throw new Stop(p.終了, 出す物.文, p.直し方 || next());
}
// 1 行に書く値にするため、改行とその前後の空白を 1 つの空白にする
const oneLine = (s) => String(s ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();
const pad2 = (n) => String(n).padStart(2, '0');
// 根拠の組。出現がないときは null。
const evidence = (p) => (p ? { file: p.file, line: p.line, quote: oneLine(p.quote) } : null);

// 前の記録(値の決定と部品の決定)と、今の選択から、全件の値の決定と部品の決定を作る。前の決定の番号(D<番号>)は、同じトークンか、同じ作り(部品の内容の番号)を持つまとまりの決定が保つ。同じ中身の前の決定は、決めた日を変えずに残す。前の決定の根拠は、今の画面のファイルのその行に引用があるとき(holds)はそのまま残し、ないときは、今の出現から作り直す。今の画面の見た目の現状調査結果の番号を指せない前の決定は、決定の記録の番号のつながりを保つため、外す(作りが 1 つのまとまりに移った決定は、前の区分を残すため、今のまとまりの番号に直して残す)。選んだ値と部品の決定は、values と parts に挙げる。
export function buildRecord(candidates, sel, old, date, holds = () => true) {
  const evidenceFor = (prev, place) => (prev && holds({ ファイル: prev.file, 行: prev.line, 引用: prev.quote }) ? prev : evidence(place));
  let last = Math.max(0, ...[...old.values, ...old.parts, ...(old.looks ?? [])].map((d) => Number(d.id.slice(1))));
  const nextId = () => `D${++last}`;
  const values = [];
  const parts = [];
  const chosenValues = valuesByRole(sel);
  const chosen = candidates.values.flatMap((v) => candidateOf(v, chosenValues.get(v.key))?.tokens ?? []);
  for (const { token, role, value, valueNumber, place, count } of chosen) {
    const prev = old.values.find((d) => d.token === token && !values.some((x) => x.id === d.id));
    // 値と値の使いみちが変わらない決定は、決めた日を変えない。
    const kept = prev && prev.value === value && prev.role === role;
    values.push(kept ? { ...prev, valueNumber, evidence: evidenceFor(prev.evidence, place) } : { id: prev?.id ?? nextId(), role, token, value, valueNumber, evidence: evidence(place), count, date });
  }
  const order = { 基本: 0, 変種: 1, 画面専用: 2, 使わない: 3 };
  const kindsOfGroups = kindsByGroup(sel);
  for (const g of candidates.parts) {
    const kinds = kindsOfGroups.get(g.id) ?? new Map();
    const adopted = g.variants.filter((v) => kinds.get(v.id) && kinds.get(v.id) !== '使わない');
    // 使わない作りも、次の回が前の区分を引き継げるように、決定の記録に書く。
    // まとまりの出どころの文「決定の記録 D<番号>」から、前の決定の番号だけを取り出す
    const fromId = g.from.match(/^決定の記録 (D\d+)$/)?.[1];
    const prev = old.parts.find((d) => d.id === fromId);
    // 作り 1 つのまとまりに移った作りは、前の区分のまま残す(moved: true)。部品の規則には入れない。
    const carried = (g.moved ?? []).map((n) => prev?.builds.find((b) => b.number === n)).filter(Boolean).map((b) => ({ ...b, moved: true }));
    // 基本、変種、画面専用、使わないの順に並べ、規則の文が基本の作りから始まるようにする
    const builds = [...g.variants.filter((v) => kinds.get(v.id)).map((v) => ({ build: v.build, tag: v.tag, attr: v.attr ?? null, classes: v.classes, kind: kinds.get(v.id), moved: false, number: v.id })), ...carried].sort((a, b) => order[a.kind] - order[b.kind]);
    if (builds.length === 0) continue;
    const base = adopted.find((v) => kinds.get(v.id) === '基本');
    const d = { id: prev?.id ?? nextId(), tag: String(g.tag).toLowerCase(), groupNumber: g.id, builds, evidence: evidence((base ?? g.variants[0]).place), date };
    // 作りの並びが違っても、同じ区分の組を同じ文字列にして、前の決定と比べる
    const key = (bs) => bs.map((b) => `${b.kind}:${b.number}`).sort().join('|');
    parts.push(prev && prev.groupNumber === g.id && key(prev.builds) === key(builds) ? { ...prev, evidence: evidenceFor(prev.evidence, (base ?? g.variants[0]).place) } : d);
  }
  // 作りが 1 つのまとまりに移った決定は、前の区分を残す。まとまりの番号は、今のまとまりの番号に直す。
  const dropped = (candidates.drop ?? []).map((x) => ({ ...old.parts.find((d) => d.id === x.id), groupNumber: x.group })).filter((d) => d.id)
    .map((d) => ({ ...d, evidence: evidenceFor(d.evidence, candidates.parts.find((g) => g.id === d.groupNumber)?.variants[0]?.place) }));
  // 画面に出た見た目は、使いみちごとに、選んだ見た目 1 件を決定にする(使わないを選んだ使いみちは、決定にしない)。同じ使いみちで同じ見た目の前の決定は、決定の番号と決めた日を変えずに残す。
  const looks = [];
  for (const l of candidates.looks ?? []) {
    const picked = (sel['画面に出た見た目'] ?? []).find((e) => e['使いみち'] === l.use)?.['見た目の番号'];
    const o = picked ? l.options.find((x) => x.id === picked) : null;
    if (!o) continue;
    const prev = (old.looks ?? []).find((d) => d.use === l.use && !looks.some((x) => x.id === d.id));
    looks.push(prev && prev.number === o.id ? prev : { id: prev?.id ?? nextId(), use: l.use, std: l.std, tag: o.tag, attr: o.attr, classes: o.classes, build: o.build, number: o.id, look: o.look, count: o.count, screens: o.screens, css: o.css, date });
  }
  const byNumber = (a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1));
  // 決定の記録では、決定の番号の順に並べる
  return { values, parts, looks, allValues: [...values].sort(byNumber), allParts: [...parts, ...dropped].sort(byNumber), allLooks: [...looks].sort(byNumber) };
}

// ルールの文書が 2 つ以上のファイルを持つとき、出典の番号と引用の間に置く相対パス。
export function relativeOf(doc, file) {
  const files = (doc.texts ?? []).map((t) => t.file);
  if (files.length < 2 || !file) return '';
  let base = path.dirname(files[0]);
  while (files.some((f) => path.relative(base, f).startsWith('..'))) base = path.dirname(base);
  return path.relative(base, file).split(path.sep).join('/');
}

// 引用を含むファイル(読んだファイルのうち、本文に引用の字があるもの)の相対パスと、引用が始まる行。相対パスは、見つからないときと、ファイルが 1 つのときは空。行は、見つからないときは null。
export function placeOfQuote(doc, quote) {
  const key = norm(quote);
  const hit = (doc.texts ?? []).find((t) => norm(t.text).includes(key));
  if (!hit) return { file: '', line: null };
  // Windows の改行のファイルでも、同じ行に分ける
  const lines = String(hit.text).split(/\r?\n/);
  const one = lines.findIndex((l) => norm(l).includes(key));
  if (one >= 0) return { file: relativeOf(doc, hit.file), line: one + 1 };
  // 2 行以上にまたがる引用が始まる行は、その行から後ろの本文に引用が残る、最も後ろの行とする。行の範囲を半分ずつに狭めて探す。
  let low = 0;
  let high = lines.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (norm(lines.slice(middle).join('\n')).includes(key)) low = middle; else high = middle - 1;
  }
  return { file: relativeOf(doc, hit.file), line: low + 1 };
}

// 一時フォルダの、ルールの文書ごとの結果から、項目「規則」などの元になるデータを作る。
export function assemble({ projectName, candidates, existing, docs, parts, looks = [] }) {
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
      const pairOf = (text) => (d.result.食い違う決まりの組 ?? []).find((p) => { const [t, q] = [norm(text), norm(p.採らなかった側の引用)]; return t && q && (t.includes(q) || q.includes(t)); });
      const own = list.find((c) => !pairOf(c.text)) ?? list[0];
      const quote = own ? quoteText(own.text) : oneLine(r.引用);
      const old = d.source.既にある番号 ? existing.規則.find((e) => !e.removed && !matched.has(e) && e.prefix === prefix && e.source === d.source.既にある番号 && norm(e.quote) === norm(quote)) : null;
      if (old) matched.add(old);
      const number = old ? old.number : ++counters[prefix];
      const rejected = list.filter((c) => c !== own).map((c) => ({ source: sid, file: relativeOf(d.doc, c.file), line: c.line, quote: quoteText(c.text), reason: pairOf(c.text)?.理由 ?? '食い違う決まりの採らなかった側' }));
      const id = `${prefix}-${pad2(number)}`;
      rules.push({ prefix, number, text: oneLine(r.規則の文), source: sid, file: own ? relativeOf(d.doc, own.file) : '', line: own ? own.line : null, quote, weight: r.重さ, place: r.確かめる場所, target: oneLine(r.決まりの対象), pass: oneLine(r.合格の例), fail: oneLine(r.違反の例), exampleOrigin: r.例文の出どころ ?? '実行者が書いた', tokens: r.トークン, origin: old ? `既にある規則 ${id}` : '新規', rejected });
    }
    for (const r of d.result.入れなかった決まり) {
      const list = (r.番号 ?? []).map((n) => byNumber.get(n)).filter(Boolean);
      if (list.length === 0) excluded.push({ source: sid, file: '', line: null, quote: oneLine(r.引用), reason: oneLine(r.理由) });
      for (const c of list) excluded.push({ source: sid, file: relativeOf(d.doc, c.file), line: c.line, quote: quoteText(c.text), reason: oneLine(r.理由) });
    }
    const listed = new Set(d.result.トークンの定義.map((t) => t.名前));
    for (const t of d.result.トークンの定義) tokens.push({ name: t.名前, value: t.値, source: sid, ...placeOfQuote(d.doc, t.引用), quote: oneLine(t.引用) });
    // 前の文書の front matter のトークンは、決定的に読めるので、実行者が挙げなかった名前も、すべて足りるように書く。
    for (const t of d.doc.texts ?? []) for (const f of frontTokensOf(t.text)) if (!listed.has(f.name)) { listed.add(f.name); tokens.push({ name: f.name, value: f.value, source: sid, file: relativeOf(d.doc, t.file), line: f.number, quote: f.line }); }
    for (const o of d.result['Overview の文']) overview.push({ source: sid, ...placeOfQuote(d.doc, o.引用), text: oneLine(o.引用) });
    // 版が変わった出典の、新しい版にない決まりの規則は、消す。
    if (d.source.状態 === '版更新') for (const e of existing.規則) if (!e.removed && e.source === d.source.既にある番号 && !matched.has(e)) removed.push(`${e.prefix}-${pad2(e.number)}`);
  });

  // 部品の決定ごとの規則。出典の文の頭が同じ決定の番号の既にある規則は、番号を保つ。
  const dropIds = new Set((candidates.drop ?? []).map((x) => x.id));
  for (const p of parts) {
    if (!p.builds.some((b) => b.kind !== '使わない' && !b.moved)) continue;
    const c = componentRule(p);
    const old = existing.規則.find((e) => e.prefix === 'Components' && !e.removed && e.decision === p.id);
    const number = old ? old.number : ++counters.Components;
    rules.push({ prefix: 'Components', number, text: c.text, source: recordSource.id, file: '', line: null, quote: componentSource(p), weight: '直す', place: 'コード', target: `${p.tag} の部品`, pass: c.pass, fail: c.fail, exampleOrigin: '元の文から作った', tokens: [], origin: `部品の決定 ${p.id}`, rejected: [] });
  }
  // 画面に出た見た目の決定ごとの規則。見た目の 10 の欄の値を、規則の文に書く。出典の文の頭が同じ決定の番号の既にある規則は、番号を保つ。
  for (const d of looks) {
    const c = lookRule(d);
    const old = existing.規則.find((e) => e.prefix === 'Components' && !e.removed && e.decision === d.id);
    const number = old ? old.number : ++counters.Components;
    rules.push({ prefix: 'Components', number, text: c.text, source: recordSource.id, file: '', line: null, quote: lookSource(d), weight: '直す', place: 'コードと画面', target: `${d.use}(${d.std})の画面に出た見た目`, pass: c.pass, fail: c.fail, exampleOrigin: '元の文から作った', tokens: [], origin: `画面の見た目の決定 ${d.id}`, rejected: [] });
  }
  // 部品の決定と画面に出た見た目の決定から作った前の規則(出典の文が「D<番号>: 」で始まる)のうち、今の規則にならない規則は、消す。
  const current = new Set([...parts.filter((p) => p.builds.some((b) => b.kind !== '使わない' && !b.moved)).map((p) => p.id), ...looks.map((d) => d.id)]);
  for (const e of existing.規則) if (e.prefix === 'Components' && !e.removed && e.decision && (dropIds.has(e.decision) || !current.has(e.decision))) removed.push(`Components-${pad2(e.number)}`);
  // 節の順、番号の順に並べ、次に作る DESIGN.md の並びと同じにする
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
    template,
    max: counters,
  };
}

// 決まり/まとめ.sql/read-existing-design.sql が一時フォルダに書くファイルの名前
const EXISTING_NAME = '既にある DESIGN.md.json';
export const BUILT_NAME = '決定の記録の組み立て.json';

// 一時フォルダの source-<番号>.json があるルールの文書を、番号の順に集める。
export function collectDocs(tmp) {
  // 名前の番号だけを取り出し、10 が 2 より先に来ないように、数の順に並べる
  const numbers = fs.readdirSync(tmp).map((f) => f.match(/^source-(\d+)\.json$/)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
  return numbers.map((n) => {
    const doc = path.join(tmp, `rule-${n}.json`);
    const res = path.join(tmp, `rules-${n}.json`);
    return { number: n, source: readTemp('ルールの文書の出典', path.join(tmp, `source-${n}.json`)), doc: fs.existsSync(doc) ? readTemp('ルールの文書の読み取り', doc) : null, result: fs.existsSync(res) ? readTemp('決まりの取り出しの結果', res) : null };
  });
}

// 決定の記録の全文を組み立てて読み直し、確かめる。--write(apply)のときだけ、プロジェクトの直下に書く。
export function write(project, result, tmp, date, { apply = false } = {}) {
  let buf;
  let candidates;
  let sel;
  let existing;
  let place;
  let docs;
  const selPath = path.join(result, SELECTION_NAME);
  try {
    buf = fs.readFileSync(path.join(tmp, CANDIDATES_NAME));
    candidates = readTemp('決定の候補', path.join(tmp, CANDIDATES_NAME));
    existing = readTemp('既にあるDESIGN.md', path.join(tmp, EXISTING_NAME));
    place = readPlace(tmp);
    docs = collectDocs(tmp);
  } catch (e) {
    throw new Stop(2, `一時フォルダの、組み立てる元の JSON を読めない(${e.reason ?? e.message})。`, REMAKE);
  }
  if (!fs.existsSync(selPath)) throw new Stop(2, `選択のファイル ${selPath} がない。`, REMAKE);
  // 決定の選択は、読む直前に、形のファイルとつながりの一覧で確かめる。
  const bad = shapeLines('決定の選択', selPath);
  if (bad.length === 0) bad.push(...linkedLines('決定の選択', selPath, place));
  stopOnLines(bad, '決定の選択', '決定の選択が、形のファイルかつながりの一覧と合わない', 5, () => rerunText());
  sel = JSON.parse(fs.readFileSync(selPath, 'utf8'));
  const version = sha64(buf);
  // 版と確認用のコードと中身の合否は、決まり/まとめ.sql/決定の選択の中身.sql が決める
  const wrong = selectionFaults(candidates, sel, undefined, { 版: version, 印: fnv(canonical(sel)) });
  // 外れで止まるかと、終了コードと理由は、決まり/まとめ.sql/選択の止まり方.sql が決める
  const halt = (場面, list, extra) => {
    const h = selectionStop(場面, list, extra);
    if (h) throw new Stop(h.終了, h.理由, { 選び直し: () => rerunText(h.場所), 頼み直し: () => redoText(result) }[h.案内]());
  };
  halt('書く中身', wrong);
  // 承認は、一覧の版が今の決定の候補と合う、最後の 1 件を使う。ないときと、承認のあとに選択が書き直されたときは、承認を使わずに止まり(終了コード 5)、手順は、step 5-3 で聞き直す。
  let approvals;
  try { approvals = readApprovals(result); } catch (e) { throw new Stop(2, `承認の記録を読めない(${String(e.message).split('\n')[0]})。`, REMAKE); }
  halt('書く承認', selectionFaults(candidates, sel, undefined, { 版: version, 印: sel['確かめの印'], 承認: approvals }), { 版: version.slice(0, 12), 印: sel['確かめの印'] });
  const recordPath = path.join(project, RECORD_NAME);
  const oldText = fs.existsSync(recordPath) ? fs.readFileSync(recordPath, 'utf8') : null;
  const oldShape = oldText === null ? [] : shapeLinesMigrated('DESIGN.mdの決定の記録', recordPath, migrateRecord);
  stopOnLines(oldShape, '既にある記録', `既にある決定の記録 ${recordPath} が読めない`, 1);
  const old = oldText ? parseDecisions(oldText) : { values: [], parts: [], looks: [], problems: [] };
  const r = buildRecord(candidates, sel, old, date, (e) => evidenceHolds(project, e));
  const data = assemble({ projectName: path.basename(path.resolve(project)), candidates, existing, docs, parts: r.parts, looks: r.looks });
  const text = renderRecord({ ...data, values: r.allValues, parts: r.allParts, looks: r.allLooks });
  const problems = recordProblems(text);
  // 組み立てた全文は、一時フォルダに書いて、書く前に、形のファイルとつながりの一覧で確かめる。
  const built = path.join(tmp, BUILT_NAME);
  fs.writeFileSync(built, text);
  problems.push(...shapeLines('DESIGN.mdの決定の記録', built));
  if (problems.length === 0) problems.push(...linkedLines('DESIGN.mdの決定の記録', built, place, project));
  stopOnLines(problems, '組み立てた記録', '組み立てた決定の記録が、決めた形と合わない', 10, () => rerunText(problems.flatMap((p) => {
    // 外れの文にある規則の番号から、直す文の引用を探す
    const m = p.match(/規則 ([A-Za-z]+)-(\d+)/);
    const hit = m && data.rules.find((x) => x.prefix === m[1] && x.number === Number(m[2]));
    return hit ? [`文「${hit.quote}」`] : [];
  })));
  const same = oldText === text;
  const overwrite = !same && oldText !== null ? [recordPath] : [];
  // 最終の置き場に、スクリプトが直接書く。一時フォルダに作って写さない。
  if (apply && !same) fs.writeFileSync(recordPath, text);
  return { 値と部品の決定: r.allValues.length + r.allParts.length, ...(r.allLooks.length > 0 ? { 画面に出た見た目の決定: r.allLooks.length } : {}), 規則: data.rules.length, 上書きするパス: overwrite, 変更なし: same, 書いた: apply && !same };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); return code; };
  const apply = argv.includes('--write');
  const args = argv.filter((a) => a !== '--write');
  if (args.length < 3 || args.length > 4) return stop(2, 'write-decisions.mjs の引数の数が違う。', 'node "<SKILL.md があるフォルダ>/scripts/write-decisions.mjs" "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<一時フォルダのパス>" [--write] の形で、もう一度実行する。');
  const d = new Date();
  const today = args[3] ?? `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  try {
    const r = write(path.resolve(args[0]), args[1], args[2], today, { apply });
    process.stdout.write(JSON.stringify(r) + '\n');
    return r.変更なし ? 3 : r.上書きするパス.length > 0 && !apply ? 4 : 0;
  } catch (e) {
    if (e instanceof Stop) return stop(e.code, e.reason, e.next);
    return stop(2, `write-decisions.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, 'プロジェクトのフォルダと結果のフォルダと一時フォルダに書けるかを確かめてから、もう一度実行する。');
  }
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
