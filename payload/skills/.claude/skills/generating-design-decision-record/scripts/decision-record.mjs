#!/usr/bin/env node
// 目的: DESIGN.mdの決定の記録.md の、章「値」「部品」のあとに続く決まった形の章(プロジェクト、出典、既にある DESIGN.md、ルールの文書のトークン、規則、消す規則、入れなかった決まり、規則に振り分けた文、雛形、規則の番号の最大)を、組み立てて文にする部品と、記録の全文を読み直して構造にする部品と、構造の食い違いの一覧を出す部品。write-decisions.mjs、check-decision-record.mjs、make-sample.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし(引数で渡した文字列だけを読む)
// 書くもの: なし
// 終了コード: なし(読めない形のときは、parseRecord が problems に食い違いを入れる)
import { codeSpan, parseDecisions, readSpans } from './read-decisions.mjs';

// 規則を置く 8 個の節と、規則の見出しの番号の頭の語(リファレンス 決定の記録の形.md の章「規則の章」)。
export const SECTION_PREFIX = { Colors: 'Colors', Typography: 'Typography', Layout: 'Layout', 'Elevation & Depth': 'Elevation', Shapes: 'Shapes', Motion: 'Motion', Components: 'Components', Accessibility: 'Accessibility' };
export const PREFIXES = Object.values(SECTION_PREFIX);
export const WEIGHTS = ['直す', 'できれば直す'];
export const PLACES = ['コード', '画面', 'コードと画面'];
export const SOURCE_STATES = ['新規', '版更新', '作り直さない', '雛形を使う', '決定の記録'];
export const FORMS = ['なし', '前の版の形', 'front matter のトークンの形', '文章の形'];
export const CHAPTERS = ['値', '部品', 'プロジェクト', '出典', '既にある DESIGN.md', 'ルールの文書のトークン', '規則', '消す規則', '入れなかった決まり', '規則に振り分けた文', '雛形', '規則の番号の最大'];
// 入れ子の組(例: colors.light.primary)の葉も、同じ形で名前にする。
export const TOKEN_NAME = /^(?:(?:colors|rounded|spacing)(?:\.[A-Za-z0-9_-]+)+|(?:typography|components)(?:\.[A-Za-z0-9_-]+){2,})$/;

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
const withPath = (p) => (p ? `${p} ` : '');

// 部品の決定 1 件の規則の文。共通のクラスがあるときは、そのクラスを持つ要素だけを対象にし、ないときは、作りを並べて対象にする。使う作りは、使わない作りと、作り 1 つのまとまりに移った作り(moved)を除く。
export function componentRule(d) {
  const used = d.builds.filter((b) => b.kind !== '使わない' && !b.moved);
  const classesOf = (b) => b.build.split('.').slice(1);
  const common = classesOf(used[0]).filter((c) => used.every((b) => classesOf(b).includes(c)));
  const text = common.length > 0
    ? `${d.tag} の部品 ${d.group} のうち、クラス ${common.map(codeSpan).join('、')} をすべて持つ要素は、${used.map((b) => `${codeSpan(b.build)}(${b.kind})`).join('、')} のどれかの作りにする`
    : `${d.tag} の部品 ${d.group} は、対象を ${used.map((b) => codeSpan(b.build)).join('、')} に当たる要素だけとし、そのどれかの作りにする`;
  const [tag, ...classes] = used[0].build.split('.');
  const open = classes.length ? `<${tag} class="${classes.join(' ')}">` : `<${tag}>`;
  return { text, pass: codeSpan(open), fail: codeSpan(`<${tag} style="color:red">`) };
}

