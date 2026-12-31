#!/usr/bin/env node
// 目的: プロジェクトの直下の DESIGN.mdの決定の記録.json と、既にある DESIGN.md(あるときだけ)と、雛形の一覧(../共通/assets/雛形の一覧.json)で決定の記録の雛形の場所と version に当たる行の雛形(記録が「使う」のときだけ)から、DESIGN.md の下書きを、AI の判断なしに組み立てる。値の決定、ルールの文書のトークン、規則の塊、消す規則、出典、プロジェクトの name と description と Overview を、リファレンス DESIGN.mdの組み立て方.md の表のとおりに写し、既にある DESIGN.md の行は 1 字も変えずに残す。決定の記録を書いたあとに DESIGN.md が変わっていたときは止まる。この決定の記録から作った DESIGN.md が既にあるときは、書き換えない
// 引数: "<プロジェクトのフォルダ>" "<一時フォルダのパス>"
// 読むもの: <プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json、<プロジェクトのフォルダ>/DESIGN.md(あるときだけ)、../共通/assets/雛形の一覧.json と、その行が指すスキルの references/ の雛形と雛形の入れなかった決まり(記録が雛形を使うときだけ) と、スキルの references/ の形のファイル(DESIGN.mdの決定の記録.schema.json、画面の見た目の現状調査結果.schema.json)とつながりの一覧(<形の名前>.つながり.json)、組み立ての記録.schema.json
// 書くもの: <一時フォルダのパス>/DESIGN.mdの下書き.md、組み立ての記録.json({"規則の件数","消した規則","入れなかった決まりの件数","食い違ったトークン","同じ値で名前が違うトークン","前の版の形から移した組","仮の値","書き換えの有無",…})、入れなかった決まりの一覧.md。標準出力に組み立ての記録の JSON の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は下書きを書いた(既にある DESIGN.md と違う)。3 は下書きが既にある DESIGN.md と同じ(書き換えない)。1 は決定の記録が読めないか食い違うか、DESIGN.md が記録のあとに変わっている。2 は呼び出しの誤りか、読めないか書けないか、雛形の一覧に決定の記録の雛形の行がない(決定の記録と画面の見た目の現状調査結果.json の形かつながりが外れたときも、読む直前の確かめで止まる)
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inputStop } from './find-inputs.mjs';
import { buildProblems, frontTokensOf, parseRecord, renderRule } from './decision-record.mjs';
import { appendToBlock, childKeys, getLeaf, omittedSections, removeKey, setLeaf, splitBlocks, splitDocument, splitSections, yamlValue, unquote } from './front-matter.mjs';
import { judgeSync, runShape, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

// ---- template-list ----
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATE_LIST = スキル.part(path.join(HERE, '..', 'assets', '雛形の一覧.json'));
const TEMPLATE_SCHEMA = path.join(HERE, '..', 'references', '雛形の一覧.schema.json');

// 雛形の一覧を、読む直前に形のファイルで確かめてから、行の配列を返す。形に合わないときは、Error を投げる。
export function readTemplates(file = TEMPLATE_LIST) {
  const shape = runShape(TEMPLATE_SCHEMA, file);
  // 形に合わないときの合否、文、終了コードは 決まり/まとめ.sql/下書きの組み立ての確かめ.sql が決める。場所は、投げる Error の文
  const { sent, back } = swapped({ 一覧: file, 一覧の終了: shape.code, 一覧の外れ: shape.lines });
  const [p] = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/下書きの組み立ての確かめ.sql'), inputs: { 事実: { 中身: sent } } }).問題;
  if (p) throw Object.assign(new Error(back(p.場所)), { stop: [p.終了, back(p.理由), p.直し方] });
  return JSON.parse(fs.readFileSync(file, 'utf8')).雛形;
}

// 決定の記録の項目「雛形」(location と version を持つ組)に、場所と sha256 が同じ雛形の行。ないときは null。
export const templateFor = (template, rows) => (template ? rows.find((r) => r['ZIP の場所'] === template.location && r.sha256 === template.version) ?? null : null);

// 雛形の行のファイルの、スキルの references/ の下のパス。
export const templatePath = (row) => path.join(HERE, '..', 'references', row['雛形のファイル']);
export const templateExcludedPath = (row) => path.join(HERE, '..', 'references', row['入れなかった決まりのファイル']);

// ---- read-existing-design ----
// 前の版の形は、節の名前と規則の頭の語が日本語である。
const OLD_SECTION = /^##\s+(?:色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)\s*$/m;
const OLD_RULE = /^###\s+(?:色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)-\d{2,}: /m;

// 引用符で囲んだ値と囲まない値を、同じ値として読む。
const unquotePlain = (v) => String(v ?? '').trim().replace(/^(["'])(.*)\1$/, '$2');

// 先頭の front matter の行の一覧(なければ null)。
function frontLines(text) {
  // 先頭の BOM と CRLF があっても、front matter の始まりの「---」を見つける。
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if ((lines[0] ?? '').trim() !== '---') return null;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  return end < 0 ? null : lines.slice(1, end);
}

export function formOf(text) {
  const front = frontLines(text);
  const has = (re) => (front ?? []).some((l) => re.test(l));
  // 配列の spacing は、「spacing: [」か、「spacing:」の次の行が「- 」で始まる形。
  const listSpacing = has(/^spacing:\s*\[/) || (front ?? []).some((l, i) => /^spacing:\s*$/.test(l) && /^\s*-\s/.test(front[i + 1] ?? ''));
  const 事実 = {
    frontがある: front !== null, 前の版のキー: has(/^(?:sources|radii):/), 配列のspacing: listSpacing,
    typography: has(/^typography:/), 書体か大きさ: has(/^\s+(?:font-family:\s*\S|sizes:)/),
    前の版の節か規則: OLD_SECTION.test(text) || OLD_RULE.test(text), キーの行: has(/^[^\s#-][^:]*:/),
  };
  // どの形かは 決まり/まとめ.sql/下書きの形の見分け.sql が決める
  return judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/下書きの形の見分け.sql'), inputs: { 事実: { 中身: 事実 } } }).出す物.形;
}

// 出典の一覧。前の版の形の front matter の sources は、id、title、location、version を持つ項目の一覧とし、ほかは、本文の章 Sources の行とする。
export function sourcesOf(text, form) {
  const out = [];
  const front = frontLines(text);
  if (form === '前の版の形' && front) {
    const at = front.findIndex((l) => /^sources:/.test(l));
    if (at >= 0) {
      let cur = null;
      for (const l of front.slice(at + 1)) {
        // 字下げのない行で、sources の中が終わる。
        if (/^\S/.test(l)) break;
        // 出典 1 件の、番号、題名、場所、version の行だけを読む。
        const m = l.match(/^\s*(?:-\s+)?(id|title|location|version):\s*(.*)$/);
        if (!m) continue;
        // 「- id:」の行から、次の出典が始まる。
        if (m[1] === 'id' && /^\s*-\s/.test(l)) { cur = { id: '', title: '', location: '', version: '' }; out.push(cur); }
        if (cur) cur[m[1]] = unquotePlain(m[2]);
      }
    }
  }
  // 行の頭の見出しと出典の行を、改行の種類によらずに見つける。
  const body = text.split(/\r?\n/);
  const start = body.findIndex((l) => /^##\s+Sources\s*$/.test(l));
  if (start >= 0) {
    for (const l of body.slice(start + 1)) {
      // 次の節の行を、出典として読まない。
      if (/^##\s/.test(l)) break;
      // build-design-md.mjs が書く出典の行の形だけを読む。
      const m = l.match(/^- (S\d+): (.*)\(場所: (.*)、version: (.*)\)\s*$/);
      if (m) out.push({ id: m[1], title: m[2], location: m[3], version: m[4] });
    }
  }
  return out.filter((s) => /^S\d+$/.test(s.id));
}

// ---- migrate-old-form ----
// 前の版の見出しと規則の頭の語を、今の形の語にする表(リファレンス DESIGN.mdの組み立て方.md の章「前の版の形の移し方」)。
export const OLD_WORDS = { 色: 'Colors', 文字組み: 'Typography', 余白とレイアウト: 'Layout', 動き: 'Motion', 部品: 'Components', アクセシビリティ: 'Accessibility' };
// 小さい値から並べる、勧める名前。
const RADII_NAMES = ['sm', 'md', 'lg', 'xl'];
const SPACING_NAMES = ['sm', 'md', 'lg', 'xl'];
const SIZE_NAMES = ['label-sm', 'body-md', 'headline-sm', 'headline-lg'];

// 前の版の形は、大きさを単位のない数で書いた。
const px = (v) => (/^-?\d+(\.\d+)?$/.test(String(v)) ? `${v}px` : String(v));

// キー名の行から、インライン配列かブロック配列の値の一覧を読み、使った行の数を返す。
function readList(lines, at) {
  // 1 行の配列「キー: [4, 8]」の中身を取る。
  const inline = lines[at].match(/^\s*[^:]+:\s*\[(.*)\]\s*$/);
  if (inline) return { values: inline[1].split(',').map((x) => unquote(x)).filter((x) => x !== ''), used: 1 };
  const values = [];
  let i = at + 1;
  // 字下げした「- 値」の行が続く間を、配列の値として読む。
  for (; i < lines.length && /^\s+-\s/.test(lines[i]); i++) values.push(unquote(lines[i].replace(/^\s+-\s+/, '')));
  return { values, used: i - at };
}

// 小さい順に、sm、md、lg のような名前を付ける。
const named = (values, names, prefix) => [...values].map(Number).sort((a, b) => a - b).map((v, i) => [names[i] ?? `${prefix}-${i + 1}`, v]);

// 前の版の形の文章を、今の形の文章と、移した組の一覧にする。
export function migrate(text) {
  const { front, body } = splitDocument(text);
  const pairs = [];
  const out = [];
  const sources = [];
  const extra = { rounded: [], spacing: [], typography: [] };
  const f = front ?? [];
  for (let i = 0; i < f.length; i++) {
    const l = f[i];
    // 前の版の形だけが、出典を front matter に持つ。
    if (/^sources:/.test(l)) {
      let cur = null;
      i++;
      // 字下げした行が続く間を、sources の中とする。
      for (; i < f.length && /^\s/.test(f[i]); i++) {
        // 出典 1 件の、番号、題名、場所、version の行だけを読む。
        const m = f[i].match(/^\s*(?:-\s+)?(id|title|location|version):\s*(.*)$/);
        if (!m) continue;
        if (m[1] === 'id') { cur = { id: '', title: '', location: '', version: '' }; sources.push(cur); }
        if (cur) cur[m[1]] = unquote(m[2]);
      }
      i--;
      pairs.push('sources → ## Sources');
    // 前の版の形のキー radii を、Google の仕様のキー rounded に移す。
    } else if (/^radii:/.test(l)) {
      const r = readList(f, i);
      i += r.used - 1;
      extra.rounded = named(r.values, RADII_NAMES, 'rounded').map(([n, v]) => `  ${n}: ${px(v)}`);
      pairs.push('radii → rounded');
    // 配列の spacing だけを移す。名前の付いた spacing は、今の形なので残す。
    } else if (/^spacing:\s*(\[|$)/.test(l) && (/\[/.test(l) || /^\s+-\s/.test(f[i + 1] ?? ''))) {
      const r = readList(f, i);
      i += r.used - 1;
      extra.spacing = named(r.values, SPACING_NAMES, 'space').map(([n, v]) => `  ${n}: ${px(v)}`);
      pairs.push('配列の spacing → spacing');
    // font-family か sizes を直接持つ typography だけが、前の版の形である。
    } else if (/^typography:\s*$/.test(l) && f.slice(i + 1).some((x) => /^\s+(?:font-family|sizes):/.test(x))) {
      let family = null;
      let sizes = [];
      let j = i + 1;
      // 字下げした行が続く間を、typography の中とする。
      for (; j < f.length && /^\s/.test(f[j]); j++) {
        // 書体と大きさの 2 つの行から、名前付きの文字のトークンを作る。
        if (/^\s+font-family:/.test(f[j])) family = unquote(f[j].replace(/^\s+font-family:\s*/, ''));
        else if (/^\s+sizes:/.test(f[j])) { const r = readList(f, j); sizes = r.values; j += r.used - 1; }
      }
      i = j - 1;
      extra.typography = named(sizes, SIZE_NAMES, 'size').flatMap(([n, v]) => [`  ${n}:`, ...(family ? [`    fontFamily: ${/[,:]/.test(family) ? `"${family}"` : family}`] : []), `    fontSize: ${px(v)}`]);
      pairs.push('typography.font-family と sizes → typography の名前付きのトークン');
    } else out.push(l);
  }
  for (const [k, lines] of Object.entries(extra)) if (lines.length) out.push(`${k}:`, ...lines);

  const sections = [];
  const renamed = body.map((line) => {
    // 日本語の節の名前だけを、今の形の英語の名前に置き換える。
    const h = line.match(/^(##)\s+(色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)\s*$/);
    if (h) { pairs.push(`## ${h[2]} → ## ${OLD_WORDS[h[2]]}`); return `## ${OLD_WORDS[h[2]]}`; }
    // 規則の番号と文を保ち、頭の語だけを置き換える。
    const r = line.match(/^(###\s+)(色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)(-\d{2,}: .*)$/);
    if (r) { pairs.push(`### ${r[2]}${r[3].split(':')[0]} → ### ${OLD_WORDS[r[2]]}${r[3].split(':')[0]}`); return `${r[1]}${OLD_WORDS[r[2]]}${r[3]}`; }
    return line;
  });
  sections.push(...renamed);
  if (sources.length) {
    const rows = sources.map((s) => `- ${s.id}: ${s.title}(場所: ${s.location}、version: ${s.version})`);
    const at = sections.findIndex((l) => /^##\s+Sources\s*$/.test(l));
    if (at < 0) sections.push('', '## Sources', '', ...rows);
    else sections.splice(at + 1, 0, '', ...rows);
  }
  const head = out.length ? ['---', ...out, '---'] : [];
  return { text: [...head, ...sections].join('\n') + '\n', pairs: [...new Set(pairs)] };
}

// ---- check-record-reflected ----
// 色の大文字と小文字、書体の並びの空白が違うだけの値を、同じ値として比べる。

export function unreflected(draft, recordText, report, recordSha) {
  const rec = parseRecord(recordText);
  const { front, body } = splitDocument(draft);
  const sections = splitSections(body).sections;
  const blocks = new Map();
  // 規則の見出し「### Colors-01: 」の番号だけを取る。
  for (const s of sections) for (const b of splitBlocks(s.lines).blocks) { const m = b.heading.match(/^###\s+(\S+?-\d{2,}): /); if (m) blocks.set(m[1], { id: m[1], heading: b.heading, lines: b.lines.map((l) => l.trimEnd()) }); }
  const withNorm = (x) => ({ ...x, そろえ: norm(x.value) });
  const 記録 = {
    values: rec.values.map(withNorm),
    tokens: rec.tokens.map(withNorm),
    rules: rec.rules.map((r) => ({ id: `${r.prefix}-${pad2(r.number)}`, 対象が空: String(r.scope ?? '').trim() === '', want: renderRule(r).split('\n').map((l) => [l, l.slice(0, 40)]) })),
    removed: rec.removed,
    sources: rec.sources,
    recordSha,
  };
  const 下書き = {
    ない: ['name', 'description'].filter((k) => !front || getLeaf(front, [k]) === undefined),
    tokens: [...new Map(frontTokensOf(draft).map((t) => [t.name, t.value]))].map(([n, v]) => [n, v, norm(v)]),
    blocks: [...blocks.values()],
    rows: sections.filter((x) => x.title === 'Sources').flatMap((x) => x.lines.filter((l) => /^- S\d+: /.test(l))),
    said: [...(report.同じ値で名前が違うトークン ?? []), ...(report.食い違ったトークン ?? []), ...(report.仮の値 ?? [])].join('\n'),
  };
  // 合否は 決まり/まとめ.sql/下書きの反映の確かめ.sql が決める
  return judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/下書きの反映の確かめ.sql'), inputs: { 記録: { 中身: 記録 }, 下書き: { 中身: 下書き } } }).出す物.反映されない;
}

export const RECORD_NAME = 'DESIGN.mdの決定の記録.json';
export const DRAFT_NAME = 'DESIGN.mdの下書き.md';
export const BUILD_NAME = '組み立ての記録.json';
export const EXCLUDED_NAME = '入れなかった決まりの一覧.md';
const TEN = ['Overview', 'Colors', 'Typography', 'Layout', 'Elevation & Depth', 'Shapes', 'Motion', 'Components', 'Accessibility', 'Sources'];
const RULE_SECTIONS = { Colors: 'Colors', Typography: 'Typography', Layout: 'Layout', Elevation: 'Elevation & Depth', Shapes: 'Shapes', Motion: 'Motion', Components: 'Components', Accessibility: 'Accessibility' };
const ALIAS = { 'Brand & Style': 'Overview', 'Layout & Spacing': 'Layout', Elevation: 'Elevation & Depth', 'Motion & Micro-interaction': 'Motion', 'Motion & Micro-interactions': 'Motion' };
const canon = (t) => ALIAS[t] ?? t;
const pad2 = (n) => String(n).padStart(2, '0');
// 色の値の大文字と小文字、書体の並びの空白が違うだけの値を、同じ値として比べる。
const norm = (v) => String(v).toLowerCase().replace(/\s+/g, '');
export const sha256 = (s) => crypto.createHash('sha256').update(Buffer.isBuffer(s) ? s : Buffer.from(String(s), 'utf8')).digest('hex');

export class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}

// JSON を受け取る。読めるか、形に合うかと、止まるときの文は、共通の 決まり/まとめ.sql/受け渡し.sql が決める
export function readTemp(name, file) {
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(HERE, '../../共通/scripts/決まり/まとめ.sql/受け渡し.sql'), inputs: { 形: { 値: path.join(HERE, '..', 'references', `${name}.schema.json`) }, 道: { 値: file } } });
  if (p) throw new Stop(p.終了, p.理由, p.直し方);
  return 出す物.中身;
}
export function writeTemp(name, file, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  readTemp(name, file);
}
const AGAIN = 'generating-design-decision-record を流して決定の記録を作り直してから、もう一度依頼する。';

// 規則の見出し「### Colors-01: 」の番号だけを取る。
const idOf = (heading) => heading.match(/^###\s+(\S+?-\d{2,}): /)?.[1] ?? null;
const ruleId = (r) => `${r.prefix}-${pad2(r.number)}`;
// トークンと番号の由来の行は、決定の記録だけが使う行なので、DESIGN.md の塊から外す。
const blockOf = (r) => ({ heading: `### ${ruleId(r)}: ${String(r.text).replace(/\s+/g, ' ')}`, lines: renderRule(r).split('\n').slice(1).filter((l) => !/^- (トークン|番号の由来): /.test(l)) });
const blank = (l) => l.trim() === '';
const trimEnd = (lines) => { const a = [...lines]; while (a.length && blank(a[a.length - 1])) a.pop(); return a; };

// 節 1 つの規則の塊に、置き換えと消す指示と追加する塊を当てる。既にある塊の行は、置き換えと消すもののほかは、1 字も変えない。
function applyBlocks(sec, ops) {
  const { pre, blocks } = splitBlocks(sec.lines);
  const result = [...pre];
  let count = 0;
  for (const b of blocks) {
    const id = idOf(b.heading);
    // 前に消した規則の見出しを、もう一度書き換えないため、「(消した規則)」で終わる見出しを除く。
    if (id && ops.remove.has(id) && !/\(消した規則\)\s*$/.test(b.heading)) {
      result.push(`### ${id}: (消した規則)`, '');
      ops.removed.push(id);
    } else if (id && ops.replace.has(id)) {
      const n = ops.replace.get(id);
      result.push(n.heading, ...n.lines, '');
      ops.replaced.push(id);
      ops.replace.delete(id);
    } else result.push(b.heading, ...b.lines);
    count++;
  }
  for (const n of ops.add) {
    if (result.length && !blank(result[result.length - 1])) result.push('');
    if (result.length === 0) result.push('');
    result.push(n.heading, ...n.lines, '');
    count++;
  }
  const hasNone = result.findIndex((l) => l.trim() === '規則なし');
  if (count > 0 && hasNone >= 0) { result.splice(hasNone, blank(result[hasNone + 1] ?? 'x') ? 2 : 1); }
  if (count === 0 && hasNone < 0) {
    const body = trimEnd(result);
    sec.lines = body.length ? [...body, '', '規則なし', ''] : ['', '規則なし', ''];
    return;
  }
  sec.lines = result.length && blank(result[0]) ? result : ['', ...result];
  if (sec.lines.length && !blank(sec.lines[sec.lines.length - 1])) sec.lines.push('');
}

// 値の決定と、ルールの文書のトークンと、雛形のトークンを、front matter の行に追加する。
function mergeTokens(F, incoming, decided, report) {
  const leaves = () => frontTokensOf(['---', ...F, '---'].join('\n'));
  const alias = new Map();
  const nameOf = (t) => t.name;
  // 食い違ったトークンの新しい名前の末尾を、出典の番号の数字だけ(-s2)にする。
  const sid = (t) => String(t.source).replace(/^S/, '');
  // 値が「{colors.primary}」のように参照だけのとき、指す先の名前を、追加したときの名前に直す。
  const resolve = (t, v) => { const m = String(v).match(/^\{([^}]+)\}$/); return m && alias.has(`${t.source}|${m[1]}`) ? `{${alias.get(`${t.source}|${m[1]}`)}}` : v; };
  const bySource = (list) => list.filter((t) => !decided.has(nameOf(t)));
  const add = (t, name) => { setLeaf(F, `${name}`.split('.'), resolve(t, t.value)); };
  const scalar = bySource(incoming).filter((t) => /^(colors|rounded|spacing)\./.test(t.name));
  for (const t of scalar) {
    const g = t.name.split('.')[0];
    const cur = leaves().filter((l) => l.name.startsWith(`${g}.`));
    const same = cur.find((l) => l.name === t.name);
    const byValue = cur.find((l) => norm(l.value) === norm(t.value));
    if (same) {
      if (norm(same.value) === norm(t.value)) continue;
      if (byValue) { alias.set(`${t.source}|${t.name}`, byValue.name); report.同じ値で名前が違うトークン.push(`${t.name} → ${byValue.name}`); }
      else { const n = `${t.name}-s${sid(t)}`; setLeaf(F, n.split('.'), t.value); alias.set(`${t.source}|${t.name}`, n); report.食い違ったトークン.push(`${t.name}(既にある値 ${same.value}、ルールの文書の値 ${t.value}) → ${n}`); }
    } else if (byValue) { alias.set(`${t.source}|${t.name}`, byValue.name); report.同じ値で名前が違うトークン.push(`${t.name} → ${byValue.name}`); }
    else setLeaf(F, t.name.split('.'), t.value);
  }
  // 名前付きの文字のトークンは、1 つの塊として、既にあるものと比べる。
  const typo = new Map();
  for (const t of bySource(incoming).filter((x) => /^typography\./.test(x.name))) {
    const [, n, ...rest] = t.name.split('.');
    const k = `${t.source}|${n}`;
    if (!typo.has(k)) typo.set(k, { source: t.source, name: n, props: new Map() });
    typo.get(k).props.set(rest.join('.'), t.value);
  }
  const objectOf = (name) => { const m = new Map(); for (const l of leaves()) if (l.name.startsWith(`typography.${name}.`)) m.set(l.name.split('.').slice(2).join('.'), l.value); return m; };
  const sameObj = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.has(k) && norm(b.get(k)) === norm(v));
  for (const o of typo.values()) {
    const have = childKeys(F, ['typography']);
    const t = { source: o.source };
    const key = `typography.${o.name}`;
    const put = (name) => { for (const [k, v] of o.props) setLeaf(F, ['typography', name, k], v); };
    const twin = have.find((n) => sameObj(objectOf(n), o.props));
    if (have.includes(o.name)) {
      const cur = objectOf(o.name);
      if ([...o.props].every(([k, v]) => cur.has(k) && norm(cur.get(k)) === norm(v))) continue;
      if (twin) { alias.set(`${t.source}|${key}`, `typography.${twin}`); report.同じ値で名前が違うトークン.push(`${key} → typography.${twin}`); continue; }
      const n = `${o.name}-s${sid(t)}`;
      put(n);
      alias.set(`${t.source}|${key}`, `typography.${n}`);
      report.食い違ったトークン.push(`${key}(既にある値と違う) → typography.${n}`);
    } else if (twin) { alias.set(`${t.source}|${key}`, `typography.${twin}`); report.同じ値で名前が違うトークン.push(`${key} → typography.${twin}`); }
    else put(o.name);
  }
  // 部品は、名前が既にあるときは既にある値を採り、ないときは、参照を同じ値のトークンに直して追加する。
  const comps = new Map();
  for (const t of incoming.filter((x) => /^components\./.test(x.name))) {
    const [, n, ...rest] = t.name.split('.');
    const k = `${t.source}|${n}`;
    if (!comps.has(k)) comps.set(k, { source: t.source, name: n, props: [] });
    comps.get(k).props.push([rest.join('.'), t.value]);
  }
  for (const c of comps.values()) {
    if (childKeys(F, ['components']).includes(c.name)) {
      const diff = c.props.filter(([k, v]) => { const x = getLeaf(F, ['components', c.name, k]); return x === undefined || norm(x) !== norm(resolve(c, v)); });
      if (diff.length) report.食い違ったトークン.push(`components.${c.name}(既にある部品の値を採った)`);
      continue;
    }
    for (const [k, v] of c.props) setLeaf(F, ['components', c.name, ...k.split('.')], resolve(c, v));
    report.追加した部品.push(c.name);
  }
}

// 追加した部品の参照のうち、指す先のトークンがないものの行を消す。
function dropBrokenRefs(F, names, report) {
  for (const name of names) {
    for (const prop of childKeys(F, ['components', name])) {
      const v = getLeaf(F, ['components', name, prop]);
      // 値の全体が 1 つの参照「{…}」の行だけを、指す先の有無を確かめる対象にする。
      const m = String(v).match(/^\{([^}]+)\}$/);
      if (!m) continue;
      const p = m[1].split('.');
      const ok = getLeaf(F, p) !== undefined || childKeys(F, p).length > 0;
      if (!ok) { removeKey(F, ['components', name, prop]); report.仮の値.push(`components.${name}.${prop}(${v} の先がないので、行を消した)`); }
    }
    if (childKeys(F, ['components', name]).length === 0) removeKey(F, ['components', name]);
  }
}

const rowOf = (s, version) => `- ${s.id}: ${s.title}(場所: ${s.location}、version: ${version})`;

// SQL は NUL で字が切れ、片方だけのサロゲートを別の字にするので、事実の字にない私用領域の字に替えた事実と、戻す関数を返す
function swapped(facts) {
  const { 替える, 戻す } = 字を替える(facts);
  return { sent: 替える(facts), back: 戻す };
}

// 事実を 決まり/まとめ.sql/下書きの組み立ての確かめ.sql に渡し、問題があれば、1 件目で Stop を投げる
function stopIfProblem(facts) {
  const { sent, back } = swapped({ ...facts, 作り直し: AGAIN });
  const [p] = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/下書きの組み立ての確かめ.sql'), inputs: { 事実: { 中身: sent } } }).問題;
  if (p) throw new Stop(p.終了, back(p.理由), p.直し方);
}

// 雛形の一覧に行があるかの事実
const rowFacts = (tpl, row) => ({ 雛形の行がある: Boolean(row), 雛形の場所: `${tpl.location}`, 雛形の版: `${tpl.version}` });

// 決定の記録、既にある DESIGN.md の全文(なければ null)、雛形の全文(なければ null)、雛形の一覧の行(templateRow。渡さないときは、雛形の一覧から決定の記録の雛形に当たる行を引く)から、下書きの全文と、組み立ての記録を作る。
export function build({ recordText, existingText, templateText, templateExcludedText, templateRow, project }) {
  const rec = parseRecord(recordText);
  const problems = buildProblems(recordText, rec);
  if (problems.length > 0) throw new Stop(1, `決定の記録が、決めた形と合わない(${problems.slice(0, 5).join('。')})。`, AGAIN);
  const recSha = sha256(recordText);
  const recRow = rec.sources.find((s) => s.state === '決定の記録');
  const actualForm = existingText === null ? 'なし' : formOf(existingText);
  const report = { 規則の件数: 0, 追加した規則: [], 置き換えた規則: [], 消した規則: [], 入れなかった決まりの件数: rec.excluded.length, 食い違ったトークン: [], 同じ値で名前が違うトークン: [], 追加した部品: [], 前の版の形から移した組: [], 仮の値: [], 雛形: rec.template?.state ?? 'なし', 書き換えの有無: '書く', 決定の記録のsha256: recSha, 決めた値の件数: rec.values.length, 採らなかったトークン: [] };
  if (existingText !== null) {
    const rows = sourcesOf(existingText, actualForm);
    const 事実 = { 出典: rows.map((r) => ({ location: r.location, version: r.version })), 場所: rows.length ? recRow.location : null, sha: recSha };
    // この決定の記録から作った下書きかは 決まり/まとめ.sql/同じ記録の下書きの見分け.sql が決める
    if (judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/同じ記録の下書きの見分け.sql'), inputs: { 事実: { 中身: swapped(事実).sent } } }).出す物.作成済み) { report.書き換えの有無 = '変更なし'; return { text: existingText, report, excluded: rec.excluded, same: true }; }
  }
  // 止まるかは 決まり/まとめ.sql/下書きの組み立ての確かめ.sql が決める
  stopIfProblem({
    形の字: `${rec.existing.form}`, 形は字: typeof rec.existing.form === 'string', 今の形: actualForm,
    記録のsha: typeof rec.existing.sha256 === 'string' ? rec.existing.sha256 : null, 今のsha: existingText === null ? null : sha256(existingText),
    雛形を使う: Boolean(rec.template), 雛形を読めた: templateText !== null,
  });

  let base = existingText ?? '';
  if (actualForm === '前の版の形') { const m = migrate(existingText); base = m.text; report.前の版の形から移した組 = m.pairs; }
  const { front, body } = splitDocument(base);
  const F = front ? [...front] : [];
  const top = () => childKeys(F, []);

  // 1 front matter の version、name、description
  if (!top().includes('version')) F.unshift('version: alpha');
  const at = F.findIndex((l) => /^version:/.test(l)) + 1;
  const head = [];
  if (!top().includes('name')) head.push(`name: ${yamlValue(rec.project.name)}`);
  if (!top().includes('description')) head.push(`description: ${yamlValue(rec.project.description)}`);
  F.splice(at, 0, ...head);
  const name = getLeaf(F, ['name']) ?? rec.project.name;

  // 2 値の決定は、ルールの文書のトークンと既にある値より優先する。
  const decided = new Set();
  for (const d of rec.values) {
    // 影の値の形は、Google の仕様の front matter のキーにないので、規則の文にだけ残す。
    if (/^elevation\./.test(d.token)) { report.採らなかったトークン.push(`${d.token}(影は front matter に書かない)`); continue; }
    setLeaf(F, d.token.split('.'), d.value, true);
    decided.add(d.token);
  }
  // 3 ルールの文書のトークンと雛形のトークン
  const addedBefore = new Set(childKeys(F, ['components']));
  const incoming = rec.tokens.map((t) => ({ name: t.name, value: t.value, source: t.source }));
  const tpl = rec.template && rec.template.state === '使う' ? rec.template : null;
  const row = tpl ? (templateRow ?? templateFor(tpl, readTemplates())) : null;
  if (tpl) stopIfProblem(rowFacts(tpl, row));
  const skipTokens = new Set(row?.['雛形から入れないトークン'] ?? []);
  // 雛形の一覧の行が持つ形の文字列を、正規表現にする。形がない行は、当てる行がないものとする。
  const lineRe = (k) => (row?.[k] ? new RegExp(row[k]) : null);
  const dropOverview = lineRe('Overview から外す行の形');
  const addOverview = lineRe('既にある Overview に足す行の形');
  if (tpl) for (const t of frontTokensOf(templateText)) if (!skipTokens.has(t.name)) incoming.push({ name: t.name, value: t.value, source: tpl.source });
  mergeTokens(F, incoming, decided, report);
  dropBrokenRefs(F, report.追加した部品.filter((n) => !addedBefore.has(n)), report);
  report.追加した部品 = report.追加した部品.filter((n) => childKeys(F, ['components']).includes(n));
  // 4 値がないキーは omitted に書く
  const have = top();
  const done = omittedSections(F);
  const missing = ['typography', 'rounded', 'spacing', 'components'].filter((k) => !have.includes(k) && !done.includes(k));
  if (missing.length) appendToBlock(F, 'omitted', missing.flatMap((k) => [`  - section: ${k}`, '    reason: ルールの文書に値がない']));

  // 5 本文の節
  const sp = splitSections(body);
  const sections = sp.sections;
  const find = (c) => sections.find((s) => canon(s.title) === c);
  const tplDoc = tpl ? splitSections(splitDocument(templateText).body) : null;
  const tplSection = (c) => tplDoc?.sections.find((s) => s.title === c);
  for (const [i, c] of TEN.entries()) {
    if (find(c)) continue;
    const entry = { title: c, lines: [''] };
    if (c === 'Sources') { sections.push(entry); continue; }
    let pos = -1;
    for (let j = i - 1; j >= 0 && pos < 0; j--) pos = sections.findIndex((s) => canon(s.title) === TEN[j]);
    if (pos >= 0) sections.splice(pos + 1, 0, entry);
    else { const next = sections.findIndex((s) => TEN.includes(canon(s.title))); sections.splice(next < 0 ? 0 : next, 0, entry); }
  }
  // 5-1 規則の塊
  const ops = Object.fromEntries(Object.keys(RULE_SECTIONS).map((p) => [p, { replace: new Map(), remove: new Set(), add: [], replaced: [], removed: [] }]));
  const existingIds = new Set();
  for (const s of sections) for (const b of splitBlocks(s.lines).blocks) { const id = idOf(b.heading); if (id) existingIds.add(id); }
  for (const r of rec.rules) {
    const id = ruleId(r);
    if (existingIds.has(id)) {
      // 番号の由来が「新規」の規則は、新しい番号を持つはずなので、既にある規則と重なるときは止める。
      stopIfProblem({ 規則: id, 由来: String(r.origin) });
      ops[r.prefix].replace.set(id, blockOf(r));
    } else ops[r.prefix].add.push(blockOf(r));
    report.規則の件数++;
  }
  // 消す規則「Colors-03」の番号を除いた頭の語で、直す節を選ぶ。
  for (const x of rec.removed) { const p = x.replace(/-\d+$/, ''); if (ops[p]) ops[p].remove.add(x); }
  // 雛形の規則は、章「規則の番号の最大」の次から、頭の語ごとに振る。
  if (tpl) {
    for (const [p, title] of Object.entries(RULE_SECTIONS)) {
      const t = tplSection(title);
      if (!t) continue;
      let n = rec.max[p] ?? 0;
      for (const b of splitBlocks(t.lines).blocks) {
        n++;
        // 雛形の中の出典の番号を、この DESIGN.md で雛形に付けた出典の番号に置き換える。
        const lines = trimEnd(b.lines).map((l) => l.replace(/^(- (?:出典|採らなかった決まり): )S\d+ /, `$1${tpl.source} `));
        ops[p].add.push({ heading: b.heading.replace(/^###\s+\S+?-\d{2,}: /, `### ${p}-${pad2(n)}: `), lines });
        report.規則の件数++;
      }
    }
  }
  for (const [p, title] of Object.entries(RULE_SECTIONS)) {
    const sec = find(title);
    applyBlocks(sec, ops[p]);
    report.追加した規則.push(...ops[p].add.map((x) => idOf(x.heading)));
    report.置き換えた規則.push(...ops[p].replaced);
    report.消した規則.push(...ops[p].removed);
  }
  // 5-2 Overview
  const ov = find('Overview');
  if (!ov.lines.some((l) => !blank(l))) {
    const fromTpl = tpl ? (tplSection('Overview')?.lines ?? []).filter((l) => !blank(l) && !dropOverview?.test(l)) : [];
    const own = rec.project.overview.map((o) => o.text);
    const lines = [...own, ...fromTpl];
    ov.lines = ['', ...(lines.length ? lines.flatMap((l, i) => (i ? ['', l] : [l])) : [rec.project.description]), ''];
  } else if (tpl) {
    const add = (tplSection('Overview')?.lines ?? []).filter((l) => addOverview !== null && addOverview.test(l) && !ov.lines.includes(l));
    if (add.length) ov.lines = [...trimEnd(ov.lines), ...add.flatMap((l) => ['', l]), ''];
  }
  // 5-3 Sources
  const src = find('Sources');
  const rows = src.lines.filter((l) => /^- S\d+: /.test(l));
  // 出典の行でない文(人が書いた説明)を、出典の行の前に残す。
  const prose = src.lines.filter((l) => !/^- S\d+: /.test(l) && !blank(l));
  // 章 Sources の行の出典の番号だけを取る。
  const rowMap = new Map(rows.map((l) => [l.match(/^- (S\d+): /)[1], l]));
  const order = rows.map((l) => l.match(/^- (S\d+): /)[1]);
  const put = (id, line) => { if (!rowMap.has(id)) order.push(id); rowMap.set(id, line); };
  const tplRow = tpl ? splitSections(splitDocument(templateText).body).sections.find((s) => s.title === 'Sources')?.lines.find((l) => /^- S\d+: /.test(l)) : null;
  for (const s of rec.sources) {
    if (s.state === '新規' || s.state === '版更新') put(s.id, rowOf(s, s.version));
    else if (s.state === '決定の記録') put(s.id, rowOf(s, recSha));
    // 雛形の出典の行は、題名と URL を変えず、番号だけを振り直す。
    else if (s.state === '雛形を使う' && tplRow) put(s.id, tplRow.replace(/^- S\d+: /, `- ${s.id}: `));
    else if (s.state === '雛形を使う') put(s.id, rowOf(s, s.version));
  }
  // S10 が S2 より前に来ないように、番号の数で並べる。
  order.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  src.lines = ['', ...prose.flatMap((l) => [l, '']), ...order.map((id) => rowMap.get(id)), ''];
  // 5-4 題名
  const pre = [...sp.pre];
  if (!pre.some((l) => /^# /.test(l))) { if (pre.length && !blank(pre[pre.length - 1])) pre.push(''); pre.push(`# ${name} のデザインの決まり`, ''); }
  if (!blank(pre[0] ?? '')) pre.unshift('');
  // 同じ入力から 1 字も違わない全文を作るため、末尾の改行を 1 つにそろえる。
  const text = [['---', ...F, '---'].join('\n'), ...pre, ...sections.flatMap((s) => [`## ${s.title}`, ...s.lines])].join('\n').replace(/\n*$/, '\n');
  report.入れなかった決まりの件数 += tpl && templateExcludedText ? templateExcludedText.split('\n').filter((l) => /^\*\*\d+\. /.test(l)).length : 0;
  report.書き換えの有無 = text === existingText ? '変更なし' : '書く';
  return { text, report, excluded: rec.excluded, same: text === existingText };
}

const readOpt = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);

export function run(project, tmp) {
  const recordPath = path.join(project, RECORD_NAME);
  const recordText = readOpt(recordPath);
  if (recordText === null) throw new Stop(1, `決定の記録 ${recordPath} がない。`, AGAIN);
  // 読む直前に、決定の記録と画面の見た目の現状調査結果の形とつながりを、共通の確かめのスクリプトで確かめる。
  const bad = inputStop(project);
  if (bad) throw new Stop(1, bad.reason, bad.next);
  const existingText = readOpt(path.join(project, 'DESIGN.md'));
  const rec = parseRecord(recordText);
  const useTpl = rec.template && rec.template.state === '使う';
  let templateRow = null;
  if (useTpl) {
    try { templateRow = templateFor(rec.template, readTemplates()); } catch (e) { if (e.stop) throw new Stop(...e.stop); throw new Stop(2, `雛形の一覧 ../共通/assets/雛形の一覧.json を読めない(${e.message})。`, 'スキルを入れ直してから、もう一度依頼する。'); }
    stopIfProblem(rowFacts(rec.template, templateRow));
  }
  const templateText = templateRow ? readOpt(templatePath(templateRow)) : null;
  const templateExcludedText = templateRow ? readOpt(templateExcludedPath(templateRow)) : null;
  const r = build({ recordText, existingText, templateText, templateExcludedText, templateRow, project });
  fs.writeFileSync(path.join(tmp, DRAFT_NAME), r.text);
  writeTemp('組み立ての記録', path.join(tmp, BUILD_NAME), { ...r.report, 規則の件数: countRules(r.text) });
  const ex = [`# DESIGN.md に入れなかった決まり`, '', ...(r.excluded.length ? r.excluded.map((x) => `- ${x.source} ${x.file ? `${x.file} ` : ''}「${x.quote}」(入れなかった理由: ${x.reason})`) : ['- なし']), ''];
  fs.writeFileSync(path.join(tmp, EXCLUDED_NAME), ex.join('\n'));
  return { ...r.report, 規則の件数: countRules(r.text), 同じ: r.same };
}

// 下書きの規則の件数。消した規則の見出しを除く。
export function countRules(text) {
  return text.split('\n').filter((l) => /^### (Colors|Typography|Layout|Elevation|Shapes|Motion|Components|Accessibility)-\d{2,}: /.test(l) && !l.includes('(消した規則)')).length;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a)) return stop(2, 'build-design-md.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/build-design-md.mjs" "<プロジェクトのフォルダ>" "<一時フォルダのパス>" の形で、もう一度実行する。');
  try {
    const r = run(path.resolve(argv[0]), argv[1]);
    process.stdout.write(JSON.stringify(r) + '\n');
    return r.書き換えの有無 === '変更なし' ? 3 : 0;
  } catch (e) {
    if (e instanceof Stop) return stop(e.code, e.reason, e.next);
    return stop(2, `build-design-md.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, 'プロジェクトのフォルダと一時フォルダに読み書きできるかを確かめてから、もう一度実行する。');
  }
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
