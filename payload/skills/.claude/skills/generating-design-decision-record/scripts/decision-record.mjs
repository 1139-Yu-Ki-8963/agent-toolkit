#!/usr/bin/env node
// 目的: DESIGN.mdの決定の記録.json(形は references/DESIGN.mdの決定の記録.schema.json)の、組み立てたデータを JSON の全文にする部品と、全文を読み直して構造にする部品と、構造の項目どうしの食い違いの一覧を出す部品と、部品の規則の文と画面に出た見た目の規則の文を作る部品。形(欄の抜け、型、選択肢、番号の書式)は、形のファイルが確かめるので、ここでは確かめない。write-decisions.mjs、check-decision-record.mjs、show-result.mjs、make-sample.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし(引数で渡した文字列だけを読む)
// 書くもの: なし
// 終了コード: なし(読めない形のときは、parseRecord が problems に食い違いを入れる)
import { buildName, evidenceJson, parseBuildName, readDecisionItems } from './read-decisions.mjs';
import { addRecordIds, recordIdProblems } from './record-ids.mjs';

// 規則を置く 8 個の節と、規則の見出しの番号の頭の語(リファレンス 決定の記録の形.md の章「規則と出典の項目」)。
export const SECTION_PREFIX = { Colors: 'Colors', Typography: 'Typography', Layout: 'Layout', 'Elevation & Depth': 'Elevation', Shapes: 'Shapes', Motion: 'Motion', Components: 'Components', Accessibility: 'Accessibility' };
export const PREFIXES = Object.values(SECTION_PREFIX);
// 決定の記録のトップレベルの項目の名前の並び(11 個)。
export const KEYS = ['値', '部品', 'プロジェクト', '出典', '既にある DESIGN.md', 'ルールの文書のトークン', '規則', '消す規則', '入れなかった決まり', '雛形', '規則の番号の最大'];
// 画面で測った見た目を使うと選んだ記録だけが、この 12 個目の項目を、最後に持つ。
export const LOOK_KEY = '画面に出た部品の見た目';
// 見た目の 10 の欄の名前。
export const LOOK_FIELDS = ['背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み'];
// 入れ子の組(例: colors.light.primary)の葉も、同じ形で名前にする。
export const TOKEN_NAME = /^(?:(?:colors|rounded|spacing)(?:\.[A-Za-z0-9_-]+)+|(?:typography|components)(?:\.[A-Za-z0-9_-]+){2,})$/;

