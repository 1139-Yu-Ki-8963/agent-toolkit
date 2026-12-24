#!/usr/bin/env node
// 目的: build-html.mjs が使う部品として、css の url() と @import のうち data: でないものを消し、引用の中のテンプレートのタグを「(文言)」にし、作り(タグと属性の条件とクラスの組)に当たる要素を引用から取り出して見本の HTML にする。取り出せない引用は null にする
// 引数: css "<css のパス>"(標準出力に {"css", "消した数"} の JSON)、または element "<作り。例: button.btn.btn-small>" "<引用>"(標準出力に見本の HTML。取り出せないときは何も出さず終了コード 1)
// 読むもの: assets/標準のタグの名前.json と assets/画面のファイルの書き方.json(どちらも reporting-repository-design-inventory と 1 字も違わない写し。後者は「テンプレートの区切り」を読む)と、references/ の同じ名前の形のファイル(read-asset.mjs 経由)。css のときだけ <css のパス>
// 書くもの: なし(標準出力だけ)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は出した。1 は引用から作りに当たる要素を取り出せない。2 は呼び出しの誤りか css を読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AssetError, once, readAsset } from './read-asset.mjs';

export const WORD = '(文言)';
const STANDARD = once(() => readAsset('標準のタグの名前'));
const STANDARD_TAGS = once(() => new Set([...STANDARD().HTML, ...STANDARD().SVG].map((t) => t.toLowerCase())));
// テンプレートの区切り(開きと閉じの組)は、設定の JSON(assets/画面のファイルの書き方.json)の「テンプレートの区切り」から読む。
const RULES = once(() => readAsset('画面のファイルの書き方'));
// テンプレートの区切りの記号を、正規表現の記号として読ませない。
const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TEMPLATE_DELIMITERS = once(() => RULES()['テンプレートの区切り'].map(([open, close]) => new RegExp(`${reEscape(open)}[\\s\\S]*?${reEscape(close)}`, 'g')));
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

