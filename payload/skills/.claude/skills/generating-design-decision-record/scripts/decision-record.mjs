#!/usr/bin/env node
// 目的: DESIGN.mdの決定の記録.json(形は references/決定の記録の形.md)の、組み立てたデータを JSON の全文にする部品と、全文を読み直して構造にする部品と、構造の食い違いの一覧を出す部品と、部品の規則の文を作る部品。write-decisions.mjs、check-decision-record.mjs、show-result.mjs、make-sample.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし(引数で渡した文字列だけを読む)
// 書くもの: なし
// 終了コード: なし(読めない形のときは、parseRecord が problems に食い違いを入れる)
import { BUILD_KINDS, buildName, evidenceJson, parseBuildName, readDecisionItems } from './read-decisions.mjs';

// 規則を置く 8 個の節と、規則の見出しの番号の頭の語(リファレンス 決定の記録の形.md の章「規則と出典の項目」)。
export const SECTION_PREFIX = { Colors: 'Colors', Typography: 'Typography', Layout: 'Layout', 'Elevation & Depth': 'Elevation', Shapes: 'Shapes', Motion: 'Motion', Components: 'Components', Accessibility: 'Accessibility' };
export const PREFIXES = Object.values(SECTION_PREFIX);
export const WEIGHTS = ['直す', 'できれば直す'];
export const PLACES = ['コード', '画面', 'コードと画面'];
export const SOURCE_STATES = ['新規', '版更新', '作り直さない', '雛形を使う', '決定の記録'];
export const FORMS = ['なし', '前の版の形', 'front matter のトークンの形', '文章の形'];
// 決定の記録のトップレベルの項目の名前の並び(11 個)。
export const KEYS = ['値', '部品', 'プロジェクト', '出典', '既にある DESIGN.md', 'ルールの文書のトークン', '規則', '消す規則', '入れなかった決まり', '雛形', '規則の番号の最大'];
// 入れ子の組(例: colors.light.primary)の葉も、同じ形で名前にする。
export const TOKEN_NAME = /^(?:(?:colors|rounded|spacing)(?:\.[A-Za-z0-9_-]+)+|(?:typography|components)(?:\.[A-Za-z0-9_-]+){2,})$/;

// 逆引用符で囲んだ文字列(コードの塊)の書き方。作りの文字が逆引用符を持つときは、持つ並びより 1 つ長い逆引用符で囲み、前後が逆引用符のときは空白を 1 つ追加する。
export function codeSpan(s) {
  const runs = String(s).match(/`+/g) ?? [];
  const fence = '`'.repeat(runs.length ? Math.max(...runs.map((r) => r.length)) + 1 : 1);
  const pad = /^`|`$/.test(s) ? ' ' : '';
  return `${fence}${pad}${s}${pad}${fence}`;
}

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

// 部品の決定 1 件の規則の文。共通のクラスがあるときは、そのクラスを持つ要素だけを対象にし、ないときは、作りを並べて対象にする。使う作りは、使わない作りと、別のまとまりに移った作り(moved)を除く。
export function componentRule(d) {
  const used = d.builds.filter((b) => b.kind !== '使わない' && !b.moved);
  const classesOf = (b) => shapeOf(b).classes;
  const common = classesOf(used[0]).filter((c) => used.every((b) => classesOf(b).includes(c)));
  const text = common.length > 0
    ? `${d.tag} の部品 ${d.group} のうち、クラス ${common.map(codeSpan).join('、')} をすべて持つ要素は、${used.map((b) => `${codeSpan(b.build)}(${b.kind})`).join('、')} のどれかの作りにする`
    : `${d.tag} の部品 ${d.group} は、対象を ${used.map((b) => codeSpan(b.build)).join('、')} に当たる要素だけとし、そのどれかの作りにする`;
  const { tag, attr, classes } = shapeOf(used[0]);
  const open = (extra) => `<${tag}${attr === null ? '' : ` type="${attr}"`}${classes.length ? ` class="${classes.join(' ')}"` : ''}${extra}>`;
  return { text, pass: codeSpan(open('')), fail: codeSpan(open(' style="color:red"')) };
}

const ref = (r) => ({ '文書の id': r.source, ファイル: r.file || null, 文: oneLine(r.text ?? r.quote) });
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
    合格の例: oneLine(r.pass),
    違反の例: oneLine(r.fail),
    トークン: r.tokens,
    番号の由来: r.origin,
    採らなかった決まり: (r.rejected ?? []).map((x) => ({ ...sentenceRef(x), 採らなかった理由: oneLine(x.reason) })),
  };
}

