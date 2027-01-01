#!/usr/bin/env node
// 目的: payload のスキルと規約から、zip の部品と、セットごとの部品の表と、ダウンロードのページを作る。
//   部品は、共通のフォルダ、スキル 1 本、ツール 1 つ、規約 1 つ、フォルダの一式ごとに 1 つだけ置く。ページは、選んだセットの部品を、zip-assemble.js で 1 つの zip に組み立てて保存させる。
//   公式のプラグインは配らず、公式のページと入れ方の 1 行を出す。
//   スキルは、同じ 1 つのプラグイン(download-sets.mjs の KIT)のフォルダを持つ。複数のスキルが同じ中身で持つファイルとツールは、
//   shared/<版>/ に 1 つだけ置く。スクリプトのテストと、見本を作り直すスクリプトは配らない。版は共通の中身から決まるので、中身の違う zip を後から入れても、前に入れたスキルは前の版を読み続ける。
// 使い方: node scripts/build-downloads.mjs [--check] [--out <フォルダ>]
//   --check: 書かずに、今の zip かページが、payload から作ったものと違えば終了コード 1 で終わる
//   --out <フォルダ>: 確かめ用に、zip にする前のフォルダも書き出す
// 読むもの: payload/*/.claude/skills/ のスキル、payload/skills/LICENSE、catalog/データ/目的.json と 物.json、scripts/skill-catalog.json、payload/*/.claude/rules/ の規約、scripts/download-tools/(一緒に配るツール)
// 書くもの: payload/downloads/parts/<部品の名前>.zip、payload/downloads/parts.json(セットごとの部品の表)、payload/スキルのダウンロード.html
// 終了コード: 0 は成功。1 は、--check で違いがあるか、組み立てたあとに切れた参照か、外したツールの準備の文の残りか、同梱のツールとスキルの版の違いがある
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { FOLDERS, KIT, PLUGINS, folderOpen } from './download-sets.mjs';
import { labelOf, pluginsOf, rulesOf } from './set-parts.mjs';
import { parse } from './download-tools/acorn/dist/acorn.js';

const { command, plan } = createRequire(import.meta.url)('./zip-assemble.js');
const ROOT = path.resolve(import.meta.dirname, '..');
const TOOLS = 'scripts/download-tools';
const PAGE = 'payload/スキルのダウンロード.html';
const HERE_MARK = '<SKILL.md があるフォルダ>';
const problems = [];

const read = (rel) => fs.readFileSync(path.join(ROOT, rel));
const readJson = (rel) => JSON.parse(read(rel).toString());
// 公開のコマンドは、写したファイルを git add する前にこのスクリプトを呼ぶので、まだ追加していないファイルも読む
const listFiles = (dir) => new Map([...new Set(execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', dir], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 })
  .split('\0'))].filter((f) => f && fs.existsSync(path.join(ROOT, f))).sort().map((f) => [f.slice(dir.length + 1), read(f)]));
const hash = (body) => crypto.createHash('sha256').update(body).digest('hex');

// ---- 目的とスキル ----
const skillAt = new Map(readJson('scripts/skill-catalog.json').folders.flatMap((f) => f.skills.map((s) => [s.name, { dir: `payload/${f.dir}/.claude/skills/${s.name}`, ja: s.ja }])));
const goals = new Map(readJson('catalog/データ/目的.json').goals.map((g) => [g.name, g]));
const sets = PLUGINS.map((p) => {
  const goal = goals.get(p.goal);
  if (!goal) { console.error(`download-sets.mjs の「${p.goal}」という目的が、目的.json にない`); process.exit(1); }
  return { ...p, line: goal.line, skills: [...new Set(goal.flow.map((x) => (typeof x === 'string' ? x : x.s)).filter((s) => skillAt.has(s)))] };
});
const originals = new Map([...new Set(sets.flatMap((s) => s.skills))].sort().map((n) => [n, listFiles(skillAt.get(n).dir)]));
// スキルを作る人だけが使うファイルは配らない。スクリプトのテスト、テストの題材から見本を作り直す make-sample.mjs、出力の見本(samples/)、guide.html を作るときの材料(assets/guide/)。スキルが動くときに読むファイルを外していれば、checkRefs が止める
const isDev = (rel) => /^(scripts\/(tests\/|make-sample\.mjs$)|samples\/|assets\/guide\/)/.test(rel);
// スキルごとのツールを全部同梱するスキルは、準備の手順(dropPrep が外す)だけが使うファイルも配らない
const ownTools = (m) => [...m.get('SKILL.md').toString().matchAll(/^\| ([^|]+) \| スキルごとのツール \|/gm)].map((x) => x[1].trim());
const isPrep = (rel, m) => /^(scripts\/check-tools\.mjs|assets\/tools\.package\.json)$/.test(rel) && ownTools(m).every((t) => fs.existsSync(path.join(ROOT, TOOLS, t, 'package.json')));
// 共通のフォルダ(スキルの隣の 共通/)を読むスキルは、書き換えずに、共通のフォルダと一緒に配る。テストと、見本を書く 見本を作る.mjs を外す
const COMMON = '共通'; const COMMON_DIR = `payload/skills/.claude/skills/${COMMON}`;
const commonFiles = fs.existsSync(path.join(ROOT, COMMON_DIR)) ? new Map([...listFiles(COMMON_DIR)].filter(([rel]) => !/^scripts\/((shared\/)?tests\/|見本を作る\.mjs$)/.test(rel.normalize("NFC")))) : new Map();
// 隣の 共通/ が、配る共通のフォルダと同じ中身のスキルだけを、書き換えずに配る。ほかの配布フォルダ(skill-factory)のスキルも同じ
const sameCommon = (dir) => { const at = `${dir}/${COMMON}`; if (at === COMMON_DIR) return true; if (!fs.existsSync(path.join(ROOT, at))) return false;
  const m = listFiles(at); return [...commonFiles].every(([rel, body]) => m.get(rel)?.equals(body)); };
