#!/usr/bin/env node
// 目的: 選ぶ画面と選択のファイルが共に使う部品(値の使いみちと段の判定(表は assets/値の使いみちの表.json、判定は usage-table.mjs)、作り、決定の候補の組み立て(画面の測定を持つ結果では、画面で測った値の候補と、部品の使いみちごとの画面に出た見た目の選びも持つ)、選択の確かめの印、選択の確かめ)。build-choices.mjs、find-choices.mjs、write-decisions.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: buildCandidates が <一時フォルダのパス>/振り分け-<番号>.json と 食い違い.json、references/ の 文の振り分け.schema.json と 食い違い.schema.json(check-data.mjs 経由)、引数で渡した画面の見た目の現状調査結果、DESIGN.md の本文、決定の記録の本文、assets/値の使いみちの表.json(usage-table.mjs 経由)
// 書くもの: なし
// 終了コード: なし(読めないときは例外を投げる)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { FORMS, readChecked } from './check-data.mjs';
import { buildName, parseDecisions } from './read-decisions.mjs';
import ruleDocument from './read-rule-document.js';
import { SECTIONS } from './check-extracted-rules.mjs';
import { buildFindings, candidateValue, FINDINGS_KEY, hasType, isDecided, isScaleDecided, order, pickScale, reasonOfScale, reasonOfUsage, same, SCALES, USAGES, valuesOf } from './usage-table.mjs';
import { isMeasured, looksOf, rankValuesWithScreen, sourcesOf, valuesWithScreen } from './screen-values.mjs';

const { quoteText } = ruleDocument;

