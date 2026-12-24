#!/usr/bin/env node
// 目的: 書いたデザインシステムの HTML を 6 つの点で確かめる。タグの属性と style の中の外を読む参照が srcdoc の中も含めて 0 件(# で始まる href と、data: の src と url() は数えない)、front matter のすべてのトークンが色と文字と余白と角と影と動きの章にある、決定の記録の部品の行のすべての作りが見本か保留か使わないの印でちょうど 1 回ずつある、DESIGN.md の Components の規則のすべての番号が部品の画面か部品に結び付かない規則にちょうど 1 回ずつある、見本の画面が 1 枚目にあり、決めた値と部品の基本の作りが見本の画面に出て、決めた部品の実線の囲み(同じタグの最初の要素に 1 つ、「決めた: <部品の使いみちの名前>(<タグ> <まとまりの番号>、<決定の番号>、基本の作り <作りの名前>)」)と、決めていない部品と外の仕組みの CSS で決まる部品の点線の囲みが出て、見本の画面に描けない決めた部品が説明の段落(data-screen-not-drawn)に挙がり、部品の要素がひな形と同じ数あり、それぞれが状態に合う data-undecided か data-external-style の属性だけを部品の名前の値で持つ、埋めた script が node --check に通る。決定の記録が項目「画面に出た部品の見た目」を持つときは、見本の画面の CSS に決定の見た目の値が入り、部品の使いみちの要素が data-ds-look と状態「決めた(画面で測った)」を持ち、その印が同じタグの最初の要素に 1 つずつあることも確かめる
// 引数: "<HTML のパス>" "<プロジェクトのフォルダ>"
// 読むもの: <HTML のパス>、<プロジェクトのフォルダ>/DESIGN.md、<プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json、最も新しい画面の見た目の現状調査結果.json、スキルの assets/見本の画面.html(find-inputs.mjs が、読む前に形とつながりを確かめる)。部品の sample-parts.mjs が、assets/標準のタグの名前.json と assets/画面のファイルの書き方.json を、references/ の同じ名前の形のファイル(標準のタグの名前.schema.json、画面のファイルの書き方.schema.json)で確かめてから読む
// 書くもの: 環境変数 TMPDIR の下の一時フォルダに script を 1 ファイル書き、終わる前に消す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は 6 つの点がすべて合格。1 は合わない点がある(スキルの誤り)。2 は呼び出しの誤りか、読めない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DesignFormError, readDesign } from './read-design-md.mjs';
import { compareGroups, parseDecisions } from './read-decisions.mjs';
import { flatten, esc } from './build-html.mjs';
import { findInputs, InputStop } from './find-inputs.mjs';
import { parseBuild } from './sample-parts.mjs';
import { AI_ATTRS, MARK_DECIDED, MARK_MEASURED, MARK_UNDECIDED, ROLES, SCREEN_FILE, TAG_NAMES, TOKEN_USES, decidedMarkText, lookFor, looksCss, measuredMarkText, partState, standardTag, undrawnParts, varName } from './sample-screen.mjs';

const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

