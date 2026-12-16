#!/usr/bin/env node
// 目的: 選ぶ画面と選択のファイルが共に使う部品(値の群とトークンの対応、作り、決定の候補の組み立て、選択の確かめの印、選択の確かめ)。build-choices.mjs、find-choices.mjs、write-decisions.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: buildCandidates が <一時フォルダのパス>/rules-<番号>.json と rule-<番号>.json、引数で渡した棚卸し、DESIGN.md の front matter、決定の記録の本文
// 書くもの: なし
// 終了コード: なし(読めないときは例外を投げる)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseDecisions } from './read-decisions.mjs';

// 棚卸しの値の群ごとの、DESIGN.md のトークンの名前の形。「*」に人が名前を入れる。
export const GROUPS = {
  色: 'colors.*', 書体: 'typography.*.fontFamily', 文字の大きさ: 'typography.*.fontSize', 文字の太さ: 'typography.*.fontWeight', 行の高さ: 'typography.*.lineHeight', 字間: 'typography.*.letterSpacing',
  余白: 'spacing.*', 角の丸み: 'rounded.*', 影: 'elevation.*', 動き: 'motion.*',
};
export const ROLE_NAMES = { primary: '主の色', secondary: '副の色', accent: '強調の色', surface: '背景の色', text: '文字の色', error: 'エラーの色' };
export const KINDS = ['基本', '変種', '画面専用', '使わない'];
export const CLASSES = ['規則', '入れなかった決まり', '決まりでない'];
export const HTML_NAME = '決定の選択.html';
export const CANDIDATES_NAME = '決定の候補.json';
export const SELECTION_NAME = '決定の選択.json';
export const RECORD_NAME = 'DESIGN.mdの決定の記録.md';

export const sha12 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
export const tokenOf = (group, name) => GROUPS[group].replace('*', name);
export const nameOf = (group, token) => {
  const re = new RegExp('^' + GROUPS[group].split('*').map((s) => s.replace(/\./g, '\\.')).join('([A-Za-z0-9_-]+)') + '$');
  return re.exec(token)?.[1] ?? null;
};
export const buildOf = (part) => [String(part['タグ']).toLowerCase(), ...(part['クラス'] ?? [])].join('.');
const same = (v) => String(v).toLowerCase().replace(/\s+/g, '');
const occurrence = (o) => (o ? { file: o['ファイル'], line: o['行'], quote: String(o['引用'] ?? '') } : null);

// DESIGN.md の front matter の、葉のキー(「.」でつないだ名前)と値の一覧。字下げで入れ子を決める。
export function frontTokens(text) {
  const lines = text.split(/\r?\n/);
  // 先頭の BOM は、trim() が空白として外す。
  if ((lines[0] ?? '').trim() !== '---') return new Map();
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  const out = new Map();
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
    if (v !== '') out.set(stack.map((s) => s.key).join('.'), v);
  }
  return out;
}

// 部品のまとまりの変種の、勧める区分。定義のないクラスだけの作りは使わない、定義があるうち回数が最も多い作りは基本、1 つのファイルに 1 回だけの作りは画面専用、ほかは変種。
// まとまりのすべての作りが定義のないクラスだけのとき(Tailwind のように、クラスの定義がリポジトリの外にあるとき)は、すべての作りを使える作りとする。
function proposeKinds(variants, classes) {
  const defined = (v) => !(v.classes.length > 0 && v.classes.every((c) => classes[c]?.['定義がある'] === false));
  const usable = variants.some(defined) ? defined : () => true;
  const best = variants.filter(usable).sort((a, b) => b.count - a.count)[0];
  return Object.fromEntries(variants.map((v) => [v.id, !usable(v) ? '使わない' : v === best ? '基本' : v.count === 1 && v.files === 1 ? '画面専用' : '変種']));
}

