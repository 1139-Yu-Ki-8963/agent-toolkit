#!/usr/bin/env node
// 目的: 入力の定義を、確かめる、新しく作る、直す、画面を作り直す。定義を書き換えるのは、このスクリプトだけとする。
// 引数: <確かめる|新しく作る|直す|画面を作り直す> <この定義のファイル>。「直す」は、直しの JSON の配列を標準入力で受ける
// 読むもの: 入力の定義、assets/言葉の一覧.json、assets/表示の名前.json、assets/skill-output.css、assets/skill-output-theme.js、隣のシナリオのスキルの references(あるときだけ)、作業フォルダのファイルの名前(定義がファイル名だけのとき)、資料のフォルダの下のファイルの有無(中身は読まない。相対パスは入力の定義のファイルがあるフォルダから数える)
// 書くもの: 新しく作る、直すは、定義と、定義と同じフォルダの「入力の定義を確かめる.html」。画面を作り直すは、HTML だけ。確かめるは、何も書かない。書く途中だけ「<ファイル>.tmp-<pid>」を作り、終わる前に名前を付け替えるか消す
// 終了コード: 0 は通った。1 は外れ(何も書かない)。2 は中止(引数の誤り、定義か直しが読めない、書けない)。3 は同じ名前の定義が 2 件以上ある(標準出力に「候補: <パス>」を 1 行ずつ出し、何も書かない)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, DEFAULT_SCENARIO } from './build-vocabulary.mjs';
import { applyFixes, createDefinition, validate } from './definition.mjs';
import { SCREEN_NAME } from './field-names.mjs';
import { renderScreen } from './screen.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ACTIONS = ['確かめる', '新しく作る', '直す', '画面を作り直す'];

// 隣にシナリオのスキルがあるときだけ、言葉の一覧が古くなっていないかを知らせる
export function staleNote(voc, scenarioDir = DEFAULT_SCENARIO) {
  if (!fs.existsSync(path.join(scenarioDir, 'references', 'シナリオに要る情報の項目.json'))) return [];
  const labels = JSON.parse(fs.readFileSync(path.join(SKILL, 'assets', '表示の名前.json'), 'utf8'));
  let built;
  try { built = build(scenarioDir, labels); }
  catch (e) { return [`確かめていない: 隣のシナリオのスキルの値を読めないので、言葉の一覧と比べていない(${e.message})`]; }
  const { vocabulary, missing } = built;
  if (!missing.length && JSON.stringify(vocabulary) === JSON.stringify(voc)) return [];
  return ['確かめていない: 言葉の一覧が、隣のシナリオのスキルと食い違う。scripts/build-vocabulary.mjs で作り直す'];
}

// 定義がファイル名だけのときは、作業フォルダの下を全階層で探す(.git と node_modules は除く)
export function resolveDefPath(defPath, cwd = process.cwd()) {
  if (/[\\/]/.test(defPath)) return defPath;
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.git' || e.name === 'node_modules') continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.normalize('NFC') === defPath.normalize('NFC')) hits.push(path.relative(cwd, full).split(path.sep).join('/'));
    }
  };
  walk(cwd);
  return hits.length > 1 ? hits.sort() : hits[0] ?? defPath;
}

class Stop extends Error {
  constructor(reason, next) { super(reason); this.next = next; }
}

// 一時ファイルにすべて書けてから、名前を付け替える
function writeAll(files) {
  const temps = files.map(([file, text]) => [`${file}.tmp-${process.pid}`, file, text]);
  try {
    for (const [temp, , text] of temps) fs.writeFileSync(temp, text);
    for (const [temp, file] of temps) fs.renameSync(temp, file);
  } finally {
    for (const [temp] of temps) fs.rmSync(temp, { force: true });
  }
}

