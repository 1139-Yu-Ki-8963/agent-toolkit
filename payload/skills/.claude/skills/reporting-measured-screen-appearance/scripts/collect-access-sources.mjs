#!/usr/bin/env node
// 目的: 画面ごとに開ける権限のグループを決める材料として、e2e/info/準備情報.json のアカウントの権限のグループと、その出典の行、e2e/lib/users.mjs の利用者(名前と権限のグループ)、アプリのリポジトリの全階層の文書(.md、.mdx、.txt、.adoc、.rst。フォルダ node_modules、.git、dist、build、design-inventory-results、vendor、.next、work の中を除く)の中で画面のパスか、そこから作った鍵(公開のパスの頭を除いたパス、道筋の定義のページとファイルの名前、最後の語をそろえた鍵)を持つ行(前後 2 行と、当たった鍵と、見出しと識別子をたどったつながりの行つき)を、一時フォルダの 権限の材料.json に書く
// 引数: "<アプリのリポジトリ>" "<e2e/ のフォルダ>" "<一時フォルダのパス>" "<画面のパス>"...
// 読むもの: <e2e/ のフォルダ>/info/準備情報.json、<e2e/ のフォルダ>/lib/users.mjs(関数 listLoginUsers だけ)、アプリのリポジトリの文書と、準備情報が挙げる画面の道筋の定義のファイル、references/ の 権限の材料.schema.json と 権限の材料.つながり.json(temp-json.mjs 経由)
// 書くもの: <一時フォルダのパス>/権限の材料.json。標準出力に {"権限のグループの数", "利用者の数", "候補の行の数"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、読めないか書けないか、書いた 権限の材料.json が形かつながりの確かめに外れたか確かめられない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listLoginUsers } from './open-screen.mjs';
import { TempError, writeTemp } from './temp-json.mjs';

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'design-inventory-results', 'vendor', '.next', 'work']);
export const MAX_LINES_PER_SCREEN = 20;
export const MAX_LINKS_PER_LINE = 30;
// Windows でも同じ結果になるように、パスの区切りを / にそろえる
const slash = (p) => p.split(path.sep).join('/');

function docFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      // 文が読める形式の文書だけを探すため、拡張子で選ぶ
      if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(dir, e.name)); } else if (/\.(md|mdx|txt|adoc|rst)$/i.test(e.name)) out.push(path.join(dir, e.name));
    }
  };
  walk(root);
  // 候補の行の上限に入る文書が、実行のたびに変わらないように、パスの順にそろえる
  return out.sort();
}

// 最後の区切りの語(例: /sales/ords001 の ords001)。拡張子は除く
const lastWord = (p) => { const seg = p.split('/').filter(Boolean).pop() ?? ''; return seg.replace(/\.[A-Za-z0-9]+$/, ''); };
// 英字の大文字と小文字を区別せず、英数字以外(「_」「-」など)を除いて比べる形にそろえる
export const normalizeWord = (w) => w.toLowerCase().replace(/[^a-z0-9]/g, '');

