#!/usr/bin/env node
// 目的: プロジェクトの直下の DESIGN.md、DESIGN.mdの決定の記録.json、画面の見た目の現状調査結果.json、リポジトリの css から、人が見て確かめるデザインシステムの HTML を、外のファイルを読まない 1 ファイルとして結果のフォルダに書く。1 枚目は、決定の記録の値と部品の基本の作りで描いた見本の画面(決めた部品の同じタグの最初の要素の横には「決めた」の実線の囲み、決めていない部品の上か横には「決めていない」の点線の囲み、外の仕組みの CSS で見た目が決まる部品の上か横にはその点線の囲みを置く。見本の画面の部品の使いみちに当たらない決めた部品は、説明の段落に挙げる。見本の画面の部品から部品の説明へ移れる)で、2 枚目から、概要、色、文字、余白と角と影と動き、値を入れていない項目、部品(部品の行ごとに 1 画面。使わない作りは見本を描かず、使わないの印を付けて並べる)、部品に結び付かない規則、保留の部品の章を切り替える
// 引数: "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<作った日時>"
// 読むもの: <プロジェクトのフォルダ>/DESIGN.md、find-inputs.mjs が決める決定の記録、画面の見た目の現状調査結果.json、css と、スキルのフォルダの assets/skill-output.css と assets/skill-output-theme.js と assets/見本の画面.html(find-inputs.mjs が、読む前に形とつながりを確かめる)。部品の sample-parts.mjs が、assets/標準のタグの名前.json と assets/画面のファイルの書き方.json を、references/ の同じ名前の形のファイル(標準のタグの名前.schema.json、画面のファイルの書き方.schema.json)で確かめてから読む
// 書くもの: <結果のフォルダ>/デザインシステム.html。標準出力に {"HTML", "見本の数", "保留の数", "消した数"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は入力を読めない(find-inputs.mjs と同じ理由)。2 は呼び出しの誤りか、書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findInputs, InputStop, sha12 } from './find-inputs.mjs';
import { readDesign } from './read-design-md.mjs';
import { MARK_EXTERNAL, MARK_MEASURED, MARK_UNDECIDED, renderScreen, undrawnParts } from './sample-screen.mjs';
import { parseDecisions } from './read-decisions.mjs';
import { cleanCss, extractElement, matchesAttrs, parseBuild } from './sample-parts.mjs';
import { AssetError } from './read-asset.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_OUTPUT_CSS = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');
const SKILL_OUTPUT_THEME_JS = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output-theme.js'), 'utf8');
// 共通の見た目の部品のクラスを、ページの枠(トークンのカード、コード、表、印)に当てる。srcdoc の中の見本は、エスケープされているので当たらない
const skin = (html) => html
  .replace(/<li data-token=/g, '<li class="so-card" data-token=')
  .replace(/<code>/g, '<code class="so-code">')
  .replace(/<table>/g, '<table class="so-table">')
  .replace(/<span class="mark">/g, '<span class="mark so-tag">');

export const SAMPLE_TEXT = 'あいうえお アイウエオ 漢字 ABC abc 0123';
export const HTML_NAME = 'デザインシステム.html';
// 決定の記録にあるはずの値の使いみち。DESIGN.md の colors にも決定の記録にもない値の使いみちを、保留の印で並べる。
export const COLOR_ROLES = [['主の色', 'primary'], ['副の色', 'secondary'], ['強調の色', 'accent'], ['背景の色', 'surface'], ['文字の色', 'text'], ['エラーの色', 'error']];
const HOLD_UNDEFINED = '外の CSS にしか定義のないクラスだけの作り';

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// 決定の記録の値が、style 属性や CSS の宣言の外に出ないように、区切りになる文字を除く。
const safeCss = (v) => String(v).replace(/[;"'<>{}\\]/g, '');
// 色の比は、3 桁か 6 桁の 16 進の色だけから計算できる。
const isHex = (v) => typeof v === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v);

// 入れ子の対応を、名前を「.」でつないだ葉の一覧にする。
export function flatten(obj, prefix = '') {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]));
}

