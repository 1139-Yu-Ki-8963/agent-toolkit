#!/usr/bin/env node
// 目的: 画面ごとに開ける権限のグループを決める材料として、e2e/info/準備情報.json のアカウントの権限のグループと、その出典の行、e2e/lib/users.mjs の利用者(名前と権限のグループ)、アプリのリポジトリの文書(.md、.mdx、.txt、.adoc、.rst)の中で画面のパスか、そこから作った鍵(公開のパスの頭を除いたパス、道筋の定義のページとファイルの名前、最後の語をそろえた鍵)を持つ行(前後 2 行と、当たった鍵つき)を、一時フォルダの 権限の材料.json に書く
// 引数: "<アプリのリポジトリ>" "<e2e/ のフォルダ>" "<一時フォルダのパス>" "<画面のパス>"...
// 読むもの: <e2e/ のフォルダ>/info/準備情報.json、<e2e/ のフォルダ>/lib/users.mjs(関数 listLoginUsers だけ)、アプリのリポジトリの文書
// 書くもの: <一時フォルダのパス>/権限の材料.json。標準出力に {"権限のグループの数", "利用者の数", "候補の行の数"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { listLoginUsers } from './open-screen.mjs';

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'design-inventory-results', 'vendor', '.next', 'work']);
export const MAX_LINES_PER_SCREEN = 20;
const slash = (p) => p.split(path.sep).join('/');

function docFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(dir, e.name)); } else if (/\.(md|mdx|txt|adoc|rst)$/i.test(e.name)) out.push(path.join(dir, e.name));
    }
  };
  walk(root);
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
    for (const m of text.matchAll(/['"`]([^'"`\s]+)['"`]/g)) {
      const v = m[1];
      if (v === bare || v === '/' || !/[A-Za-z0-9]/.test(v)) continue;
      if (!v.includes('/') && !/\.[A-Za-z0-9]+$/.test(v)) continue;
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
  const words = new Set((line.match(/[A-Za-z0-9_-]+/g) ?? []).map(normalizeWord).filter(Boolean));
  return keys.filter((k) => (k.種類 === '最後の語をそろえた鍵' ? words.has(k.値) : k.値 !== '/' && line.includes(k.値)));
}

// 文書の行のうち、画面のパスか、そこから作った鍵を持つ行を、画面ごとに集める。引用は 1 行の文字列。ctx は buildKeys の第 2 引数
export function findLines(project, screens, ctx = {}) {
  const files = docFiles(project).map((f) => ({ rel: slash(path.relative(project, f)), lines: fs.readFileSync(f, 'utf8').split(/\r?\n/) }));
  return screens.map((screen) => {
    const keys = buildKeys(screen, ctx);
    const 候補 = [];
    for (const f of files) {
      f.lines.forEach((line, i) => {
        if (line.trim() === '' || 候補.length >= MAX_LINES_PER_SCREEN) return;
        const hit = matchKeys(line, keys);
        if (hit.length > 0) 候補.push({ ファイル: f.rel, 行: i + 1, 引用: line, 前後の行: f.lines.slice(Math.max(0, i - 2), i + 3), 当たった鍵: hit });
      });
    }
    return { 画面のパス: screen, 候補 };
  });
}

// 準備情報の「画面」から、公開のパスの頭と、画面の道筋の定義のファイルの行を読む
export function readRouteContext(project, info) {
  const facts = info.categories?.画面?.facts ?? [];
  const head = facts.find((x) => x.name === '公開パスの頭')?.value;
  const files = [...new Set(facts.filter((x) => /道筋|ルート/.test(x.name ?? '') && x.name !== '公開パスの頭').flatMap((x) => (x.evidence ?? []).map((e) => e.source?.file)).filter(Boolean))];
  const 道筋の定義の行 = [];
  for (const rel of files) {
    for (const base of [project, path.join(project, 'e2e')]) {
      const p = path.join(base, rel);
      if (fs.existsSync(p) && fs.statSync(p).isFile()) { for (const text of fs.readFileSync(p, 'utf8').split(/\r?\n/)) 道筋の定義の行.push({ text }); break; }
    }
  }
  return { 公開のパスの頭: typeof head === 'string' ? head : '', 道筋の定義の行 };
}

// 一時フォルダの JSON を、形のファイル(references/)で確かめる。外れたときは、外れの行を持つ Error を投げる
function mustFit(schemaName, file) {
  const r = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', `${schemaName}.schema.json`), file);
  if (r.code !== 0) throw new Error(`${path.basename(file)} が形のファイル ${schemaName}.schema.json に合わない(${r.lines.slice(0, 3).join('、')})`);
}

async function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const [project, e2e, temp, ...screens] = argv;
  if (!project || !e2e || !temp || screens.length === 0) return stop(2, 'collect-access-sources.mjs の引数が足りない。', 'node "<SKILL.md があるフォルダ>/scripts/collect-access-sources.mjs" "<アプリのリポジトリ>" "<e2e/ のフォルダ>" "<一時フォルダのパス>" "<画面のパス>"... の形で、もう一度実行する。');
  try {
    const info = JSON.parse(fs.readFileSync(path.join(e2e, 'info', '準備情報.json'), 'utf8'));
    const roles = (info.categories?.アカウント?.roles ?? []).map((r) => ({ 名前: r.name, 説明: r.description ?? '', 出典: (r.evidence ?? []).map((x) => ({ ファイル: x.source?.file, 行: x.source?.line })).filter((x) => x.ファイル) }));
    const users = await listLoginUsers(e2e);
    const screensLines = findLines(project, screens, readRouteContext(project, info));
    const out = { 権限のグループ: roles, 利用者: users.map((u) => ({ 名前: u.name, 権限のグループ: u.role })), 画面ごとの候補の行: screensLines };
    fs.writeFileSync(path.join(temp, '権限の材料.json'), `${JSON.stringify(out, null, 2)}\n`);
    mustFit('権限の材料', path.join(temp, '権限の材料.json'));
    process.stdout.write(`${JSON.stringify({ 権限のグループの数: roles.length, 利用者の数: users.length, 候補の行の数: screensLines.reduce((n, s) => n + s.候補.length, 0) })}\n`);
    return 0;
  } catch (e) {
    return stop(2, `collect-access-sources.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, 'e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = await main(process.argv.slice(2));