const plain = new Set([...originals].filter(([n, m]) => commonFiles.size && sameCommon(path.dirname(skillAt.get(n).dir)) && [...m].some(([rel, body]) => /\.(md|mjs|js)$/.test(rel) && body.includes(`../${COMMON}/`))).map(([n]) => n));
const plainFiles = new Map([...plain].map((n) => [n, new Map([...originals.get(n)].filter(([rel]) => !isDev(rel)))]));
const files = new Map([...originals].filter(([n]) => !plain.has(n)).map(([n, m]) => [n, new Map([...m].filter(([rel]) => !isDev(rel) && !isPrep(rel, m)))]));

// ---- スクリプトの構文 ----
// テストの題材のアプリのファイルは、スキルのスクリプトではないので、そのまま配る
const isScript = (rel) => /^scripts\/.*\.(mjs|js)$/.test(rel) && !/\/(\.fixtures|sample-app|fixtures)\//.test(rel);
const parseAs = (text, sourceType) => parse(text, { ecmaVersion: 'latest', sourceType, allowHashBang: true, allowReturnOutsideFunction: true });
const cache = new Map();
// スクリプトの中の、相対パスの import と require と URL、node:path の読み込み、パスらしい文字列、組み立てたパスの有無を集める
function scan(body, rel) {
  const key = hash(body) + path.extname(rel);
  if (cache.has(key)) return cache.get(key);
  const text = body.toString(); let esm = rel.endsWith('.mjs'); let tree;
  // import を書いた .js は、Node.js と同じく ESM として読む
  try { tree = parseAs(text, esm ? 'module' : 'commonjs'); } catch (e) { if (esm) throw new Error(`${rel}: ${e.message}`); esm = true; tree = parseAs(text, 'module'); }
  const found = { refs: [], paths: [], strings: [], dirs: [], urls: [], dynamic: false, esm };
  const requires = new Set(['require']);
  const isRequire = (c) => (c.type === 'Identifier' && requires.has(c.name)) || (c.type === 'CallExpression' && c.callee.name === 'createRequire')
    || (c.type === 'MemberExpression' && c.property.name === 'resolve' && isRequire(c.object));
  const BASE = /^(HERE|here|__dirname|SKILL\w*|skill|skillDir|ASSETS|REF\w*|SCRIPTS?)$/;
  const isBase = (n) => (n.type === 'Identifier' ? BASE.test(n.name) : n.type === 'CallExpression' && /import\.meta|__dirname|__filename/.test(text.slice(n.start, n.end)));
  const source = (n) => {
    if (n?.type !== 'Literal' || typeof n.value !== 'string') return;
    if (n.value === 'node:path' || n.value === 'path') found.paths.push(n);
    else if (/^\.\.?\//.test(n.value)) found.refs.push(n);
  };
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (/^(Import|ExportNamed|ExportAll)Declaration$|^ImportExpression$/.test(n.type)) source(n.source);
    if (n.type === 'VariableDeclarator' && n.init?.type === 'CallExpression' && n.init.callee.name === 'createRequire' && text.slice(n.init.start, n.init.end).includes('import.meta.url')) requires.add(n.id.name);
    if (n.type === 'CallExpression' && isRequire(n.callee)) source(n.arguments[0]);
    if (n.type === 'NewExpression' && n.callee.name === 'URL' && /import\.meta\.url/.test(text.slice(n.start, n.end))) { if (n.arguments[0].type === 'Literal') source(n.arguments[0]); else { found.dynamic = true; found.urls.push(n); } }
    if (n.type === 'CallExpression' && /^(join|resolve)$/.test(n.callee.property?.name ?? n.callee.name ?? '') && n.arguments[0] && isBase(n.arguments[0])
      && n.arguments.slice(1).some((a) => a.type !== 'Literal')) found.dynamic = true;
    if (n.type === 'TemplateLiteral' && n.expressions[0] && n.quasis[0].value.raw === '' && isBase(n.expressions[0]) && n.expressions.length > 1) { found.dynamic = true; found.dirs.push(n.quasis[1].value.cooked.replace(/^\//, '')); }
    if (n.type === 'Literal' && typeof n.value === 'string') found.strings.push(n.value);
    for (const k in n) if (k !== 'start' && k !== 'end') walk(n[k]);
  };
  walk(tree);
  cache.set(key, found); return found;
}

// ---- 共通のファイル ----
// 中身が同じスキルが一番多い版を共通にする。共通のファイルが読む先も、同じスキルの組で共通のときだけ移す。スキルごとに中身の違うファイルを読むものは、各スキルに残す
function decideShared() {
  // テンプレートの文字列で組み立てて読むフォルダのファイルは、共通のフォルダを見る path を通らないので、そのスキルに残す
  const kept = new Map([...files].map(([skill, m]) => [skill, [...m].filter(([rel]) => isScript(rel)).flatMap(([rel, body]) => scan(body, rel).dirs.map((d) => path.posix.join(path.posix.dirname(rel), d)))]));
  const versions = new Map();
  for (const [skill, m] of files) for (const [rel, body] of m) {
    if (kept.get(skill).some((d) => rel.startsWith(d))) continue;
    if (rel === 'SKILL.md' || rel === 'guide.html' || /^assets\/guide\/|^samples\//.test(rel)) continue;
    const v = versions.get(rel) ?? versions.set(rel, new Map()).get(rel); const h = hash(body);
    v.set(h, [...(v.get(h) ?? []), skill]);
  }
  const shared = new Map();
  for (const [rel, v] of versions) { const best = [...v.values()].sort((a, b) => b.length - a.length || (a[0] < b[0] ? -1 : 1))[0]; if (best.length > 1) shared.set(rel, new Set(best)); }
  const reads = (rel) => {
    const [skill] = shared.get(rel); const own = files.get(skill); const body = own.get(rel);
    if (isScript(rel)) {
      const s = scan(body, rel);
      if (s.dynamic) return ['SKILL.md'];
      const names = new Set(s.strings.map((x) => path.posix.basename(x)));
      return [...s.refs.map((n) => path.posix.join(path.posix.dirname(rel), n.value)).filter((f) => own.has(f)), ...[...own.keys()].filter((f) => names.has(path.posix.basename(f)) && f !== rel)];
    }
    return [];
  };
  // 文書が指すファイル。<SKILL.md があるフォルダ>/ を付けずに指すものは hard(共通でなければ、文書も共通にしない)、付けて指すだけのものは soft
  const mentions = (rel) => {
    const skills = [...shared.get(rel)]; const t = files.get(skills[0]).get(rel).toString();
    const all = [...new Set(skills.flatMap((s) => [...files.get(s).keys()]))].filter((f) => f !== rel && f !== 'SKILL.md' && t.includes(f));
    const hard = all.filter((f) => t.split(`${HERE_MARK}/${f}`).join('').includes(f));
    return { hard, soft: all.filter((f) => !hard.includes(f)) };
  };
  const needs = new Map([...shared.keys()].map((rel) => [rel, rel.endsWith('.md') ? mentions(rel) : { hard: reads(rel), soft: [] }]));
  for (let again = true; again;) {
    again = false;
    for (const [rel, skills] of shared) {
      const { hard, soft } = needs.get(rel);
      if (hard.some((f) => !shared.has(f) || [...skills].some((s) => !shared.get(f).has(s)))) { shared.delete(rel); again = true; continue; }
      // 共通の文書の参照の書き換え先は 1 つなので、指すファイルを共通にするスキルと、自分で持つスキルが混ざるときは、共通にするスキルの側だけで文書を共通にする
      for (const f of soft) {
        const now = [...shared.get(rel)]; const use = now.filter((s) => shared.get(f)?.has(s));
        if (use.length === 0 || use.length === now.length) continue;
        if (use.length > 1) shared.set(rel, new Set(use)); else shared.delete(rel);
        again = true; if (!shared.has(rel)) break;
      }
    }
  }
  return shared;
}
const shared = decideShared();

// ---- 一緒に配るツール ----
const toolFiles = listFiles(TOOLS);
const toolNeeds = (name, seen = new Set()) => {
  if (seen.has(name)) return seen;
  if (!toolFiles.has(`${name}/package.json`)) { problems.push(`ツール ${name} が ${TOOLS}/ にない`); return seen; }
  seen.add(name);
  Object.keys(JSON.parse(toolFiles.get(`${name}/package.json`)).dependencies ?? {}).forEach((d) => toolNeeds(d, seen)); return seen;
};
const toolsOf = (skill) => (plain.has(skill) ? [] : [...new Set(ownTools(files.get(skill)))]);
const isKept = (tool) => !toolFiles.has(`${tool}/package.json`);
// zip では準備の手順を外して同梱のツールを使うので、スキルが書いた版と違う版では、確かめていない版で動くことになる
for (const [skill, m] of files) for (const [, tool, version] of m.get('SKILL.md').toString().matchAll(/^\| ([^|]+) \| スキルごとのツール \| ([^|]+) \|/gm)) {
  if (isKept(tool.trim())) continue;
  const bundled = JSON.parse(toolFiles.get(`${tool.trim()}/package.json`)).version;
  if (bundled !== version.trim()) problems.push(`${skill}: ツール ${tool.trim()} の版が、SKILL.md では ${version.trim()}、${TOOLS}/ では ${bundled}。どちらかに合わせて、同じ版にする`);
}

// 共通のファイルは、スキルのフォルダになければ shared/ を見る path を通して読む
const SHIM = `'use strict';
// 目的: node:path の代わりに読む部品。スキルのフォルダの中を指すパスのうち、そこになく、共通のフォルダにあるものだけを、共通のフォルダのパスにする
const fs = require('node:fs');
const path = require('node:path');
const url = require('node:url');
const SHARED = __dirname;
const SKILLS = path.resolve(SHARED, '../../skills') + path.sep;
function at(p) {
  if (!p.startsWith(SKILLS) || fs.existsSync(p)) return p;
  const rest = p.slice(SKILLS.length).split(path.sep).slice(1);
  const other = rest.length ? path.join(SHARED, ...rest) : p;
  return rest.length && fs.existsSync(other) ? other : p;
}
// new URL(名前, import.meta.url) は path を通らないので、組み立て時にこの関数で包む
const skillUrl = (u) => url.pathToFileURL(at(url.fileURLToPath(u)));
module.exports = { ...path, join: (...a) => at(path.join(...a)), resolve: (...a) => at(path.resolve(...a)), skillUrl };
`;
const SHIM_ESM = `// 目的: skill-path.cjs を、import で読めるようにする
import p from './skill-path.cjs';
export default p;
export const { basename, delimiter, dirname, extname, format, isAbsolute, join, normalize, parse, posix, relative, resolve, sep, skillUrl, toNamespacedPath, win32 } = p;
`;
const VERSION = hash([SHIM, SHIM_ESM, ...[...shared.keys()].sort().flatMap((rel) => [rel, hash(files.get([...shared.get(rel)][0]).get(rel))]), ...[...toolFiles].flatMap(([rel, b]) => [rel, hash(b)])].join('\n')).slice(0, 8);
const SHARED_MARK = `${HERE_MARK}/../../shared/${VERSION}`;
const sharedOf = (skill) => new Set([...shared].filter(([, s]) => s.has(skill)).map(([rel]) => rel));

// ---- スキルの側の書き換え ----
function rewriteScript(body, rel, mine) {
  const s = scan(body, rel); let text = body.toString();
  const dir = path.posix.dirname(rel); const up = `${'../'.repeat(dir.split('/').length + 2)}shared/${VERSION}/`;
  const edits = [];
  for (const n of s.refs) { const f = path.posix.join(dir, n.value); if (mine.has(f)) edits.push([n, `'${up + f}'`]); }
  // 共通のファイルかツールのパスを組み立てるスクリプトだけ、共通のフォルダも見る path を使う
  const names = new Set([...mine].flatMap((f) => [path.posix.basename(f), path.posix.dirname(f).split('/').pop()]));
  const looks = s.dynamic || s.strings.some((x) => /\.tools|node_modules/.test(x) || names.has(path.posix.basename(x)));
  if (looks) for (const n of s.paths) edits.push([n, `'${up}${s.esm ? 'skill-path.mjs' : 'skill-path.cjs'}'`]);
  for (const n of s.urls) edits.push([n, `__skillUrl(${text.slice(n.start, n.end)})`]);
  for (const [n, to] of edits.sort((a, b) => b[0].start - a[0].start)) text = `${text.slice(0, n.start)}${to}${text.slice(n.end)}`;
  // import は先に読まれるので、置く行はファイルの先頭(#! の行の後)でよい
  if (s.urls.length) text = text.replace(/^(#!.*\n)?/, (m) => `${m}import { skillUrl as __skillUrl } from '${up}skill-path.mjs';\n`);
  return text;
}
// 文書の参照は、AI がファイルを読むツールで読む文書でも通じるように、SKILL.md があるフォルダからの場所で書く
function rewriteDoc(text, mine) {
  for (const f of mine) {
    text = text.split(`${HERE_MARK}/${f}`).join(`${SHARED_MARK}/${f}`);
    text = text.replace(new RegExp(`(?<![\\w/>.-])${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.-]*\\w)`, 'g'), () => `${SHARED_MARK}/${f}`);
  }
  return text;
}

// ---- 一緒に配るツールの準備の文を外す ----
// スキルごとの言い回しの直し。[スキル, 前の文, 後の文]。前の文がなければ、スキルが直されて合わなくなったので、失敗で終わる
const WORDING = [
  ['running-skill-verification', '前提ツールの質問(step 1-3)、', ''],
  ['setting-up-e2e-test-harness', '- step 1-3、5-21 は「やめる」', '- step 5-21 は「やめる」'],
  ['setting-up-e2e-test-harness', '- step 1-3、2-2、3-2、', '- step 2-2、3-2、'],
  ['setting-up-design-md-lint-hook', '  - PC に入れるのは、前提ツールの表のツールだけとする。\n', ''],
  ['reporting-repository-design-inventory', 'と、一時フォルダの中間成果物と、ツールのフォルダの中身だけとする', 'と、一時フォルダの中間成果物だけとする'],
  ['generating-e2e-users-template', '(まだないときだけ)と、ツールのフォルダだけとする', '(まだないときだけ)だけとする'],
  ['generating-design-decision-record', 'ツールのフォルダは、スキルのフォルダの直下の `.tools/` とする。', ''],
  ['designing-business-flow-test-scenarios', 'step 1-3 のインストールの確認と、', ''],
  ['checking-ui-against-design-md', 'の下のファイルと、ツールのフォルダの下のファイルだけとする', 'の下のファイルだけとする'],
  ['checking-ui-against-design-md', 'とプロジェクトのフォルダと、step 1-2 の「ツールのフォルダのパス」とし、', 'とプロジェクトのフォルダとし、'],
  ['automating-e2e-test-execution', 'と工程と、step 1-2 で決めた「ツールのフォルダのパス」の 3 つとする(最終出力の表の行「ツールのフォルダ」の見分け方が、`<ツールのフォルダのパス>` を持つため)。', 'と工程の 2 つとする。'],
];
const PREP_LEFT = /ツールのフォルダ|前提ツールの(表|準備|すべて)|(?<![\d-])1-[234](?![\d-])/;
const toolsLeft = (text) => text.replace(/<script[\s\S]*?<\/script>/g, '').split('\n').filter((l) => PREP_LEFT.test(l));

function dropPrep(skill, rel, text) {
  const tools = toolsOf(skill); const bundled = tools.filter((t) => !isKept(t));
  if (!bundled.length) return text;
  // ほかのツールも入れるスキルは、自分のフォルダに入れたツールを先に読む。一緒に配るツールの行だけを外すと、そこに見つからないので、準備の手順は元のまま残す
  if (bundled.length < tools.length) return text;
  if (rel === 'SKILL.md') {
    const always = [...text.matchAll(/^\| ([^|]+) \| 前提 \|/gm)].map((m) => m[1].trim()).filter((t) => t !== 'npm' || /^\| npm \| 前提 \|.*\| (?!1-4 \|)[^|]*\|$/m.test(text));
    text = text.replace(/^## 前提ツール[\s\S]*?(?=^## )/m, `## 前提ツール\n\nなし\n\nその場面に必ずあるツール: ${always.join('、')}\n\n`)
      .replace(/^### step 1-\d+ [^\n]*前提ツール[^\n]*\n[\s\S]*?(?=^##)/gm, '').replace(/^\| ツールのフォルダ \|.*\n/gm, '').replaceAll(' "ツールのフォルダのパス=<ツールのフォルダのパス>"', '');
    for (const [, from, to] of WORDING.filter(([s]) => s === skill)) { if (!text.includes(from)) problems.push(`${skill}: 直す前の文がない: ${from}`); text = text.replace(from, to); }
    text = text.replace(/^ *- `<ツールのフォルダ>` は、.*\n/gm, '').replace(/^\| 1 \|.*前提ツールの準備.*1-1 から 1-4 \|$/gm, (l) => l.replace('1-1 から 1-4', '1-1'));
  } else if (rel === 'guide.html') {
    text = text.replace(/<li><span class="num">1-[234]<\/span>.*?<\/li>/gs, '').replace(/<tr><td><code>check-tools\.mjs<\/code><\/td>(?:(?!<\/tr>).)*<\/tr>/gs, '')
      .replace('前の版のこのスキルがツールのフォルダに作った npm のキャッシュ .npm-cache があれば、消す', '前の版のこのスキルが作った npm のキャッシュ .npm-cache があれば、消す').replace(/<tr>(?:<td>[^<]*<\/td>)?<td>(?:不足している前提ツール|ツールのフォルダ<)(?:(?!<\/tr>).)*<\/tr>/gs, '');
  } else {
    text = text.replace(/^- (後の phase へ進んだときは、)?(前提ツールの|ツールのフォルダが、ある).*\n/gm, '').replace(/の番号が、1-1、1-2、1-3、1-4 のどれかである/g, 'の番号が、1-1 である')
      .replace('の番号が、1-1、1-2、1-3、1-4、1-5 のどれかである', 'の番号が、1-1、1-5 のどちらかである').replace('結果のフォルダ、一時フォルダ、ツールのフォルダのどれか', '結果のフォルダ、一時フォルダのどちらか');
  }
  text = text.replaceAll('の読み込みと前提ツールの準備', 'の読み込み');
  // ツールのフォルダのパスを後の step でも使う文は、共通のフォルダの場所に置き換える
  for (const l of toolsLeft(text)) problems.push(`${skill}/${rel}: 外したツールの準備の文が残る: ${l.match(new RegExp(`.{0,80}(?:${PREP_LEFT.source}).{0,80}`))[0]}`);
  return text;
}

// ---- スキルごとの、配る中身 ----
const built = new Map([...files].map(([skill, m]) => {
  const mine = sharedOf(skill); const out = new Map();
  for (const [rel, body] of m) {
    if (mine.has(rel)) continue;
    const prep = rel === 'SKILL.md' || rel === 'guide.html' || rel === 'assets/合格の条件.md';
    out.set(rel, isScript(rel) ? Buffer.from(rewriteScript(body, rel, mine)) : /\.md$/.test(rel) || prep ? Buffer.from(rewriteDoc(prep ? dropPrep(skill, rel, body.toString()) : body.toString(), mine)) : body);
  }
  return [skill, out];
}));
for (const [skill, m] of plainFiles) built.set(skill, m);
if (commonFiles.size) originals.set(COMMON, commonFiles);
const sharedBody = (rel) => { const [skill] = shared.get(rel); const body = files.get(skill).get(rel); return rel.endsWith('.md') ? Buffer.from(rewriteDoc(body.toString(), sharedOf(skill))) : body; };

// ---- 部品 ----
// 名前ごとの、部品の中身。同じ名前の部品が違う中身になるときは止める
const parts = new Map();
function part(name, files) {
  const key = [...files].map(([rel, body]) => rel + hash(body)).sort().join('\n');
  if (parts.has(name) && parts.get(name).key !== key) problems.push(`部品 ${name} の中身が 2 通りある`);
  parts.set(name, { files, key }); return name;
}
const under = (files, top) => new Map([...files].filter(([rel]) => rel.startsWith(`${top}/`)).map(([rel, body]) => [rel.slice(top.length + 1), body]));
const toolPart = (t) => part(`tool-${t.replace('@', '')}`, under(toolFiles, t));

// セットの部品の表。1 行は [部品の名前, 置く場所, 種類]
function buildSet(set) {
  const rows = []; const put = (name, at) => rows.push([name, `${KIT}/${at}`, 'スキル']);
  put(part('kit', new Map([['.claude-plugin/plugin.json', Buffer.from(`${JSON.stringify({ name: KIT, description: 'セットごとに入れられる、Claude Code のスキル', license: 'MIT' }, null, 2)}\n`)], ['LICENSE', read('payload/skills/LICENSE')]])), '');
  if (set.skills.some((s) => !plain.has(s))) {
    const base = `shared/${VERSION}`;
    put(part('shared', new Map([['skill-path.cjs', Buffer.from(SHIM)], ['skill-path.mjs', Buffer.from(SHIM_ESM)], ...[...shared.keys()].map((rel) => [rel, sharedBody(rel)])])), `${base}/`);
    const tools = new Set(); for (const s of set.skills) for (const t of toolsOf(s)) if (!isKept(t)) toolNeeds(t, tools);
    for (const t of tools) put(toolPart(t), `${base}/.tools/node_modules/${t}/`);
  }
  for (const s of set.skills) put(part(`skill-${s}`, built.get(s)), `skills/${s}/`);
  // 共通のフォルダを読むスキルは、自分の .tools/ からツールを読む。全部のツールを同じ版で同梱できるときだけ、そこに置いて、入れる手間をなくす
  for (const s of set.skills.filter((x) => plain.has(x))) {
    const need = [...built.get(s).get('SKILL.md').toString().matchAll(/^\| ([^|]+) \| スキルごとのツール \| ([^|]+) \|/gm)].map((m) => [m[1].trim(), m[2].trim()]);
    if (!need.length || !need.every(([n, v]) => toolFiles.has(`${n}/package.json`) && JSON.parse(toolFiles.get(`${n}/package.json`)).version === v)) continue;
    const names = new Set(); need.forEach(([n]) => toolNeeds(n, names));
    for (const t of names) put(toolPart(t), `skills/${s}/.tools/node_modules/${t}/`);
  }
  if (set.skills.some((s) => plain.has(s))) put(part('common', commonFiles), `skills/${COMMON}/`);
  const out = new Map(rows.flatMap(([name, at]) => [...parts.get(name).files].map(([rel, body]) => [`${set.name}/${at}${rel}`, body])));
  checkRefs(set, out);
  return { set, rows, files: out, before: set.skills.reduce((n, s) => n + originals.get(s).size, 0) };
}

// 組み立てたあとの import と、文書の中のパスが、zip の中のファイルを指すかを確かめる。元のスキルでも切れているものは数えない
// `まとめ.sql/<名前>.sql` は、まとめ.sql の中の、区切り「-- ■ <名前>.sql」の決まりを指す
function hasFile(files, p) {
  const i = p.indexOf('/まとめ.sql/'); if (i < 0) return files.has(p);
  return files.get(p.slice(0, i + 8))?.toString().includes(`-- ■ ${p.slice(i + 9)}\n`) ?? false;
}
function checkRefs(set, out) {
  const root = `${set.name}/${KIT}`;
  for (const [full, body] of out) {
    const rel = full.slice(root.length + 1); const [top, name, ...rest] = rel.split('/'); const inner = rest.join('/');
    const own = originals.get(top === 'skills' ? name : [...(shared.get(inner) ?? [])][0]);
    if (isScript(inner)) for (const n of scan(body, inner).refs) {
      const was = path.posix.join(path.posix.dirname(inner), n.value);
      if (!hasFile(out, path.posix.join(path.posix.dirname(full), n.value)) && (n.value.includes('/shared/') || own?.has(was))) problems.push(`${full}: ${n.value} がない`);
    }
    if (rel.endsWith('.md') && !rel.includes('/.tools/')) for (const s of top === 'skills' ? [name] : set.skills.filter((x) => shared.get(inner)?.has(x))) {
      for (const [, p] of body.toString().matchAll(/<SKILL\.md があるフォルダ>\/([^\s`"<>。、)]+\.[a-z]+)/g)) {
        // 共通のフォルダを読むスキルの部品は、スキルのフォルダにないファイルを、共通のフォルダの同じ場所から読む
        const inCommon = plain.has(s) && hasFile(commonFiles, p);
        if (!inCommon && !hasFile(out, path.posix.join(root, 'skills', s, p)) && (p.includes('/shared/') || originals.get(s).has(p))) problems.push(`${full}: ${p} がない`);
        const moved = p.match(/^\.\.\/\.\.\/shared\/[0-9a-f]+\/(.+)$/)?.[1];
        if (moved && out.has(path.posix.join(root, 'skills', s, moved))) problems.push(`${full}: ${s} が自分で持つ ${moved} の代わりに、共通のファイルを指す`);
      }
    }
  }
}

// 同じ中身から同じ zip を作るため、日付を固定する。名前は UTF-8 の印を付け、作った OS を Unix として、Mac の unzip でも Windows でも日本語の名前で展開されるようにする
function zip(files) {
  const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const locals = []; const centrals = []; let offset = 0;
  for (const [rel, body] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const name = Buffer.from(rel.normalize('NFC')); const data = zlib.deflateRawSync(body, { level: 9 });
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(0x0800, 2); head.writeUInt16LE(8, 4); head.writeUInt16LE(0, 6); head.writeUInt16LE(DATE, 8);
    head.writeUInt32LE(zlib.crc32(body), 10); head.writeUInt32LE(data.length, 14); head.writeUInt32LE(body.length, 18); head.writeUInt16LE(name.length, 22);
    const central = Buffer.alloc(14); central.writeUInt32LE(0o100644 * 0x10000, 6); central.writeUInt32LE(offset, 10);
    locals.push(Buffer.from('PK\x03\x04'), head, name, data);
    centrals.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 3]), head, central, name);
    offset += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(centrals); const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.size, 8); end.writeUInt16LE(files.size, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

// zip の中身の一覧(名前、CRC、展開後の大きさ、属性)。圧縮後の大きさと位置は、圧縮のライブラリの版と CPU で変わるので入れない
function entries(bytes) {
  const end = bytes.length - 22; const list = [];
  if (end < 0 || bytes.readUInt32LE(end) !== 0x06054b50) return null;
  for (let at = bytes.readUInt32LE(end + 16), n = bytes.readUInt16LE(end + 10); n > 0; n--) {
    const size = bytes.readUInt16LE(at + 28);
    list.push([bytes.toString('utf8', at + 46, at + 46 + size), bytes.readUInt32LE(at + 16), bytes.readUInt32LE(at + 24), bytes.readUInt32LE(at + 38)].join(' '));
    at += 46 + size + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  return list.join('\n');
}

// 今ある部品と中身が同じなら、今ある zip をそのまま使う。Mac とクラウドで圧縮の結果が違うので、使わないと、中身が同じでも作るたびに全部の zip が変わる
function keepSame(name, bytes) {
  const file = path.join(ROOT, `payload/downloads/parts/${name}.zip`);
  if (!fs.existsSync(file)) return bytes;
  const now = fs.readFileSync(file);
  const same = entries(now);
  return same !== null && same === entries(bytes) ? now : bytes;
}

const esc = (t) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
// ---- 規約と公式のプラグイン ----
const { folders } = readJson('scripts/skill-catalog.json'); const things = readJson('catalog/データ/物.json').items;
// フォルダを丸ごと入れる zip。中身は書き換えず、LICENSE だけを添える。
// 一式は自分のスキルを点検して直すので、check-guide.mjs が使う make-sample.mjs とテストの題材も配る
const folderSets = FOLDERS.map((f) => {
  if (!goals.has(f.goal)) { console.error(`download-sets.mjs の「${f.goal}」という目的が、目的.json にない`); process.exit(1); }
  const own = folders.find((x) => x.dir === f.dir);
  part(f.name, new Map([...listFiles(`payload/${f.dir}`), ['LICENSE', read('payload/skills/LICENSE')]]));
  return { ...f, skills: own.skills, rules: own.rules, rows: [[f.name, `${f.name}/`, '一式']] };
});
// 規約は、規約のフォルダ(1 ファイルだけの規約は、そのファイル)ごとに 1 つの部品にする
const rulePart = (r) => [...new Set([...r.files.keys()].map((rel) => rel.split('/')[0]))].map((top) => [part(`rules-${path.basename(top, '.md')}`, new Map([...r.files].filter(([rel]) => rel.split('/')[0] === top).map(([rel, abs]) => [rel, fs.readFileSync(abs)]))), 'rules/', '規約']);
const list = sets.map(buildSet);
// ページに出すセット。スキル、公式のプラグイン、規約のどれかを持つ目的を、目的.json の順に並べる
const cards = [...goals.values()].map((g) => {
  const b = list.find((x) => x.set.goal === g.name); const folder = folderSets.find((f) => f.goal === g.name); const rules = rulesOf(g, folders, path.join(ROOT, 'payload'));
  return { goal: g, set: b?.set, plugins: pluginsOf(g, things), rules, folder, zip: b?.set.name ?? folder?.name ?? rules?.id, parts: [...(b?.rows ?? []), ...(folder?.rows ?? []), ...(rules ? rulePart(rules) : [])] };
}).filter((p) => p.parts.length || p.plugins.length);
const partZips = new Map([...parts].map(([name, p]) => [name, keepSame(name, zip(p.files))]));
// 部品の値は [大きさ, 版]。版は中身から決まり、ページは、前に読んだ古い部品を使わないために、部品の URL に付ける
const table = { parts: Object.fromEntries([...partZips].map(([name, bytes]) => [name, [bytes.length, hash(entries(bytes)).slice(0, 8)]])), sets: Object.fromEntries(cards.filter((p) => p.parts.length).map((p) => [p.goal.name, { zip: p.zip, parts: p.parts }])) };

const mb = (n) => (n < 100000 ? `${Math.ceil(n / 1000)} KB` : `${(n / 1e6).toFixed(1)} MB`);
const place = (p) => { const x = plan([table.sets[p.goal.name]], ['スキル', '一式', '規約']); return `<p class="so-sub">Mac(ターミナル)</p>
<pre>${esc(command(x.name, x.has, false))}</pre>
<p class="so-sub">Windows(PowerShell)</p>
<pre>${esc(command(x.name, x.has, true))}</pre>`; };
const sizeOf = (p) => plan([table.sets[p.goal.name]], ['スキル', '一式', '規約']).parts.reduce((n, [name]) => n + table.parts[name][0], 0);
const howTo = (steps) => `<details>
<summary>入れ方</summary>
<ol>
${steps.map((s) => `<li>${s}</li>`).join('\n')}
</ol>
</details>`;
const pluginPart = (p) => `<h3>公式のプラグイン ${esc(p.id)}</h3>
<p>${esc(p.ja)}ための、Anthropic の公式のプラグインです。Claude Code で次の 1 行を実行して入れます。</p>
<pre>${esc(p.install)}</pre>
<p><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">公式のページを開く</a></p>`;
const skillPart = (set) => `<h3>スキル ${set.skills.length} 本</h3>
<ul>
${set.skills.map((n) => `<li><b>${esc(skillAt.get(n).ja)}</b><br><span class="so-sub">/${KIT}:${n}</span></li>`).join('\n')}
</ul>
<p class="so-sub">先に要るもの: ${esc(set.needs)}</p>`;
const folderPart = (f) => `<h3>フォルダの一式</h3>
<p>要件定義からテストの実行までを続けて進めるための、スキル ${f.skills.length} 本、規約 ${f.rules.length} 本、hook、確認と承認の画面が入った作業フォルダです。分けずに、このフォルダで Claude Code を起動して使います。</p>
<p class="so-sub">先に要るもの: ${esc(f.needs)}</p>`;
const rulesPart = (r) => `<h3>規約 ${r.ja.length} 本</h3>
<ul>
${r.ja.map((n) => `<li><b>${esc(n)}</b></li>`).join('\n')}
</ul>`;
const getPart = (p) => `<button type="button" class="so-btn-primary dl" data-set="${esc(p.goal.name)}">「${esc(labelOf(p.goal.name))}」のセットをダウンロード</button>
<p class="so-sub" role="status">${esc(p.zip)}.zip(${mb(sizeOf(p))})</p>
${howTo(['上のボタンで zip を保存します。', `保存した zip を展開して、決まったフォルダに置きます。
${place(p)}`, ...(p.folder ? [`置いたフォルダで Claude Code を起動します。
<pre>${esc(folderOpen(p.folder.name))}</pre>`, `作りたいスキルを送ります。
<pre>${esc(p.folder.ask)}</pre>`] : p.set ? [`Claude Code を開き直して、最初の依頼を送ります。
<pre>${esc(p.set.ask)}</pre>`] : ['Claude Code を開き直します。'])])}`;
// 流れにあるが、まだ配っていない自作のスキルの本数
const left = (p) => (p.set || p.folder ? 0 : p.goal.flow.filter((x) => skillAt.has(typeof x === "string" ? x : x.s)).length);
const card = (p) => `<section class="so-card item">
<h2>「${esc(labelOf(p.goal.name))}」のセット${left(p) ? "の規約" : ""}</h2>
<p><b>${esc(p.goal.name)}</b></p>
<p>${esc(p.goal.line)}</p>
${left(p) ? `<p class="so-sub">スキル ${left(p)} 本は、まだ配っていません。</p>\n` : ""}${[...p.plugins.map(pluginPart), p.set && skillPart(p.set), p.folder && folderPart(p.folder), p.rules && rulesPart(p.rules), p.parts.length && getPart(p)].filter(Boolean).join('\n')}
</section>`;

const page = () => `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>スキルと規約のダウンロード</title>
<style>
${read(commonFiles.has('assets/skill-output.css') ? `${COMMON_DIR}/assets/skill-output.css` : 'payload/skills/.claude/skills/generating-specification-ledger/assets/skill-output.css')}
main { max-width: 720px; margin: 0 auto; padding: var(--so-space-3xl) var(--so-space-lg); }
.item { margin-top: var(--so-space-2xl); }
.item h2 { margin: 0; }
.item h3 { margin: var(--so-space-2xl) 0 var(--so-space-sm); }
.item ul, .item ol { padding-left: 1.5em; }
.item li { margin-bottom: var(--so-space-sm); overflow-wrap: anywhere; }
.item li p { margin: var(--so-space-sm) 0 var(--so-space-xs); }
.item details { margin-top: var(--so-space-lg); }
.item summary { cursor: pointer; }
.dl { display: inline-flex; align-items: center; text-decoration: none; }
pre { margin: 0; padding: var(--so-space-md); overflow-x: auto; font: var(--so-text-code)/var(--so-leading-code) var(--so-mono); background: var(--so-code); border-radius: var(--so-radius-sm); }
code { font-family: var(--so-mono); font-size: var(--so-text-code); }
</style>
</head>
<body>
<main>
<h1>スキルと規約のダウンロード</h1>
<p>Claude Code のスキルと規約を、セットごとに入れられます。2 つ以上のセットをまとめて入れるときは、<a href="スキルと規約の一覧.html">スキルと規約の一覧</a>で選びます。</p>
<p>フォルダの一式のセットを除いて、どのセットのスキルも、スキルの置き場所の <code>${KIT}</code> のフォルダに入ります。2 つ以上入れても、共通のファイルは 1 つにまとまります。フォルダは、分けずにそのまま置いてください。</p>
${cards.map(card).join('\n')}
</main>
<script>
${read('scripts/zip-assemble.js')}
var T = ${JSON.stringify(table).replaceAll('<', '\\u003c')};
document.querySelectorAll('[data-set]').forEach(function (b) {
  var say = b.nextElementSibling, was = say.textContent;
  b.addEventListener('click', function () {
    var p = ZIP_ASSEMBLE.plan([T.sets[b.dataset.set]], ['スキル', '一式', '規約']);
    b.disabled = true; say.textContent = 'zip を作っています。';
    ZIP_ASSEMBLE.fetchZip(p, 'downloads/parts/', T.parts).then(function (z) { ZIP_ASSEMBLE.save(z, p.name + '.zip'); say.textContent = was; }, function () { say.textContent = 'ファイルを読めませんでした。ネットのつながりを確かめて、もう一度ボタンを押してください。'; }).then(function () { b.disabled = false; });
  });
});
</script>
</body>
</html>
`;

const args = process.argv.slice(2);
const outDir = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
if (problems.length) { console.error([...new Set(problems)].join('\n')); process.exit(1); }
const results = new Map([...[...partZips].map(([name, bytes]) => [`payload/downloads/parts/${name}.zip`, bytes]), ['payload/downloads/parts.json', Buffer.from(`${JSON.stringify(table, null, 1)}\n`)], [PAGE, Buffer.from(page())]]);
const old = fs.existsSync(path.join(ROOT, 'payload/downloads')) ? fs.readdirSync(path.join(ROOT, 'payload/downloads'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(ROOT, path.join(e.parentPath, e.name)).normalize('NFC')).filter((rel) => !results.has(rel)) : [];
if (outDir) for (const b of list) for (const [rel, body] of b.files) { const f = path.join(outDir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); }
if (args.includes('--check')) {
  const stale = [...old, ...[...results].filter(([rel, body]) => !fs.existsSync(path.join(ROOT, rel)) || !read(rel).equals(body)).map(([rel]) => rel)];
  if (stale.length) { console.error(`payload と合わない。node scripts/build-downloads.mjs で作り直してください:\n${stale.join('\n')}`); process.exit(1); }
} else {
  for (const rel of old) fs.rmSync(path.join(ROOT, rel));
  for (const [rel, body] of results) { fs.mkdirSync(path.dirname(path.join(ROOT, rel)), { recursive: true }); fs.writeFileSync(path.join(ROOT, rel), body); }
}
console.log(`部品 ${partZips.size} 個、合計 ${[...partZips.values()].reduce((n, b) => n + b.length, 0)} バイト。共通の版 ${VERSION}、共通のファイル ${shared.size}`);
for (const b of list) console.log(`${b.set.name}: スキル ${b.set.skills.length} 本、ファイル ${b.before} → ${b.files.size}、部品 ${b.rows.length}`);