// 逆引用符で囲んだ文字列(コードの塊)の書き方。作りの文字が逆引用符を持つときは、持つ並びより 1 つ長い逆引用符で囲み、前後が逆引用符のときは空白を 1 つ追加する。
export function codeSpan(s) {
  // 中身にある逆引用符の並びより長い並びで囲むため、続いた逆引用符を数える
  const runs = String(s).match(/`+/g) ?? [];
  const fence = '`'.repeat(runs.length ? Math.max(...runs.map((r) => r.length)) + 1 : 1);
  // 逆引用符で始まるか終わる中身は、囲みの記号とくっつかないように空白を入れる
  const pad = /^`|`$/.test(s) ? ' ' : '';
  return `${fence}${pad}${s}${pad}${fence}`;
}

// ルールの文書の先頭の front matter の、トークンの葉(colors、typography、rounded、spacing、components の下)を、名前と値と行で出す。字下げで入れ子を決める。
export function frontTokensOf(text) {
  // 先頭の BOM を除き、改行が CRLF でも LF でも同じ行に分ける
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  if ((lines[0] ?? '').trim() !== '---') return [];
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  const out = [];
  const stack = [];
  for (const [i, line] of lines.slice(1, end < 0 ? 1 : end).entries()) {
    // 字下げ、名前(引用符つきも含む)、値の 3 つに分ける
    const m = line.match(/^( *)("[^"]*"|'[^']*'|[^\s:#-][^:]*):(?:\s+(.*))?$/);
    if (!m) continue;
    const indent = m[1].length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    // 名前を囲む引用符を除く
    stack.push({ indent, key: m[2].replace(/^["']|["']$/g, '').trim() });
    let v = (m[3] ?? '').trim();
    // 引用符で囲んだ値は、囲みの中だけを取る
    const q = v.match(/^"([^"]*)"|^'([^']*)'/);
    // 引用符のない値は、「#」で始まる注記を除く
    v = q ? (q[1] ?? q[2]) : v.replace(/\s+#.*$/, '');
    const name = stack.map((x) => x.key).join('.');
    // DESIGN.md のトークンの 5 つの組の名前だけを取り、ほかの front matter の行を飛ばす
    if (v !== '' && /^(?:colors|typography|rounded|spacing|components)\./.test(name)) out.push({ name, value: v, line: line.trim(), number: i + 2 });
  }
  return out;
}

// 1 行に書く値にするため、改行とその前後の空白を 1 つの空白にする
const oneLine = (s) => String(s ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();
const pad2 = (n) => String(n).padStart(2, '0');
const ruleId = (r) => `${r.prefix}-${pad2(r.number)}`;

// 作り 1 つの、タグと種類の属性とクラス(構造を持たない作りは、名前から読む)。
const shapeOf = (b) => (b.tag === undefined ? parseBuildName(b.build) : { tag: b.tag, attr: b.attr ?? null, classes: b.classes ?? [] });

// 部品の決定 1 件の規則の文。共通のクラスがあるときは、そのクラスを持つ要素だけを対象にし、ないときは、作りを並べて対象にする。使う作りは、使わない作りと、別のまとまりに移った作り(moved)を除く。規則の文は、人が読む通し番号(まとまりの番号)を使わず、決定の番号は、規則の出典の文 componentSource が持つ。
export function componentRule(d) {
  const used = d.builds.filter((b) => b.kind !== '使わない' && !b.moved);
  const classesOf = (b) => shapeOf(b).classes;
  const common = classesOf(used[0]).filter((c) => used.every((b) => classesOf(b).includes(c)));
  const text = common.length > 0
    ? `${d.tag} の部品のうち、クラス ${common.map(codeSpan).join('、')} をすべて持つ要素は、${used.map((b) => `${codeSpan(b.build)}(${b.kind})`).join('、')} のどれかの作りにする`
    : `${d.tag} の部品は、対象を ${used.map((b) => codeSpan(b.build)).join('、')} に当たる要素だけとし、そのどれかの作りにする`;
  const { tag, attr, classes } = shapeOf(used[0]);
  const open = (extra) => `<${tag}${attr === null ? '' : ` type="${attr}"`}${classes.length ? ` class="${classes.join(' ')}"` : ''}${extra}>`;
  return { text, pass: codeSpan(open('')), fail: codeSpan(open(' style="color:red"')) };
}

// 画面に出た見た目の決定 1 件の規則の文。見た目の 10 の欄の値を、規則の文に書く。
export function lookRule(d) {
  const values = LOOK_FIELDS.map((k) => `${k} ${codeSpan(d.look[k])}`).join('、');
  const { tag, attr, classes } = shapeOf({ build: d.build, tag: d.tag, attr: d.attr, classes: d.classes });
  const open = (extra) => `<${tag}${attr === null ? '' : ` type="${attr}"`}${classes.length ? ` class="${classes.join(' ')}"` : ''}${extra}>`;
  return { text: `${d.use}の部品 ${codeSpan(d.build)} は、画面で測った見た目(${values})にする`, pass: codeSpan(open('')), fail: codeSpan(open(' style="background-color:red"')) };
}
// 画面に出た見た目の規則の出典の文。先頭の決定の番号(D<番号>)は、前の DESIGN.md の規則と今の決定を結び付ける。
export const lookSource = (d) => `${d.id}: ${d.use}の画面に出た見た目`;

// 部品の規則の出典の文。先頭の決定の番号(D<番号>)は、前の DESIGN.md の部品の規則と今の部品の決定を結び付ける。
export const componentSource = (d) => `${d.id}: ${d.tag} の部品`;

const ref = (r) => ({ '文書の id': r.source, ファイル: r.file || null, 行: r.line ?? null, 文: oneLine(r.text ?? r.quote) });
const sentenceRef = (r) => ({ '文書の id': r.source, ファイル: r.file || null, 行: r.line ?? null, 文: oneLine(r.quote) });

// 規則 1 件の JSON の組。引数の rule は、{prefix, number, text, source, file, line, quote, weight, place, pass, fail, tokens, origin, rejected}。
export function ruleJson(r) {
  return {
    頭の語: r.prefix,
    番号: r.number,
    見出し: ruleId(r),
    規則の文: oneLine(r.text),
    決まりの対象: oneLine(r.target),
    出典: sentenceRef(r),
    重さ: r.weight,
    確かめる場所: r.place,
    合格の例: oneLine(r.pass),
    違反の例: oneLine(r.fail),
    例文の出どころ: r.exampleOrigin ?? '実行者が書いた',
    トークン: r.tokens,
    番号の由来: r.origin,
    採らなかった決まり: (r.rejected ?? []).map((x) => ({ ...sentenceRef(x), 採らなかった理由: oneLine(x.reason) })),
  };
}

// データから、決定の記録の JSON の全文(字下げは空白 2 つ、末尾は改行 1 つ、決まった 11 個の項目と、あるときだけ「画面に出た部品の見た目」)を作る。データの値と部品は、前の決定を含む全件とする。
export function renderRecord(data) {
  const p = data.project;
  const e = data.existing;
  const out = {
    値: data.values.map((d) => ({ 決定の番号: d.id, 値の使いみち: d.role, トークンの名前: d.token, 値: d.value, 値の内容の番号: d.valueNumber, 根拠: evidenceJson(d.evidence), 使われた回数: d.count, 決めた日: d.date })),
    部品: data.parts.map((d) => ({
      決定の番号: d.id,
      タグ: d.tag,
      まとまりの内容の番号: d.groupNumber,
      作り: d.builds.map((b) => {
        const s = shapeOf(b);
        return { 作りの名前: b.build, タグ: s.tag, 種類の属性: s.attr, クラス: s.classes, 区分: b.kind, 別のまとまりに移った: Boolean(b.moved), 部品の内容の番号: b.number };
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

// 記録の全文を構造にする。形(欄の抜け、型、選択肢)は、書く前と読む前に形のファイルで確かめた JSON だけを渡す。JSON として読めないことと、項目の並びが決めた順でないことは、problems に入れる。
export function parseRecord(text) {
  const problems = [];
  let json;
  try { json = JSON.parse(text); } catch (e) { return { ...empty(), problems: [`JSON として読めない(${String(e.message).split('\n')[0]})`] }; }
  if (!isObject(json)) return { ...empty(), problems: ['決定の記録が、JSON の組(オブジェクト)でない'] };
  const order = Object.keys(json).join('|');
  if (order !== KEYS.join('|') && order !== [...KEYS, LOOK_KEY].join('|')) problems.push(`項目の並びが決めた順(${KEYS.join('、')}。画面で測った見た目を使うときだけ、最後に ${LOOK_KEY})と違う`);
  problems.push(...recordIdProblems(json));
  const decisions = readDecisionItems({ 値: json['値'] ?? [], 部品: json['部品'] ?? [], [LOOK_KEY]: json[LOOK_KEY] ?? [] });
  const list = (key) => (Array.isArray(json[key]) ? json[key] : []);
  // 出典の組({文書の id、ファイル、行、文})。
  const srcOf = (x) => ({ source: x['文書の id'], file: x['ファイル'] ?? '', line: x['行'] ?? null, quote: x['文'] });
  const pj = isObject(json['プロジェクト']) ? json['プロジェクト'] : {};
  const project = { name: pj.name ?? '', description: pj.description ?? '', overview: (pj['Overview の文'] ?? []).map((o) => { const x = srcOf(o); return { source: x.source, file: x.file, line: x.line, text: x.quote }; }) };
  const sources = list('出典').map((s) => ({ id: s['文書の id'], title: s['題名'], location: s['場所'], version: s.version, state: s['状態'] }));
  const ex = isObject(json['既にある DESIGN.md']) ? json['既にある DESIGN.md'] : {};
  const existing = {
    form: ex['形'] ?? '',
    sha256: ex.sha256 ?? 'なし',
    sources: (ex['出典'] ?? []).map((s) => ({ id: s['文書の id'], title: s['題名'], location: s['場所'], version: s.version })),
    max: isObject(ex['規則の最大の番号']) ? { ...ex['規則の最大の番号'] } : {},
  };
  const tokens = list('ルールの文書のトークン').map((t) => { const x = srcOf(t['出典']); return { name: t['トークンの名前'], value: t['値'], source: x.source, file: x.file, line: x.line, quote: x.quote }; });
  const rules = list('規則').map((r) => {
    const x = srcOf(r['出典']);
    return { prefix: r['頭の語'], number: r['番号'], heading: r['見出し'], text: r['規則の文'], target: r['決まりの対象'] ?? '', exampleOrigin: r['例文の出どころ'] ?? '実行者が書いた', source: x.source, file: x.file, line: x.line, quote: x.quote, weight: r['重さ'], place: r['確かめる場所'], pass: r['合格の例'], fail: r['違反の例'], tokens: r['トークン'], origin: r['番号の由来'], rejected: (r['採らなかった決まり'] ?? []).map((y) => ({ ...srcOf(y), reason: y['採らなかった理由'] })) };
  });
  const excluded = list('入れなかった決まり').map((x) => ({ ...srcOf(x), reason: x['入れなかった理由'] }));
  const tp = json['雛形'];
  const template = isObject(tp) ? { state: tp['状態'], source: tp['文書の id'], location: tp['場所'], version: tp.version } : null;
  const max = isObject(json['規則の番号の最大']) ? { ...json['規則の番号の最大'] } : {};
  return { values: decisions.values, parts: decisions.parts, looks: decisions.looks, project, sources, existing, tokens, rules, removed: list('消す規則'), excluded, template, max, problems };
}

function empty() {
  return { values: [], parts: [], looks: [], project: { name: '', description: '', overview: [] }, sources: [], existing: { form: '', sources: [], max: {}, sha256: 'なし' }, tokens: [], rules: [], removed: [], excluded: [], template: null, max: {} };
}

// 文 1 件の場所の名前。鍵は「文書の id、ファイル、行、文そのもの」で、文は、引数の quote か text から取り、先頭の箇条書きの印(「- 」「* 」「+ 」「1. 」など)とすべての空白を除いてから入れる。同じ行にある別の文は、別の場所になる。
export const placeKey = (x) => `${x.source} ${x.file || ''} ${x.line} ${String(x.quote ?? x.text ?? '').replace(/^\s*(?:[-*+]|\d+\.)\s+/, '').replace(/\s+/g, '')}`;

// 読み直した構造の、項目どうしの食い違いの一覧。0 件なら、DESIGN.md を AI の判断なしに作れる。形(欄の型、選択肢、番号の書式)は、形のファイルが確かめるので、ここでは、項目をまたぐ食い違いだけを見る。
export function recordProblems(rec) {
  const out = [...rec.problems];
  const ids = new Set(rec.sources.map((s) => s.id));
  if (rec.sources.filter((s) => s.state === '決定の記録').length !== 1) out.push('状態が「決定の記録」の出典が、ちょうど 1 件でない');
  if (new Set(rec.sources.map((s) => s.id)).size !== rec.sources.length) out.push('出典の番号が重なっている');
  const heads = new Set();
  for (const r of rec.rules) {
    const id = ruleId(r);
    if (r.heading !== id) out.push(`規則 ${id} の見出しが、頭の語と番号から作る見出しと違う`);
    if (heads.has(id)) out.push(`規則の見出し ${id} が重なっている`);
    heads.add(id);
    if (!ids.has(r.source)) out.push(`規則 ${id} の出典 ${r.source} が、項目「出典」にない`);
    for (const x of r.rejected) if (!ids.has(x.source)) out.push(`規則 ${id} の採らなかった決まりの出典 ${x.source} が、項目「出典」にない`);
    if ((rec.max[r.prefix] ?? 0) < r.number) out.push(`規則 ${id} の番号が、項目「規則の番号の最大」の ${r.prefix} の最大 ${rec.max[r.prefix] ?? 0} より大きい`);
    // 番号を引き継ぐ 3 つの出どころの規則は、既にある最大の番号以下でも誤りにしない
    if ((rec.existing.max[r.prefix] ?? 0) >= r.number && !/^(?:既にある規則|部品の決定|画面の見た目の決定)/.test(r.origin)) out.push(`規則 ${id} の番号が、既にある DESIGN.md の最大 ${rec.existing.max[r.prefix]} 以下なのに、由来が「既にある規則」でない`);
  }
  for (const t of rec.tokens) if (!ids.has(t.source)) out.push(`ルールの文書のトークン ${t.name} の出典 ${t.source} が、項目「出典」にない`);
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
  // ルールの文書の文を持たない、決定から作った規則を、文の重なりの確かめから外す
  const places = [...rec.rules.flatMap((r) => (/^(?:部品の決定|画面の見た目の決定)/.test(r.origin) ? [] : [{ ...r, where: `規則 ${ruleId(r)} の出典` }, ...r.rejected.map((x) => ({ ...x, where: `規則 ${ruleId(r)} の採らなかった決まり` }))])), ...rec.excluded.map((x) => ({ ...x, where: '入れなかった決まり' }))];
  for (const x of places) {
    if (x.line === null || x.line === undefined) continue;
    const key = placeKey(x);
    if (seen.has(key)) out.push(`文「${String(x.quote).slice(0, 40)}」(${x.file || x.source}:${x.line})が、${seen.get(key)}と${x.where}の 2 か所にある(1 か所にする)`);
    else seen.set(key, x.where);
  }
  return out;
}