// CSS 変数の名前の頭の語と、その語が指す値の分類。
const PREFIXES = {
  色: ['color', 'colour'], 書体: ['font-family', 'font'], 文字の大きさ: ['font-size', 'fs', 'text'], 文字の太さ: ['font-weight', 'fw'], 行の高さ: ['line-height', 'leading'], 字間: ['letter-spacing', 'tracking'],
  余白: ['space', 'spacing'], 角の丸み: ['radius', 'rounded'], 影: ['shadow', 'elevation'], 動き: ['duration', 'motion', 'transition'],
};
// 棚卸しの値の 1 件に付く CSS 変数の名前。同じ値を持つ変数のうち、頭の語がこの分類の語のもの(語を外す)を先に使い、なければ、どの分類の語も持たないものを使う。ほかの分類の語を持つ変数は使わない。
function variableName(variables, value, group) {
  const names = (Array.isArray(variables) ? variables : []).filter((v) => same(v['値'] ?? '') === same(value))
    .map((v) => String(v['名前'] ?? '').replace(/^--/, '')).filter((n) => /^[A-Za-z0-9_-]+$/.test(n));
  // 名前の頭に当たる語のうち、最も長い語の分類。
  const groupOf = (n) => Object.entries(PREFIXES).flatMap(([g, words]) => words.map((w) => [g, w])).filter(([, w]) => n.startsWith(`${w}-`)).sort((a, b) => b[1].length - a[1].length)[0];
  const own = names.find((n) => groupOf(n)?.[0] === group);
  if (own) return own.slice(groupOf(own)[1].length + 1);
  return names.find((n) => !groupOf(n)) ?? '';
}