// 値の使いみちと段の一覧は、assets/値の使いみちの表.json が持ち、usage-table.mjs が読む(調べるスキルと同じ写し)。ここに一覧を持たない。
export { candidateValue, hasType };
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
  // 名前の番号だけを取り出し、10 が 2 より先に来ないように、数の順に並べる
  const numbers = fs.readdirSync(tmp).map((f) => f.match(/^振り分け-(\d+)\.json$/)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
  return new Map(numbers.map((n) => [n, readChecked(path.join(tmp, `振り分け-${n}.json`), FORMS.classes)['文']]));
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

// 選択の 値 の配列を、項目「値の使いみちのキー」(値の使いみちのトークンの名前)ごとの、値の内容の番号の配列にする。
export function valuesByRole(sel) {
  const out = new Map();
  for (const e of sel?.['値'] ?? []) out.set(e['値の使いみちのキー'], [...(out.get(e['値の使いみちのキー']) ?? []), e['値の内容の番号']]);
  return out;
}
// 選択の 部品 の配列を、まとまりの内容の番号ごとの、部品の内容の番号と区分の対応にする。
export function kindsByGroup(sel) {
  const out = new Map();
  for (const e of sel?.['部品'] ?? []) out.set(e['まとまりの内容の番号'], new Map([...(out.get(e['まとまりの内容の番号']) ?? []), [e['部品の内容の番号'], e['区分']]]));
  return out;
}

// 前の決定の選択を、初めの選択にする。値と部品は、内容の番号で照らす。文と食い違いの番号(<文書の番号>:<候補の番号>)は流すたびに変わり得るので、同じ版(同じ決定の候補)の選択のときだけ引き継ぐ。
export function applyPrevious(c, prev, version) {
  if (!prev) return c;
  const roles = valuesByRole(prev);
  for (const v of c.values) {
    const want = roles.get(v.key);
    if (!want) v.initial = null;
    else v.initial = candidateOf(v, want)?.id ?? v.initial;
  }
  const partKind = new Map([...kindsByGroup(prev).values()].flatMap((m) => [...m]));
  for (const g of c.parts) for (const v of g.variants) if (KINDS.includes(partKind.get(v.id))) g.kinds[v.id] = partKind.get(v.id);
  // 画面に出た見た目は、使いみちごとに、前の選び(見た目の番号か、使わない)が今の候補にあるときだけ引き継ぐ。
  for (const l of c.looks ?? []) {
    const old = (prev['画面に出た見た目'] ?? []).find((e) => e['使いみち'] === l.use);
    if (old && (old['見た目の番号'] === null || l.options.some((o) => o.id === old['見た目の番号']))) l.initial = old['見た目の番号'];
  }
  if (prev['版'] === version) {
    for (const s of c.sentences) {
      const choice = CHOICE.get(prev['文']?.[s.key]);
      if (choice && !(s.strong && choice.kind === '決まりでない')) s.initial = prev['文'][s.key];
      if (!s.target && prev['決まりの対象']?.[s.key]) s.initialTarget = prev['決まりの対象'][s.key];
    }
    for (const pair of c.conflicts) if (pair.keys.includes(prev['食い違い']?.[pair.id])) pair.initial = prev['食い違い'][pair.id];
  }
  return c;
}
export const HTML_NAME = '決定の選択.html';
// HTML に戻る終了コードの「次にすること」の文。利用者は step の番号を知らないので、行き先は HTML のパスで示す。
export const redoText = (result, targets = []) => `${path.join(result, HTML_NAME)} で選び直して、できた文をコピーしてチャットに貼る${targets.length ? `(直す所: ${[...new Set(targets)].slice(0, 10).join('、')})` : ''}。`;
// 中止したあとに、もう一度の依頼で、決定の選択の画面から選び直すときの「次にすること」の文。
export const rerunText = (targets = []) => `決定の記録を作るスキルをもう一度依頼し、決定の選択の画面で選び直す${targets.length ? `(直す所: ${[...new Set(targets)].slice(0, 10).join('、')})` : ''}。前の選びは、今の候補にある分だけ、画面の初めの選択に入る。`;
// 中止する終了コードで、HTML の選び直しでは直らないときの「次にすること」の文。
export const REMAKE = '決定の記録を作るスキルをもう一度依頼して、決定の選択の HTML を作り直す。';
export const CANDIDATES_NAME = '決定の候補.json';
export const SELECTION_NAME = '決定の選択.json';
export const RECORD_NAME = 'DESIGN.mdの決定の記録.json';

export const sha64 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
// 種類の属性は、画面の見た目の現状調査結果の部品の項目「種類の属性」(文字列か null)から読む。引用の文からは読まない。
export const attrOf = (part) => (typeof part['種類の属性'] === 'string' && part['種類の属性'] !== '' ? part['種類の属性'] : null);
export const buildOf = (part) => buildName({ tag: part['タグ'], attr: attrOf(part), classes: part['クラス'] ?? [] });

// 値の使いみちか段の 1 件の選びのうち、値の内容の番号の集まりが同じ候補。
const setKey = (ids) => [...ids].sort().join('+');
export const candidateOf = (v, ids) => (Array.isArray(ids) ? v.candidates.find((c) => setKey(c.ids) === setKey(ids)) : undefined);
const occurrence = (o) => (o ? { file: o['ファイル'], line: o['行'], quote: String(o['引用'] ?? '') } : null);

const tokenEntry = (token, role, x, o) => ({ token, role, value: x.value, valueNumber: x.number, count: x.count, place: occurrence(o), property: o?.['プロパティ'] ?? '', selector: o?.['セレクタ'] ?? '' });
// 画面の測定を持つ結果(補った版)の候補だけが、値の出どころの文字の並び(sources)を持つ。補った版でない結果の候補は、今までと同じ形のままにする。
const withSources = (inventory, candidate, xs) => (isMeasured(inventory) ? { ...candidate, sources: [...new Set(xs.flatMap(sourcesOf))] } : candidate);

// 値の使いみち 1 件の選び。推奨は、調べるスキルの判定(usage-table.mjs の isDecided)と同じ決まり。推奨がないときの理由は、画面の見た目の現状調査結果の「値の使いみちごとの見つかり方」の、その使いみちの判定と見立てを写す(その項目がないときは、同じ決まりで作った見つかり方から作る)。
function roleChoice(inventory, usage, findings) {
  // 使われ方の場所の数には、画面で測った要素の数も入れる(画面の測定がない結果では、rankValues と同じ数)。
  const ranked = rankValuesWithScreen(inventory, usage);
  const list = ranked.slice(0, MAX_CANDIDATES);
  const candidates = list.map((c) => withSources(inventory, { id: c.x.number, ids: [c.x.number], hits: c.hits, tokens: [tokenEntry(usage['トークンの名前'], usage['名前'], c.x, c.first)] }, [c.x]));
  const recommended = isDecided(ranked) ? candidates[0].id : null;
  const finding = findings.find((f) => f['値の使いみち']['トークンの名前'] === usage['トークンの名前']);
  return { key: usage['トークンの名前'], description: usage['説明'], kind: usage['値の種類'], names: [usage['トークンの名前']], candidates, recommended, reason: recommended ? null : reasonOfUsageMeasured(usage, finding, ranked) };
}

// 推奨なしの理由。調査の結果の見つかり方の判定が「画面で測った(…)」のときは、見立てがないので、画面で測った要素を入れた場所の数から書く。
function reasonOfUsageMeasured(usage, finding, ranked) {
  if (!String(finding?.['判定'] ?? '').startsWith('画面で測った')) return reasonOfUsage(usage, finding);
  const top = ranked[0]?.hits ?? 0;
  const head = top < 2 ? `この使いみちらしい使われ方(${usage['使われ方の呼び名']})が、画面で測った要素を入れても 2 か所未満` : `この使いみちらしい使われ方(${usage['使われ方の呼び名']})の場所の数が、画面で測った要素を入れても、1 番多い値と 2 番目の値で同じ`;
  return `${head}。(調査の結果の「${FINDINGS_KEY}」の判定: ${finding['判定']})`;
}

// 段の選び。推奨は、値が段の名前の数だけそろい、すべての値が 2 か所以上にあるとき(usage-table.mjs の isScaleDecided)。
function scaleChoice(inventory, scale) {
  const names = scale['段の名前'];
  const picked = pickScale(inventory, scale);
  const full = picked.length === names.length;
  const tokens = full ? picked.map((x, i) => tokenEntry(`${scale['トークンの名前']}.${names[i]}`, `${scale['説明']} ${names[i]}`, x, x.occurrences[0])) : [];
  const ids = picked.map((x) => x.number);
  const recommended = isScaleDecided(scale, picked) ? ids.join('+') : null;
  const withScreen = isMeasured(inventory) ? valuesWithScreen(inventory, scale['値の種類']) : [];
  const candidate = withSources(inventory, { id: ids.join('+'), ids, tokens }, picked.map((x) => withScreen.find((y) => same(y.value) === same(x.value)) ?? x));
  return { key: scale['トークンの名前'], description: scale['説明'], kind: scale['値の種類'], names: names.map((n) => `${scale['トークンの名前']}.${n}`), candidates: full ? [candidate] : [], recommended, reason: recommended ? null : reasonOfScale(scale, picked) };
}

// 値の使いみちと段ごとの選び。前の決定の値の内容の番号が候補にあるときは、その候補を初めに選ぶ。前の決定の値の内容の番号が候補にないときは、初めは保留にし、その前の決定は決定の記録から外す(決定の記録の値の内容の番号は、今の画面の見た目の現状調査結果にある番号だけを指す)。前の決定がないときは、勧める候補を初めに選ぶ。
function valueChoices(inventory, decided) {
  const findings = inventory[FINDINGS_KEY] ?? buildFindings(inventory);
  return [...USAGES().map((u) => roleChoice(inventory, u, findings)), ...SCALES().map((s) => scaleChoice(inventory, s))].map(({ names, ...c }) => {
    const old = decided.values.filter((d) => names.includes(d.token));
    const has = (candidate, d) => candidate.tokens.some((t) => t.token === d.token) && candidate.ids.includes(d.valueNumber);
    const match = old.length ? c.candidates.find((x) => old.every((d) => has(x, d))) : null;
    return { ...c, initial: old.length ? match?.id ?? null : c.recommended, from: match ? old.map((d) => d.id) : [], prior: old.map((d) => `${d.id}: ${d.token} は ${d.value}(値の内容の番号 ${d.valueNumber})`) };
  });
}

// 部品の作りの並べ方。回数の多い順、同じならクラスの少ない順、作りの文字の順。
const byUse = (a, b) => b.count - a.count || a.classes.length - b.classes.length || order(a.build, b.build);

// 部品のまとまりの変種の、初めの区分。並べ方で最初の作りは基本、ほかは変種。
function proposeKinds(variants) {
  // 初めの選択の決まり(回数、クラスの少なさ、作りの文字)の順で、最初の作りを基本にする
  const [best] = [...variants].sort(byUse);
  return Object.fromEntries(variants.map((v) => [v.id, v === best ? '基本' : '変種']));
}

export function buildCandidates({ inventory, recordText, tmp }) {
  const decided = recordText ? parseDecisions(recordText) : { values: [], parts: [] };
  const values = valueChoices(inventory, decided);
  const byId = new Map((inventory['部品'] ?? []).map((p) => [p.id, p]));
  const usedParts = new Set();
  const allGroups = (inventory['部品のまとまり'] ?? []).map((g) => ({ g, variants: (g['変種'] ?? []).map((id) => byId.get(id)).filter(Boolean).map((p) => ({ id: p['内容の番号'], build: buildOf(p), tag: String(p['タグ']).toLowerCase(), attr: attrOf(p), classes: p['クラス'] ?? [], count: p['回数'] ?? 0, files: new Set((p['出現'] ?? []).map((o) => o['ファイル'])).size, place: occurrence((p['出現'] ?? [])[0]) })) }));
  // 規則と区分の選びは、作りが 2 つ以上あるまとまりだけにする。
  const groups = allGroups.filter((x) => x.variants.length >= 2);
  // 前の決定とまとまりの組を、同じ作りが多いもの、基本の作りを持つもの、記録の順の順に引き継ぐ。画面の見た目の現状調査結果のまとまりの並びで結果が変わらないように、同じときは作りの名前の順にする。
  const matched = new Map();
  // 作りの並びが違っても、同じまとまりを同じ文字列にする
  const names = (x) => x.variants.map((v) => v.build).sort().join(' ');
  const candidates = decided.parts.flatMap((d, at) => groups.map((x) => {
    const shared = d.builds.filter((b) => x.variants.some((v) => v.id === b.number));
    return { d, x, at, count: shared.length, base: shared.some((b) => b.kind === '基本') ? 1 : 0 };
  // 同じ作りの多さ、基本の作りの有無、記録の順、作りの名前の順に並べ、入力の並びで結果が変わらないようにする
  })).filter((c) => c.count > 0).sort((a, b) => b.count - a.count || b.base - a.base || a.at - b.at || (names(a.x) < names(b.x) ? -1 : 1));
  for (const c of candidates) if (!matched.has(c.x) && !usedParts.has(c.d.id)) { matched.set(c.x, c.d); usedParts.add(c.d.id); }
  // 引き継ぐまとまりがなく、今の作りが作り 1 つのまとまりにだけある前の決定は、drop に入れる。drop の行は、決定の記録に残す。
  const builtIn = (list, d) => d.builds.some((b) => list.some((x) => x.variants.some((v) => v.id === b.number)));
  const singles = allGroups.filter((x) => x.variants.length < 2);
  const inGroups = new Set(groups.flatMap((x) => x.variants.map((v) => v.id)));
  const inSingles = new Set(singles.flatMap((x) => x.variants.map((v) => v.id)));
  const drop = decided.parts.filter((d) => !usedParts.has(d.id) && builtIn(singles, d) && !builtIn(groups, d)).map((d) => ({ id: d.id, group: singles.find((x) => d.builds.some((b) => x.variants.some((v) => v.id === b.number)))?.g['内容の番号'], builds: d.builds.map((b) => b.build) }));
  const movedBases = [];
  // 前の決定の作りごとの区分。同じ作りが 2 つの決定にあるときは、記録の先の決定とする。
  const priors = new Map();
  for (const d of decided.parts) for (const b of d.builds) if (!priors.has(b.number)) priors.set(b.number, { kind: b.kind, d });
  const parts = groups.map((x) => {
    const { g, variants } = x;
    const d = matched.get(x);
    // 前の決定の記録にある作りは、どのまとまりに移っても、前の区分を初めの選択にする。前の記録にない作りだけに、今の初めの選択の決まりを使う。
    const prior = (v) => { const b = d?.builds.find((x) => x.number === v.id); return b ? { kind: b.kind, d } : priors.get(v.id); };
    const carried = variants.filter((v) => prior(v));
    let kinds;
    let note = '';
    if (carried.length === 0) kinds = proposeKinds(variants);
    else {
      kinds = Object.fromEntries(variants.map((v) => [v.id, prior(v)?.kind ?? '変種']));
      // 基本が 2 つ以上になったときは、このまとまりに結び付いた決定の基本を残し、なければ並べ方で最初の基本を残す。ほかは変種にする。
      const bases = variants.filter((v) => kinds[v.id] === '基本').sort((a, b) => (prior(b)?.d === d ? 1 : 0) - (prior(a)?.d === d ? 1 : 0) || byUse(a, b));
      for (const v of bases.slice(1)) kinds[v.id] = '変種';
      // 前の基本の作りがないときに、並べ方で最初の作りを基本にするため、同じ決まりで並べる
      const used = variants.filter((v) => kinds[v.id] !== '使わない').sort(byUse);
      if (used.length && !used.some((v) => kinds[v.id] === '基本')) {
        // 前の基本の作りが別のまとまり(作りが 1 つのまとまりも含む)に移ったときは、基本を黙って決めずに、人に選ばせる。前の基本の作りが画面の見た目の現状調査結果からなくなったときは、並べ方で最初の作りを基本にする。
        const elsewhere = new Set(allGroups.filter((o) => o !== x).flatMap((o) => o.variants.map((v) => v.id)));
        const moved = [...new Set(carried.flatMap((v) => prior(v).d.builds.filter((b) => b.kind === '基本' && elsewhere.has(b.number)).map((b) => b.build)))];
        if (moved.length) { note = `前の基本 ${moved.join('、')} が別のまとまりに移った`; movedBases.push(...moved); }
        else kinds[used[0].id] = '基本';
      }
    }
    // 結び付いた前の決定の作りのうち、作り 1 つのまとまりに移った作りは、決定の記録の行に前の区分のまま残す(部品の規則は作らない)。
    const moved = d ? d.builds.filter((b) => inSingles.has(b.number) && !inGroups.has(b.number)).map((b) => b.number) : [];
    return { id: g['内容の番号'], tag: g['タグ'], count: g['回数'] ?? 0, variants, kinds, note, moved, from: d ? `決定の記録 ${d.id}` : carried.length ? '決定の記録の区分' : '画面の見た目の現状調査結果の回数' };
  });
  // 前の基本が作り 1 つのまとまりに移り、選ぶまとまりの知らせに入らなかったものは、選ぶ点を持たない知らせとして出す。前の決定の作りがすべて、同じ 1 つの作り 1 つのまとまりにあるときは、移っていないので出さない。
  const stayed = (d) => singles.some((x) => d.builds.every((b) => x.variants.some((v) => v.id === b.number)));
  const notices = [...new Set(decided.parts.filter((d) => !stayed(d)).flatMap((d) => d.builds.filter((b) => b.kind === '基本' && inSingles.has(b.number) && !movedBases.includes(b.build)).map((b) => b.build)))].map((b) => `前の基本 ${b} が別のまとまりに移った(作りが 1 つのまとまりなので、規則は作らず、前の区分を決定の記録に残す)`);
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
        else sentences.push({ key, file: c.file, line: c.line, text: c.text, quote: quoteText(c.text), strong: Boolean(c.weight), weight: c.weight || '直す', target: c['決まりの対象'] ?? '', kind: c['案'] });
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
    if (fs.existsSync(f)) conflicts = readChecked(f, FORMS.conflicts)['組'].map((p, i) => ({ id: String(i + 1), keys: p['文'], why: p['理由'] }));
  }
  const kept = {
    values: decided.values.filter((d) => !values.some((c) => c.from.includes(d.id))).map((d) => `${d.id}: ${d.role}(${d.token}) ${d.value}`),
    parts: decided.parts.filter((d) => !usedParts.has(d.id) && !drop.some((x) => x.id === d.id)).map((d) => `${d.id}: ${d.tag} ${d.builds.map((b) => b.build).join('、')}`),
  };
  const holds = (inventory['保留'] ?? []).map((h) => ({ kind: h['種類'], what: h['何が'], file: h['ファイル'], line: h['行'], why: h['なぜ'], give: h['人が渡すもの'] }));
  const out = { values, parts, drop, notices, sentences, duplicates, conflicts, kept, holds };
  // 画面の測定を持つ結果(補った版)だけが、部品の使いみちごとの「画面に出た見た目」の選びを持つ。前の決定の記録の見た目は、使いみちが同じで見た目の番号が候補にあるときだけ、初めの選択にする。
  if (isMeasured(inventory)) {
    const before = (() => { try { return JSON.parse(recordText ?? 'null')?.['画面に出た部品の見た目'] ?? []; } catch { return []; } })();
    out.looks = looksOf(inventory).map((l) => {
      const old = before.find((d) => d['使いみち'] === l.use);
      return { ...l, initial: old && l.options.some((o) => o.id === old['見た目の番号']) ? old['見た目の番号'] : l.initial, from: old ? `決定の記録 ${old['決定の番号']}` : '画面の見た目の現状調査結果の回数' };
    });
  }
  return out;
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
      // 欄の書かれた順が違っても、同じ中身が同じ文字列になるように、欄の名前の順に並べる
      // 識別と番号は、書いたあとに付ける欄なので、画面で作る印と同じになるように除く
      Object.keys(x).sort().forEach(function (k) { if (k !== '識別' && k !== '番号') o[k] = sorted(x[k]); });
      return o;
    }
    return x;
  }
  return JSON.stringify(sorted({ version: sel['版'], values: sel['値'], parts: sel['部品'], sentences: sel['文'], conflicts: sel['食い違い'], targets: sel['決まりの対象'], looks: sel['画面に出た見た目'] }));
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
    // 誤りの文の頭の形(文、値、まとまり、見た目、組)ごとに、直す所の番号を取り出す
    if ((m = p.match(/^(?:文|食い違う組 \d+ で採る文) (\d+:\d+)/))) return [`文「${text.get(m[1])}」`];
    if ((m = p.match(/^値 (\S+) の選び/)) || (m = p.match(/^(\S+) の値に/))) return [`値 ${m[1]}`];
    if ((m = p.match(/^(g-[0-9a-f]{16})/))) return [`部品のまとまり ${m[1]}`];
    if ((m = p.match(/^画面に出た見た目 (\S+)/))) return [`画面に出た見た目 ${m[1]}`];
    if ((m = p.match(/^(食い違う組 \d+)/))) return [m[1]];
    return [];
  });
}

