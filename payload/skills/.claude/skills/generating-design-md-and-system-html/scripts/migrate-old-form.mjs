#!/usr/bin/env node
// 目的: 前の版の形の DESIGN.md(front matter に sources、radii、配列の spacing、typography の font-family と sizes を持つか、本文に色、文字組み、余白とレイアウト、動き、部品、アクセシビリティの見出しを持つ形)を、今の形に移した全文と、移した組の一覧にする。build-design-md.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし(引数で渡した文字列だけを読む)
// 書くもの: なし
// 終了コード: なし
import { splitDocument, unquote } from './front-matter.mjs';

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
