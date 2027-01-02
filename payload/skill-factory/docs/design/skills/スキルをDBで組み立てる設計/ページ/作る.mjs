// 目的: DB の値、ひな形、共通の CSS と JS から、一覧のページと guide.html を作る。
//       同じひな形から、公開用(CSS、JS、見本を別のファイルにして読む)と、1 ファイル用(全部を中に埋める)の 2 通りを作る。
// 読むもの: agent-toolkit の写し(スクリプトの部品、payload)、ひな形、呼び出し側が渡した値
// 書くもの: 呼び出し側が渡したフォルダ
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { compute } from './compute.mjs';
import { DIR } from '../確かめ/lib.mjs';
import { goalVideos, toolVideos } from './入力.mjs';

const HERE = path.join(DIR, '..', 'ページ');
// ひな形と、ひな形が使うデータの項目の一覧は、git で管理する普通のファイルである(DB に入れない)。CSS と JS も、公開用のリポジトリの普通のファイルとして置く
export const LIST_TEMPLATE = fs.readFileSync(path.join(HERE, 'ひな形', '一覧.tmpl'), 'utf8');
export const LIST_USES = JSON.parse(fs.readFileSync(path.join(HERE, 'ひな形', '使うデータ.json'), 'utf8'));
const HOLE = /\{\{([A-Z_]+)\}\}/g;
export const fill = (template, holes) => template.replace(HOLE, (m, name) => { if (!Object.hasOwn(holes, name)) throw new Error(`ひな形の穴 ${name} に入れる値がない`); return holes[name]; });
// できあがったページとひな形を突き合わせて、穴に入っている値を取り出す(今のページから、CSS と JS の部品を取り出すのに使う)
export function unfill(template, page) {
  const lits = template.split(HOLE).filter((_, i) => i % 2 === 0); const names = [...template.matchAll(HOLE)].map((m) => m[1]); const out = {}; let at = 0;
  if (!page.startsWith(lits[0])) throw new Error('ページの先頭が、ひな形と違う'); at = lits[0].length;
  names.forEach((name, i) => {
    const next = lits[i + 1]; const end = i === names.length - 1 ? page.length - next.length : page.indexOf(next, at); if (end < 0 || (i === names.length - 1 && !page.endsWith(next))) throw new Error(`ひな形の穴 ${name} の後ろの文字が、ページにない`);
    const value = page.slice(at, end); if (name in out && out[name] !== value) throw new Error(`ひな形の穴 ${name} の 2 か所の値が違う`); out[name] = value; at = end + next.length;
  });
  return out;
}
// ひな形が使うデータの項目が、実際にあるかを確かめる。DB の制約が効かない所(ひな形の穴、DB の表と列の名前、ページのデータの項目の名前)を、ページを作るときに見る。
// 1 つでもなければ、ない項目を全部並べて止まる
export function checkListData(db, result, uses = LIST_USES, template = LIST_TEMPLATE) {
  const gaps = []; const holes = new Set([...template.matchAll(HOLE)].map((m) => m[1])); const listed = new Set(uses['ひな形の穴']);
  for (const h of holes) if (!listed.has(h)) gaps.push(`ひな形の穴 ${h} が、使うデータの一覧にない`);
  for (const h of listed) if (!holes.has(h)) gaps.push(`使うデータの一覧の穴 ${h} が、ひな形にない`);
  for (const [table, cols] of Object.entries(uses['DB の表と列'])) {
    const have = new Set(db.prepare(`SELECT name FROM pragma_table_info('${table.replace(/'/g, '')}')`).all().map((r) => r.name));
    if (!have.size) { gaps.push(`DB に、表かビュー ${table} がない`); continue; }
    for (const c of cols) if (!have.has(c)) gaps.push(`DB の ${table} に、列 ${c} がない`);
  }
  const P = uses['ページのデータの項目']; const each = (label, rows) => { for (const k of P[label]) { const n = rows.filter((r) => !Object.hasOwn(r, k)).length; if (n) gaps.push(`ページのデータ「${label}」の ${rows.length} 件のうち ${n} 件に、項目 ${k} がない`); } };
  each('DATA_JSON の対象', result.pageDomains); each('DATA_JSON の目的', result.pageDomains.flatMap((d) => d.goals)); each('DATA_JSON の手順', result.pageDomains.flatMap((d) => d.goals.flatMap((g) => g.steps)));
  each('WORK_JSON', [result.work]); each('WORK_JSON の物', result.work.items); each('WORK_JSON の工程', result.work.phases); each('WORK_JSON の観点', result.work.views);
  each('VOCAB_JSON', [result.vocab]); each('VOCAB_JSON の軸', result.vocab.axes); each('ZIPS_JSON', [result.zips]);
  if (gaps.length) throw new Error(`ひな形が使うデータの項目が、そろっていない:\n${gaps.map((g) => `  - ${g}`).join('\n')}`);
  return { holes: holes.size, tables: Object.keys(uses['DB の表と列']).length, columns: Object.values(uses['DB の表と列']).reduce((a, c) => a + c.length, 0), keys: Object.values(P).reduce((a, c) => a + c.length, 0) };
}
export const embed = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