// 選択の中身の誤りの一覧。0 件なら、決定の記録を書ける。形(欄の抜け、型、番号の書式、選択肢)は、形のファイルが確かめるので、ここでは、決定の候補との食い違いだけを見る。
export function selectionProblems(candidates, sel) {
  const out = [];
  const values = new Map(candidates.values.map((v) => [v.key, v]));
  for (const [key, numbers] of valuesByRole(sel)) {
    const candidate = values.get(key) && candidateOf(values.get(key), numbers);
    if (!candidate) { out.push(`値 ${key} の選び ${JSON.stringify(numbers)} が、値の内容の番号の候補にない`); continue; }
    // DESIGN.md のコードの文字の中に書くと形が崩れる、逆引用符と改行を見つける
    for (const t of candidate.tokens) if (/[`\n]/.test(t.value)) out.push(`${t.token} の値に逆引用符か改行があり、DESIGN.md に書けない`);
  }
  const kindsOfGroups = kindsByGroup(sel);
  for (const g of candidates.parts) {
    const kinds = kindsOfGroups.get(g.id) ?? new Map();
    for (const v of g.variants) {
      if (!KINDS.includes(kinds.get(v.id))) out.push(`${g.id} の作り ${v.build} の区分がない`);
    }
    const adopted = g.variants.filter((v) => kinds.get(v.id) && kinds.get(v.id) !== '使わない');
    if (adopted.length > 0 && !adopted.some((v) => kinds.get(v.id) === '基本')) out.push(`${g.id} に基本の作りがない(基本を選ぶか、すべて使わないにする)`);
  }
  for (const s of candidates.sentences) {
    const c = CHOICE.get(sel['文']?.[s.key]);
    if (!c) out.push(`文 ${s.key} の振り分けがない`);
    else if (s.strong && c.kind === '決まりでない') out.push(`文 ${s.key} は強さの語を持つので、決まりでないにできない`);
  }
  // 決まりの対象は、決まりの対象が分からない文にだけ、人が書き入れる。
  const blank = new Set(candidates.sentences.filter((s) => !s.target).map((s) => s.key));
  for (const key of Object.keys(sel['決まりの対象'] ?? {})) if (!blank.has(key)) out.push(`決まりの対象 ${key} が、決まりの対象が分からない文の番号にない`);
  // 画面に出た見た目は、候補の使いみちごとに、候補の見た目の番号か使わない(null)を 1 件ずつ選ぶ。
  const looks = sel['画面に出た見た目'] ?? [];
  for (const l of candidates.looks ?? []) {
    const picked = looks.filter((e) => e['使いみち'] === l.use);
    if (picked.length !== 1) out.push(`画面に出た見た目 ${l.use} の選びが、${picked.length} 件ある(1 件にする)`);
    else if (picked[0]['見た目の番号'] !== null && !l.options.some((o) => o.id === picked[0]['見た目の番号'])) out.push(`画面に出た見た目 ${l.use} の選び ${picked[0]['見た目の番号']} が、見た目の番号の候補にない`);
  }
  for (const e of looks) if (!(candidates.looks ?? []).some((l) => l.use === e['使いみち'])) out.push(`画面に出た見た目 ${e['使いみち']} が、候補にない使いみち`);
  const rejected = rejectedOf(candidates, sel);
  for (const pair of candidates.conflicts ?? []) {
    const adopted = sel['食い違い']?.[pair.id];
    if (!pair.keys.includes(adopted)) out.push(`食い違う組 ${pair.id} で、どちらの文を採るかが選ばれていない`);
    else if (!rejected.has(adopted) && CHOICE.get(sel['文']?.[adopted])?.kind !== '規則') out.push(`食い違う組 ${pair.id} で採る文 ${adopted} が、規則になっていない`);
  }
  return out;
}