// 読み込みが起きる所(タグの属性と style の中身)だけを取り出す。画面に出る文と、data- と title の属性の値は、何も読まない。
function loadingParts(html) {
  // CSS の外の参照は style 要素の中にもあるので、その中身を取り出す。
  const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
  // 属性の値の中の「>」で切れないように、引用符の中を 1 つのまとまりとして読む。data- の属性と title の値は、読み込みを起こさない文なので除く。
  const tags = [...html.matchAll(/<[A-Za-z](?:"[^"]*"|'[^']*'|[^>"'])*>/g)].map((m) => m[0].replace(/\s(?:data-[\w-]+|title)="[^"]*"/g, ''));
  return [...tags, ...styles];
}

// 外を読む要素と属性の数と、見つけたものの一覧を返す。srcdoc の中の HTML も同じ決まりで見る。引用符は、あってもなくても同じに扱う。
export function externalReferences(html) {
  // srcdoc の中は、エスケープを戻してから別に調べるので、外側の調べからは空にする。
  const texts = loadingParts(html.replace(/\bsrcdoc="[^"]*"/g, 'srcdoc=""'));
  for (const m of html.matchAll(/\bsrcdoc="([^"]*)"/g)) texts.push(...loadingParts(unesc(m[1])));
  const found = [];
  const rules = [
    [/<link\b/gi, 'link 要素'],
    [/\bsrc(?:set)?\s*=(?!\s*["']?data:)/gi, 'data: でない src'],
    [/\bhref\s*=(?!\s*["']?#)/gi, '# で始まらない href'],
    [/url\((?!\s*["']?(?:#|data:))/gi, 'data: でない url()'],
    [/@import\b/gi, '@import'],
  ];
  // 見つけた場所を 1 行で出すため、前後 40 文字の改行と空白をそろえる。
  for (const t of texts) for (const [re, label] of rules) for (const m of t.matchAll(re)) found.push(`${label}(${t.slice(m.index, m.index + 40).replace(/\s+/g, ' ')})`);
  return found;
}

// 見本の画面の srcdoc を取り出して、決めた値と基本の作りと点線の囲みを確かめる。
export function checkScreen(html, project) {
  const out = [];
  // 1 枚目の画面は、文書の中で最初の section とする。
  const first = html.match(/<section id="([^"]+)"/)?.[1];
  if (first !== 'ch-screen') out.push(`1 枚目の章が見本の画面(ch-screen)でない(${first})`);
  // 見本の画面は、data-sample-screen を持つ iframe の srcdoc に入っている。
  const m = html.match(/<iframe class="screen"[^>]*data-sample-screen srcdoc="([^"]*)"/);
  if (!m) { out.push('見本の画面の iframe がない'); return out; }
  const doc = unesc(m[1]);
  const decisionPath = path.join(project, 'DESIGN.mdの決定の記録.json');
  // HTML の data-ds-state は信じず、入力から状態を決め直して、属性を確かめる。
  const { inventory } = findInputs(project);
  const { values, parts, looks = [] } = fs.existsSync(decisionPath) ? parseDecisions(fs.readFileSync(decisionPath, 'utf8'), inventory) : { values: [], parts: [], looks: [] };
  // 画面に出た見た目の決定の見た目は、見本の画面の CSS に、使いみちごとの規則として、決定の値のまま入る。
  const wantLooksCss = looksCss(looks);
  if (wantLooksCss !== '' && !doc.includes(wantLooksCss)) out.push('画面に出た見た目の決定の見た目が、見本の画面の CSS に決定の値のまま入っていない');
  // 書いた側(sample-screen.mjs)が値から除いた文字を、比べる側でも除く。
  for (const d of values) if (!doc.includes(`${varName(d.token)}:${String(d.value).replace(/[;{}<>\\]/g, '')}`)) out.push(`決めた値 ${d.token}(${d.value})が見本の画面にない`);
  for (const d of values) if (TOKEN_USES.some(([t]) => t === d.token) && !doc.includes(`var(${varName(d.token)},`)) out.push(`決めた値 ${d.token} を、見本の画面の CSS が使っていない`);
  // 見本の画面の部品は、属性 data-ds-role を持つ開きタグで見分ける。
  const elements = [...doc.matchAll(/<([a-z][\w-]*)([^>]*\bdata-ds-role="([^"]+)"[^>]*)>/g)].map((x) => ({ tag: x[1], attrs: x[2], role: x[3], state: x[2].match(/data-ds-state="([^"]*)"/)?.[1], part: x[2].match(/data-ds-part="([^"]*)"/)?.[1], classes: (x[2].match(/\bclass="([^"]*)"/)?.[1] ?? '').split(/\s+/) }));
  for (const role of Object.keys(ROLES)) if (!elements.some((e) => e.role === role)) out.push(`見本の画面に部品の使いみち ${role} がない`);
  // 囲みの種類ごとの有無を、属性 data-ds-mark の値で集める。
  const marks = new Set([...doc.matchAll(/data-ds-mark="([^"]*)"/g)].map((x) => x[1]));
  for (const e of elements) {
    const std = ROLES[e.role]?.tag;
    // 同じタグの決定が 2 件以上あるとき、書いた側と同じ、まとまりの番号の小さい決定を選ぶ。
    const part = parts.filter((p) => standardTag(p.tag) === std && p.builds.some((b) => b.kind === '基本')).sort((a, b) => compareGroups(a.group, b.group))[0];
    const look = lookFor(std, looks);
    if (look && e.state !== MARK_MEASURED) { out.push(`部品の使いみち ${e.role} は画面に出た見た目の決定を持つのに、状態が「${e.state}」である(「${MARK_MEASURED}」であるべき)`); continue; }
    // 使いみちの名前が違う要素の属性に当たらないように、属性の値の全体を比べる。
    if (look && !new RegExp(`\\sdata-ds-look="${look.use}"`).test(e.attrs)) out.push(`部品の使いみち ${e.role} の要素に data-ds-look="${look.use}" がない`);
    if (!look && e.state === MARK_MEASURED) out.push(`部品の使いみち ${e.role} は画面に出た見た目の決定がないのに、状態が「${MARK_MEASURED}」である`);
    if (!part && !look && e.state !== MARK_UNDECIDED) out.push(`部品の使いみち ${e.role} は基本の作りを持つ部品がないのに、状態が「${e.state}」である`);
    if (part && !look) {
      if (e.part !== part.id) { out.push(`部品の使いみち ${e.role} が部品 ${part.id} の基本の作りで描かれていない`); continue; }
      const base = parseBuild(part.builds.find((b) => b.kind === '基本').build).classes;
      if (!base.every((c) => e.classes.includes(c))) out.push(`部品の使いみち ${e.role} のクラスが基本の作り ${part.builds.find((b) => b.kind === '基本').build} と違う`);
    }
  }
  for (const state of new Set(elements.map((e) => e.state))) if (!marks.has(state)) out.push(`状態「${state}」の部品に${state === MARK_DECIDED || state === MARK_MEASURED ? '実線' : '点線'}の囲みが出ていない`);
  const template = fs.readFileSync(SCREEN_FILE, 'utf8');
  // 固定の見本の画面の {{部品の使いみち}} と {{open:部品の使いみち|…}} の置き場から、描くはずの部品を集める。
  const wanted = [...template.matchAll(/\{\{(?:open:)?([a-z-]+)[|}]/g)].map((x) => x[1]);
  for (const role of new Set(wanted)) {
    const want = wanted.filter((r) => r === role).length;
    const got = elements.filter((e) => e.role === role).length;
    if (want !== got) out.push(`部品の使いみち ${role} の要素が ${got} 個ある(ひな形では ${want} 個)`);
  }
  // 状態が「決めた」の部品の印は、同じタグの最初の要素に 1 つずつあり、書く文は決めた部品の中身から作る文と同じである。
  const wantMarks = [];
  for (const std of new Set(Object.values(ROLES).map((r) => r.tag))) {
    const s = partState(std, parts, inventory, looks);
    if (s.state === MARK_DECIDED) wantMarks.push(decidedMarkText(Object.values(ROLES).find((r) => r.tag === std), s.part, s.build));
  }
  // 状態が「決めた(画面で測った)」の部品の印も、同じタグの最初の要素に 1 つずつあり、書く文は決定の使いみちから作る文と同じである。
  const wantMeasured = [...new Set(Object.values(ROLES).map((r) => r.tag))].flatMap((std) => { const l = lookFor(std, looks); return l ? [measuredMarkText(l)] : []; });
  // 印の文は、画面で測った決定の印だけを集める。
  const gotMeasured = [...doc.matchAll(/<span class="ds-mark" data-ds-mark="決めた\(画面で測った\)">([^<]*)<\/span>/g)].map((x) => unesc(x[1]));
  for (const w of wantMeasured) if (gotMeasured.filter((g) => g === w).length !== 1) out.push(`「${MARK_MEASURED}」の印「${w}」が見本の画面に ${gotMeasured.filter((g) => g === w).length} 個ある(1 個であるべき)`);
  for (const g of gotMeasured) if (!wantMeasured.includes(g)) out.push(`「${MARK_MEASURED}」の印「${g}」が、画面に出た見た目の決定と合わない`);
  // 印の文は、「決めた」の印だけを集める。
  const gotMarks = [...doc.matchAll(/<span class="ds-mark" data-ds-mark="決めた">([^<]*)<\/span>/g)].map((x) => unesc(x[1]));
  for (const w of wantMarks) if (gotMarks.filter((g) => g === w).length !== 1) out.push(`「決めた」の印「${w}」が見本の画面に ${gotMarks.filter((g) => g === w).length} 個ある(1 個であるべき)`);
  for (const g of gotMarks) if (!wantMarks.includes(g)) out.push(`「決めた」の印「${g}」が、決めた部品の中身と合わない`);
  // 見本の画面の部品の使いみちに当たらない決めた部品は、説明の段落に挙がる。
  const notDrawn = html.match(/<p data-screen-not-drawn>([^<]*)<\/p>/)?.[1];
  const wantNotDrawn = `見本の画面に描けない決めた部品: ${undrawnParts(parts, looks).map((p) => `${p.tag} ${p.group}(${p.id})`).join('、') || 'なし'}`;
  if (notDrawn === undefined || unesc(notDrawn) !== wantNotDrawn) out.push(`見本の画面の説明の段落(data-screen-not-drawn)が「${wantNotDrawn}」でない(今の文: ${notDrawn === undefined ? '段落なし' : unesc(notDrawn)})`);
  for (const e of elements) {
    const std = ROLES[e.role]?.tag;
    if (!std) continue;
    const expected = AI_ATTRS[partState(std, parts, inventory, looks).state];
    for (const name of Object.values(AI_ATTRS)) {
      // 属性の名前は引数で変わるので、名前から形を作る。
      const value = e.attrs.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
      if (name === expected && value !== TAG_NAMES[std]) out.push(`部品の使いみち ${e.role} の要素に ${name}="${TAG_NAMES[std]}" がない`);
      if (name !== expected && value !== undefined) out.push(`部品の使いみち ${e.role} の要素に、状態と合わない ${name} がある`);
    }
  }
  return out;
}

export function checkHtml(html, project) {
  const problems = [];
  const ext = externalReferences(html);
  if (ext.length > 0) problems.push(`外を読む要素と属性が ${ext.length} 件ある(${ext.slice(0, 3).join(' / ')})`);

  const design = readDesign(fs.readFileSync(path.join(project, 'DESIGN.md'), 'utf8'));
  const front = design.front;
  // ほかの画面の同じ文に当たらないように、id の画面の中だけを調べる。
  const section = (id) => (html.match(new RegExp(`<section id="${id}"[\\s\\S]*?</section>`)) ?? [''])[0];
  const groups = [['ch-colors', 'colors', flatten(front.colors).map(([n]) => n)], ['ch-typography', 'typography', Object.keys(front.typography ?? {})],
    ['ch-spacing', 'spacing', flatten(front.spacing).map(([n]) => n)], ['ch-spacing', 'rounded', flatten(front.rounded).map(([n]) => n)], ['ch-spacing', 'elevation', flatten(front.elevation).map(([n]) => n)], ['ch-spacing', 'motion', flatten(front.motion).map(([n]) => n)]];
  for (const [id, key, names] of groups) {
    const s = section(id);
    for (const n of names) if (!s.includes(`data-token="${esc(`${key}.${n}`)}"`)) problems.push(`トークン ${key}.${n} が章 ${id} にない`);
  }

  const decisionPath = path.join(project, 'DESIGN.mdの決定の記録.json');
  const parts = fs.existsSync(decisionPath) ? parseDecisions(fs.readFileSync(decisionPath, 'utf8')).parts : [];
  for (const p of parts) for (const b of p.builds) {
    const n = html.split(`data-build-id="${esc(`${p.id}|${b.build}`)}"`).length - 1;
    if (n !== 1) problems.push(`作り ${b.build}(${p.id}、${b.kind})が見本か保留か使わないの印で ${n} 回ある(1 回であるべき)`);
  }
  for (const r of design.rules.filter((x) => x.section === 'Components')) {
    const n = html.split(`data-rule-id="${esc(r.id)}"`).length - 1;
    if (n !== 1) problems.push(`規則 ${r.id} が部品の画面か部品に結び付かない規則に ${n} 回ある(1 回であるべき)`);
  }

  problems.push(...checkScreen(html, project));

  // script の中身を 1 つずつ取り出し、構文の誤りがないかを確かめる。
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-html-'));
  try {
    scripts.forEach((code, i) => {
      const f = path.join(dir, `s${i}.js`);
      fs.writeFileSync(f, code);
      const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
      if (r.status !== 0) problems.push(`script ${i + 1} が node --check に通らない(${String(r.stderr).split('\n').find((l) => l.includes('Error')) ?? '構文の誤り'})`);
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return problems;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2) return stop(2, 'check-html.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-html.mjs" "<HTML のパス>" "<プロジェクトのフォルダ>" の形で、もう一度実行する。');
  let html;
  try { html = fs.readFileSync(argv[0], 'utf8'); } catch (e) { return stop(2, `HTML ${argv[0]} を読めない(${e.code ?? e.message})`, 'HTML のパスを確かめてから、もう一度実行する。'); }
  let problems;
  try { problems = checkHtml(html, path.resolve(argv[1])); } catch (e) { if (e instanceof InputStop || e instanceof DesignFormError) return stop(2, e.reason, e.next); return stop(2, `check-html.mjs が思わぬ誤りで止まった(${String(e?.message ?? e).split('\n')[0]})`, 'プロジェクトのフォルダの DESIGN.md を確かめてから、もう一度実行する。'); }
  if (problems.length > 0) return stop(1, `HTML の確かめに合わない点が ${problems.length} 件ある(${problems.join(' / ')})。スキルの誤りである。`, '標準エラーの点をスキルを直す人に伝え、スキルを直してから、もう一度実行する。');
  process.stdout.write(`確かめた: ${argv[0]}\n`);
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