export function run(action, defPath, stdin, cwd = process.cwd()) {
  const voc = JSON.parse(fs.readFileSync(path.join(SKILL, 'assets', '言葉の一覧.json'), 'utf8'));
  // 新しく作るは、ほかのフォルダの同じ名前を探さず、渡された場所に作る
  const found = action === '新しく作る' ? defPath : resolveDefPath(defPath, cwd);
  if (Array.isArray(found)) return { code: 3, lines: found.map((p) => `候補: ${p}`) };
  const file = path.resolve(cwd, found);
  const folder = path.relative(cwd, path.dirname(file)).split(path.sep).join('/') || '.';
  const lines = [`すること: ${action}`, `定義: ${found}`, `定義のフォルダ: ${folder}`];
  const fail = (errors) => ({ code: 1, lines: [...lines, `外れ: ${errors.length} 件(何も書いていない)`, ...errors.map((e) => `- ${e}`)] });
  const screen = path.join(path.dirname(file), SCREEN_NAME);
  if (path.basename(file) === SCREEN_NAME) return fail([`定義のファイル名に、画面の名前「${SCREEN_NAME}」は使えない`]);
  let def;
  if (action === '新しく作る') {
    if (fs.existsSync(file)) return fail([`定義がすでにあるので、書き換えない: ${found}`]);
    def = createDefinition(voc);
  } else {
    // 先頭の BOM は JSON.parse が受け付けないので、除いて読む
    try { def = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
    catch (e) { throw new Stop(e.code === 'ENOENT' ? `定義が無い: ${found}` : `定義を JSON として読めない: ${e.message}`, 'この定義のファイルと中身を確かめて、もう一度依頼する'); }
  }
  const errors = [];
  if (action === '直す') {
    let fixes;
    try { fixes = JSON.parse(stdin); } catch (e) { fixes = null; }
    if (!Array.isArray(fixes)) throw new Stop('直しが JSON の配列でない', '「直し:」の後ろに JSON の配列を貼って、もう一度依頼する');
    const applied = applyFixes(def, fixes, voc);
    def = applied.def;
    errors.push(...applied.errors);
  }
  const checked = validate(def, voc, path.dirname(file));
  checked.notes.push(...staleNote(voc));
  errors.push(...checked.errors);
  if (errors.length) { const r = fail(errors); r.lines.push(...checked.notes); return r; }
  const writes = [];
  if (action === '直す' || action === '新しく作る') writes.push([file, JSON.stringify(def, null, 2) + '\n']);
  if (action !== '確かめる') writes.push([screen, renderScreen(def, voc, path.basename(file))]);
  if (action === '新しく作る') fs.mkdirSync(path.dirname(file), { recursive: true });
  const changed = writes.filter(([p, text]) => !fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== text);
  writeAll(changed);
  const rel = (p) => path.relative(cwd, p).split(path.sep).join('/');
  lines.push('外れ: 0 件', ...checked.notes);
  lines.push(changed.length ? `書いたファイル: ${changed.map(([p]) => rel(p)).join('、')}` : '書いたファイル: なし');
  const same = writes.filter((w) => !changed.includes(w));
  if (same.length) lines.push(`中身が同じで書かなかったファイル: ${same.map(([p]) => rel(p)).join('、')}`);
  return { code: 0, lines };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [action, defPath, ...rest] = process.argv.slice(2);
  if (!ACTIONS.includes(action) || !defPath || rest.length) {
    console.error(`理由: 引数が、node run.mjs <${ACTIONS.join('|')}> <この定義のファイル> の形でない\nユーザーが次にすること: することとこの定義のファイルを添えて、もう一度依頼する`);
    process.exit(2);
  }
  try {
    const stdin = action === '直す' ? fs.readFileSync(0, 'utf8') : '';
    const result = run(action, defPath, stdin);
    console.log(result.lines.join('\n'));
    if (result.code === 1) console.error(['外れがあるので、何も書いていない。次の外れのとおりに直す', ...result.lines.filter((l) => l.startsWith('- '))].join('\n'));
    process.exitCode = result.code;
  } catch (e) {
    const reason = e instanceof Stop ? e.message : `実行できない(${e.message})`;
    console.error(`理由: ${reason}\nユーザーが次にすること: ${e.next ?? 'この定義のファイルとフォルダの権限を確かめて、もう一度依頼する'}`);
    process.exit(2);
  }
}