// 道筋の定義のファイルで、公開のパスの頭を除いたパスを持つ行から、ページの名前とファイルの名前(拡張子を除く)を取り出す
function routeNames(routeLines, bare) {
  const names = [];
  for (const { text } of routeLines) {
    if (!text.includes(bare)) continue;
    // 道筋の定義は、ページとファイルの名前を引用符で囲んで書くので、囲まれた語を取り出す
    for (const m of text.matchAll(/['"`]([^'"`\s]+)['"`]/g)) {
      const v = m[1];
      // 記号だけの語は、ページの名前にならないので除く
      if (v === bare || v === '/' || !/[A-Za-z0-9]/.test(v)) continue;
      // 区切りの「/」も拡張子もない語は、道具の設定の値などで、ファイルの名前と見分けられないので除く
      if (!v.includes('/') && !/\.[A-Za-z0-9]+$/.test(v)) continue;
      // 文書は、拡張子と、相対パスの頭(./、../、@/)を付けずに画面の名前を書くので、除いて比べる
      const noExt = v.replace(/\.[A-Za-z0-9]+$/, '').replace(/^(\.{1,2}\/)+/, '').replace(/^@\//, '');
      if (!noExt || noExt === bare.replace(/^\//, '')) continue;
      names.push(noExt);
      const base = noExt.split('/').pop();
      if (base && base !== noExt) names.push(base);
    }
  }
  return [...new Set(names)];
}

// 画面のパス 1 件の、探す鍵。種類と値の組を、1 から 4 の順に作る。ctx は { 公開のパスの頭, 道筋の定義の行: [{ text }] }
export function buildKeys(screen, ctx = {}) {
  const keys = [{ 種類: '画面のパス', 値: screen }];
  // 頭の終わりに「/」があってもなくても、同じ頭として扱う
  const head = ctx.公開のパスの頭 && ctx.公開のパスの頭 !== 'なし' ? ctx.公開のパスの頭.replace(/\/$/, '') : '';
  let bare = screen;
  if (head && (screen === head || screen.startsWith(`${head}/`))) bare = screen.slice(head.length) || '/';
  if (bare !== screen) keys.push({ 種類: '公開のパスの頭を除いたパス', 値: bare });
  for (const n of routeNames(ctx.道筋の定義の行 ?? [], bare)) keys.push({ 種類: '道筋の定義の名前', 値: n });
  const words = new Set();
  for (const k of [...keys, { 値: bare }]) { const w = normalizeWord(lastWord(k.値)); if (w) words.add(w); }
  for (const w of words) keys.push({ 種類: '最後の語をそろえた鍵', 値: w });
  const seen = new Set();
  return keys.filter((k) => { const id = `${k.種類}\u0000${k.値}`; if (seen.has(id)) return false; seen.add(id); return true; });
}

// 文書の行が、鍵のうち当たったものを返す(当たらないときは空)
function matchKeys(line, keys) {
  // 日本語の文の中の英数字の語を、1 語ずつ鍵と比べるために切り出す
  const words = new Set((line.match(/[A-Za-z0-9_-]+/g) ?? []).map(normalizeWord).filter(Boolean));
  return keys.filter((k) => (k.種類 === '最後の語をそろえた鍵' ? words.has(k.値) : k.値 !== '/' && line.includes(k.値)));
}

// 行の中の識別子(コード表記の 1 語、_ か : でつないだ語、見出しの語か表の 1 欄にある - でつないだ語)を返す。英字を持たないものは除く
const idCache = new Map();
function identifiers(line) {
  let ids = idCache.get(line);
  if (ids) return ids;
  // 識別子の書き方は文書によって違うので、コード表記の語、_ か : でつないだ語、見出しか表の欄にある - でつないだ語の 3 つの形で探す。- でつないだ語を文の中からも拾うと、普通の英単語が識別子になる
  const found = [
    // コード表記の 1 語。「/」を持つ語はパスなので除く
    ...[...line.matchAll(/`([^`\s/]{2,})`/g)].map((m) => m[1]),
    // _ か : でつないだ語。パスの一部を拾わないように、前後が区切りの字のものだけにする
    ...[...line.matchAll(/(?<![\w/.-])[A-Za-z][A-Za-z0-9]*(?:[_:][A-Za-z0-9]+)+(?![\w/-])/g)].map((m) => m[0]),
    // 見出しの頭か表の欄の頭にある、- でつないだ語。後ろが欄か行の終わりか、括弧のものだけにする
    ...[...line.matchAll(/(?:^\s*(?:#{1,6}|={1,6})\s+|\|\s*)([A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+)(?=\s*(?:\||$|[(（]))/g)].map((m) => m[1]),
  ];
  ids = [...new Set(found.filter((v) => /[A-Za-z]/.test(v)))];
  idCache.set(line, ids);
  return ids;
}

// 行の上にある見出しの番号(0 始まり)を、近いものから順に、階層が浅くなるものだけ返す
function headingsAbove(lines, index) {
  const out = [];
  let level = 7;
  for (let i = index - 1; i >= 0 && level > 1; i -= 1) {
    // 見出しの記号の数を階層として読む。Markdown は「#」、AsciiDoc は「=」を使う
    const m = lines[i].match(/^\s*(#{1,6}|={1,6})\s+/);
    if (m && m[1].length < level) { level = m[1].length; out.push(i); }
  }
  return out;
}

// 候補の行 1 件の、つながりの行({ ファイル, 行, 引用 })。空行と候補の行自身は入れず、同じ行は 1 回だけ入れる
function linkedLines(files, file, index, groupNames) {
  const out = [];
  const seen = new Set([`${file.rel}\u0000${index}`]);
  const usable = (f, i) => f.lines[i].trim() !== '' && !seen.has(`${f.rel}\u0000${i}`);
  const add = (f, i) => {
    if (out.length >= MAX_LINKS_PER_LINE || !usable(f, i)) return;
    seen.add(`${f.rel}\u0000${i}`);
    out.push({ ファイル: f.rel, 行: i + 1, 引用: f.lines[i] });
  };
  const hasGroup = (line) => groupNames.some((g) => line.includes(g));

  const above = headingsAbove(file.lines, index);
  const heading = above.find((i) => identifiers(file.lines[i]).length > 0) ?? above[0];
  if (heading !== undefined) add(file, heading);
  for (const i of [above[0], index - 1]) if (i !== undefined && i >= 0 && hasGroup(file.lines[i])) add(file, i);

  const origin = new Set([...identifiers(file.lines[index]), ...(heading === undefined ? [] : identifiers(file.lines[heading]))]);
  if (origin.size === 0) return out;
  // 識別子の意味を決める行は、表の行か箇条書きの行に、識別子を 1 つだけ持つ
  const isDefinition = (line) => identifiers(line).length === 1 && /^\s*(\||[-*]\s)/.test(line);
  const hasOrigin = (line) => identifiers(line).some((v) => origin.has(v));

  let first = [];
  const others = new Set();
  for (const f of files) {
    f.lines.forEach((line, i) => {
      if (!hasOrigin(line)) return;
      const rest = identifiers(line).filter((v) => !origin.has(v));
      for (const v of rest) others.add(v);
      if ((rest.length > 0 || hasGroup(line)) && usable(f, i)) first.push([f, i]);
    });
  }
  const second = [];
  for (const f of files) {
    f.lines.forEach((line, i) => {
      const ids = identifiers(line);
      const viaOther = ids.some((v) => others.has(v)) && (isDefinition(line) || hasGroup(line));
      if ((viaOther || (hasOrigin(line) && isDefinition(line))) && usable(f, i)) second.push([f, i]);
    });
  }
  // 1 段目と 2 段目の両方に当たる定義の行は、2 段目の枠に残す。ほかの両方に当たる行は 1 段目にする
  const key = ([f, i]) => `${f.rel}\u0000${i}`;
  const secondKeys = new Set(second.map(key));
  first = first.filter(([f, i]) => !(isDefinition(f.lines[i]) && secondKeys.has(key([f, i]))));
  const firstKeys = new Set(first.map(key));
  const secondOnly = second.filter((x) => !firstKeys.has(key(x)));

  // 1 段目の行だけで上限が埋まると、識別子を権限のグループに結び付ける 2 段目の定義の行が落ちるので、残りの枠の半分を 2 段目に取り、余った枠は互いに使う。候補の行に近い 1 段目を先に並べる
  const rest = MAX_LINKS_PER_LINE - out.length;
  const n2 = Math.min(secondOnly.length, Math.max(Math.floor(rest / 2), rest - first.length));
  for (const [f, i] of [...first.slice(0, rest - n2), ...secondOnly.slice(0, n2)]) add(f, i);
  return out;
}

// 文書の行のうち、画面のパスか、そこから作った鍵を持つ行を、画面ごとに集める。引用は 1 行の文字列。ctx は buildKeys の第 2 引数と、権限のグループの名前(つながりの行を集める)
export function findLines(project, screens, ctx = {}) {
  const groupNames = (ctx.権限のグループの名前 ?? []).filter(Boolean);
  // 改行が CRLF の文書でも、行の番号と引用が同じになるようにする
  const files = docFiles(project).map((f) => ({ rel: slash(path.relative(project, f)), lines: fs.readFileSync(f, 'utf8').split(/\r?\n/) }));
  return screens.map((screen) => {
    const keys = buildKeys(screen, ctx);
    const 候補 = [];
    for (const f of files) {
      f.lines.forEach((line, i) => {
        if (line.trim() === '' || 候補.length >= MAX_LINES_PER_SCREEN) return;
        const hit = matchKeys(line, keys);
        if (hit.length > 0) 候補.push({ ファイル: f.rel, 行: i + 1, 引用: line, 前後の行: f.lines.slice(Math.max(0, i - 2), i + 3), 当たった鍵: hit, つながりの行: linkedLines(files, f, i, groupNames) });
      });
    }
    return { 画面のパス: screen, 候補 };
  });
}

// 準備情報の「画面」から、公開のパスの頭と、画面の道筋の定義のファイルの行を読む
export function readRouteContext(project, info) {
  const facts = info.categories?.画面?.facts ?? [];
  const head = facts.find((x) => x.name === '公開パスの頭')?.value;
  // 準備情報の欄の名前は調べた人が付けるので、「道筋」か「ルート」を持つ名前を、画面の道筋の定義とみなす。公開のパスの頭は、ファイルの一覧でないので除く
  const files = [...new Set(facts.filter((x) => /道筋|ルート/.test(x.name ?? '') && x.name !== '公開パスの頭').flatMap((x) => (x.evidence ?? []).map((e) => e.source?.file)).filter(Boolean))];
  const 道筋の定義の行 = [];
  for (const rel of files) {
    for (const base of [project, path.join(project, 'e2e')]) {
      const p = path.join(base, rel);
      // 改行が CRLF のファイルでも、行の終わりに余分な字が残らないようにする
      if (fs.existsSync(p) && fs.statSync(p).isFile()) { for (const text of fs.readFileSync(p, 'utf8').split(/\r?\n/)) 道筋の定義の行.push({ text }); break; }
    }
  }
  return { 公開のパスの頭: typeof head === 'string' ? head : '', 道筋の定義の行 };
}

async function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const [project, e2e, temp, ...screens] = argv;
  if (!project || !e2e || !temp || screens.length === 0) return stop(2, 'collect-access-sources.mjs の引数が足りない。', 'node "<SKILL.md があるフォルダ>/scripts/collect-access-sources.mjs" "<アプリのリポジトリ>" "<e2e/ のフォルダ>" "<一時フォルダのパス>" "<画面のパス>"... の形で、もう一度実行する。');
  try {
    const info = JSON.parse(fs.readFileSync(path.join(e2e, 'info', '準備情報.json'), 'utf8'));
    const roles = (info.categories?.アカウント?.roles ?? []).map((r) => ({ 名前: r.name, 説明: r.description ?? '', 出典: (r.evidence ?? []).map((x) => ({ ファイル: x.source?.file, 行: x.source?.line })).filter((x) => x.ファイル) }));
    const users = await listLoginUsers(e2e);
    const screensLines = findLines(project, screens, { ...readRouteContext(project, info), 権限のグループの名前: roles.map((r) => r.名前) });
    const out = { 権限のグループ: roles, 利用者: users.map((u) => ({ 名前: u.name, 権限のグループ: u.role })), 画面ごとの候補の行: screensLines };
    writeTemp('権限の材料', path.join(temp, '権限の材料.json'), out, project);
    process.stdout.write(`${JSON.stringify({ 権限のグループの数: roles.length, 利用者の数: users.length, 候補の行の数: screensLines.reduce((n, s) => n + s.候補.length, 0) })}\n`);
    return 0;
  } catch (e) {
    if (e instanceof TempError) return stop(2, e.reason, e.next);
    return stop(2, `collect-access-sources.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, 'e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
