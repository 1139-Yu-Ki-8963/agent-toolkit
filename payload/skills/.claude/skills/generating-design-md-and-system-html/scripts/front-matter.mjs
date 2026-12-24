#!/usr/bin/env node
// 目的: DESIGN.md の front matter の行を、既にある行を 1 字も変えずに編集する部品(トークンの葉を読む、葉を追加する、葉の値を置き換える、キーの塊を消す、値の書き方を決める)と、DESIGN.md を front matter と本文の節に分ける部品。build-design-md.mjs、fix-draft.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし(引数で渡した文字列と行の配列だけを読む)
// 書くもの: なし
// 終了コード: なし

// YAML の入れ子は、行の頭の空白の数で決まる。
const indentOf = (l) => l.match(/^ */)[0].length;
const isBlank = (l) => l.trim() === '' || l.trim().startsWith('#');
// 引用符で始まる値の中の「 #」は、注記でなく値なので残す。
export const unquote = (v) => String(v ?? '').trim().replace(/\s+#.*$/, (m, off, s) => (/^["']/.test(s.trim()) ? m : '')).replace(/^(["'])(.*)\1$/, '$2');
const keyOf = (l) => {
  // 「キー: 値」の行を、字下げ、キー、値に分ける。引用符の付いたキーと、値のない行もある。
  const m = l.match(/^( *)("[^"]*"|'[^']*'|[^\s:#-][^:]*?):(?:\s+(.*))?$/);
  // 引用符の付いたキーと付かないキーを、同じキーとして比べる。
  return m ? { indent: m[1].length, key: m[2].replace(/^["']|["']$/g, '').trim(), rest: m[3] ?? '' } : null;
};

// 文章の全文を、front matter の行(なければ null)と、本文の行に分ける。front matter の前の BOM と CR は取り除く。
export function splitDocument(text) {
  // 先頭の BOM と CRLF があっても、front matter の始まりの「---」を見つける。
  const lines = String(text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  if ((lines[0] ?? '').trim() !== '---') return { front: null, body: lines };
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end < 0) return { front: null, body: lines };
  return { front: lines.slice(1, end), body: lines.slice(end + 1) };
}

// 値を YAML の 1 つの値の文字にする。色と参照と記号を持つ文字は二重引用符で囲み、数と単位つきの大きさと普通の語はそのまま書く。
export function yamlValue(v) {
  const s = String(v);
  // 数は、引用符なしで書いても同じ値として読まれる。
  if (/^-?\d+(\.\d+)?$/.test(s)) return s;
  // YAML が別の意味に読む値(記号で始まる、「: 」を含む、真偽の語)だけを、引用符で囲む。
  if (/^[#{[\]"'&*!|>%@`,?:-]|: | #|\s$|^\s|^(?:true|false|null|yes|no|on|off|~)$/i.test(s)) return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  return s;
}

// lines[from, to) のうち、字下げが indent で、キーが key の行の位置。なければ -1。
function findKey(lines, from, to, indent, key) {
  for (let i = from; i < to; i++) {
    const k = keyOf(lines[i]);
    if (k && k.indent === indent && k.key === key) return i;
  }
  return -1;
}

// 位置 idx のキーの塊の終わり(次の同じか浅い字下げの行の位置)。塊の最後の空行とコメントは塊に入れない。
function endOf(lines, idx, to) {
  const base = indentOf(lines[idx]);
  let end = idx + 1;
  for (let i = idx + 1; i < to; i++) {
    if (isBlank(lines[i])) continue;
    if (indentOf(lines[i]) <= base) break;
    end = i + 1;
  }
  return end;
}

// 親のキーの子の字下げ。最初の子の行の字下げを使い、子がないときは、親の字下げ + 2 とする。
function childIndent(lines, parentIdx, end) {
  for (let i = parentIdx + 1; i < end; i++) if (!isBlank(lines[i])) return indentOf(lines[i]);
  return indentOf(lines[parentIdx]) + 2;
}

// 葉の値を読む。見つからないときは undefined。path は ['colors','primary'] のような名前の配列。
export function getLeaf(front, path) {
  let from = 0;
  let to = front.length;
  let indent = 0;
  for (let i = 0; i < path.length; i++) {
    const at = findKey(front, from, to, indent, path[i]);
    if (at < 0) return undefined;
    if (i === path.length - 1) return unquote(keyOf(front[at]).rest);
    to = endOf(front, at, to);
    from = at + 1;
    indent = childIndent(front, at, to);
  }
  return undefined;
}

// 葉を追加するか置き換える。戻り値は 'added'、'replaced'、'kept'(既にあって置き換えなかった)。override が偽で葉が既にあるときは、何も変えない。
export function setLeaf(front, path, value, override = false) {
  let from = 0;
  let to = front.length;
  let indent = 0;
  for (let i = 0; i < path.length; i++) {
    const at = findKey(front, from, to, indent, path[i]);
    if (at < 0) {
      // 親の塊の終わりに、足りない名前の鎖を置く。
      const add = [];
      for (let j = i; j < path.length; j++) add.push(`${' '.repeat(indent + 2 * (j - i))}${path[j]}:${j === path.length - 1 ? ` ${yamlValue(value)}` : ''}`);
      front.splice(to, 0, ...add);
      return 'added';
    }
    if (i === path.length - 1) {
      if (!override) return 'kept';
      const k = keyOf(front[at]);
      if (unquote(k.rest) === String(value)) return 'kept';
      front[at] = `${' '.repeat(k.indent)}${path[i]}: ${yamlValue(value)}`;
      return 'replaced';
    }
    to = endOf(front, at, to);
    from = at + 1;
    indent = childIndent(front, at, to);
  }
  return 'kept';
}

// キーの塊(キーの行と、その子の行)を消す。消したときは true。
export function removeKey(front, path) {
  let from = 0;
  let to = front.length;
  let indent = 0;
  for (let i = 0; i < path.length; i++) {
    const at = findKey(front, from, to, indent, path[i]);
    if (at < 0) return false;
    const end = endOf(front, at, to);
    if (i === path.length - 1) { front.splice(at, end - at); return true; }
    to = end;
    from = at + 1;
    indent = childIndent(front, at, to);
  }
  return false;
}

// 最上位のキーの塊の終わりに、行を追加する。キーがないときは、キーの行から作る。
export function appendToBlock(front, key, lines) {
  const at = findKey(front, 0, front.length, 0, key);
  if (at < 0) { front.push(`${key}:`, ...lines); return; }
  front.splice(endOf(front, at, front.length), 0, ...lines);
}

// 位置が決まった子のキーの名前の一覧(path の下)。
export function childKeys(front, path) {
  let from = 0;
  let to = front.length;
  let indent = 0;
  for (let i = 0; i <= path.length; i++) {
    if (i === path.length) {
      const out = [];
      for (let j = from; j < to; j++) { const k = keyOf(front[j]); if (k && k.indent === indent) out.push(k.key); }
      return out;
    }
    const at = findKey(front, from, to, indent, path[i]);
    if (at < 0) return [];
    to = endOf(front, at, to);
    from = at + 1;
    indent = childIndent(front, at, to);
  }
  return [];
}

// front matter の行から、omitted の項目の section の一覧を読む。
export function omittedSections(front) {
  const at = findKey(front, 0, front.length, 0, 'omitted');
  if (at < 0) return [];
  const end = endOf(front, at, front.length);
  // 項目 omitted の「- section: <名前>」の名前だけを取る。
  return front.slice(at + 1, end).map((l) => l.match(/^\s*-\s+section:\s*(.+?)\s*$/)?.[1]).filter(Boolean);
}

// 本文の行を、前置きの行と、見出し「## 」ごとの節に分ける。コードブロックの中の見出しは、節の見出しとしない。
export function splitSections(body) {
  const pre = [];
  const sections = [];
  let fence = null;
  for (const line of body) {
    // コードブロックの中の見出しを、節として読まないため、囲みの行を見分ける。
    const f = line.match(/^\s*(```+|~~~+)/);
    if (f) { if (fence === null) fence = f[1][0]; else if (f[1][0] === fence) fence = null; }
    // 「### 」の見出しを節に数えないように、「## 」の後ろの空白まで比べる。
    const h = fence === null ? line.match(/^##\s+(.+?)\s*$/) : null;
    if (h) sections.push({ title: h[1], lines: [] });
    else (sections.length ? sections[sections.length - 1].lines : pre).push(line);
  }
  return { pre, sections };
}

// 節の行を、前置きの行と、規則の塊(### 見出しから次の ### 見出しの前まで)に分ける。コードブロックの中の見出しは、塊の見出しとしない。
export function splitBlocks(lines) {
  const pre = [];
  const blocks = [];
  let fence = null;
  for (const line of lines) {
    // コードブロックの中の見出しを、規則として読まないため、囲みの行を見分ける。
    const f = line.match(/^\s*(```+|~~~+)/);
    if (f) { if (fence === null) fence = f[1][0]; else if (f[1][0] === fence) fence = null; }
    // 規則の塊は、「### 」の見出しから次の見出しの前までとする。
    if (fence === null && /^###\s/.test(line)) blocks.push({ heading: line, lines: [] });
    else (blocks.length ? blocks[blocks.length - 1].lines : pre).push(line);
  }
  return { pre, blocks };
}
