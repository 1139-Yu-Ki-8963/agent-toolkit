#!/usr/bin/env node
// 目的: step 4-2 で、DESIGN.md の規則(「(消した規則)」を除く)ごとの番号、節、見出しの行の番号、規則の文、重さ、確かめる場所、合格の例、違反の例と、front matter のトークンの値と、DESIGN.md の形に合わない点を読み、JSON に書く。front matter がない、規則が 0 件、規則の見出しの形が違う、規則の番号の頭の語と節の見出しの最初の語が違うときは中止する
// 引数: "<DESIGN.md のパス>" "<書く JSON のパス>"
// 読むもの: <DESIGN.md のパス>
// 書くもの: <書く JSON のパス>({"rules": [{"id", "section", "section_title", "line", "text", "weight", "where", "pass_example", "fail_example", "scope"(行「決まりの対象」の値。行がないときは「なし」)}], "tokens": {"colors", "typography", "rounded", "spacing", "components", "motion"}, "mismatches": [<合わない点の 1 文>]})。標準出力の最後の行に要約の JSON({"規則の数", "合わない点の数"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は DESIGN.md の形と違うので中止した(中止の 4 つの条件と、front matter に読めない行があるとき)。2 は呼び出しの誤りか、DESIGN.md を読めないか、JSON を書けないか、思わぬ誤りで止まった
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// 規則を置く 8 つの節の、規則の番号の頭の語。DESIGN.md の形の節の順に並べる。
export const HEAD_WORDS = ['Colors', 'Typography', 'Layout', 'Elevation', 'Shapes', 'Motion', 'Components', 'Accessibility'];
// DESIGN.md の形の 10 個の見出し。この順に並ぶ(@google/design.md 0.5.0 の節の順で、Motion は Components の前)。
export const TEN_HEADINGS = ['Overview', 'Colors', 'Typography', 'Layout', 'Elevation & Depth', 'Shapes', 'Motion', 'Components', 'Accessibility', 'Sources'];
// @google/design.md 0.4.0 の DESIGN.md の形の見出しの順(Components が Motion の前)。0.4.0 で作った DESIGN.md を読めるように、この順も認める。
export const TEN_HEADINGS_V040 = ['Overview', 'Colors', 'Typography', 'Layout', 'Elevation & Depth', 'Shapes', 'Components', 'Motion', 'Accessibility', 'Sources'];
// Google の仕様の別名。既にある DESIGN.md から残した見出しを、10 個の見出しの 1 つとして数えるために使う。
export const ALIASES = { 'Brand & Style': 'Overview', 'Layout & Spacing': 'Layout', Elevation: 'Elevation & Depth', 'Motion & Micro-interaction': 'Motion', 'Motion & Micro-interactions': 'Motion' };
// 10 個の見出しにない Google の仕様の節。あってもなくてもよく、順の確かめに数えない。
export const OPTIONAL_HEADINGS = ['Voice & Content Strategy'];
// front matter の Google の仕様のキー。
export const SPEC_KEYS = ['version', 'name', 'description', 'colors', 'typography', 'rounded', 'spacing', 'components', 'motion', 'omitted'];
// トークンとして書き出すキー。
export const TOKEN_KEYS = ['colors', 'typography', 'rounded', 'spacing', 'components', 'motion'];
// typography の名前付きのトークンごとに書き出すキー。
export const TYPO_PROPS = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing'];
// 規則の塊が持つ 5 つの行の頭の語。
export const BLOCK_ROWS = ['出典', '重さ', '確かめる場所', '合格の例', '違反の例'];
// 規則の塊が、あるときだけ持つ行の頭の語。持たない規則は、形に合わない点にしない。
export const OPTIONAL_ROWS = ['決まりの対象'];
const NONE = 'なし';
const DELETED = '(消した規則)';

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const REMAKE = 'generating-design-decision-record で決めてから、generating-design-md-and-system-html で DESIGN.md を作り直して、もう一度依頼する。';
const formStop = (points) => new Stop(1, `DESIGN.md の形と違う(${points.join(' / ')})。`, REMAKE);

// front matter の 1 つの値の文字の並びを、引用符を外した文字列にする。
function scalar(raw) {
  const v = raw.trim();
  // 「"…"」と「'…'」は YAML の引用なので、中身だけを値にする。
  const q = v.match(/^"(.*)"$/) || v.match(/^'(.*)'$/);
  if (q) return q[1];
  if (v === '{}') return {};
  if (v === '[]') return [];
  return v;
}

// 行の末尾の「 # …」の注記を外す。引用符の中の「#」(色の値の "#0017C1")は値なので残す。
export function stripComment(text) {
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '#' && (i === 0 || /\s/.test(text[i - 1]))) return text.slice(0, i).trimEnd();
  }
  return text;
}

