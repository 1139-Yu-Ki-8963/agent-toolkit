#!/usr/bin/env node
// 目的: DESIGN.mdの決定の記録.json(形は references/DESIGN.mdの決定の記録.schema.json)の全文を読み直して構造にする部品と、構造の食い違いの一覧(形の外れは check-inputs.mjs が先に確かめるので、項目どうしの食い違いだけ)を出す部品と、規則 1 件を DESIGN.md の規則の塊の行にする部品と、組み立てたデータを JSON の全文にする部品(テストの入力を作るときに使う)。build-design-md.mjs、check-record-reflected.mjs、find-inputs.mjs、run-checks.mjs、fix-draft.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし(引数で渡した文字列だけを読む)
// 書くもの: なし
// 終了コード: なし(JSON として読めないときは、parseRecord が problems に食い違いを入れる)
import { buildName, evidenceJson, LOOK_FIELDS, parseBuildName, readDecisionItems } from './read-decisions.mjs';
import { addRecordIds, recordIdProblems } from './record-ids.mjs';

// 画面で測った見た目を使うと選んだ記録だけが、11 個の項目の後ろに持つ項目の名前。
export const LOOK_KEY = '画面に出た部品の見た目';

// 規則を置く 8 個の節と、規則の見出しの番号の頭の語(形のファイル references/DESIGN.mdの決定の記録.schema.json の項目「規則」の欄「頭の語」)。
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

// 記録の全文を構造にする。形(欄の抜け、型、選択肢、番号の書式)は、形のファイルが check-inputs.mjs で先に確かめるので、ここでは確かめない。JSON として読めないときだけ、problems に入れる。
export function parseRecord(text) {
  let json;
  try { json = JSON.parse(text); } catch (e) { return { ...empty(), problems: [`JSON として読めない(${String(e.message).split('\n')[0]})`] }; }
  if (!isObject(json)) return { ...empty(), problems: ['決定の記録が、JSON の組(オブジェクト)でない'] };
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
  // 見出しは、頭の語と番号から作る見出しと同じでなければならない(2 つの欄をまたぐ決まりで、形のファイルでは書けない)。
  const problems = (json['規則'] ?? []).filter((r) => r['見出し'] !== `${r['頭の語']}-${pad2(r['番号'])}`).map((r) => `規則 ${r['頭の語']}-${pad2(r['番号'])} の見出し「${r['見出し']}」が、頭の語と番号から作る見出しと違う`);
  problems.push(...recordIdProblems(json));
  return { values: decisions.values, parts: decisions.parts, looks: decisions.looks, project, sources, existing, tokens, rules, removed: json['消す規則'] ?? [], excluded, template, max: { ...(json['規則の番号の最大'] ?? {}) }, problems };
}

function empty() {
  return { values: [], parts: [], looks: [], project: { name: '', description: '', overview: [] }, sources: [], existing: { form: '', sources: [], max: {}, sha256: 'なし' }, tokens: [], rules: [], removed: [], excluded: [], template: null, max: {} };
}

// 文 1 件の場所の名前。鍵は「文書の id、ファイル、行、文そのもの」で、文は、引数の quote か text から取り、先頭の箇条書きの印(「- 」「* 」「+ 」「1. 」など)とすべての空白を除いてから入れる。同じ行にある別の文は、別の場所になる。
export const placeKey = (x) => `${x.source} ${x.file || ''} ${x.line} ${String(x.quote ?? x.text ?? '').replace(/^\s*(?:[-*+]|\d+\.)\s+/, '').replace(/\s+/g, '')}`;