export function buildCandidates({ inventory, designText, recordText, tmp }) {
  const decided = recordText ? parseDecisions(recordText) : { values: [], parts: [] };
  const front = designText ? frontTokens(designText) : new Map();
  const used = new Set();
  const values = [];
  // 勧めに使ったトークン。同じトークン名は 1 つの値にだけ勧める(:root と .dark が同じ変数名を持つときなど)。
  const proposed = new Set();
  for (const group of Object.keys(GROUPS)) {
    (inventory['値']?.[group] ?? []).forEach((v, i) => {
      const value = String(v['値']);
      const d = decided.values.find((x) => !used.has(x.id) && nameOf(group, x.token) !== null && same(x.value) === same(value));
      if (d) used.add(d.id);
      const existing = [...front].find(([token, fv]) => nameOf(group, token) !== null && same(fv) === same(value));
      const first = (v['出現'] ?? [])[0];
      let name = '';
      let role = '';
      let from = 'なし';
      if (d) { name = nameOf(group, d.token); role = d.role; from = `決定の記録 ${d.id}`; }
      else if (existing) { name = nameOf(group, existing[0]); from = '既にある DESIGN.md'; }
      else if (variableName(inventory['CSS変数'], value, group)) { name = variableName(inventory['CSS変数'], value, group); from = 'CSS 変数の名前'; }
      if (name !== '' && proposed.has(tokenOf(group, name))) { name = ''; from = 'なし'; }
      else if (name !== '') proposed.add(tokenOf(group, name));
      values.push({ key: `${group}:${i}`, group, value, count: v['回数'] ?? 0, place: occurrence(first), property: first?.['プロパティ'] ?? '', adopt: name !== '', name, role, from });
    });
  }
  const byId = new Map((inventory['部品'] ?? []).map((p) => [p.id, p]));
  const usedParts = new Set();
  const groups = (inventory['部品のまとまり'] ?? []).map((g) => ({ g, variants: (g['変種'] ?? []).map((id) => byId.get(id)).filter(Boolean).map((p) => ({ id: p.id, build: buildOf(p), classes: p['クラス'] ?? [], count: p['回数'] ?? 0, files: new Set((p['出現'] ?? []).map((o) => o['ファイル'])).size, place: occurrence((p['出現'] ?? [])[0]) })) }));
  // 前の決定とまとまりの組を、同じ作りが多いもの、基本の作りを持つもの、記録の順の順に引き継ぐ。棚卸しのまとまりの並びで結果が変わらないように、同じときは作りの名前の順にする。
  const matched = new Map();
  const names = (x) => x.variants.map((v) => v.build).sort().join(' ');
  const candidates = decided.parts.flatMap((d, order) => groups.map((x) => {
    const shared = d.builds.filter((b) => x.variants.some((v) => v.build === b.build));
    return { d, x, order, count: shared.length, base: shared.some((b) => b.kind === '基本') ? 1 : 0 };
  })).filter((c) => c.count > 0).sort((a, b) => b.count - a.count || b.base - a.base || a.order - b.order || (names(a.x) < names(b.x) ? -1 : 1));
  for (const c of candidates) if (!matched.has(c.x) && !usedParts.has(c.d.id)) { matched.set(c.x, c.d); usedParts.add(c.d.id); }
  // 棚卸しのまとまりの番号は回数の順で入れ替わるので、決定の記録があるときは、引き継ぐまとまりは前の番号を保ち、新しいまとまりは記録の最も大きい番号の次から振る。
  // DESIGN.md の規則に残る番号も、新しいまとまりに使わない。
  let last = Math.max(0, ...decided.parts.map((d) => Number(d.group.slice(1))), ...[...String(designText ?? '').matchAll(/部品 G(\d+)/g)].map((m) => Number(m[1])));
  const taken = new Set();
  const parts = groups.map((x) => {
    const { g, variants } = x;
    const d = matched.get(x);
    const id = d && !taken.has(d.group) ? d.group : last > 0 ? `G${String(++last).padStart(3, '0')}` : g.id;
    taken.add(id);
    // 2 つの決定のまとまりが 1 つになったときは、もう一方の決定の区分も引き継ぐ。基本は、引き継いだ決定の 1 つだけにする。
    const other = (v) => { const k = decided.parts.flatMap((p) => p.builds).find((b) => b.build === v.build)?.kind; return k === '基本' ? '変種' : k; };
    const kinds = d ? Object.fromEntries(variants.map((v) => [v.id, d.builds.find((b) => b.build === v.build)?.kind ?? other(v) ?? '使わない'])) : proposeKinds(variants, inventory['クラス'] ?? {});
    // 前の基本の作りがこのまとまりにないときは、使う作りのうち回数が最も多いものを基本にする。
    const used = variants.filter((v) => kinds[v.id] !== '使わない').sort((a, b) => b.count - a.count);
    if (used.length && !used.some((v) => kinds[v.id] === '基本')) kinds[used[0].id] = '基本';
    return { id, tag: g['タグ'], count: g['回数'] ?? 0, variants, kinds, from: d ? `決定の記録 ${d.id}` : '棚卸しの回数' };
  });
  const sentences = [];
  if (tmp && fs.existsSync(tmp)) {
    for (const f of fs.readdirSync(tmp).sort()) {
      const m = f.match(/^rules-(\d+)\.json$/);
      if (!m) continue;
      const result = JSON.parse(fs.readFileSync(path.join(tmp, f), 'utf8'));
      const doc = JSON.parse(fs.readFileSync(path.join(tmp, `rule-${m[1]}.json`), 'utf8'));
      const classes = classOfSentences(result);
      for (const c of doc.candidates ?? []) sentences.push({ key: `${m[1]}:${c['番号']}`, file: c.file, line: c.line, text: c.text, strong: Boolean(c.weight), kind: classes.get(c['番号']) ?? '決まりでない' });
    }
  }
  const kept = {
    values: decided.values.filter((d) => !used.has(d.id)).map((d) => `${d.id}: ${d.role}(${d.token}) ${d.value}`),
    parts: decided.parts.filter((d) => !usedParts.has(d.id)).map((d) => `${d.id}: ${d.tag} ${d.group}`),
  };
  const holds = (inventory['保留'] ?? []).map((h) => ({ kind: h['種類'], what: h['何が'], file: h['ファイル'], line: h['行'], why: h['なぜ'], give: h['人が渡すもの'] }));
  return { values, parts, sentences, kept, holds };
}