// front matter の YAML を、字下げで入れ子を決める小さな読み方で読む。このスキルはほかの部品を入れないので、Google の仕様の front matter が使う形(入れ子の対応、「- 」で始まる対応の並び、1 行の値と、字下げした続きの行、| と > の複数行の値、行の末尾の注記)だけを読む。
// 読めない行があるときは、その行の番号(ファイルの 1 行目から数える)を持つ誤りを投げる。
export function parseFrontMatter(lines, firstLine) {
  const items = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    // 空の行と「#」で始まる注記の行は、値を持たないので読み飛ばす。
    if (raw.trim() === '' || /^\s*#/.test(raw)) continue;
    items.push({ indent: raw.match(/^ */)[0].length, text: stripComment(raw.trim()), raw: raw.trim(), no: firstLine + i, index: i });
  }
  let pos = 0;
  const bad = (it) => { throw new Error(`front matter の ${it.no} 行目「${it.text}」を読めない`); };
  function block(indent) {
    const first = items[pos];
    if (first.text.startsWith('- ')) {
      const list = [];
      while (pos < items.length && items[pos].indent === indent && items[pos].text.startsWith('- ')) {
        const it = items[pos];
        const rest = it.text.slice(2);
        // 「- <キー>: <値>」の並びの 1 件は、「- 」のあとの字下げで続くキーを、同じ対応に入れる。
        if (/^[^:]+:(\s|$)/.test(rest)) {
          const inner = indent + 2;
          items[pos] = { ...it, indent: inner, text: rest };
          list.push(map(inner));
        } else {
          pos++;
          list.push(scalar(rest));
        }
      }
      return list;
    }
    return map(indent);
  }
  function map(indent) {
    const out = {};
    while (pos < items.length && items[pos].indent === indent) {
      const it = items[pos];
      // 「<キー>: <値>」か「<キー>:」の行だけを読む。キーは、引用符で囲んでもよい。
      const m = it.text.match(/^("[^"]*"|'[^']*'|[^:]+?)\s*:(?:\s+(.*))?$/);
      if (!m || it.text.startsWith('- ')) bad(it);
      const key = scalar(m[1]);
      const value = m[2] === undefined ? '' : m[2];
      pos++;
      // 「|」と「>」は複数行の値なので、字下げが深い行を値として集める。
      if (/^[|>][-+]?$/.test(value.trim())) {
        const body = [];
        // 複数行の値の中の「#」は文字なので、注記を外す前の行を使う。
        while (pos < items.length && items[pos].indent > indent) body.push(items[pos++].raw);
        out[key] = body.join(value.trim().startsWith('|') ? '\n' : ' ');
      } else if (value.trim() !== '') {
        // 1 行の値のあとの、字下げが深い行は、YAML の折り返した値の続きなので、空白でつないで 1 つの値にする。
        const parts = [value];
        while (pos < items.length && items[pos].indent > indent) parts.push(items[pos++].text);
        out[key] = scalar(parts.join(' '));
      }
      else if (pos < items.length && items[pos].indent > indent) out[key] = block(items[pos].indent);
      else if (pos < items.length && items[pos].indent === indent && items[pos].text.startsWith('- ')) out[key] = block(indent);
      else out[key] = '';
    }
    return out;
  }
  const result = items.length === 0 ? {} : map(items[0].indent);
  if (pos < items.length) bad(items[pos]);
  return result;
}

// ファイルの文から、front matter の行と、front matter のあとの本文の最初の行の番号(0 から)を出す。front matter がないときは null。
export function splitFrontMatter(fileLines) {
  // ファイルの先頭の BOM は、「---」の行を見分ける前に外す。
  const head = (fileLines[0] ?? '').replace(/^\uFEFF/, '');
  if (head.trim() !== '---') return null;
  const end = fileLines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end < 0) return null;
  return { lines: fileLines.slice(1, end), bodyStart: end + 1 };
}

const isColor = (v) => typeof v === 'string' && (
  // DESIGN.md の形が認める色の書き方は、#RGB、#RRGGBB、#RRGGBBAA、rgb()、rgba()、transparent の 6 つ。
  /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v) || /^rgba?\([^()]*\)$/i.test(v) || v === 'transparent');

// front matter の対応から、トークンの値を作る。元の step 4-2 の決まりのとおり、front matter にないキーと、omitted にあるキーだけを「なし」にし、ほかは書かれた値をそのまま読む。
export function tokensOf(fm) {
  const omitted = (Array.isArray(fm.omitted) ? fm.omitted : []).map((o) => (o && typeof o === 'object' ? String(o.section ?? '') : String(o))).filter(Boolean);
  const tokens = {};
  for (const key of TOKEN_KEYS) {
    const v = fm[key];
    if (v === undefined || omitted.includes(key)) { tokens[key] = NONE; continue; }
    if (key === 'typography' && v && typeof v === 'object' && !Array.isArray(v)) {
      // 名前付きのトークンごとに、5 つのキーのうち front matter にないキーを「なし」にする。
      tokens[key] = Object.fromEntries(Object.entries(v).map(([name, t]) => [name, Object.fromEntries(TYPO_PROPS.map((p) => [p, t && typeof t === 'object' && t[p] !== undefined ? t[p] : NONE]))]));
    } else tokens[key] = v;
  }
  return tokens;
}