// 読み直した構造の、項目どうしの食い違いの一覧。0 件なら、DESIGN.md を AI の判断なしに作れる。
export function recordProblems(rec) {
  const out = [...rec.problems];
  const ids = new Set(rec.sources.map((s) => s.id));
  if (rec.sources.filter((s) => s.state === '決定の記録').length !== 1) out.push('状態が「決定の記録」の出典が、ちょうど 1 件でない');
  if (new Set(rec.sources.map((s) => s.id)).size !== rec.sources.length) out.push('出典の番号が重なっている');
  const heads = new Set();
  for (const r of rec.rules) {
    const id = ruleId(r);
    if (heads.has(id)) out.push(`規則の見出し ${id} が重なっている`);
    heads.add(id);
    if (!ids.has(r.source)) out.push(`規則 ${id} の出典 ${r.source} が、項目「出典」にない`);
    for (const x of r.rejected) if (!ids.has(x.source)) out.push(`規則 ${id} の採らなかった決まりの出典 ${x.source} が、項目「出典」にない`);
    if ((rec.max[r.prefix] ?? 0) < r.number) out.push(`規則 ${id} の番号が、項目「規則の番号の最大」の ${r.prefix} の最大 ${rec.max[r.prefix] ?? 0} より大きい`);
    if ((rec.existing.max[r.prefix] ?? 0) >= r.number && !/^(?:既にある規則|部品の決定|画面の見た目の決定)/.test(r.origin)) out.push(`規則 ${id} の番号が、既にある DESIGN.md の最大 ${rec.existing.max[r.prefix]} 以下なのに、由来が「既にある規則」でない`);
  }
  for (const t of rec.tokens) {
    if (!ids.has(t.source)) out.push(`ルールの文書のトークン ${t.name} の出典 ${t.source} が、項目「出典」にない`);
  }
  for (const o of rec.project.overview) if (!ids.has(o.source)) out.push(`Overview の文の出典 ${o.source} が、項目「出典」にない`);
  for (const x of rec.excluded) if (!ids.has(x.source)) out.push(`入れなかった決まりの出典 ${x.source} が、項目「出典」にない`);
  if (rec.template && !ids.has(rec.template.source)) out.push(`雛形の出典 ${rec.template.source} が、項目「出典」にない`);
  // 値の決定と部品の決定の番号は、重ならない。
  const decided = [...rec.values.map((d) => d.id), ...rec.parts.map((d) => d.id), ...rec.looks.map((d) => d.id)];
  for (const id of new Set(decided.filter((x, at) => decided.indexOf(x) !== at))) out.push(`決定の番号 ${id} が重なっている`);
  for (const d of rec.parts) for (const b of d.builds) {
    if (b.build !== buildName(b)) out.push(`部品の決定 ${d.id} の作りの名前「${b.build}」が、タグと種類の属性とクラスから作る名前「${buildName(b)}」と違う`);
  }
  // 部品の決定は、使う作りがあるものすべてに、対応する規則を 1 件持つ。
  for (const d of rec.parts) {
    const adopted = d.builds.filter((b) => b.kind !== '使わない' && !b.moved);
    if (adopted.length === 0) continue;
    const hit = rec.rules.filter((r) => r.prefix === 'Components' && r.origin === `部品の決定 ${d.id}`);
    if (hit.length !== 1) out.push(`部品の決定 ${d.id} に対応する規則が、${hit.length} 件ある(1 件にする)`);
  }
  // 画面に出た見た目の決定は、使いみちごとに 1 件まで。1 件ずつに、対応する規則を 1 件持つ。
  const uses = rec.looks.map((d) => d.use);
  for (const u of new Set(uses.filter((x, at) => uses.indexOf(x) !== at))) out.push(`画面に出た見た目の決定の使いみち「${u}」が重なっている`);
  for (const d of rec.looks) {
    const hit = rec.rules.filter((r) => r.prefix === 'Components' && r.origin === `画面の見た目の決定 ${d.id}`);
    if (hit.length !== 1) out.push(`画面に出た見た目の決定 ${d.id} に対応する規則が、${hit.length} 件ある(1 件にする)`);
  }
  // ルールの文書の文は、規則の出典か、採らなかった決まりか、入れなかった決まりの、どれか 1 か所にだけある。
  const seen = new Map();
  const places = [...rec.rules.flatMap((r) => (/^(?:部品の決定|画面の見た目の決定)/.test(r.origin) ? [] : [{ ...r, where: `規則 ${ruleId(r)} の出典` }, ...r.rejected.map((x) => ({ ...x, where: `規則 ${ruleId(r)} の採らなかった決まり` }))])), ...rec.excluded.map((x) => ({ ...x, where: '入れなかった決まり' }))];
  for (const x of places) {
    if (x.line === null || x.line === undefined) continue;
    const key = placeKey(x);
    if (seen.has(key)) out.push(`文「${String(x.quote).slice(0, 40)}」(${x.file || x.source}:${x.line})が、${seen.get(key)}と${x.where}の 2 か所にある(1 か所にする)`);
    else seen.set(key, x.where);
  }
  return out;
}