// css の url() と @import のうち、data: でないもの(と # で始まる参照でないもの)を消す。url() は none にし、@import は規則ごと消す。
export function cleanCss(css) {
  let removed = 0;
  // CSS の @import は、外のファイルを読み込むので消す。
  let out = css.replace(/@import\b[^;]*;/gi, (m) => {
    // data: の取り込みは、外を読まないので残す。
    if (/url\(\s*["']?data:/i.test(m) || /@import\s+["']data:/i.test(m)) return m;
    removed++;
    return '';
  });
  // url() の引数は、二重引用符、一重引用符、引用符なしの 3 つの書き方がある。
  out = out.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi, (m, a, b, c) => {
    const arg = (a ?? b ?? c ?? '').trim();
    // data: と、文書の中を指す「#…」は、外を読まない。
    if (/^data:/i.test(arg) || arg.startsWith('#')) return m;
    removed++;
    return 'none';
  });
  return { css: out, removed };
}

// 引用の中のテンプレートのタグ(設定の JSON の「テンプレートの区切り」のすべての組で囲まれた部分、標準のタグにない名前の自己閉じタグ(例: <x-widget … />)、{ … })を「(文言)」にする。標準のタグは、HTML と SVG の標準のタグの名前の一覧に、大文字と小文字を区別せずにある名前とする。keep に渡したタグの名前(取り出す作りのタグ)の自己閉じタグは残す。
export function neutralizeTemplates(quote, keep = null) {
  const kept = (name) => STANDARD_TAGS().has(name.toLowerCase()) || (keep !== null && name.toLowerCase() === keep.toLowerCase());
  const text = TEMPLATE_DELIMITERS().reduce((t, re) => t.replace(re, WORD), quote);
  return text
    // 標準のタグにない名前の自己閉じタグは、画面に描けないので、文言に置き換える。
    .replace(/<([A-Za-z][\w:.-]*)(?=[\s/])[^<>]*\/>/g, (m, name) => (kept(name) ? m : WORD))
    // 残った波括弧の式も、画面には値が出る場所なので、文言に置き換える。
    .replace(/\{[^{}]*\}/g, WORD);
}

// 見本に入れる断片から、外を読む要素と属性と、スクリプトの起動を消す。消した url() の数を返す。
export function sanitizeFragment(html) {
  let out = html
    // 見本は、引用の中のコードを動かさず、外のファイルを読まない。そのため、次の 5 行で、script、外を読む要素、外を読む属性、イベントの属性、リンクの先を除く。
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<(?:link|iframe|object|embed)\b[^>]*>(?:\s*<\/(?:iframe|object)\s*>)?/gi, '')
    .replace(/\s(?:src|srcset|poster|action|formaction|data)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\shref\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, ' href="#"');
  const c = cleanCss(out);
  return { html: c.css, removed: c.removed };
}

// 作り「タグ[属性=値].クラス.クラス」を、タグと属性の条件とクラスの集まりにする。属性の値は、引用符の有無を問わない。値のない属性の条件は value が null。
const CONDITION = /\[\s*([^\]=\s]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\]]*?))\s*)?\]|\.([^.[\]]+)/g;
export function parseBuild(build) {
  // 作りの名前「button.btn[type=…]」の、タグの部分だけを取る。
  const tag = build.match(/^[^.[]*/)[0];
  const classes = [];
  const attrs = [];
  for (const m of build.slice(tag.length).matchAll(CONDITION)) {
    if (m[5] !== undefined) classes.push(m[5]);
    else attrs.push({ name: m[1].toLowerCase(), value: m[2] ?? m[3] ?? m[4] ?? null });
  }
  return { tag: tag.toLowerCase(), classes, attrs };
}

// 開きタグの属性の文が、すべての属性の条件に合うか。
export function matchesAttrs(text, conditions) {
  const found = new Map();
  // 属性は、値の引用符が 3 通り(二重、一重、なし)と、値のない書き方がある。
  for (const m of text.matchAll(/([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) found.set(m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '');
  return conditions.every((c) => found.has(c.name) && (c.value === null || found.get(c.name) === c.value));
}

// タグの名前の記号を、正規表現の記号として読ませない。
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const classesOf = (attrs) => {
  // クラスの値は、二重引用符と一重引用符のどちらの書き方もある。
  const m = attrs.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  return m ? (m[1] ?? m[2]).split(/\s+/).filter((t) => t !== '' && t !== WORD) : [];
};

// 引用から、作りに当たる要素(開きタグから閉じタグまで)を取り出す。クラスの集まりが同じ開きタグを先に探し、なければ作りのクラスをすべて含む開きタグを探す。ないときは null。
export function extractElement(quote, build) {
  const { tag, classes, attrs } = parseBuild(build);
  const text = neutralizeTemplates(quote, tag);
  // 属性の値の中の「>」で、開きタグが切れないようにする。
  const open = new RegExp(`<${escapeRe(tag)}\\b((?:"[^"]*"|'[^']*'|[^>"'])*)>`, 'gi');
  const found = [...text.matchAll(open)].filter((m) => matchesAttrs(m[1], attrs)).map((m) => ({ m, cls: classesOf(m[1]) }));
  const same = (a, b) => a.length === b.length && a.every((c) => b.includes(c));
  const hit = found.find((f) => same(f.cls, classes)) ?? found.find((f) => classes.every((c) => f.cls.includes(c)));
  if (!hit) return null;
  const start = hit.m.index;
  const afterOpen = start + hit.m[0].length;
  let html;
  // 閉じタグを持たない要素は、開きタグだけを見本にする。
  if (VOID.has(tag) || /\/\s*>$/.test(hit.m[0])) html = hit.m[0];
  else {
    // 同じタグの入れ子を数えて、対になる閉じタグを見つける。
    const scan = new RegExp(`<${escapeRe(tag)}\\b[^>]*>|</${escapeRe(tag)}\\s*>`, 'gi');
    scan.lastIndex = afterOpen;
    let depth = 1;
    let end = -1;
    for (let m = scan.exec(text); m; m = scan.exec(text)) {
      if (m[0].startsWith('</')) depth--;
      // 自己閉じの開きタグは、入れ子の深さに数えない。
      else if (!/\/\s*>$/.test(m[0])) depth++;
      if (depth === 0) { end = m.index + m[0].length; break; }
    }
    html = end > 0 ? text.slice(start, end) : `${hit.m[0]}${WORD}</${tag}>`;
  }
  const clean = sanitizeFragment(html);
  let out = clean.html;
  if (tag === 'th' || tag === 'td') out = `<table><tbody><tr>${out}</tr></tbody></table>`;
  else if (tag === 'tr') out = `<table><tbody>${out}</tbody></table>`;
  return { html: out, removed: clean.removed };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const usage = 'node "<SKILL.md があるフォルダ>/scripts/sample-parts.mjs" css "<css のパス>" か、 element "<作り>" "<引用>" の形で、もう一度実行する。';
  if (argv[0] === 'css' && argv.length === 2) {
    let text;
    try { text = fs.readFileSync(argv[1], 'utf8'); } catch (e) { return stop(2, `css ${argv[1]} を読めない(${e.code ?? e.message})`, 'css のパスと権限を確かめてから、もう一度実行する。'); }
    const r = cleanCss(text);
    process.stdout.write(JSON.stringify({ css: r.css, 消した数: r.removed }) + '\n');
    return 0;
  }
  if (argv[0] === 'element' && argv.length === 3) {
    const r = extractElement(argv[2], argv[1]);
    if (!r) return stop(1, `引用から作り ${argv[1]} に当たる要素を取り出せない。`, '取り出せない部品は、保留として扱われる。');
    process.stdout.write(r.html + '\n');
    return 0;
  }
  return stop(2, 'sample-parts.mjs の引数の形が違う。', usage);
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) {
    if (!(e instanceof AssetError)) throw e;
    process.stderr.write(`理由: ${e.reason}\nユーザーが次にすること: ${e.next}\n`);
    process.exitCode = 2;
  }
}