const lum = (hex) => {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// 明るいほうを分子にするため、輝度の大きい順に並べる。
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// 規則を部品の行に結び付ける。出典の行の引用が部品の決定の番号(「D<番号>: 」)で始まればその決定の部品、規則の文がまとまりの id を含めばその部品、含まなければ合格の例の開きタグの作りが部品のどれかの作りと同じ部品、どちらでもなければ null。
export function bindRule(rule, parts) {
  // generating-design-decision-record は、部品の決定から作った規則の出典の引用を「D<決定の番号>: 」で始める。
  const decision = (rule.quote ?? '').match(/^(D\d+): /)?.[1];
  const decided = decision === undefined ? undefined : parts.find((p) => p.id === decision);
  if (decided) return { part: decided, build: null };
  let best = null;
  for (const p of parts) {
    // G01 が G012 に当たらないように、番号の前後の英数字を除く。
    const m = new RegExp(`(?<![A-Za-z0-9])${p.group}(?![0-9])`).exec(rule.text);
    if (m && (best === null || m.index < best.index)) best = { part: p, index: m.index };
  }
  if (best) return { part: best.part, build: null };
  // 合格の例の最初のコードの中だけを読む。コードの囲みがないときは、例の全文を読む。
  const code = (rule.pass_example.match(/`([^`]+)`/) ?? [null, rule.pass_example])[1];
  const open = code.match(/<([A-Za-z][\w-]*)\b([^>]*)>/);
  if (!open) return null;
  // クラスの値は、二重引用符と一重引用符のどちらの書き方もある。
  const cm = open[2].match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/);
  const classes = cm ? (cm[1] ?? cm[2]).split(/\s+/).filter(Boolean) : [];
  for (const p of parts) {
    for (const b of p.builds) {
      const pb = parseBuild(b.build);
      if (pb.tag === open[1].toLowerCase() && pb.classes.length === classes.length && pb.classes.every((c) => classes.includes(c)) && matchesAttrs(open[2], pb.attrs)) return { part: p, build: b.build };
    }
  }
  return null;
}

const where = (occ) => `${occ['ファイル']}:${occ['行']}`;
// 決定の根拠(ファイル、行、引用の組。ないときは null)を、画面に出す 1 つの文字列にする。
const evidenceText = (e) => (e ? `${e.file}:${e.line} ${e.quote}` : 'なし');
// ファイルの場所は、本文に出さず、「詳しい記録」の折りたたみの中に出す
const recordDetails = (t) => `<details class="more"><summary>詳しい記録</summary><code>${esc(t)}</code></details>`;
const evidenceHtml = (e) => (e ? `${esc(e.quote)} ${recordDetails(`${e.file}:${e.line}`)}` : 'なし');
const placesHtml = (p) => (p === 'なし' ? 'なし' : recordDetails(p));

export function documentOf(project, now) {
  const { inventory, paths } = findInputs(project);
  const designPath = path.join(project, 'DESIGN.md');
  let designText;
  try { designText = fs.readFileSync(designPath, 'utf8'); } catch { throw new InputStop(`DESIGN.md ${designPath} がない。`, 'generating-design-md-and-system-html の DESIGN.md の作成を先に行ってから、もう一度依頼する。'); }
  let design;
  try { design = readDesign(designText); } catch (e) { throw new InputStop(e.reason ?? `DESIGN.md を読めない(${e.message})。`, e.next ?? 'DESIGN.md を作り直してから、もう一度依頼する。'); }
  paths.版['DESIGN.md'] = sha12(Buffer.from(designText));
  const front = design.front;
  const decisions = paths['決定の記録'] ? parseDecisions(fs.readFileSync(paths['決定の記録'], 'utf8'), inventory) : null;
  const rules = design.rules.filter((r) => r.section === 'Components');
  let removed = 0;
  let cssText = '';
  for (const c of paths.css) { const r = cleanCss(fs.readFileSync(c, 'utf8')); removed += r.removed; cssText += `${r.css}\n`; }
  const flatColors = Object.fromEntries(flatten(front.colors));
  const invCounts = new Map();
  // 色の書き方の大文字と小文字、空白が違うだけの値を、同じ色として数える。
  for (const e of inventory['値']?.['色'] ?? []) invCounts.set(String(e['値']).toLowerCase().replace(/\s+/g, ''), (invCounts.get(String(e['値']).toLowerCase().replace(/\s+/g, '')) ?? 0) + (e['回数'] ?? 0));
  const menu = [];
  const screens = [];
  const add = (id, title, body, group) => { menu.push({ id, title, group }); screens.push(`<section id="${id}" class="view so-card" hidden><h2>${esc(title)}</h2>${body}</section>`); };

  // 1 見本の画面(1 枚目)
  const screen = renderScreen({ decisions, inventory });
  const partIds = [...new Set(screen.slots.map((x) => x.part).filter(Boolean))];
  const screenDoc = `<!doctype html><html><head><meta charset="utf-8"><style>${screen.css}\n${cssText}</style></head><body>${screen.html}<script>document.addEventListener('click',function(e){var t=e.target.closest('[data-ds-part]');if(t){e.preventDefault();parent.postMessage({dsPart:t.getAttribute('data-ds-part')},'*');}});function h(){parent.postMessage({dsHeight:Math.ceil(Math.max(document.documentElement.getBoundingClientRect().height,document.body.scrollHeight))},'*');}window.addEventListener('load',h);var w=window.innerWidth;window.addEventListener('resize',function(){if(window.innerWidth!==w){w=window.innerWidth;h();}});</script></body></html>`;
  const tokenList = screen.tokenRows.map((t) => `<li data-ds-token="${esc(t.token)}" data-ds-state="${esc(t.state)}"><code>${esc(t.token)}</code> ${esc(t.use)}: ${t.value === null ? `<span class="mark">${MARK_UNDECIDED}</span>` : `決めた値 <code>${esc(t.value)}</code>`}</li>`);
  const partLinks = partIds.map((id) => { const p = decisions.parts.find((x) => x.id === id); return `<li><button type="button" data-goto="part-${esc(id)}">${esc(p.tag)} ${esc(p.group)}(${esc(id)})の説明へ</button> 見本の画面の ${screen.slots.filter((x) => x.part === id).length} 個の部品</li>`; });
  const missingTags = [...new Set(screen.slots.filter((x) => x.state === MARK_UNDECIDED).map((x) => x.tag))];
  const externalTags = [...new Set(screen.slots.filter((x) => x.state === MARK_EXTERNAL).map((x) => x.tag))];
  const undrawn = undrawnParts(decisions?.parts ?? [], decisions?.looks ?? []);
  add('ch-screen', '見本の画面', `<p>決定の記録の値と、部品の基本の作りで描いた、全プロジェクトで同じ固定の見本の画面です。決めていない値と部品は、中立の見た目で描いています。決めた部品の同じタグの最初の要素の横には、「決めた」の実線の囲みを置いています。決めていない部品の上か横には、「${MARK_UNDECIDED}」の点線の囲みを置いています。外の仕組みの CSS でしか見た目が決まらない部品の上か横には、「${MARK_EXTERNAL}」の点線の囲みを置いています。</p>${(decisions?.looks ?? []).length > 0 ? `<p data-screen-measured>決定の記録に画面に出た見た目の決定がある部品の使いみちは、その見た目の値(背景の色、文字の色、書体、文字の大きさ、文字の太さ、行の高さ、内側の余白、外側の余白、枠線、角の丸み)で描き、同じタグの最初の要素の横に「${MARK_MEASURED}: <部品の使いみち>」の実線の囲みを置いています。</p>` : ''}<iframe class="screen" sandbox="allow-scripts" title="見本の画面" data-sample-screen srcdoc="${esc(screenDoc)}"></iframe><h3>この画面の部品の説明</h3><ul data-screen-parts>${partLinks.join('') || '<li>基本の作りを決めた部品がない</li>'}</ul><p data-screen-missing>${MARK_UNDECIDED}部品のタグ: ${esc(missingTags.join('、') || 'なし')} / ${MARK_EXTERNAL}部品のタグ: ${esc(externalTags.join('、') || 'なし')}</p><p data-screen-not-drawn>見本の画面に描けない決めた部品: ${esc(undrawn.map((p) => `${p.tag} ${p.group}(${p.id})`).join('、') || 'なし')}</p><h3>この画面が使う決めた値</h3><ul class="tokens">${tokenList.join('')}</ul>`);

  // 2 概要
  add('ch-overview', '概要', `<dl><dt>名前</dt><dd>${esc(front.name ?? 'なし')}</dd><dt>説明</dt><dd>${esc(front.description ?? 'なし')}</dd>`
    + `<dt>版(sha256 の先頭 12 桁)</dt><dd>DESIGN.md: ${esc(paths.版['DESIGN.md'])} / 決定の記録: ${esc(paths.版.決定の記録)} / 画面の見た目の現状調査結果.json: ${esc(paths.版['画面の見た目の現状調査結果.json'])}</dd>`
    + `<dt>作った日時</dt><dd>${esc(now)}</dd><dt>画面の見た目の現状調査結果の、部品の仕組みのタグ</dt><dd data-mechanism-tags>${esc([...new Set((inventory['部品'] ?? []).filter((c) => c['仕組みのタグ'] === true).map((c) => String(c['タグ'])))].join('、') || 'なし')}</dd><dt>埋めた CSS</dt><dd>${paths.css.length} 本</dd><dt>消した外部参照の数(css の画像の指定と取り込みの規則)</dt><dd data-removed>__REMOVED__</dd></dl>`);

  // 2 色
  const decisionValues = decisions?.values ?? [];
  const colorRows = Object.entries(flatColors).map(([name, v]) => {
    const dv = decisionValues.find((d) => d.token === name || d.token === `colors.${name}`);
    // 数えたときと同じそろえ方で引く。
    const n = invCounts.get(String(v).toLowerCase().replace(/\s+/g, ''));
    const band = isHex(v) ? `<div class="band" style="background:${esc(v)}"></div>` : '<div class="band none">帯を描けない値</div>';
    return `<li data-token="colors.${esc(name)}">${band}<b>${esc(name)}</b> <code>${esc(v)}</code><br>決定の記録の根拠: ${dv ? evidenceHtml(dv.evidence) : '決定の記録にない'}<br>画面の見た目の現状調査結果の回数: ${n === undefined ? '画面の見た目の現状調査結果に出現なし' : n}</li>`;
  });
  const pairs = [];
  for (const [cname, comp] of Object.entries(front.components ?? {})) {
    if (!comp || typeof comp !== 'object') continue;
    // 「{colors.…}」の参照だけの値を、指す先の色の値に置き換える。
    const ref = (v) => { const m = String(v ?? '').match(/^\{colors\.([^}]+)\}$/); return m ? flatColors[m[1]] : v; };
    const fg = ref(comp.textColor);
    const bg = ref(comp.backgroundColor);
    if (isHex(fg) && isHex(bg)) pairs.push(`<li>${esc(cname)}: 文字 <code>${esc(fg)}</code> と背景 <code>${esc(bg)}</code> の色の比 ${contrast(fg, bg).toFixed(2)}:1</li>`);
  }
  add('ch-colors', '色', `<ul class="tokens">${colorRows.join('') || '<li>colors のトークンがない</li>'}</ul><h3>文字の色と背景の色の組の色の比</h3><ul>${pairs.join('') || '<li>組がない</li>'}</ul>`);

  // 3 文字
  const typo = Object.entries(front.typography ?? {}).filter(([, t]) => t && typeof t === 'object').map(([name, t]) => {
    const style = [['font-family', t.fontFamily], ['font-size', t.fontSize], ['font-weight', t.fontWeight], ['line-height', t.lineHeight]].filter(([, v]) => v !== undefined).map(([k, v]) => `${k}:${safeCss(v)}`).join(';');
    return `<li data-token="typography.${esc(name)}"><b>${esc(name)}</b> <code>${esc(JSON.stringify(t))}</code><p style="${esc(style)}">${SAMPLE_TEXT}</p></li>`;
  });
  add('ch-typography', '文字', `<ul class="tokens">${typo.join('') || '<li>typography のトークンがない</li>'}</ul>`);

  // 4 余白、角、影、動き
  const sp = flatten(front.spacing).map(([n, v]) => `<li data-token="spacing.${esc(n)}"><b>${esc(n)}</b> <code>${esc(v)}</code><div class="bar" style="width:${/^\d+(\.\d+)?(px|rem|em)$/.test(String(v)) ? esc(v) : '4px'}"></div></li>`);
  const rd = flatten(front.rounded).map(([n, v]) => `<li data-token="rounded.${esc(n)}"><b>${esc(n)}</b> <code>${esc(v)}</code><div class="box" style="border-radius:${esc(safeCss(v))}"></div></li>`);
  const el = flatten(front.elevation).map(([n, v]) => `<li data-token="elevation.${esc(n)}"><b>${esc(n)}</b> <code>${esc(v)}</code><div class="box" style="box-shadow:${esc(safeCss(v))}"></div></li>`);
  const mo = flatten(front.motion).map(([n, v]) => `<tr data-token="motion.${esc(n)}"><th>${esc(n)}</th><td><code>${esc(v)}</code></td></tr>`);
  add('ch-spacing', '余白、角、影、動き', `<h3>余白</h3><ul class="tokens">${sp.join('') || '<li>なし</li>'}</ul><h3>角</h3><ul class="tokens">${rd.join('') || '<li>なし</li>'}</ul><h3>影</h3><ul class="tokens">${el.join('') || '<li>なし</li>'}</ul><h3>動き</h3>${mo.length ? `<table><tr><th>名前</th><th>値</th></tr>${mo.join('')}</table>` : '<p>なし</p>'}`);

  // 5 値を入れていない項目
  const omitted = (Array.isArray(front.omitted) ? front.omitted : []).map((o) => (o && typeof o === 'object' ? `${o.section ?? ''}: ${o.reason ?? '理由なし'}` : String(o)));
  const missing = COLOR_ROLES.filter(([, token]) => flatColors[token] === undefined && !decisionValues.some((d) => d.token === token || d.token === `colors.${token}`));
  add('ch-omitted', '値を入れていない項目', `<ul>${omitted.map((o) => `<li><span class="mark">保留</span> DESIGN.md の omitted: ${esc(o)}</li>`).join('')}${missing.map(([role, token]) => `<li><span class="mark">保留</span> 決定の記録にない値の使いみち: ${esc(role)}(${esc(token)})</li>`).join('')}</ul>${omitted.length + missing.length === 0 ? '<p>なし</p>' : ''}`);

  // 6 部品
  const parts = decisions?.parts ?? [];
  const invParts = inventory['部品'] ?? [];
  const classInfo = inventory['クラス'] ?? {};
  const bound = new Map(rules.map((r) => [r.id, bindRule(r, parts)]));
  let samples = 0;
  const holds = [];
  if (parts.length === 0) add('ch-parts', '部品', '<p>決定の記録がない</p>');
  for (const p of parts) {
    const ruleList = rules.filter((r) => bound.get(r.id)?.part === p);
    const figures = p.builds.map((b) => {
      const pb = parseBuild(b.build);
      // 同じ部品は、タグ、種類の属性(type 属性の値。ないときは null)、クラスの組が同じ部品とする。
      const kind = pb.attrs.find((a) => a.name === 'type')?.value ?? null;
      const matches = invParts.filter((c) => String(c['タグ']).toLowerCase() === pb.tag && (c['種類の属性'] ?? null) === kind && (c['クラス'] ?? []).length === pb.classes.length && pb.classes.every((x) => (c['クラス'] ?? []).includes(x)));
      const occs = matches.flatMap((c) => c['出現'] ?? []);
      const places = occs.slice(0, 3).map(where).join('、') || 'なし';
      const ruleNos = rules.filter((r) => { const x = bound.get(r.id); return x?.part === p && (x.build === null || x.build === b.build); }).map((r) => r.id).join('、') || 'なし';
      let reason = null;
      let sample = null;
      if (matches.length === 0) reason = '画面の見た目の現状調査結果.json にこの作りの部品がない';
      else if (pb.classes.length > 0 && pb.classes.every((x) => classInfo[x]?.['定義がある'] === false)) reason = HOLD_UNDEFINED;
      else if (b.kind !== '使わない') {
        for (const o of occs) { sample = extractElement(String(o['引用'] ?? ''), b.build); if (sample) break; }
        // 属性の条件を外せば取り出せるときは、属性の条件が理由である。
        if (!sample) reason = pb.attrs.length && occs.some((o) => extractElement(String(o['引用'] ?? ''), [pb.tag, ...pb.classes].join('.'))) ? '作りの属性の条件に合う要素が引用にない' : '引用から作りに当たる要素を取り出せない';
        else removed += sample.removed;
      }
      const cap = `<figcaption>作り: <code>${esc(b.build)}</code> / ${esc(b.kind)}<br>使う場所の例: ${placesHtml(places)}<br>当てる DESIGN.md の規則: ${esc(ruleNos)}</figcaption>`;
      const id = `${p.id}|${b.build}`;
      // 使わない作りは、見本を描かず、使わないの印を付けて並べる。
      if (b.kind === '使わない') return `<figure data-build-id="${esc(id)}" data-kind="使わない" data-state="使わない"><div class="hold"><span class="mark">使わない</span> 決定の記録で使わないと決めた作りなので、見本を描かない</div>${cap}</figure>`;
      if (reason) {
        holds.push({ build: b.build, reason, places });
        return `<figure data-build-id="${esc(id)}" data-kind="${esc(b.kind)}" data-state="保留"><div class="hold"><span class="mark">保留</span> ${esc(reason)}</div>${cap}</figure>`;
      }
      samples++;
      const doc = `<!doctype html><html><head><meta charset="utf-8"><style>${cssText}</style></head><body style="margin:12px">${sample.html}</body></html>`;
      return `<figure data-build-id="${esc(id)}" data-kind="${esc(b.kind)}" data-state="見本"><iframe sandbox title="${esc(b.build)}" srcdoc="${esc(doc)}"></iframe>${cap}</figure>`;
    });
    add(`part-${p.id}`, `部品 ${p.tag} ${p.group}(${p.id})`, `<div>根拠: ${evidenceHtml(p.evidence)}</div><h3>この部品に当てる規則</h3><ul>${ruleList.map((r) => `<li data-rule-id="${esc(r.id)}">${esc(r.id)}: ${esc(r.text)}</li>`).join('') || '<li>なし</li>'}</ul>${figures.join('')}`, '部品');
  }

  // 7 部品に結び付かない規則
  const unbound = rules.filter((r) => !bound.get(r.id));
  add('ch-unbound', '部品に結び付かない規則', `<ul>${unbound.map((r) => `<li data-rule-id="${esc(r.id)}">${esc(r.id)}: ${esc(r.text)}</li>`).join('') || '<li>なし</li>'}</ul>`);

  // 8 保留の部品
  add('ch-hold', '保留の部品', `<ul>${holds.map((h) => `<li><code>${esc(h.build)}</code> 理由: ${esc(h.reason)} / 使う場所: ${placesHtml(h.places)}</li>`).join('') || '<li>なし</li>'}</ul>`);

  const nav = [];
  let lastGroup = null;
  for (const m of menu) {
    if (m.group && m.group !== lastGroup) nav.push(`<div class="group">${esc(m.group)}</div>`);
    lastGroup = m.group ?? null;
    nav.push(`<button type="button" data-target="${m.id}">${esc(m.title)}</button>`);
  }
  const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(front.name ?? 'デザインシステム')} デザインシステム</title>
<style>
${SKILL_OUTPUT_CSS}
/* このスキルが持つ CSS は並びだけ。色、文字の大きさ、角、余白は var(--so-…) */
body{display:flex;min-height:100vh}
nav{width:240px;flex:none;position:sticky;top:0;align-self:flex-start;max-height:100vh;overflow-y:auto;box-sizing:border-box;border-right:1px solid var(--so-line);padding:var(--so-space-md);background:var(--so-surface)}
nav button{display:block;width:100%;text-align:left;min-height:44px;margin:var(--so-space-2xs) 0;padding:0 var(--so-space-md);border:0;border-radius:var(--so-radius-sm);background:none;color:var(--so-fg);font:inherit;cursor:pointer}
nav button[aria-current="true"]{background:var(--so-accent-soft);color:var(--so-accent);font-weight:600}
nav .group{margin:var(--so-space-md) 0 var(--so-space-2xs);color:var(--so-sub)}
main{flex:1;padding:var(--so-space-lg) var(--so-space-2xl);min-width:0;overflow-wrap:anywhere}main>section[hidden]{display:none}.more>summary{cursor:pointer;font-size:var(--so-text-caption)}
dt{font-weight:600}
dd{margin:0 0 var(--so-space-sm)}
.so-table{width:100%}
ul.tokens{list-style:none;padding:0}ul.tokens li{margin:var(--so-space-md) 0}
.band{height:28px;outline:1px solid var(--so-line);outline-offset:-1px;border-radius:var(--so-radius-sm);margin-bottom:var(--so-space-xs)}.band.none{line-height:28px;text-align:center}
.bar{height:12px;background:var(--so-accent);margin-top:var(--so-space-xs)}.box{width:96px;height:56px;margin-top:var(--so-space-sm);outline:1px solid var(--so-line);outline-offset:-1px;background:var(--so-surface)}
.mark{color:var(--so-sub);background:var(--so-th)}
figure{margin:var(--so-space-lg) 0;padding:var(--so-space-sm) 0;border-top:1px solid var(--so-line-row)}iframe{width:100%;height:140px;border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:#ffffff}.hold{padding:var(--so-space-md)}
@media (max-width:640px){body{display:block}nav{position:static;max-height:none;width:auto;border-right:0;border-bottom:1px solid var(--so-line)}}
</style>
<script>${SKILL_OUTPUT_THEME_JS}</script></head><body>
<nav aria-label="章">${nav.join('')}</nav>
<main>${screens.join('\n')}</main>
<script>
(function(){
var buttons=document.querySelectorAll('nav button[data-target]');
function show(id){
document.querySelectorAll('main > section').forEach(function(s){s.hidden=s.id!==id;});
buttons.forEach(function(b){b.setAttribute('aria-current',b.getAttribute('data-target')===id?'true':'false');});
}
buttons.forEach(function(b){b.addEventListener('click',function(){show(b.getAttribute('data-target'));});});
show('ch-screen');
window.addEventListener('message',function(e){if(e.data&&e.data.dsPart){show('part-'+e.data.dsPart);}});
var frame=document.querySelector('iframe.screen');
window.addEventListener('message',function(e){if(e.source===frame.contentWindow&&e.data&&e.data.dsHeight>0){frame.style.height=(e.data.dsHeight+frame.offsetHeight-frame.clientHeight)+'px';}});
document.querySelectorAll('[data-goto]').forEach(function(b){b.addEventListener('click',function(){show(b.getAttribute('data-goto'));});});
})();
</script>
</body></html>
`;
  return { html: skin(html).replace('__REMOVED__', String(removed)), samples, holds: holds.length, removed };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 3 || argv.some((a) => !a)) return stop(2, 'build-html.mjs の引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/build-html.mjs" "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<作った日時>" の形で、もう一度実行する。');
  try {
    const r = documentOf(path.resolve(argv[0]), argv[2]);
    const out = path.join(argv[1], HTML_NAME);
    try { fs.writeFileSync(out, r.html); } catch (e) { return stop(2, `${out} を書けない(${e.code ?? e.message})`, '結果のフォルダに書けるかを確かめてから、もう一度実行する。'); }
    process.stdout.write(JSON.stringify({ HTML: out.split(path.sep).join('/'), 見本の数: r.samples, 保留の数: r.holds, 消した数: r.removed }) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof InputStop) return stop(1, e.reason, e.next);
    if (e instanceof AssetError) return stop(2, e.reason, e.next);
    return stop(2, `build-html.mjs が思わぬ誤りで止まった(${String(e?.message ?? e).split('\n')[0]})`, '入力のファイルを確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
