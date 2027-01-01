#!/usr/bin/env node
// 目的: DESIGN.mdの決定の記録.json(形は ../共通/references/DESIGN.mdの決定の記録.schema.json)の全文を読み直して構造にする部品と、構造の食い違いの一覧(形の外れは find-inputs.mjs が先に確かめるので、項目どうしの食い違いだけ)を出す部品と、規則 1 件を DESIGN.md の規則の塊の行にする部品と、組み立てたデータを JSON の全文にする部品(テストの入力を作るときに使う)。build-design-md.mjs、build-design-md.mjs、find-inputs.mjs、決まり/まとめ.sql/check-design-md-draft.sql、fix-draft.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: 引数で渡した文字列と、食い違いを決める ../../共通/scripts/決まり/まとめ.sql/決定の記録の食い違い.sql と 決まり/まとめ.sql/組み立ての食い違い.sql(build が使う buildProblems)
// 書くもの: なし
// 終了コード: なし(JSON として読めないか組でないときは、parseRecord が problems に食い違いを入れる。合否と文は 決まり/まとめ.sql/組み立ての食い違い.sql が決める)
import スキル from '../../共通/scripts/スキル.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { buildName, evidenceJson, LOOK_FIELDS, parseBuildName, readDecisionItems } from './read-decisions.mjs';
import { addRecordIds, makeId } from '../../共通/scripts/record-ids.mjs';

// 画面で測った見た目を使うと選んだ記録だけが、11 個の項目の後ろに持つ項目の名前。
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LOOK_KEY = '画面に出た部品の見た目';

// 規則を置く 8 個の節と、規則の見出しの番号の頭の語(形のファイル ../共通/references/DESIGN.mdの決定の記録.schema.json の項目「規則」の欄「頭の語」)。
export const SECTION_PREFIX = { Colors: 'Colors', Typography: 'Typography', Layout: 'Layout', 'Elevation & Depth': 'Elevation', Shapes: 'Shapes', Motion: 'Motion', Components: 'Components', Accessibility: 'Accessibility' };
export const PREFIXES = Object.values(SECTION_PREFIX);