// 決まりの取り出しの結果の JSON の、候補の番号ごとの振り分け。
export function classOfSentences(result) {
  const out = new Map();
  for (const r of result['決まりでない'] ?? []) out.set(r['番号'], '決まりでない');
  for (const k of ['入れなかった決まり', '規則']) for (const r of result[k] ?? []) for (const n of r['番号'] ?? []) out.set(n, k);
  return out;
}

// 選択の確かめの印の元になる文字列。並び順によらない。ブラウザにも関数の文のまま埋めるので、外の名前を使わない。
export function canonical(sel) {
  function sorted(x) {
    if (Array.isArray(x)) return x.map(sorted);
    if (x && typeof x === 'object') {
      var o = {};
      Object.keys(x).sort().forEach(function (k) { o[k] = sorted(x[k]); });
      return o;
    }
    return x;
  }
  return JSON.stringify(sorted({ version: sel['版'], values: sel['値'], parts: sel['部品'], sentences: sel['文'] }));
}

// FNV-1a 32 ビット(16 進 8 桁)。ブラウザにも関数の文のまま埋める。
export function fnv(s) {
  var h = 0x811c9dc5;
  for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return ('00000000' + h.toString(16)).slice(-8);
}

// 選択の中身の誤りの一覧。0 件なら、決定の記録を書ける。
export function selectionProblems(candidates, sel) {
  const out = [];
  const values = new Map(candidates.values.map((v) => [v.key, v]));
  const tokens = new Set();
  for (const [key, s] of Object.entries(sel['値'] ?? {})) {
    const v = values.get(key);
    if (!v) { out.push(`値 ${key} が候補にない`); continue; }
    if (!/^[A-Za-z0-9_-]+$/.test(s.name ?? '')) { out.push(`${v.group}の値 ${v.value} のトークンの名前「${s.name ?? ''}」が英数字と - と _ だけでない`); continue; }
    const token = tokenOf(v.group, s.name);
    if (tokens.has(token)) out.push(`トークンの名前 ${token} を 2 つの値に付けている`);
    tokens.add(token);
    if (/[()\n]/.test(s.role ?? '')) out.push(`${token} の役割に括弧か改行がある`);
    if (/[`\n]/.test(v.value)) out.push(`${token} の値に逆引用符か改行があり、決定の記録に書けない`);
  }
  for (const g of candidates.parts) {
    const kinds = sel['部品']?.[g.id] ?? {};
    for (const v of g.variants) {
      if (!KINDS.includes(kinds[v.id])) out.push(`${g.id} の作り ${v.build} の区分がない`);
      else if (kinds[v.id] !== '使わない' && /`/.test(v.build)) out.push(`${g.id} の作り ${v.build} に逆引用符があり、決定の記録に書けない`);
      else if (kinds[v.id] === '画面専用' && /\)/.test(v.build)) out.push(`${g.id} の作り ${v.build} に閉じ括弧があるので、画面専用にできない`);
    }
    const adopted = g.variants.filter((v) => kinds[v.id] && kinds[v.id] !== '使わない');
    if (adopted.length > 0 && !adopted.some((v) => kinds[v.id] === '基本')) out.push(`${g.id} に基本の作りがない(基本を選ぶか、すべて使わないにする)`);
  }
  for (const s of candidates.sentences) {
    const c = sel['文']?.[s.key];
    if (!CLASSES.includes(c)) out.push(`文 ${s.key} の振り分けがない`);
    else if (s.strong && c === '決まりでない') out.push(`文 ${s.key} は強さの語を持つので、決まりでないにできない`);
  }
  return out;
}