const canonical = (title) => (TEN_HEADINGS.includes(title) ? title : ALIASES[title] ?? null);
// 「Do's」のアポストロフィは、ASCII と全角の右引用符のどちらで書いても、残した節として数える。
const isDosAndDonts = (title) => /^Do['’]s and Don['’]ts$/.test(title);

export function readDesign(text) {
  const fileLines = text.split(/\r?\n/);
  const fm = splitFrontMatter(fileLines);
  if (!fm) throw formStop(['DESIGN.md が front matter を持たない']);
  let front;
  try {
    front = parseFrontMatter(fm.lines, 2);
  } catch (e) {
    throw formStop([e.message]);
  }
  if (!front || typeof front !== 'object' || Array.isArray(front)) throw formStop(['front matter がキーと値の対応でない']);
  const stops = [];
  const mismatches = [];
  const rules = [];
  const headings = [];
  let section = '';
  let sectionTitle = '';
  let current = null;
  // コードブロックを開いた囲みの文字(``` か ~~~)。空のときは、コードブロックの外。
  let fence = '';
  for (let i = fm.bodyStart; i < fileLines.length; i++) {
    // 見出しは、行の頭から始まる「## 」「### 」だけとする(元の step 4-2 の決まり)。行の後ろの空白と改行の文字だけを除く。
    const line = fileLines[i].trimEnd();
    // コードブロックの中の「## 」「### 」の行は、例として書いた文なので、見出しとして読まない。囲みは、開いたときと同じ文字で閉じる。
    const mark = line.match(/^(```|~~~)/);
    if (mark) { fence = fence === '' ? mark[1] : (fence === mark[1] ? '' : fence); continue; }
    if (fence !== '') continue;
    // 「## 」の見出しだけを節とする。「### 」は 3 つ目の字が空白でないので当たらない。
    const sec = line.match(/^##\s+(.+)$/);
    if (sec) {
      const title = sec[1].trim();
      // 規則の番号の頭の語と比べるため、見出しの最初の語を節とする(## Elevation & Depth は Elevation)。
      section = title.split(/\s+/)[0];
      sectionTitle = title;
      current = null;
      headings.push({ title, line: i + 1 });
      continue;
    }
    // 形の違う見出しも中止の理由に出すため、「### <語>-<数字>: 」で始まる見出しをすべて規則の見出しとして拾い、拾ったあとで形を確かめる。
    const head = line.match(/^###\s+(\S+?)-(\d+): (.*)$/);
    if (head) {
      const [, word, num, rest] = head;
      const id = `${word}-${num}`;
      if (!HEAD_WORDS.includes(word) || num.length < 2) stops.push(`${i + 1} 行目の規則の見出し「${line}」が「### <${HEAD_WORDS.join('、')} のどれか>-<2 桁以上の番号>: 」の形でない`);
      else if (word !== section) stops.push(`${i + 1} 行目の規則 ${id} の頭の語が、節の見出しの最初の語「${section || '節の見出しがない'}」と違う`);
      const ruleText = rest.trim();
      // 消した規則の番号は、今の DESIGN.md にない番号として扱うため、規則の一覧に入れない。
      if (ruleText === DELETED) { current = null; continue; }
      // 合格の例と違反の例の行がないときの値は、元の step 4-2 の文が決めていないので、このスクリプトが「なし」と決める。
      current = { id, section, section_title: sectionTitle, line: i + 1, text: ruleText, weight: '直す', where: 'コードと画面', pass_example: NONE, fail_example: NONE, scope: NONE, rows: new Set() };
      rules.push(current);
      continue;
    }
    // 規則の見出しでないほかの見出し(「# 」の題名や「#### 」)の下の行を、前の規則の塊の行として読まないため、いま読んでいる規則を空にする。
    if (/^#{1,6}\s/.test(line)) { current = null; continue; }
    if (!current) continue;
    // 規則の塊の行は「- <頭の語>: <値>」の形なので、頭の語で行の種類を見分ける。
    // 塊の行は、字下げしていても読む。
    const row = line.trim().match(/^-\s*([^:]+?)\s*:\s*(.*)$/);
    if (!row || !(BLOCK_ROWS.includes(row[1]) || OPTIONAL_ROWS.includes(row[1]))) continue;
    current.rows.add(row[1]);
    const value = row[2].trim();
    // 重さは、行があるときは書かれた値をそのまま読む。行がないときだけ、既定の「直す」のままにする(元の step 4-2 の決まり)。
    if (row[1] === '重さ') current.weight = value;
    // 行があるときは書かれた値をそのまま読み、行がないときだけ既定の値のままにする(元の step 4-2 の決まり)。
    if (row[1] === '確かめる場所') current.where = value;
    if (row[1] === '合格の例') current.pass_example = value;
    if (row[1] === '違反の例') current.fail_example = value;
    if (row[1] === '決まりの対象') current.scope = value;
  }
  if (rules.length === 0) stops.push('「(消した規則)」でない規則が 0 件である');
  if (stops.length > 0) throw formStop(stops);

  for (const h of headings) {
    if (!canonical(h.title) && !isDosAndDonts(h.title) && !OPTIONAL_HEADINGS.includes(h.title)) mismatches.push(`${h.line} 行目の本文の見出し「## ${h.title}」が、DESIGN.md の形の 10 個の見出しと、その別名と、残した「## Do's and Don'ts」のどれでもない。`);
  }
  const seen = [];
  for (const h of headings) {
    const c = canonical(h.title);
    if (c && !seen.includes(c)) seen.push(c);
  }
  for (const t of TEN_HEADINGS) if (!seen.includes(t)) mismatches.push(`DESIGN.md の形の見出し「## ${t}」がない。`);
  // 見出しどうしの順は、あった見出しを、DESIGN.md の形の順の番号に置き換えて、番号が増える順かで確かめる。
  const increasing = (list) => { const order = seen.map((t) => list.indexOf(t)); return !order.some((n, k) => k > 0 && n < order[k - 1]); };
  // 0.4.0 の順(Components が Motion の前)と、0.5.0 の順(Motion が Components の前)の、どちらかの順なら合う。
  if (!increasing(TEN_HEADINGS) && !increasing(TEN_HEADINGS_V040)) mismatches.push(`10 個の見出しの順が、DESIGN.md の形の順と違う(${seen.map((t) => `## ${t}`).join('、')})。`);
  for (const key of Object.keys(front)) if (!SPEC_KEYS.includes(key)) mismatches.push(`front matter に、Google の仕様のキーにないキー「${key}」がある。`);
  if (front.colors && typeof front.colors === 'object' && !Array.isArray(front.colors)) {
    // 0.5.0 の入れ子の組(colors.light.surface など)は、組の中の値を、組の名前をつないだ名前で確かめる。
    const flat = (obj, prefix) => Object.entries(obj).flatMap(([name, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, `${prefix}${name}.`) : [[`${prefix}${name}`, v]]));
    for (const [name, v] of flat(front.colors, '')) if (!isColor(v)) mismatches.push(`front matter の colors.${name} の値「${typeof v === 'string' ? v : JSON.stringify(v)}」が、DESIGN.md の形が認める色の書き方でない。`);
  }
  for (const r of rules) {
    for (const name of BLOCK_ROWS) if (!r.rows.has(name)) mismatches.push(`${r.line} 行目の規則 ${r.id} の塊が、「- ${name}:」の行を持たない。`);
  }
  return {
    rules: rules.map(({ rows, ...r }) => r),
    tokens: tokensOf(front),
    mismatches,
  };
}

function main(argv) {
  try {
    if (argv.length !== 2) throw new Stop(2, 'read-design-md.mjs の引数が 2 つでない', 'node "<SKILL.md があるフォルダ>/scripts/read-design-md.mjs" "<DESIGN.md のパス>" "<書く JSON のパス>" の形で、もう一度実行する。');
    const [design, out] = argv;
    let text;
    try {
      text = fs.readFileSync(design, 'utf8');
    } catch (e) {
      throw new Stop(2, `DESIGN.md ${design} を読めない(${e.code ?? e.message})`, 'そのファイルの権限を確かめてから、もう一度依頼する。');
    }
    const result = readDesign(text);
    try {
      fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
    } catch (e) {
      throw new Stop(2, `${out} を書けない(${e.code ?? e.message})`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
    }
    process.stdout.write(JSON.stringify({ 規則の数: result.rules.length, 合わない点の数: result.mismatches.length }) + '\n');
    return 0;
  } catch (e) {
    // 決めていない誤りも、中止の 2 行で止める。
    if (!(e instanceof Stop)) e = new Stop(2, `read-design-md.mjs が思わぬ誤りで止まった(${String(e?.message ?? e).split('\n')[0]})`, 'DESIGN.md の形を確かめてから、もう一度実行する。');
    // formStop の理由は、句点で終わる文として作るので、ほかの理由とそろえて句点を 1 つにする。
    process.stderr.write(`理由: ${e.reason.replace(/。$/, '')}。\nユーザーが次にすること: ${e.next}\n`);
    return e.code;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