// ルールの文書の先頭の front matter の、トークンの葉(colors、typography、rounded、spacing、components の下)を、名前と値と行で出す。字下げで入れ子を決める。
export function frontTokensOf(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  if ((lines[0] ?? '').trim() !== '---') return [];
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  const out = [];
  const stack = [];
  for (const line of lines.slice(1, end < 0 ? 1 : end)) {
    const m = line.match(/^( *)("[^"]*"|'[^']*'|[^\s:#-][^:]*):(?:\s+(.*))?$/);
    if (!m) continue;
    const indent = m[1].length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    stack.push({ indent, key: m[2].replace(/^["']|["']$/g, '').trim() });
    let v = (m[3] ?? '').trim();
    const q = v.match(/^"([^"]*)"|^'([^']*)'/);
    v = q ? (q[1] ?? q[2]) : v.replace(/\s+#.*$/, '');
    const name = stack.map((x) => x.key).join('.');
    if (v !== '' && /^(?:colors|typography|rounded|spacing|components)\./.test(name)) out.push({ name, value: v, line: line.trim() });
  }
  return out;
}

const oneLine = (s) => String(s ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();
const pad2 = (n) => String(n).padStart(2, '0');
const ruleId = (r) => `${r.prefix}-${pad2(r.number)}`;

// 作り 1 つの、タグと種類の属性とクラス(構造を持たない作りは、名前から読む)。
const shapeOf = (b) => (b.tag === undefined ? parseBuildName(b.build) : { tag: b.tag, attr: b.attr ?? null, classes: b.classes ?? [] });

const withPath = (p) => (p ? `${p} ` : '');

// 規則 1 件の、DESIGN.md の規則の塊(見出しの行と、出典、決まりの対象(空のときは行を書かない)、重さ、確かめる場所、合格の例、違反の例、トークン、番号の由来、採らなかった決まりの行)。出典の行は、ファイルが null でないときだけパスを入れる。
export function renderRule(r) {
  const lines = [
    `### ${ruleId(r)}: ${oneLine(r.text)}`,
    `- 出典: ${r.source} ${withPath(r.file)}「${oneLine(r.quote)}」`,
    ...(oneLine(r.scope) === '' ? [] : [`- 決まりの対象: ${oneLine(r.scope)}`]),
    `- 重さ: ${r.weight}`,
    `- 確かめる場所: ${r.place}`,
    `- 合格の例: ${oneLine(r.pass)}`,
    `- 違反の例: ${oneLine(r.fail)}`,
    `- トークン: ${r.tokens.length ? r.tokens.join('、') : 'なし'}`,
    `- 番号の由来: ${r.origin}`,
  ];
  for (const x of r.rejected ?? []) lines.push(`- 採らなかった決まり: ${x.source} ${withPath(x.file)}「${oneLine(x.quote)}」(採らなかった理由: ${oneLine(x.reason)})`);
  return lines.join('\n');
}

const ref = (r) => ({ '文書の id': r.source, ファイル: r.file || null, 行: r.line ?? null, 文: oneLine(r.text ?? r.quote) });
const sentenceRef = (r) => ({ '文書の id': r.source, ファイル: r.file || null, 行: r.line ?? null, 文: oneLine(r.quote) });

// 規則 1 件の JSON の組。引数の rule は、{prefix, number, text, source, file, line, quote, weight, place, pass, fail, tokens, origin, rejected}。
export function ruleJson(r) {
  return {
    頭の語: r.prefix,
    番号: r.number,
    見出し: ruleId(r),
    規則の文: oneLine(r.text),
    出典: sentenceRef(r),
    重さ: r.weight,
    確かめる場所: r.place,
    ...(r.scope === undefined ? {} : { 決まりの対象: oneLine(r.scope) }),
    合格の例: oneLine(r.pass),
    違反の例: oneLine(r.fail),
    ...(r.textOrigin === undefined ? {} : { 例文の出どころ: r.textOrigin }),
    トークン: r.tokens,
    番号の由来: r.origin,
    採らなかった決まり: (r.rejected ?? []).map((x) => ({ ...sentenceRef(x), 採らなかった理由: oneLine(x.reason) })),
  };
}

// データから、決定の記録の JSON の全文(字下げは空白 2 つ、末尾は改行 1 つ)を作る。データの値と部品は、前の決定を含む全件とする。形のファイルは、11 個の項目のほかの項目を持たない。
export function renderRecord(data) {
  const p = data.project;
  const e = data.existing;
  const out = {
    値: data.values.map((d) => ({ 決定の番号: d.id, 値の使いみち: d.role, トークンの名前: d.token, 値: d.value, 値の内容の番号: d.contentId, 根拠: evidenceJson(d.evidence), 使われた回数: d.count, 決めた日: d.date })),
    部品: data.parts.map((d) => ({
      決定の番号: d.id,
      タグ: d.tag,
      まとまりの内容の番号: d.groupContentId ?? d.group,
      作り: d.builds.map((b) => {
        const s = shapeOf(b);
        return { 作りの名前: b.build, タグ: s.tag, 種類の属性: s.attr, クラス: s.classes, 区分: b.kind, 別のまとまりに移った: Boolean(b.moved), 部品の内容の番号: b.contentId };
      }),
      根拠: evidenceJson(d.evidence),
      決めた日: d.date,
    })),
    プロジェクト: { name: oneLine(p.name), description: oneLine(p.description), 'Overview の文': p.overview.map(ref) },
    出典: data.sources.map((s) => ({ '文書の id': s.id, 題名: oneLine(s.title), 場所: oneLine(s.location), version: oneLine(s.version), 状態: s.state })),
  };
  out['既にある DESIGN.md'] = {
    形: e.form,
    出典: e.sources.map((s) => ({ '文書の id': s.id, 題名: oneLine(s.title), 場所: oneLine(s.location), version: oneLine(s.version) })),
    規則の最大の番号: Object.fromEntries(PREFIXES.map((x) => [x, e.max[x] ?? 0])),
    sha256: e.sha256 ?? 'なし',
  };
  out['ルールの文書のトークン'] = data.tokens.map((t) => ({ トークンの名前: t.name, 値: t.value, 出典: ref(t) }));
  out['規則'] = data.rules.map(ruleJson);
  out['消す規則'] = data.removed;
  out['入れなかった決まり'] = data.excluded.map((x) => ({ ...sentenceRef(x), 入れなかった理由: oneLine(x.reason) }));
  out['雛形'] = data.template ? { 状態: data.template.state, '文書の id': data.template.source, 場所: data.template.location, version: data.template.version } : null;
  out['規則の番号の最大'] = Object.fromEntries(PREFIXES.map((x) => [x, data.max[x] ?? 0]));
  if ((data.looks ?? []).length > 0) out[LOOK_KEY] = data.looks.map((d) => ({ 決定の番号: d.id, 使いみち: d.use, 標準のタグ: d.std, タグ: d.tag, クラス: d.classes, 種類の属性: d.attr ?? null, 作りの名前: d.build, 見た目の番号: d.number, 見た目: Object.fromEntries(LOOK_FIELDS.map((k) => [k, d.look[k]])), 回数: d.count, 画面のパス: d.screens, 決めているcss: d.css.map((c) => ({ ファイル: c.file, 種類: c.kind })), 決めた日: d.date }));
  return `${JSON.stringify(addRecordIds(out), null, 2)}\n`;
}

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// 記録の全文を読み、読んだ値と、SQL に渡す事実(読めないときの誤りの 1 行目か null、組かどうか)を返す。
function readRecord(text) {
  let json;
  try { json = JSON.parse(text); } catch (e) { return { json, 読み: { 誤り: String(e.message).split('\n')[0], 組: false } }; }
  return { json, 読み: { 誤り: null, 組: isObject(json) } };
}

// 記録の全文を構造にする。形(欄の抜け、型、選択肢、番号の書式)は、形のファイルが find-inputs.mjs で先に確かめるので、ここでは確かめない。読めないか組でないかと、その文は 決まり/まとめ.sql/組み立ての食い違い.sql が決め、problems に入れる。
export function parseRecord(text) {
  const { json, 読み } = readRecord(text);
  const unread = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/組み立ての食い違い.sql'), inputs: { 材料: { 中身: { 読み } } }, 守る: ['材料'] }).出す物.読めない;
  if (unread.length > 0) return { ...empty(), problems: unread };
  const decisions = readDecisionItems({ 値: json['値'] ?? [], 部品: json['部品'] ?? [], [LOOK_KEY]: json[LOOK_KEY] ?? [] });
  const srcOf = (x) => ({ source: x['文書の id'], file: x['ファイル'] ?? '', line: x['行'] ?? null, quote: x['文'] });
  const pj = json['プロジェクト'] ?? {};
  const project = { name: pj.name ?? '', description: pj.description ?? '', overview: (pj['Overview の文'] ?? []).map((o) => { const s = srcOf(o); return { source: s.source, file: s.file, line: s.line, text: s.quote }; }) };
  const sources = (json['出典'] ?? []).map((s) => ({ id: s['文書の id'], title: s['題名'], location: s['場所'], version: s.version, state: s['状態'] }));
  const ex = json['既にある DESIGN.md'] ?? {};
  const existing = {
    form: ex['形'] ?? '',
    sources: (ex['出典'] ?? []).map((s) => ({ id: s['文書の id'], title: s['題名'], location: s['場所'], version: s.version })),
    max: { ...(ex['規則の最大の番号'] ?? {}) },
    sha256: ex.sha256 ?? 'なし',
  };
  const tokens = (json['ルールの文書のトークン'] ?? []).map((t) => { const s = srcOf(t['出典']); return { name: t['トークンの名前'], value: t['値'], source: s.source, file: s.file, line: s.line, quote: s.quote }; });
  const rules = (json['規則'] ?? []).map((r) => {
    const s = srcOf(r['出典']);
    return {
      prefix: r['頭の語'], number: r['番号'], text: r['規則の文'], source: s.source, file: s.file, line: s.line, quote: s.quote,
      weight: r['重さ'], place: r['確かめる場所'], scope: r['決まりの対象'] ?? '', ...(r['例文の出どころ'] === undefined ? {} : { textOrigin: r['例文の出どころ'] }), pass: r['合格の例'], fail: r['違反の例'], tokens: r['トークン'], origin: r['番号の由来'],
      rejected: (r['採らなかった決まり'] ?? []).map((x) => ({ ...srcOf(x), reason: x['採らなかった理由'] })),
    };
  });
  const excluded = (json['入れなかった決まり'] ?? []).map((x) => ({ ...srcOf(x), reason: x['入れなかった理由'] }));
  const tp = json['雛形'] ?? null;
  const template = tp ? { state: tp['状態'], source: tp['文書の id'], location: tp['場所'], version: tp.version } : null;
  return { values: decisions.values, parts: decisions.parts, looks: decisions.looks, project, sources, existing, tokens, rules, removed: json['消す規則'] ?? [], excluded, template, max: { ...(json['規則の番号の最大'] ?? {}) }, problems: [] };
}

function empty() {
  return { values: [], parts: [], looks: [], project: { name: '', description: '', overview: [] }, sources: [], existing: { form: '', sources: [], max: {}, sha256: 'なし' }, tokens: [], rules: [], removed: [], excluded: [], template: null, max: {} };
}

// 文 1 件の場所の名前。鍵は「文書の id、ファイル、行、文そのもの」で、文は、引数の quote か text から取り、先頭の箇条書きの記号(「- 」「* 」「+ 」「1. 」など)とすべての空白を除いてから入れる。同じ行にある別の文は、別の場所になる。
export const placeKey = (x) => `${x.source} ${x.file || ''} ${x.line} ${String(x.quote ?? x.text ?? '').replace(/^\s*(?:[-*+]|\d+\.)\s+/, '').replace(/\s+/g, '')}`;

// 決定の記録の全文の、項目どうしの食い違いの一覧。0 件なら、DESIGN.md を AI の判断なしに作れる。合否は 共通の 決まり/まとめ.sql/決定の記録の食い違い.sql が決める。守る は、記録の NUL と片方だけのサロゲートを元の字のまま判定して文に出すため
export const recordProblems = (recordText) => judgeSync({ rules: path.join(HERE, '../../共通/scripts/決まり/まとめ.sql/決定の記録の食い違い.sql'), inputs: { 記録の字: { 値: recordText }, 見出しも示す: { 値: '1' }, 並びは見ない: { 値: '1' } }, 守る: ['記録の字'] }).出す物.食い違い;

// 記録の項目ごとに、中身から作る正しい識別と通し番号を並べる(順は、値、部品、画面に出た部品の見た目、Overview の文、出典、既にある DESIGN.md の出典、ルールの文書のトークン、規則と採らなかった決まり、入れなかった決まり)。
function numberFacts(json) {
  const list = (x) => (Array.isArray(x) ? x : []);
  // 改行や字下げが違うだけの同じ文を、同じ番号にする。材料が同じ項目は、2 件目から、何件目かを材料の末尾に付ける。
  const norm = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const idMaker = (prefix) => {
    const seen = new Map();
    return (materials) => {
      const key = JSON.stringify(materials.map(norm));
      const nth = (seen.get(key) ?? 0) + 1;
      seen.set(key, nth);
      return makeId(prefix, nth === 1 ? materials : [...materials, nth]);
    };
  };
  const place = (x) => [x?.['文書の id'], x?.ファイル, x?.文];
  const out = [];
  const fact = (所, x, 正しい識別, 正しい番号) => {
    out.push({ 所, 識別がある: isObject(x) && '識別' in x, 識別: typeof x?.識別 === 'string' ? x.識別 : null, 正しい識別, 番号を比べる: 正しい番号 !== undefined, 番号: typeof x?.番号 === 'string' ? x.番号 : null, 正しい番号: 正しい番号 ?? null });
  };
  const each = (name, items, prefix, materialsOf, letter) => {
    const id = idMaker(prefix);
    list(items).forEach((x, i) => fact(`${name} の ${i + 1} 件目`, x, id(materialsOf(x)), letter && `${letter}${String(i + 1).padStart(3, '0')}`));
  };
  each('値', json.値, 'dv-', (d) => [d.トークンの名前]);
  each('部品', json.部品, 'dp-', (d) => [d.タグ, d.まとまりの内容の番号]);
  each('画面に出た部品の見た目', json.画面に出た部品の見た目, 'dl-', (d) => [d.使いみち]);
  each('Overview の文', json.プロジェクト?.['Overview の文'], 'o-', place, 'O');
  each('出典', json.出典, 's-', (x) => [x.場所]);
  each('既にある DESIGN.md の出典', json['既にある DESIGN.md']?.出典, 's-', (x) => [x.場所]);
  each('ルールの文書のトークン', json.ルールの文書のトークン, 't-', (t) => [t.トークンの名前, ...place(t.出典)], 'T');
  const ruleIds = idMaker('r-');
  const rejectedIds = idMaker('j-');
  // 採らなかった決まりは、規則をまたいで番号を続ける。
  let count = 0;
  list(json.規則).forEach((r, i) => {
    const rejected = list(r.採らなかった決まり).map((x) => [x, rejectedIds(place(x)), `R${String(++count).padStart(3, '0')}`]);
    fact(`規則 の ${i + 1} 件目`, r, ruleIds([r.頭の語, ...place(r.出典)]));
    rejected.forEach(([x, id, no], k) => fact(`規則 の ${i + 1} 件目の採らなかった決まり の ${k + 1} 件目`, x, id, no));
  });
  each('入れなかった決まり', json.入れなかった決まり, 'e-', place, 'E');
  return out;
}

// build が使う食い違いの一覧。rec は parseRecord(recordText) の結果。型を崩した記録でも、値を字にするときと比べるときの型の変え方を JavaScript のままにして、材料を作る。合否と文は 決まり/まとめ.sql/組み立ての食い違い.sql が決める
export function buildProblems(recordText, rec) {
  const json = rec.problems.length ? {} : JSON.parse(recordText);
  // 同じ値かを比べる鍵。組と配列は、同じ物だけが同じ鍵になる。
  const objects = new Map();
  const key = (v) => {
    if (v === null || typeof v !== 'object') return `${typeof v}:${v}`;
    if (!objects.has(v)) objects.set(v, objects.size);
    return `object:${objects.get(v)}`;
  };
  // 組と配列は重ならないので、文に出ることがない。字にすると誤りになる物があるので、字にしない。
  const plain = (v) => (v !== null && typeof v === 'object' ? null : String(v));
  const text = (v) => (typeof v === 'string' ? v : null);
  const source = (x) => ({ 出典鍵: key(x.source), 出典: `${x.source}` });
  // 大小を比べる組。両方が字なら字で、ほかは数で比べる。
  const pair = (a, b) => {
    const prim = (v) => (v !== null && typeof v === 'object' ? `${v}` : v);
    const [x, y] = [prim(a), prim(b)];
    if (typeof x === 'string' && typeof y === 'string') return { 左: x, 右: y };
    const num = (v) => Math.max(-Number.MAX_VALUE, Math.min(Number.MAX_VALUE, Number(v)));
    return { 左: num(x), 右: num(y) };
  };
  const headings = (json['規則'] ?? []).map((r) => [`${r['頭の語']}-${pad2(r['番号'])}`, r['見出し']]).map(([id, h]) => ({ id, 見出し: h === id ? h : `${h}`, 見出しの字: text(h) }));
  const numbers = rec.problems.length ? [] : numberFacts(json);
  const rules = rec.rules.map((r, i) => {
    const id = ruleId(r);
    const rejected = r.rejected.map(source);
    const max = rec.max[r.prefix] ?? 0;
    const had = rec.existing.max[r.prefix] ?? 0;
    const big = pair(max, r.number);
    const old = pair(had, r.number);
    return { ...headings[i], id, 頭: `${r.prefix}`, ...source(r), 採らなかった: rejected, 最大: { ...big, 字: big.左 < big.右 ? `${max}` : '' }, 既にある: { ...old, 字: old.左 >= old.右 ? `${had}` : '' }, 由来: text(r.origin), 由来の字: String(r.origin) };
  });
  // 字にできない値は、使うかどうかを SQL が決めるまで誤りにしないので、誤りの文を事実にする。
  const tried = (f) => { try { return f(); } catch (e) { return { 字にできない: e.message }; } };
  const places = [...rec.rules.flatMap((r) => [{ ...r, where: `規則 ${ruleId(r)} の出典` }, ...r.rejected.map((x) => ({ ...x, where: `規則 ${ruleId(r)} の採らなかった決まり` }))].map((x) => ({ x, 由来: String(r.origin) }))), ...rec.excluded.map((x) => ({ x: { ...x, where: '入れなかった決まり' }, 由来: null }))];
  const facts = {
    読み: readRecord(recordText).読み,
    番号: numbers,
    出典: rec.sources.map((s) => ({ 鍵: key(s.id), 状態: text(s.state) })),
    規則: rules,
    トークン: rec.tokens.map((t) => ({ 名: `${t.name}`, ...source(t) })),
    Overview: rec.project.overview.map(source),
    入れなかった: rec.excluded.map(source),
    雛形: rec.template ? [source(rec.template)] : [],
    決定: [...rec.values, ...rec.parts, ...rec.looks].map((d) => ({ 鍵: key(d.id), 字: plain(d.id) })),
    作り: rec.parts.flatMap((d) => d.builds.map((b) => {
      const want = buildName(b);
      return { 名の字: text(b.build), 正しい名: want, 名: b.build === want ? want : `${b.build}`, 決定: b.build === want ? '' : `${d.id}` };
    })),
    部品: rec.parts.map((d) => ({ 字: tried(() => `${d.id}`), 作り: d.builds.map((b) => ({ 区分: text(b.kind), 移った: Boolean(b.moved) })) })),
    使いみち: rec.looks.map((d) => ({ 鍵: key(d.use), 字: plain(d.use) })),
    見た目: rec.looks.map((d) => `${d.id}`),
    // 行がない文は比べないので、字にしない。
    文: places.map(({ x, 由来 }) => ({ 由来, ...(x.line === null || x.line === undefined ? { 行: null } : tried(() => ({ 鍵: placeKey(x), 文: String(x.quote).slice(0, 40), 場: `${x.file || x.source}`, 行: `${x.line}`, 所: x.where }))) })),
  };
  // NUL の字と片方だけのサロゲートは SQL の字にできないので、材料にない私用領域の字に 1 種ずつ替えて渡し、出た文で戻す。
  const { 替える, 戻す } = 字を替える(facts);
  const sent = 替える(facts);
  const { 食い違い, 字にできない } = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/組み立ての食い違い.sql'), inputs: { 材料: { 中身: sent } } }).出す物;
  if (字にできない !== null) throw new TypeError(字にできない);
  return 戻す(食い違い);
}