// 規則 1 件の塊。引数の rule は、章「規則」の 1 件({prefix, number, text, source, file, quote, weight, place, pass, fail, tokens, rejected, origin})。
export function renderRule(r) {
  const lines = [
    `### ${r.prefix}-${String(r.number).padStart(2, '0')}: ${oneLine(r.text)}`,
    `- 出典: ${r.source} ${withPath(r.file)}「${oneLine(r.quote)}」`,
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

const bullets = (list, none = 'なし') => (list.length ? list.join('\n') : `- ${none}`);
const pad2 = (n) => String(n).padStart(2, '0');

// データから、決まった形の章の全文を、決まった順で作る。章の見出しの前後は空行 1 行。
export function renderChapters(data) {
  const out = [];
  const chapter = (title, body) => out.push(`## ${title}\n\n${body}`);
  const p = data.project;
  chapter('プロジェクト', [`- name: ${oneLine(p.name)}`, `- description: ${oneLine(p.description)}`, ...p.overview.map((o) => `- Overview の文: ${o.source} ${withPath(o.file)}「${oneLine(o.text)}」`)].join('\n'));
  chapter('出典', data.sources.map((s) => [`### ${s.id}`, `- 題名: ${oneLine(s.title)}`, `- 場所: ${oneLine(s.location)}`, `- version: ${oneLine(s.version)}`, `- 状態: ${s.state}`].join('\n')).join('\n\n'));
  const e = data.existing;
  chapter('既にある DESIGN.md', [`- 形: ${e.form}`, ...e.sources.map((s) => `- 既にある出典: ${s.id} ${oneLine(s.title)}(場所: ${oneLine(s.location)}、version: ${oneLine(s.version)})`), `- 既にある規則の最大の番号: ${PREFIXES.map((x) => `${x} ${e.max[x] ?? 0}`).join('、')}`, `- 読んだ DESIGN.md の sha256: ${e.sha256 ?? 'なし'}`].join('\n'));
  chapter('ルールの文書のトークン', bullets(data.tokens.map((t) => `- ${t.name}: ${codeSpan(t.value)}(出典: ${t.source} ${withPath(t.file)}「${oneLine(t.quote)}」)`)));
  chapter('規則', data.rules.length ? data.rules.map(renderRule).join('\n\n') : 'なし');
  chapter('消す規則', bullets(data.removed.map((x) => `- ${x}`)));
  chapter('入れなかった決まり', bullets(data.excluded.map((x) => `- 決まりの引用: ${x.source} ${withPath(x.file)}「${oneLine(x.quote)}」(入れなかった理由: ${oneLine(x.reason)})`)));
  chapter('規則に振り分けた文', bullets(data.sentences.map((x) => `- ${x.kind}: ${x.label} 「${oneLine(x.quote)}」(行き先: ${x.where})`)));
  chapter('雛形', data.template ? `- デジタル庁デザインシステム: ${data.template.state}(出典: ${data.template.source}、場所: ${data.template.location}、version: ${data.template.version})` : '- なし');
  chapter('規則の番号の最大', PREFIXES.map((x) => `- ${x}: ${data.max[x] ?? 0}`).join('\n'));
  return `${out.join('\n\n')}\n`;
}

// 章「値」と「部品」の前後を保つため、記録の全文を、章の見出しで分ける。見出しの前の文(題名)は、title に入れる。
export function splitChapters(text) {
  const chapters = new Map();
  let title = [];
  let name = null;
  let body = [];
  const flush = () => { if (name !== null) chapters.set(name, body.join('\n').replace(/^\n+|\n+$/g, '')); };
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { flush(); name = h[1]; body = []; } else if (name === null) title.push(line); else body.push(line);
  }
  flush();
  return { title: title.join('\n').trim(), chapters };
}

const items = (body) => body.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
const noneOr = (body) => items(body).filter((x) => x !== 'なし');

// 「<出典の番号> [<相対パス> ]「<引用>」」の形。
const SRC = /^(S\d+) (?:([^「]*?) )?「(.*)」$/;

// 記録の全文を構造にする。読めない行や、決まった形に合わない章は、problems に入れる。
export function parseRecord(text) {
  const problems = [];
  const { chapters } = splitChapters(text);
  const get = (name) => {
    if (!chapters.has(name)) { problems.push(`章「${name}」がない`); return ''; }
    return chapters.get(name);
  };
  // 決めた章のほかの章(人が書いたメモなど)は、決めた章の後ろに残すので、並びの確かめに入れず、extra に挙げる。
  const order = [...chapters.keys()].filter((c) => CHAPTERS.includes(c));
  const want = CHAPTERS.filter((c) => chapters.has(c));
  if (order.join('|') !== want.join('|')) problems.push(`章の並びが決めた順(${CHAPTERS.join('、')})と違う`);
  const extra = [...chapters.keys()].filter((c) => !CHAPTERS.includes(c));
  const decisions = parseDecisions(`## 値\n${get('値')}\n## 部品\n${get('部品')}\n`);
  for (const [chapter, list] of [['値', decisions.values], ['部品', decisions.parts]]) {
    const lines = get(chapter).split('\n').filter((l) => /^- D\d+: /.test(l));
    if (lines.length !== list.length) problems.push(`章「${chapter}」の ${lines.length - list.length} 行が、決めた形で読めない`);
  }

  const project = { name: '', description: '', overview: [] };
  for (const x of items(get('プロジェクト'))) {
    let m;
    if ((m = x.match(/^name: (.+)$/))) project.name = m[1];
    else if ((m = x.match(/^description: (.+)$/))) project.description = m[1];
    else if ((m = x.match(/^Overview の文: (.+)$/))) {
      const s = m[1].match(SRC);
      if (s) project.overview.push({ source: s[1], file: s[2] ?? '', text: s[3] }); else problems.push(`章「プロジェクト」の行「${x}」が読めない`);
    } else problems.push(`章「プロジェクト」の行「${x}」が読めない`);
  }
  if (!project.name) problems.push('章「プロジェクト」に name がない');
  if (!project.description) problems.push('章「プロジェクト」に description がない');

  const sources = [];
  for (const block of get('出典').split(/\n(?=### )/).filter(Boolean)) {
    const lines = block.split('\n');
    const id = lines[0].match(/^### (S\d+)$/)?.[1];
    const f = Object.fromEntries(lines.slice(1).map((l) => l.match(/^- (題名|場所|version|状態): (.*)$/)).filter(Boolean).map((m) => [m[1], m[2]]));
    if (!id || !f['題名'] || !f['場所'] || f.version === undefined || !f['状態']) { problems.push(`章「出典」の塊「${lines[0]}」が、題名、場所、version、状態をそろえて持たない`); continue; }
    sources.push({ id, title: f['題名'], location: f['場所'], version: f.version, state: f['状態'] });
  }

  const existing = { form: '', sources: [], max: {}, sha256: 'なし' };
  for (const x of items(get('既にある DESIGN.md'))) {
    let m;
    if ((m = x.match(/^形: (.+)$/))) existing.form = m[1];
    else if ((m = x.match(/^既にある出典: (S\d+) (.*)\(場所: (.*)、version: (.*)\)$/))) existing.sources.push({ id: m[1], title: m[2], location: m[3], version: m[4] });
    else if ((m = x.match(/^読んだ DESIGN.md の sha256: (.+)$/))) existing.sha256 = m[1];
    else if ((m = x.match(/^既にある規則の最大の番号: (.+)$/))) for (const k of m[1].split('、')) { const n = k.match(/^(\S+) (\d+)$/); if (n) existing.max[n[1]] = Number(n[2]); else problems.push(`章「既にある DESIGN.md」の最大の番号「${k}」が読めない`); }
    else problems.push(`章「既にある DESIGN.md」の行「${x}」が読めない`);
  }

  const tokens = [];
  for (const x of noneOr(get('ルールの文書のトークン'))) {
    const m = x.match(/^(\S+): (`+)(.*?)\2\(出典: (S\d+) (?:([^「]*?) )?「(.*)」\)$/);
    if (m) tokens.push({ name: m[1], value: readSpans(`${m[2]}${m[3]}${m[2]}`)[0]?.text ?? m[3], source: m[4], file: m[5] ?? '', quote: m[6] }); else problems.push(`章「ルールの文書のトークン」の行「${x}」が読めない`);
  }

  const rules = [];
  const ruleBody = get('規則');
  if (ruleBody !== 'なし') {
    for (const block of ruleBody.split(/\n(?=### )/).filter(Boolean)) {
      const lines = block.split('\n');
      const h = lines[0].match(/^### (\S+)-(\d{2,}): (.+)$/);
      if (!h) { problems.push(`章「規則」の塊の見出し「${lines[0]}」が、「### <頭の語>-<2 桁以上の番号>: <規則の文>」の形でない`); continue; }
      const r = { prefix: h[1], number: Number(h[2]), text: h[3], source: '', file: '', quote: '', weight: '', place: '', pass: '', fail: '', tokens: [], origin: '', rejected: [] };
      const seen = [];
      for (const l of lines.slice(1).filter((x) => x.trim() !== '')) {
        let m;
        if ((m = l.match(/^- 出典: (.+)$/))) { const s = m[1].match(SRC); if (s) { r.source = s[1]; r.file = s[2] ?? ''; r.quote = s[3]; } seen.push('出典'); }
        else if ((m = l.match(/^- 重さ: (.+)$/))) { r.weight = m[1]; seen.push('重さ'); }
        else if ((m = l.match(/^- 確かめる場所: (.+)$/))) { r.place = m[1]; seen.push('確かめる場所'); }
        else if ((m = l.match(/^- 合格の例: (.+)$/))) { r.pass = m[1]; seen.push('合格の例'); }
        else if ((m = l.match(/^- 違反の例: (.+)$/))) { r.fail = m[1]; seen.push('違反の例'); }
        else if ((m = l.match(/^- トークン: (.+)$/))) { r.tokens = m[1] === 'なし' ? [] : m[1].split('、'); seen.push('トークン'); }
        else if ((m = l.match(/^- 番号の由来: (.+)$/))) { r.origin = m[1]; seen.push('番号の由来'); }
        else if ((m = l.match(/^- 採らなかった決まり: (S\d+) (?:([^「]*?) )?「(.*)」\(採らなかった理由: (.*)\)$/))) r.rejected.push({ source: m[1], file: m[2] ?? '', quote: m[3], reason: m[4] });
        else problems.push(`規則 ${h[1]}-${h[2]} の行「${l}」が読めない`);
      }
      for (const k of ['出典', '重さ', '確かめる場所', '合格の例', '違反の例', 'トークン', '番号の由来']) if (!seen.includes(k)) problems.push(`規則 ${h[1]}-${h[2]} に行「${k}」がない`);
      rules.push(r);
    }
  }

  const removed = noneOr(get('消す規則'));
  const excluded = [];
  for (const x of noneOr(get('入れなかった決まり'))) {
    const m = x.match(/^決まりの引用: (S\d+) (?:([^「]*?) )?「(.*)」\(入れなかった理由: (.*)\)$/);
    if (m) excluded.push({ source: m[1], file: m[2] ?? '', quote: m[3], reason: m[4] }); else problems.push(`章「入れなかった決まり」の行「${x}」が読めない`);
  }
  const sentences = [];
  for (const x of noneOr(get('規則に振り分けた文'))) {
    const m = x.match(/^(規則|入れなかった決まり): (\S+) 「(.*)」\(行き先: (.+)\)$/);
    if (m) sentences.push({ kind: m[1], label: m[2], quote: m[3], where: m[4] }); else problems.push(`章「規則に振り分けた文」の行「${x}」が読めない`);
  }
  let template = null;
  const tl = noneOr(get('雛形'));
  if (tl.length > 0) {
    const m = tl[0].match(/^デジタル庁デザインシステム: (使う|作り直さない)\(出典: (S\d+)、場所: (.*)、version: (.*)\)$/);
    if (m) template = { state: m[1], source: m[2], location: m[3], version: m[4] }; else problems.push(`章「雛形」の行「${tl[0]}」が読めない`);
  }
  const max = {};
  for (const x of items(get('規則の番号の最大'))) {
    const m = x.match(/^(\S+): (\d+)$/);
    if (m) max[m[1]] = Number(m[2]); else problems.push(`章「規則の番号の最大」の行「${x}」が読めない`);
  }
  return { values: decisions.values, parts: decisions.parts, project, sources, existing, tokens, rules, removed, excluded, sentences, template, max, extra, problems };
}

const ruleId = (r) => `${r.prefix}-${pad2(r.number)}`;
const norm = (s) => String(s ?? '').replace(/[`*_]/g, '').replace(/\s+/g, '');

// 読み直した構造の、章どうしの食い違いの一覧。0 件なら、DESIGN.md を AI の判断なしに作れる。
export function recordProblems(rec) {
  const out = [...rec.problems];
  const ids = new Set(rec.sources.map((s) => s.id));
  for (const s of rec.sources) if (!SOURCE_STATES.includes(s.state)) out.push(`出典 ${s.id} の状態「${s.state}」が、選択肢(${SOURCE_STATES.join('、')})にない`);
  if (rec.sources.filter((s) => s.state === '決定の記録').length !== 1) out.push('状態が「決定の記録」の出典が、ちょうど 1 件でない');
  if (new Set(rec.sources.map((s) => s.id)).size !== rec.sources.length) out.push('出典の番号が重なっている');
  if (!FORMS.includes(rec.existing.form)) out.push(`章「既にある DESIGN.md」の形「${rec.existing.form}」が、選択肢(${FORMS.join('、')})にない`);
  const used = new Set();
  const heads = new Set();
  for (const r of rec.rules) {
    const id = ruleId(r);
    if (heads.has(id)) out.push(`規則の見出し ${id} が重なっている`);
    heads.add(id);
    if (!PREFIXES.includes(r.prefix)) out.push(`規則 ${id} の頭の語が、選択肢(${PREFIXES.join('、')})にない`);
    if (!WEIGHTS.includes(r.weight)) out.push(`規則 ${id} の重さ「${r.weight}」が、選択肢(${WEIGHTS.join('、')})にない`);
    if (!PLACES.includes(r.place)) out.push(`規則 ${id} の確かめる場所「${r.place}」が、選択肢(${PLACES.join('、')})にない`);
    if (!ids.has(r.source)) out.push(`規則 ${id} の出典 ${r.source} が、章「出典」にない`);
    for (const x of r.rejected) if (!ids.has(x.source)) out.push(`規則 ${id} の採らなかった決まりの出典 ${x.source} が、章「出典」にない`);
    for (const t of r.tokens) if (!TOKEN_NAME.test(t)) out.push(`規則 ${id} のトークン「${t}」が、トークンの名前の形でない`);
    if ((rec.max[r.prefix] ?? 0) < r.number) out.push(`規則 ${id} の番号が、章「規則の番号の最大」の ${r.prefix} の最大 ${rec.max[r.prefix] ?? 0} より大きい`);
    if ((rec.existing.max[r.prefix] ?? 0) >= r.number && !/^(?:既にある規則|部品の決定)/.test(r.origin)) out.push(`規則 ${id} の番号が、既にある DESIGN.md の最大 ${rec.existing.max[r.prefix]} 以下なのに、由来が「既にある規則」でない`);
    used.add(id);
  }
  for (const id of rec.removed) if (!/^[A-Za-z]+-\d{2,}$/.test(id)) out.push(`章「消す規則」の「${id}」が、規則の見出しの番号の形でない`);
  for (const t of rec.tokens) {
    if (!TOKEN_NAME.test(t.name)) out.push(`ルールの文書のトークン「${t.name}」が、トークンの名前の形でない`);
    if (!ids.has(t.source)) out.push(`ルールの文書のトークン ${t.name} の出典 ${t.source} が、章「出典」にない`);
  }
  for (const o of rec.project.overview) if (!ids.has(o.source)) out.push(`Overview の文の出典 ${o.source} が、章「出典」にない`);
  for (const x of rec.excluded) if (!ids.has(x.source)) out.push(`入れなかった決まりの出典 ${x.source} が、章「出典」にない`);
  if (rec.template && !ids.has(rec.template.source)) out.push(`雛形の出典 ${rec.template.source} が、章「出典」にない`);
  // 部品の決定は、使う作りがあるものすべてに、対応する規則を 1 件持つ。
  for (const d of rec.parts) {
    const adopted = d.builds.filter((b) => b.kind !== '使わない');
    if (adopted.length === 0) continue;
    const hit = rec.rules.filter((r) => r.prefix === 'Components' && r.origin === `部品の決定 ${d.id}`);
    if (hit.length !== 1) out.push(`部品の決定 ${d.id} に対応する規則が、${hit.length} 件ある(1 件にする)`);
  }
  // 規則か入れなかった決まりに振り分けた文は、同じ文が 2 つ以上あっても、文の数と同じ数だけ、規則の出典と採らなかった決まりの引用か、入れなかった決まりの引用にある。
  const quoted = [...rec.rules.flatMap((r) => (r.origin.startsWith('部品の決定') ? [] : [r.quote, ...r.rejected.map((x) => x.quote)])), ...rec.excluded.map((x) => x.quote)].map(norm);
  const wanted = new Map();
  for (const s of rec.sentences) wanted.set(norm(s.quote), [...(wanted.get(norm(s.quote)) ?? []), s]);
  for (const [key, list] of wanted) {
    const n = quoted.filter((x) => x === key).length;
    if (n !== list.length) out.push(`振り分けた文「${list[0].quote.slice(0, 40)}」が ${list.length} 件あるのに、規則と入れなかった決まりの引用に ${n} 回ある(同じ数にする)`);
  }
  for (const s of rec.sentences) if (s.kind === '規則' && !heads.has(s.where)) out.push(`振り分けた文「${s.quote.slice(0, 40)}」の行き先 ${s.where} が、章「規則」にない`);
  return out;
}