// データから、決定の記録の JSON の全文(字下げは空白 2 つ、末尾は改行 1 つ)を作る。データの値と部品は、前の決定を含む全件とする。extra は、前の記録にある 11 個の項目のほかの項目で、後ろにそのまま残す。
export function renderRecord(data) {
  const p = data.project;
  const e = data.existing;
  const out = {
    値: data.values.map((d) => ({ 決定の番号: d.id, 役割: d.role, トークンの名前: d.token, 値: d.value, '値の id': d.valueId, 根拠: evidenceJson(d.evidence), 使われた回数: d.count, 決めた日: d.date })),
    部品: data.parts.map((d) => ({
      決定の番号: d.id,
      タグ: d.tag,
      まとまりの番号: d.group,
      作り: d.builds.map((b) => {
        const s = shapeOf(b);
        return { 作りの名前: b.build, タグ: s.tag, 種類の属性: s.attr, クラス: s.classes, 区分: b.kind, 別のまとまりに移った: Boolean(b.moved) };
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
  return `${JSON.stringify({ ...out, ...(data.extra ?? {}) }, null, 2)}\n`;
}

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isText = (x) => typeof x === 'string' && x !== '';
const isTextOrNull = (x) => x === null || typeof x === 'string';

// 記録の全文を構造にする。読めない項目や、決まった形に合わない項目は、problems に入れる。
export function parseRecord(text) {
  const problems = [];
  let json;
  try { json = JSON.parse(text); } catch (e) { return { ...empty(), problems: [`JSON として読めない(${String(e.message).split('\n')[0]})`] }; }
  if (!isObject(json)) return { ...empty(), problems: ['決定の記録が、JSON の組(オブジェクト)でない'] };
  const order = Object.keys(json).filter((k) => KEYS.includes(k));
  const want = KEYS.filter((k) => k in json);
  if (order.join('|') !== want.join('|')) problems.push(`項目の並びが決めた順(${KEYS.join('、')})と違う`);
  for (const k of KEYS) if (!(k in json)) problems.push(`項目「${k}」がない`);
  const extra = Object.fromEntries(Object.entries(json).filter(([k]) => !KEYS.includes(k)));
  const decisions = readDecisionItems({ 値: json['値'] ?? [], 部品: json['部品'] ?? [] });
  problems.push(...decisions.problems);

  // 出典の組({文書の id、ファイル、行、文})の読み取り。行は line が true のときだけ読む。
  const srcOf = (x, where, line) => {
    const ok = isObject(x) && /^S\d+$/.test(x['文書の id']) && isTextOrNull(x['ファイル']) && typeof x['文'] === 'string' && (!line || x['行'] === null || Number.isInteger(x['行']));
    if (!ok) { problems.push(`${where}の出典の組が、決めた項目(文書の id、ファイル${line ? '、行' : ''}、文)で読めない`); return { source: '', file: '', line: null, quote: '' }; }
    return { source: x['文書の id'], file: x['ファイル'] ?? '', line: line ? x['行'] ?? null : null, quote: x['文'] };
  };
  const list = (key) => {
    if (json[key] === undefined) return [];
    if (!Array.isArray(json[key])) { problems.push(`項目「${key}」が配列でない`); return []; }
    return json[key];
  };

  const project = { name: '', description: '', overview: [] };
  const pj = json['プロジェクト'];
  if (isObject(pj)) {
    project.name = isText(pj.name) ? pj.name : '';
    project.description = isText(pj.description) ? pj.description : '';
    if (!Array.isArray(pj['Overview の文'])) problems.push('項目「プロジェクト」の Overview の文が配列でない');
    for (const o of Array.isArray(pj['Overview の文']) ? pj['Overview の文'] : []) { const s = srcOf(o, '項目「プロジェクト」の Overview の文', false); project.overview.push({ source: s.source, file: s.file, text: s.quote }); }
  } else if ('プロジェクト' in json) problems.push('項目「プロジェクト」が組でない');
  if ('プロジェクト' in json && !project.name) problems.push('項目「プロジェクト」に name がない');
  if ('プロジェクト' in json && !project.description) problems.push('項目「プロジェクト」に description がない');

  const sources = [];
  for (const [at, s] of list('出典').entries()) {
    if (!(isObject(s) && /^S\d+$/.test(s['文書の id']) && isText(s['題名']) && isText(s['場所']) && typeof s.version === 'string' && isText(s['状態']))) { problems.push(`項目「出典」の ${at + 1} 件目が、文書の id、題名、場所、version、状態をそろえて持たない`); continue; }
    sources.push({ id: s['文書の id'], title: s['題名'], location: s['場所'], version: s.version, state: s['状態'] });
  }

  const existing = { form: '', sources: [], max: {}, sha256: 'なし' };
  const ex = json['既にある DESIGN.md'];
  if (isObject(ex)) {
    existing.form = typeof ex['形'] === 'string' ? ex['形'] : '';
    existing.sha256 = typeof ex.sha256 === 'string' ? ex.sha256 : 'なし';
    for (const [at, s] of (Array.isArray(ex['出典']) ? ex['出典'] : []).entries()) {
      if (isObject(s) && /^S\d+$/.test(s['文書の id']) && typeof s['題名'] === 'string' && typeof s['場所'] === 'string' && typeof s.version === 'string') existing.sources.push({ id: s['文書の id'], title: s['題名'], location: s['場所'], version: s.version });
      else problems.push(`項目「既にある DESIGN.md」の出典の ${at + 1} 件目が読めない`);
    }
    if (isObject(ex['規則の最大の番号'])) for (const [k, n] of Object.entries(ex['規則の最大の番号'])) { if (Number.isInteger(n) && n >= 0) existing.max[k] = n; else problems.push(`項目「既にある DESIGN.md」の最大の番号「${k}」が読めない`); } else problems.push('項目「既にある DESIGN.md」に規則の最大の番号がない');
  } else if ('既にある DESIGN.md' in json) problems.push('項目「既にある DESIGN.md」が組でない');

  const tokens = [];
  for (const [at, t] of list('ルールの文書のトークン').entries()) {
    if (!(isObject(t) && isText(t['トークンの名前']) && typeof t['値'] === 'string' && isObject(t['出典']))) { problems.push(`項目「ルールの文書のトークン」の ${at + 1} 件目が読めない`); continue; }
    const s = srcOf(t['出典'], `ルールの文書のトークン ${t['トークンの名前']} `, false);
    tokens.push({ name: t['トークンの名前'], value: t['値'], source: s.source, file: s.file, quote: s.quote });
  }

  const rules = [];
  for (const [at, r] of list('規則').entries()) {
    if (!(isObject(r) && isText(r['頭の語']) && Number.isInteger(r['番号']) && typeof r['規則の文'] === 'string' && isObject(r['出典']))) { problems.push(`項目「規則」の ${at + 1} 件目が、頭の語、番号、規則の文、出典をそろえて持たない`); continue; }
    const id = `${r['頭の語']}-${pad2(r['番号'])}`;
    if (r['見出し'] !== id) problems.push(`規則 ${id} の見出し「${r['見出し']}」が、頭の語と番号から作る見出しと違う`);
    for (const k of ['重さ', '確かめる場所', '合格の例', '違反の例', '番号の由来']) if (typeof r[k] !== 'string') problems.push(`規則 ${id} に項目「${k}」がない`);
    if (!Array.isArray(r['トークン']) || !r['トークン'].every(isText)) problems.push(`規則 ${id} の項目「トークン」が、文字列の配列でない`);
    if (!Array.isArray(r['採らなかった決まり'])) problems.push(`規則 ${id} の項目「採らなかった決まり」が配列でない`);
    const s = srcOf(r['出典'], `規則 ${id} `, true);
    const rejected = [];
    for (const x of Array.isArray(r['採らなかった決まり']) ? r['採らなかった決まり'] : []) {
      const y = srcOf(x, `規則 ${id} の採らなかった決まり`, true);
      if (!isObject(x) || typeof x['採らなかった理由'] !== 'string') problems.push(`規則 ${id} の採らなかった決まりに、採らなかった理由がない`);
      rejected.push({ ...y, reason: x?.['採らなかった理由'] ?? '' });
    }
    rules.push({ prefix: r['頭の語'], number: r['番号'], text: r['規則の文'], source: s.source, file: s.file, line: s.line, quote: s.quote, weight: r['重さ'] ?? '', place: r['確かめる場所'] ?? '', pass: r['合格の例'] ?? '', fail: r['違反の例'] ?? '', tokens: Array.isArray(r['トークン']) ? r['トークン'] : [], origin: r['番号の由来'] ?? '', rejected });
  }

  let removed = [];
  if ('消す規則' in json) { if (Array.isArray(json['消す規則']) && json['消す規則'].every(isText)) removed = json['消す規則']; else problems.push('項目「消す規則」が、文字列の配列でない'); }
  const excluded = [];
  for (const [at, x] of list('入れなかった決まり').entries()) {
    if (!(isObject(x) && typeof x['入れなかった理由'] === 'string')) { problems.push(`項目「入れなかった決まり」の ${at + 1} 件目が読めない`); continue; }
    excluded.push({ ...srcOf(x, '入れなかった決まり', true), reason: x['入れなかった理由'] });
  }
  let template = null;
  const tp = json['雛形'];
  if (tp !== null && tp !== undefined) {
    if (isObject(tp) && ['使う', '作り直さない'].includes(tp['状態']) && /^S\d+$/.test(tp['文書の id']) && typeof tp['場所'] === 'string' && typeof tp.version === 'string') template = { state: tp['状態'], source: tp['文書の id'], location: tp['場所'], version: tp.version };
    else problems.push('項目「雛形」が、状態(使う か 作り直さない)、文書の id、場所、version を持つ組でも null でもない');
  }
  const max = {};
  if (isObject(json['規則の番号の最大'])) for (const [k, n] of Object.entries(json['規則の番号の最大'])) { if (Number.isInteger(n) && n >= 0) max[k] = n; else problems.push(`項目「規則の番号の最大」の「${k}」が読めない`); } else if ('規則の番号の最大' in json) problems.push('項目「規則の番号の最大」が組でない');
  return { values: decisions.values, parts: decisions.parts, project, sources, existing, tokens, rules, removed, excluded, template, max, extra, problems };
}

function empty() {
  return { values: [], parts: [], project: { name: '', description: '', overview: [] }, sources: [], existing: { form: '', sources: [], max: {}, sha256: 'なし' }, tokens: [], rules: [], removed: [], excluded: [], template: null, max: {}, extra: {} };
}

// 文 1 件の場所の名前。文書の id、ファイル、行で 1 件に決まる。
export const placeKey = (x) => `${x.source} ${x.file || ''} ${x.line}`;

// 読み直した構造の、項目どうしの食い違いの一覧。0 件なら、DESIGN.md を AI の判断なしに作れる。
export function recordProblems(rec) {
  const out = [...rec.problems];
  const ids = new Set(rec.sources.map((s) => s.id));
  for (const s of rec.sources) if (!SOURCE_STATES.includes(s.state)) out.push(`出典 ${s.id} の状態「${s.state}」が、選択肢(${SOURCE_STATES.join('、')})にない`);
  if (rec.sources.filter((s) => s.state === '決定の記録').length !== 1) out.push('状態が「決定の記録」の出典が、ちょうど 1 件でない');
  if (new Set(rec.sources.map((s) => s.id)).size !== rec.sources.length) out.push('出典の番号が重なっている');
  if (!FORMS.includes(rec.existing.form)) out.push(`項目「既にある DESIGN.md」の形「${rec.existing.form}」が、選択肢(${FORMS.join('、')})にない`);
  const heads = new Set();
  for (const r of rec.rules) {
    const id = ruleId(r);
    if (heads.has(id)) out.push(`規則の見出し ${id} が重なっている`);
    heads.add(id);
    if (!PREFIXES.includes(r.prefix)) out.push(`規則 ${id} の頭の語が、選択肢(${PREFIXES.join('、')})にない`);
    if (!WEIGHTS.includes(r.weight)) out.push(`規則 ${id} の重さ「${r.weight}」が、選択肢(${WEIGHTS.join('、')})にない`);
    if (!PLACES.includes(r.place)) out.push(`規則 ${id} の確かめる場所「${r.place}」が、選択肢(${PLACES.join('、')})にない`);
    if (!ids.has(r.source)) out.push(`規則 ${id} の出典 ${r.source} が、項目「出典」にない`);
    for (const x of r.rejected) if (!ids.has(x.source)) out.push(`規則 ${id} の採らなかった決まりの出典 ${x.source} が、項目「出典」にない`);
    for (const t of r.tokens) if (!TOKEN_NAME.test(t)) out.push(`規則 ${id} のトークン「${t}」が、トークンの名前の形でない`);
    if ((rec.max[r.prefix] ?? 0) < r.number) out.push(`規則 ${id} の番号が、項目「規則の番号の最大」の ${r.prefix} の最大 ${rec.max[r.prefix] ?? 0} より大きい`);
    if ((rec.existing.max[r.prefix] ?? 0) >= r.number && !/^(?:既にある規則|部品の決定)/.test(r.origin)) out.push(`規則 ${id} の番号が、既にある DESIGN.md の最大 ${rec.existing.max[r.prefix]} 以下なのに、由来が「既にある規則」でない`);
  }
  for (const id of rec.removed) if (!/^[A-Za-z]+-\d{2,}$/.test(id)) out.push(`項目「消す規則」の「${id}」が、規則の見出しの番号の形でない`);
  for (const t of rec.tokens) {
    if (!TOKEN_NAME.test(t.name)) out.push(`ルールの文書のトークン「${t.name}」が、トークンの名前の形でない`);
    if (!ids.has(t.source)) out.push(`ルールの文書のトークン ${t.name} の出典 ${t.source} が、項目「出典」にない`);
  }
  for (const o of rec.project.overview) if (!ids.has(o.source)) out.push(`Overview の文の出典 ${o.source} が、項目「出典」にない`);
  for (const x of rec.excluded) if (!ids.has(x.source)) out.push(`入れなかった決まりの出典 ${x.source} が、項目「出典」にない`);
  if (rec.template && !ids.has(rec.template.source)) out.push(`雛形の出典 ${rec.template.source} が、項目「出典」にない`);
  // 値の決定と部品の決定の番号は、重ならない。
  const decided = [...rec.values.map((d) => d.id), ...rec.parts.map((d) => d.id)];
  for (const id of new Set(decided.filter((x, at) => decided.indexOf(x) !== at))) out.push(`決定の番号 ${id} が重なっている`);
  for (const d of rec.parts) for (const b of d.builds) {
    if (!BUILD_KINDS.includes(b.kind)) out.push(`部品の決定 ${d.id} の作り ${b.build} の区分「${b.kind}」が、選択肢(${BUILD_KINDS.join('、')})にない`);
    if (b.build !== buildName(b)) out.push(`部品の決定 ${d.id} の作りの名前「${b.build}」が、タグと種類の属性とクラスから作る名前「${buildName(b)}」と違う`);
  }
  // 部品の決定は、使う作りがあるものすべてに、対応する規則を 1 件持つ。
  for (const d of rec.parts) {
    const adopted = d.builds.filter((b) => b.kind !== '使わない' && !b.moved);
    if (adopted.length === 0) continue;
    const hit = rec.rules.filter((r) => r.prefix === 'Components' && r.origin === `部品の決定 ${d.id}`);
    if (hit.length !== 1) out.push(`部品の決定 ${d.id} に対応する規則が、${hit.length} 件ある(1 件にする)`);
  }
  // ルールの文書の文は、規則の出典か、採らなかった決まりか、入れなかった決まりの、どれか 1 か所にだけある。
  const seen = new Map();
  const places = [...rec.rules.flatMap((r) => (r.origin.startsWith('部品の決定') ? [] : [{ ...r, where: `規則 ${ruleId(r)} の出典` }, ...r.rejected.map((x) => ({ ...x, where: `規則 ${ruleId(r)} の採らなかった決まり` }))])), ...rec.excluded.map((x) => ({ ...x, where: '入れなかった決まり' }))];
  for (const x of places) {
    if (x.line === null || x.line === undefined) continue;
    const key = placeKey(x);
    if (seen.has(key)) out.push(`文「${String(x.quote).slice(0, 40)}」(${x.file || x.source}:${x.line})が、${seen.get(key)}と${x.where}の 2 か所にある(1 か所にする)`);
    else seen.set(key, x.where);
  }
  return out;
}