// ---- 一覧のページ ----
// 計算の部品に、DB から作った値を渡す。root は、スクリプトの部品と payload を読む agent-toolkit の写し
// videos は、目的と外部ツールの紹介動画の一覧。省くと、写しの goal-videos.json を読む
// linked は、一覧の出力の行(表 list_output)が、見本の行と結んだ最終出力の名前(スキル → 名前の一覧)。計算の部品は、見本があるかを、ファイルの名前の一致だけで見るので、行で結んだ出力は、見本がある物として扱う
export async function computeList(root, data, conf, videos = { ...goalVideos(root), ...toolVideos(root) }, linked = {}) {
  const mod = (p) => import(pathToFileURL(path.join(root, p)).href);
  const [goalScene, skillNames, downloadSets, setParts, catalogFacets, guide] = await Promise.all(['scripts/goal-scene.mjs', 'scripts/check-skill-names.mjs', 'scripts/download-sets.mjs', 'scripts/set-parts.mjs', 'scripts/catalog-facets.mjs', 'payload/skill-factory/.claude/skills/generating-skill-guide/scripts/generate-guide.mjs'].map(mod));
  return compute({ data, conf, videos, root, payload: path.join(root, 'payload'), goalScene, skillNames, downloadSets, setParts, catalogFacets, chatRowsWithoutSample: (dir) => guide.chatRowsWithoutSample(dir)?.filter((name) => !linked[path.basename(dir)]?.includes(name)) ?? null });
}
// 見本をあとで読む形にするための、list.js の差し替え。見本の中身は、最初に開くときに 見本.js から読む
const LAZY = `
/* 見本の中身は、最初に見本を開くときに、別のファイル 見本.js から読む。<script> で読むので、ファイルを直接開いたとき(file://)も動く */
var samplesLoaded = false, samplesWaiting = null;
function loadSamples(done) {
  if (samplesLoaded) { done(); return; }
  if (samplesWaiting) { samplesWaiting.push(done); return; }
  samplesWaiting = [done];
  var s = document.createElement("script"); s.src = document.documentElement.getAttribute("data-samples");
  s.onload = function () { var all = window.__SAMPLES || {}; Object.keys(all).forEach(function (k) { SAMPLES[k] = all[k]; }); samplesLoaded = true; var w = samplesWaiting; samplesWaiting = null; w.forEach(function (f) { f(); }); };
  s.onerror = function () { samplesWaiting = null; window.alert("見本のファイルを読めませんでした。ページと同じ場所に 見本.js があるかを確かめてください。"); };
  document.head.appendChild(s);
}
function preview(x) { loadSamples(function () { previewNow(x); }); }
function saveGoal() { loadSamples(saveGoalNow); }
`;
export function lazyListJs(js) {
  const rep = (a, b) => { if (js.split(a).length !== 2) throw new Error(`list.js の「${a}」が 1 か所でない`); js = js.replace(a, b); };
  rep('function preview(x) {', 'function previewNow(x) {'); rep('function saveGoal() {', 'function saveGoalNow() {');
  return js + LAZY;
}
// 公開用のひな形は、同じひな形の <style> と <script> の組を、別のファイルを読む要素に置き換えたもの
export function publicTemplate(shared = '共通') {
  let t = LIST_TEMPLATE; const rep = (a, b) => { if (t.split(a).length !== 2) throw new Error(`ひな形の「${a.slice(0, 30)}」が 1 か所でない`); t = t.replace(a, b); };
  rep('<style>\n{{LIST_CSS}}</style>', `<link rel="stylesheet" href="一覧/list.css">`);
  rep('<style>\n{{SAMPLE_VIEWER_CSS}}\n</style>', `<link rel="stylesheet" href="${shared}/sample-viewer.css">`);
  rep('<script>\n{{ZIP_ASSEMBLE_JS}}\n</script>', `<script src="一覧/zip-assemble.js"></script>`);
  rep('<script>\n{{FACET_SEARCH_JS}}\n</script>', `<script src="一覧/facet-search.js"></script>`);
  rep('<script>\n{{SAMPLE_VIEWER_JS}}\n</script>', `<script src="${shared}/sample-viewer.js"></script>`);
  rep('<script>\n{{LIST_JS}}</script>', `<script src="一覧/list.js"></script>`);
  rep('<html lang="ja">', '<html lang="ja" data-samples="一覧/見本.js">');
  return t;
}
// mode: '1 ファイル' は、今のページと同じ形。'公開' は、CSS、JS、見本を別のファイルにする
export function buildList(result, parts, mode, shared = '共通') {
  const base = { SCENE_SYMBOLS: result.SCENE_SYMBOLS, VMAP: result.VMAP, ALL_PHASE_BUTTON: result.ALL_PHASE_BUTTON, BAND_PHASE_BUTTONS: result.BAND_PHASE_BUTTONS, DATA_JSON: embed(result.pageDomains), WORK_JSON: embed(result.work), VOCAB_JSON: embed(result.vocab), ZIPS_JSON: embed(result.zips) };
  if (mode === '1 ファイル') return { files: { 'スキルと規約の一覧.html': fill(LIST_TEMPLATE, { ...base, LIST_CSS: parts.LIST_CSS, SAMPLE_VIEWER_CSS: parts.SAMPLE_VIEWER_CSS, SAMPLES_JSON: embed(result.samples), ZIP_ASSEMBLE_JS: parts.ZIP_ASSEMBLE_JS, FACET_SEARCH_JS: parts.FACET_SEARCH_JS, SAMPLE_VIEWER_JS: parts.SAMPLE_VIEWER_JS, LIST_JS: parts.LIST_JS }) } };
  const t = publicTemplate(shared);
  // 最初に読むのは、見本があるかどうかの値だけ。中身(html と text)は 見本.js に置く
  const index = Object.fromEntries(Object.entries(result.samples).map(([k, v]) => [k, { html: v.html }]));
  return { files: { 'スキルと規約の一覧.html': fill(t, { ...base, SAMPLES_JSON: embed(index) }), '一覧/list.css': parts.LIST_CSS, '一覧/list.js': lazyListJs(parts.LIST_JS), '一覧/zip-assemble.js': parts.ZIP_ASSEMBLE_JS, '一覧/facet-search.js': parts.FACET_SEARCH_JS, '一覧/見本.js': `window.__SAMPLES = ${embed(result.samples)};\n`,
    [`${shared}/sample-viewer.css`]: parts.SAMPLE_VIEWER_CSS + '\n', [`${shared}/sample-viewer.js`]: parts.SAMPLE_VIEWER_JS + '\n' } };
}

