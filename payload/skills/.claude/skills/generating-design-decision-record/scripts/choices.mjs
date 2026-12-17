#!/usr/bin/env node
// 目的: 選ぶ画面と選択のファイルが共に使う部品(値の役と段の表、セレクタの当て方、作り、決定の候補の組み立て、選択の確かめの印、選択の確かめ)。build-choices.mjs、find-choices.mjs、write-decisions.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: buildCandidates が <一時フォルダのパス>/振り分け-<番号>.json と 食い違い.json、引数で渡した画面の見た目の現状調査結果、DESIGN.md の本文、決定の記録の本文
// 書くもの: なし
// 終了コード: なし(読めないときは例外を投げる)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildName, parseDecisions } from './read-decisions.mjs';
import ruleDocument from './read-rule-document.js';
import { SECTIONS } from './check-extracted-rules.mjs';

const { quoteText } = ruleDocument;

// 値の役の表。kind は画面の見た目の現状調査結果の「値」の種類、match は出現のプロパティとセレクタが役に当たるか。
const PRIMARY = /button|btn|submit|primary|\.active|selected|current/i;
const BODY_TYPES = ['html', 'body', 'p', 'td', 'th', 'li', 'label'];
const background = (p) => p === 'background' || p === 'background-color';
const bodyText = (p, s) => hasType(s, BODY_TYPES);
const title = (p, s) => hasType(s, ['h1']) || /title|heading|headline/i.test(s);
export const ROLES = [
  { key: 'colors.primary', description: '主の色', kind: '色', match: (p, s) => (background(p) && PRIMARY.test(s)) || (p === 'color' && hasType(s, ['a'])) },
  { key: 'colors.on-primary', description: '主の色の上の文字の色', kind: '色', match: (p, s) => p === 'color' && PRIMARY.test(s) },
  { key: 'colors.text', description: '本文の文字の色', kind: '色', match: (p, s) => p === 'color' && hasType(s, BODY_TYPES) },
  { key: 'colors.surface', description: '画面の背景の色', kind: '色', match: (p, s) => background(p) && (hasType(s, ['html', 'body', 'main']) || /container|wrapper|page/i.test(s)) },
  { key: 'colors.border', description: '枠線の色', kind: '色', match: (p) => p.startsWith('border') || p.startsWith('outline') },
  { key: 'colors.error', description: '誤りを知らせる色', kind: '色', match: (p, s) => /error|danger|alert|invalid|warn|required/i.test(s) },
  { key: 'typography.body-md.fontFamily', description: '本文の書体', kind: '書体', match: bodyText },
  { key: 'typography.body-md.fontSize', description: '本文の文字の大きさ', kind: '文字の大きさ', match: bodyText },
  { key: 'typography.body-md.lineHeight', description: '本文の行の高さ', kind: '行の高さ', match: bodyText },
  { key: 'typography.headline-lg.fontSize', description: '画面の題名の文字の大きさ', kind: '文字の大きさ', match: title },
  { key: 'typography.headline-lg.fontWeight', description: '画面の題名の文字の太さ', kind: '文字の太さ', match: title },
];
// 段の表。回数の多い値を名前の数だけ取り、小さい順に名前を当てる。
export const SCALES = [
  { key: 'rounded', description: '角の丸みの段', kind: '角の丸み', names: ['sm', 'md', 'lg'] },
  { key: 'spacing', description: '余白の段', kind: '余白', names: ['sm', 'md', 'lg', 'xl'] },
];
const MAX_CANDIDATES = 5;

