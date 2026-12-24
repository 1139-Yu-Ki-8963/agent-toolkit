#!/usr/bin/env node
// 目的: build-design-md.mjs と run-checks.mjs が使う部品として、既にある DESIGN.md の全文から、形(前の版の形、front matter のトークンの形、文章の形)と、出典の一覧(番号、題名、場所、version)を読む
// 引数: なし(部品。実行しない)
// 読むもの: なし(引数で渡した DESIGN.md の全文だけを読む)
// 書くもの: なし
// 終了コード: なし

// 前の版の形は、節の名前と規則の頭の語が日本語である。
const OLD_SECTION = /^##\s+(?:色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)\s*$/m;
const OLD_RULE = /^###\s+(?:色|文字組み|余白とレイアウト|動き|部品|アクセシビリティ)-\d{2,}: /m;

// 引用符で囲んだ値と囲まない値を、同じ値として読む。
const unquote = (v) => String(v ?? '').trim().replace(/^(["'])(.*)\1$/, '$2');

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
  if (front) {
    const has = (re) => front.some((l) => re.test(l));
    // 配列の spacing は、「spacing: [」か、「spacing:」の次の行が「- 」で始まる形。
    const listSpacing = has(/^spacing:\s*\[/) || front.some((l, i) => /^spacing:\s*$/.test(l) && /^\s*-\s/.test(front[i + 1] ?? ''));
    const oldFront = has(/^(?:sources|radii):/) || listSpacing || (has(/^typography:/) && has(/^\s+(?:font-family:\s*\S|sizes:)/));
    if (oldFront || OLD_SECTION.test(text) || OLD_RULE.test(text)) return '前の版の形';
    return front.some((l) => /^[^\s#-][^:]*:/.test(l)) ? 'front matter のトークンの形' : '文章の形';
  }
  return OLD_SECTION.test(text) || OLD_RULE.test(text) ? '前の版の形' : '文章の形';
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
        if (cur) cur[m[1]] = unquote(m[2]);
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