// ---- guide.html ----
export const GUIDE_ASSETS = ['skill-output.css', 'guide.css', 'sample-viewer.css', 'skill-output-theme.js', 'sample-viewer.js', 'guide.js'];
const holeOf = (f) => `{{${f.toUpperCase().replace(/[^A-Z]/g, '_')}}}`;
// generate-guide.mjs が作った guide.html から、共通の部品を穴にしたひな形を作る。assets は、部品の名前と中身
export function guideTemplate(html, assets) {
  let t = html; const found = [];
  for (const f of GUIDE_ASSETS) { const tag = f.endsWith('.css') ? 'style' : 'script'; const block = `<${tag}>${assets[f]}</${tag}>`; if (t.split(block).length === 2) { t = t.replace(block, holeOf(f)); found.push(f); } }
  return { template: t, found };
}
// mode: '1 ファイル' は、部品を中に埋める(zip で配る形)。'公開' は、共通のファイルを読む
export function buildGuide(template, assets, mode, shared) {
  let out = template;
  for (const f of GUIDE_ASSETS) { const tag = f.endsWith('.css') ? 'style' : 'script'; if (!out.includes(holeOf(f))) continue;
    out = out.replace(holeOf(f), () => (mode === '1 ファイル' ? `<${tag}>${assets[f]}</${tag}>` : tag === 'style' ? `<link rel="stylesheet" href="${shared}/${f}">` : `<script src="${shared}/${f}"></script>`)); }
  return out;
}
export function writeFiles(dir, files) {
  for (const [rel, body] of Object.entries(files)) { const to = path.join(dir, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, body); }
}