export const KINDS = ['基本', '変種', '画面専用', '使わない'];
// 選べる文の振り分けは、規則を置く節、入れない理由、決まりでない理由、保留。値は、この表の名前そのもの。
export const UNDECIDED = '保留';
export const UNDECIDED_REASON = '振り分けが決まらない(保留)';
export const EXCLUDE_REASONS = ['DESIGN.md の規則を置く 8 個の節のどれにも当たらない', '画面のファイルでも画面でも合否が 1 つに決まらない'];
export const NOT_RULE_CHOICES = ['背景・由来', '目次・案内', '例', '点検の問い'];
export const ruleChoice = (section) => `規則: ${section}`;
export const CHOICE = new Map([
  ...SECTIONS.map((s) => [ruleChoice(s), { kind: '規則', section: s }]),
  ...EXCLUDE_REASONS.map((r) => [`入れなかった決まり: ${r}`, { kind: '入れなかった決まり', reason: r }]),
  ...NOT_RULE_CHOICES.map((r) => [`決まりでない: ${r}`, { kind: '決まりでない', reason: r }]),
  [UNDECIDED, { kind: '入れなかった決まり', reason: UNDECIDED_REASON }],
]);
export const CONFLICTS_NAME = '食い違い.json';

// 一時フォルダの 振り分け-<番号>.json を、番号の順に読む。
export function readClasses(tmp) {
  const numbers = fs.readdirSync(tmp).map((f) => f.match(/^振り分け-(\d+)\.json$/)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
  return new Map(numbers.map((n) => [n, JSON.parse(fs.readFileSync(path.join(tmp, `振り分け-${n}.json`), 'utf8'))['文']]));
}

// 表で規則になった文の「<文書の番号>:<候補の番号>」。
export function ruleKeys(classes) {
  return new Set([...classes].flatMap(([n, list]) => list.filter((c) => CHOICE.get(c['案'])?.kind === '規則').map((c) => `${n}:${c['番号']}`)));
}

// 食い違う組で採らなかった文と、決定の記録に残す理由。
export function rejectedOf(candidates, sel) {
  const byKey = new Map((candidates.sentences ?? []).map((s) => [s.key, s]));
  const out = new Map();
  for (const c of candidates.conflicts ?? []) {
    const adopted = sel['食い違い']?.[c.id];
    if (!c.keys.includes(adopted)) continue;
    for (const key of c.keys) if (key !== adopted) out.set(key, `食い違う決まりで、人が「${byKey.get(adopted)?.quote ?? adopted}」を採った(食い違い: ${c.why})`);
  }
  return out;
}

const tokenText = (candidate) => (candidate ? candidate.tokens.map((t) => `${t.token}=${t.value}`).join(';') : UNDECIDED);

// 前に保存した選択を、初めの選択にする。候補の番号は流すたびに変わり得るので、文、トークンの値、作りの中身で照らす。
export function applyPrevious(c, prev) {
  const old = prev?.['引き継ぎ'];
  if (!old) return c;
  for (const s of c.sentences) {
    const choice = CHOICE.get(old['文']?.[s.ref ?? s.text]);
    if (choice && !(s.strong && choice.kind === '決まりでない')) s.initial = old['文'][s.ref ?? s.text];
  }
  for (const v of c.values) {
    const want = old['値']?.[v.key];
    if (want === UNDECIDED) v.initial = null;
    else v.initial = v.candidates.find((x) => tokenText(x) === want)?.id ?? v.initial;
  }
  for (const g of c.parts) for (const v of g.variants) if (KINDS.includes(old['作り']?.[v.build])) g.kinds[v.id] = old['作り'][v.build];
  const text = new Map(c.sentences.map((s) => [s.key, s.ref ?? s.text]));
  for (const pair of c.conflicts) {
    const hit = (old['食い違い'] ?? []).find((o) => pair.keys.some((k) => text.get(k) === o['採った']) && pair.keys.some((k) => text.get(k) === o['外した']));
    if (hit) pair.initial = pair.keys.find((k) => text.get(k) === hit['採った']);
  }
  return c;
}
export const HTML_NAME = '決定の選択.html';
// HTML に戻る終了コードの「次にすること」の文。利用者は step の番号を知らないので、行き先は HTML のパスで示す。
export const redoText = (result, targets = []) => `${path.join(result, HTML_NAME)} で選び直して、もう一度保存する${targets.length ? `(直す所: ${[...new Set(targets)].slice(0, 10).join('、')})` : ''}。`;
// 中止する終了コードで、HTML の選び直しでは直らないときの「次にすること」の文。
export const REMAKE = '決定の記録を作るスキルをもう一度依頼して、決定の選択の HTML を作り直す。';
export const CANDIDATES_NAME = '決定の候補.json';
export const SELECTION_NAME = '決定の選択.json';
export const RECORD_NAME = 'DESIGN.mdの決定の記録.json';

export const sha12 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
// 種類の属性は、画面の見た目の現状調査結果の部品の項目「種類の属性」(文字列か null)から読む。引用の文からは読まない。
export const attrOf = (part) => (typeof part['種類の属性'] === 'string' && part['種類の属性'] !== '' ? part['種類の属性'] : null);
export const buildOf = (part) => buildName({ tag: part['タグ'], attr: attrOf(part), classes: part['クラス'] ?? [] });

// 値の役か段の 1 件の選びのうち、値の id の並びが同じ候補。
export const candidateOf = (v, ids) => (Array.isArray(ids) ? v.candidates.find((c) => c.ids.join('+') === ids.join('+')) : undefined);
const same = (v) => String(v).toLowerCase().replace(/\s+/g, '');
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const occurrence = (o) => (o ? { file: o['ファイル'], line: o['行'], quote: String(o['引用'] ?? '') } : null);

// セレクタの中に、型のセレクタとして types のどれかが出るか。
export function hasType(selector, types) {
  return new RegExp(`(?<=^|[\\s>+~,()])(?:${types.join('|')})(?=$|[\\s:.\\[#>+~,()])`, 'i').test(String(selector ?? ''));
}

// 候補にする形にそろえた値。候補にしない値は null。
export function candidateValue(kind, raw) {
  let v = String(raw ?? '').trim();
  if (/var\(|calc\(|#\{|\$/i.test(v)) return null;
  if (kind === '書体') v = v.replace(/["']/g, '');
  if (['文字の大きさ', '角の丸み', '余白'].includes(kind) && !/^-?(\d+(\.\d+)?|\.\d+)(px|em|rem)$/i.test(v)) return null;
  // 色は、#RRGGBB、#RGB、rgb()、rgba()、hsl()、hsla() の形だけを候補にする。inherit、currentColor、transparent、色の名前は候補にしない。
  if (kind === '色' && !/^(#[0-9a-f]{3}|#[0-9a-f]{6}|(rgb|hsl)a?\([^()]*\))$/i.test(v)) return null;
  // 行の高さは、数だけの値と px、em、rem の値だけを候補にする。% と normal は候補にしない。
  if (kind === '行の高さ' && !/^-?(\d+(\.\d+)?|\.\d+)(px|em|rem)?$/i.test(v)) return null;
  if (kind === '文字の太さ') {
    v = { normal: '400', bold: '700' }[v.toLowerCase()] ?? v;
    if (!/^[1-9]00$/.test(v)) return null;
  }
  return v || null;
}

// 画面の見た目の現状調査結果の 1 種類の値を、そろえた値ごとに 1 件にまとめる。
// 値の id(V001 の形)は、画面の見た目の現状調査結果の値の項目「id」とする。id を持たない古い調査結果は、種類の並びの順に V001 から振る。
function valueIdOf(inventory, v) {
  if (typeof v['id'] === 'string' && v['id'] !== '') return v['id'];
  const all = Object.values(inventory['値'] ?? {}).flat();
  return `V${String(all.indexOf(v) + 1).padStart(3, '0')}`;
}

function valuesOf(inventory, kind) {
  const out = new Map();
  for (const v of inventory['値']?.[kind] ?? []) {
    const value = candidateValue(kind, v['値']);
    if (value === null) continue;
    const x = out.get(same(value)) ?? { value, count: 0, occurrences: [], id: valueIdOf(inventory, v) };
    x.count += v['回数'] ?? 0;
    x.occurrences.push(...(v['出現'] ?? []));
    out.set(same(value), x);
  }
  return [...out.values()];
}

const tokenEntry = (token, role, x, o) => ({ token, role, value: x.value, valueId: x.id, count: x.count, place: occurrence(o), property: o?.['プロパティ'] ?? '', selector: o?.['セレクタ'] ?? '' });

function roleChoice(inventory, role) {
  const list = valuesOf(inventory, role.kind).map((x) => {
    const hit = x.occurrences.filter((o) => role.match(String(o['プロパティ'] ?? '').toLowerCase(), String(o['セレクタ'] ?? '')));
    return { x, hits: hit.length, first: hit[0] ?? x.occurrences[0] };
  }).sort((a, b) => b.hits - a.hits || b.x.count - a.x.count || order(a.x.value, b.x.value)).slice(0, MAX_CANDIDATES);
  const candidates = list.map((c) => ({ id: c.x.id, ids: [c.x.id], hits: c.hits, tokens: [tokenEntry(role.key, role.description, c.x, c.first)] }));
  const recommended = list[0] && list[0].hits >= 2 && list[0].hits > (list[1]?.hits ?? 0) ? candidates[0].id : null;
  return { key: role.key, description: role.description, kind: role.kind, names: [role.key], candidates, recommended };
}

function scaleChoice(inventory, scale) {
  const size = (v) => parseFloat(v) * (/px$/i.test(v) ? 1 : 16);
  const picked = valuesOf(inventory, scale.kind)
    .sort((a, b) => b.count - a.count || size(a.value) - size(b.value))
    .slice(0, scale.names.length)
    .sort((a, b) => size(a.value) - size(b.value));
  const full = picked.length === scale.names.length;
  const tokens = full ? picked.map((x, i) => tokenEntry(`${scale.key}.${scale.names[i]}`, `${scale.description} ${scale.names[i]}`, x, x.occurrences[0])) : [];
  const ids = picked.map((x) => x.id);
  const recommended = full && picked.every((x) => x.count >= 2) ? ids.join('+') : null;
  return { key: scale.key, description: scale.description, kind: scale.kind, names: scale.names.map((n) => `${scale.key}.${n}`), candidates: full ? [{ id: ids.join('+'), ids, tokens }] : [], recommended };
}

// 値の役と段ごとの選び。前の決定の値が候補にあるときは、その候補を初めに選ぶ。前の決定の値が候補にないときは、初めは保留にして前の決定を残す。前の決定がないときは、勧める候補を初めに選ぶ。
function valueChoices(inventory, decided) {
  return [...ROLES.map((r) => roleChoice(inventory, r)), ...SCALES.map((s) => scaleChoice(inventory, s))].map(({ names, ...c }) => {
    const old = decided.values.filter((d) => names.includes(d.token));
    const has = (candidate, d) => candidate.tokens.some((t) => t.token === d.token && same(t.value) === same(candidateValue(c.kind, d.value) ?? d.value));
    const match = old.length ? c.candidates.find((x) => old.every((d) => has(x, d))) : null;
    return { ...c, initial: old.length ? match?.id ?? null : c.recommended, from: match ? old.map((d) => d.id) : [], prior: old.map((d) => `${d.id}: ${d.token} は ${d.value}`) };
  });
}

// 部品の作りの並べ方。回数の多い順、同じならクラスの少ない順、作りの文字の順。
const byUse = (a, b) => b.count - a.count || a.classes.length - b.classes.length || order(a.build, b.build);

// 部品のまとまりの変種の、初めの区分。並べ方で最初の作りは基本、ほかは変種。
function proposeKinds(variants) {
  const [best] = [...variants].sort(byUse);
  return Object.fromEntries(variants.map((v) => [v.id, v === best ? '基本' : '変種']));
}

export function buildCandidates({ inventory, designText, recordText, tmp }) {
  const decided = recordText ? parseDecisions(recordText) : { values: [], parts: [] };
  const values = valueChoices(inventory, decided);
  const byId = new Map((inventory['部品'] ?? []).map((p) => [p.id, p]));
  const usedParts = new Set();
  const allGroups = (inventory['部品のまとまり'] ?? []).map((g) => ({ g, variants: (g['変種'] ?? []).map((id) => byId.get(id)).filter(Boolean).map((p) => ({ id: p.id, build: buildOf(p), tag: String(p['タグ']).toLowerCase(), attr: attrOf(p), classes: p['クラス'] ?? [], count: p['回数'] ?? 0, files: new Set((p['出現'] ?? []).map((o) => o['ファイル'])).size, place: occurrence((p['出現'] ?? [])[0]) })) }));
  // 規則と区分の選びは、作りが 2 つ以上あるまとまりだけにする。
  const groups = allGroups.filter((x) => x.variants.length >= 2);
  // 前の決定とまとまりの組を、同じ作りが多いもの、基本の作りを持つもの、記録の順の順に引き継ぐ。画面の見た目の現状調査結果のまとまりの並びで結果が変わらないように、同じときは作りの名前の順にする。
  const matched = new Map();
  const names = (x) => x.variants.map((v) => v.build).sort().join(' ');
  const candidates = decided.parts.flatMap((d, at) => groups.map((x) => {
    const shared = d.builds.filter((b) => x.variants.some((v) => v.build === b.build));
    return { d, x, at, count: shared.length, base: shared.some((b) => b.kind === '基本') ? 1 : 0 };
  })).filter((c) => c.count > 0).sort((a, b) => b.count - a.count || b.base - a.base || a.at - b.at || (names(a.x) < names(b.x) ? -1 : 1));
  for (const c of candidates) if (!matched.has(c.x) && !usedParts.has(c.d.id)) { matched.set(c.x, c.d); usedParts.add(c.d.id); }
  // 引き継ぐまとまりがなく、今の作りが作り 1 つのまとまりにだけある前の決定は、drop に入れる。drop の行は、決定の記録に残す。
  const builtIn = (list, d) => d.builds.some((b) => list.some((x) => x.variants.some((v) => v.build === b.build)));
  const singles = allGroups.filter((x) => x.variants.length < 2);
  const inGroups = new Set(groups.flatMap((x) => x.variants.map((v) => v.build)));
  const inSingles = new Set(singles.flatMap((x) => x.variants.map((v) => v.build)));
  const drop = decided.parts.filter((d) => !usedParts.has(d.id) && builtIn(singles, d) && !builtIn(groups, d)).map((d) => ({ id: d.id, group: d.group, builds: d.builds.map((b) => b.build) }));
  // 画面の見た目の現状調査結果のまとまりの番号は回数の順で入れ替わるので、決定の記録があるときは、引き継ぐまとまりは前の番号を保ち、新しいまとまりは記録の最も大きい番号の次から振る。
  // DESIGN.md の規則に残る番号も、新しいまとまりに使わない。
  let last = Math.max(0, ...decided.parts.map((d) => Number(d.group.slice(1))), ...[...String(designText ?? '').matchAll(/部品 G(\d+)/g)].map((m) => Number(m[1])));
  const taken = new Set();
  const movedBases = [];
  // 前の決定の作りごとの区分。同じ作りが 2 つの決定にあるときは、記録の先の決定とする。
  const priors = new Map();
  for (const d of decided.parts) for (const b of d.builds) if (!priors.has(b.build)) priors.set(b.build, { kind: b.kind, d });
  const parts = groups.map((x) => {
    const { g, variants } = x;
    const d = matched.get(x);
    const id = d && !taken.has(d.group) ? d.group : last > 0 ? `G${String(++last).padStart(3, '0')}` : g.id;
    taken.add(id);
    // 前の決定の記録にある作りは、どのまとまりに移っても、前の区分を初めの選択にする。前の記録にない作りだけに、今の初めの選択の決まりを使う。
    const prior = (v) => { const b = d?.builds.find((x) => x.build === v.build); return b ? { kind: b.kind, d } : priors.get(v.build); };
    const carried = variants.filter((v) => prior(v));
    let kinds;
    let note = '';
    if (carried.length === 0) kinds = proposeKinds(variants);
    else {
      kinds = Object.fromEntries(variants.map((v) => [v.id, prior(v)?.kind ?? '変種']));
      // 基本が 2 つ以上になったときは、このまとまりに結び付いた決定の基本を残し、なければ並べ方で最初の基本を残す。ほかは変種にする。
      const bases = variants.filter((v) => kinds[v.id] === '基本').sort((a, b) => (prior(b)?.d === d ? 1 : 0) - (prior(a)?.d === d ? 1 : 0) || byUse(a, b));
      for (const v of bases.slice(1)) kinds[v.id] = '変種';
      const used = variants.filter((v) => kinds[v.id] !== '使わない').sort(byUse);
      if (used.length && !used.some((v) => kinds[v.id] === '基本')) {
        // 前の基本の作りが別のまとまり(作りが 1 つのまとまりも含む)に移ったときは、基本を黙って決めずに、人に選ばせる。前の基本の作りが画面の見た目の現状調査結果からなくなったときは、並べ方で最初の作りを基本にする。
        const elsewhere = new Set(allGroups.filter((o) => o !== x).flatMap((o) => o.variants.map((v) => v.build)));
        const moved = [...new Set(carried.flatMap((v) => prior(v).d.builds.filter((b) => b.kind === '基本' && elsewhere.has(b.build)).map((b) => b.build)))];
        if (moved.length) { note = `前の基本 ${moved.join('、')} が別のまとまりに移った`; movedBases.push(...moved); }
        else kinds[used[0].id] = '基本';
      }
    }
    // 結び付いた前の決定の作りのうち、作り 1 つのまとまりに移った作りは、決定の記録の行に前の区分のまま残す(部品の規則は作らない)。
    const moved = d ? d.builds.filter((b) => inSingles.has(b.build) && !inGroups.has(b.build)).map((b) => b.build) : [];
    return { id, tag: g['タグ'], count: g['回数'] ?? 0, variants, kinds, note, moved, from: d ? `決定の記録 ${d.id}` : carried.length ? '決定の記録の区分' : '画面の見た目の現状調査結果の回数' };
  });
  // 前の基本が作り 1 つのまとまりに移り、選ぶまとまりの知らせに入らなかったものは、選ぶ点を持たない知らせとして出す。前の決定の作りがすべて、同じ 1 つの作り 1 つのまとまりにあるときは、移っていないので出さない。
  const stayed = (d) => singles.some((x) => d.builds.every((b) => x.variants.some((v) => v.build === b.build)));
  const notices = [...new Set(decided.parts.filter((d) => !stayed(d)).flatMap((d) => d.builds.filter((b) => b.kind === '基本' && inSingles.has(b.build) && !movedBases.includes(b.build)).map((b) => b.build)))].map((b) => `前の基本 ${b} が別のまとまりに移った(作りが 1 つのまとまりなので、規則は作らず、前の区分を決定の記録に残す)`);
  const sentences = [];
  const duplicates = [];
  let conflicts = [];
  if (tmp && fs.existsSync(tmp)) {
    for (const [n, list] of readClasses(tmp)) {
      for (const c of list) {
        const key = `${n}:${c['番号']}`;
        // 見出しの行は決まりの文でないので、選ばせない。
        if (c['順'] === 0) continue;
        if (c['重複元']) duplicates.push({ key, of: `${c['重複元'].doc}:${c['重複元']['番号']}` });
        else sentences.push({ key, file: c.file, line: c.line, text: c.text, quote: quoteText(c.text), strong: Boolean(c.weight), weight: c.weight || '直す', kind: c['案'] });
      }
    }
    // 同じ本文の短い文が 2 つ以上あるときに、引き継ぎで混ざらないように、何回目かを添えた名前を持つ。
    const seen = new Map();
    for (const s of sentences) {
      const n = (seen.get(s.text) ?? 0) + 1;
      seen.set(s.text, n);
      s.ref = n === 1 ? s.text : `${s.text}␞${n}`;
    }
    const f = path.join(tmp, CONFLICTS_NAME);
    if (fs.existsSync(f)) conflicts = JSON.parse(fs.readFileSync(f, 'utf8'))['組'].map((p, i) => ({ id: String(i + 1), keys: p['文'], why: p['理由'] }));
  }
  const kept = {
    values: decided.values.filter((d) => !values.some((c) => c.from.includes(d.id))).map((d) => `${d.id}: ${d.role}(${d.token}) ${d.value}`),
    parts: decided.parts.filter((d) => !usedParts.has(d.id)).map((d) => `${d.id}: ${d.tag} ${d.group}`),
  };
  const holds = (inventory['保留'] ?? []).map((h) => ({ kind: h['種類'], what: h['何が'], file: h['ファイル'], line: h['行'], why: h['なぜ'], give: h['人が渡すもの'] }));
  return { values, parts, drop, notices, sentences, duplicates, conflicts, kept, holds };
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
  return JSON.stringify(sorted({ version: sel['版'], values: sel['値'], parts: sel['部品'], sentences: sel['文'], conflicts: sel['食い違い'] }));
}

// FNV-1a 32 ビット(16 進 8 桁)。ブラウザにも関数の文のまま埋める。
export function fnv(s) {
  var h = 0x811c9dc5;
  for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return ('00000000' + h.toString(16)).slice(-8);
}

// 選択の中身の誤りの 1 件ごとに、直す文か値の名前を返す。
export function targetsOf(candidates, problems) {
  const text = new Map((candidates.sentences ?? []).map((s) => [s.key, s.text]));
  return problems.flatMap((p) => {
    let m;
    if ((m = p.match(/^(?:文|食い違う組 \d+ で採る文) (\d+:\d+)/))) return [`文「${text.get(m[1])}」`];
    if ((m = p.match(/^値 (\S+) の選び/)) || (m = p.match(/^(\S+) の値に/))) return [`値 ${m[1]}`];
    if ((m = p.match(/^(G\d+)/))) return [`部品 ${m[1]}`];
    if ((m = p.match(/^(食い違う組 \d+)/))) return [m[1]];
    return [];
  });
}

// 選択の中身の誤りの一覧。0 件なら、決定の記録を書ける。
export function selectionProblems(candidates, sel) {
  const out = [];
  const values = new Map(candidates.values.map((v) => [v.key, v]));
  for (const [key, ids] of Object.entries(sel['値'] ?? {})) {
    const candidate = values.get(key) && candidateOf(values.get(key), ids);
    if (!candidate) { out.push(`値 ${key} の選び ${JSON.stringify(ids)} が、値の id の候補にない`); continue; }
    for (const t of candidate.tokens) if (/[`\n]/.test(t.value)) out.push(`${t.token} の値に逆引用符か改行があり、DESIGN.md に書けない`);
  }
  for (const g of candidates.parts) {
    const kinds = sel['部品']?.[g.id] ?? {};
    for (const v of g.variants) {
      if (!KINDS.includes(kinds[v.id])) out.push(`${g.id} の作り ${v.build} の区分がない`);
    }
    const adopted = g.variants.filter((v) => kinds[v.id] && kinds[v.id] !== '使わない');
    if (adopted.length > 0 && !adopted.some((v) => kinds[v.id] === '基本')) out.push(`${g.id} に基本の作りがない(基本を選ぶか、すべて使わないにする)`);
  }
  for (const s of candidates.sentences) {
    const c = CHOICE.get(sel['文']?.[s.key]);
    if (!c) out.push(`文 ${s.key} の振り分けがない`);
    else if (s.strong && c.kind === '決まりでない') out.push(`文 ${s.key} は強さの語を持つので、決まりでないにできない`);
  }
  const rejected = rejectedOf(candidates, sel);
  for (const pair of candidates.conflicts ?? []) {
    const adopted = sel['食い違い']?.[pair.id];
    if (!pair.keys.includes(adopted)) out.push(`食い違う組 ${pair.id} で、どちらの文を採るかが選ばれていない`);
    else if (!rejected.has(adopted) && CHOICE.get(sel['文']?.[adopted])?.kind !== '規則') out.push(`食い違う組 ${pair.id} で採る文 ${adopted} が、規則になっていない`);
  }
  return out;
}
