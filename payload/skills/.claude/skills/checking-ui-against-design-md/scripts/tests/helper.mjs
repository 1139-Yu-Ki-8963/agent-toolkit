#!/usr/bin/env node
// 目的: テストが使う部品。架空のプロジェクトと DESIGN.md と一時フォルダを作り、まとめた指摘から一覧の JSON までの本物のスクリプトを順に流す(最初の突き合わせと調べ直しの両方)
// 引数: なし(部品。テストが読み込む)
// 読むもの: 1 つ上のフォルダのスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(world.cleanup() で消す)
// 終了コード: なし
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';

export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// Windows の区切り(\)のパスも、/ の区切りにそろえて比べるため。
const slash = (p) => p.split(path.sep).join('/');
const block = (id, text, weight = '直す') => [`### ${id}: ${text}`, '- 出典: S1 「x」', `- 重さ: ${weight}`, '- 確かめる場所: コード', '- 合格の例: `ok`', '- 違反の例: `ng`', ''];
export const RULE_TEXT = '規則の文';

export const DESIGN_LINES = [
  '---', 'version: alpha', 'name: t', 'colors:', '  primary: "#0017C1"', '---', '', '## Overview', '', '## Colors', '', ...block('Colors-01', RULE_TEXT), ...block('Colors-02', RULE_TEXT, 'できれば直す'),
  '## Typography', '', '## Layout', '', ...block('Layout-01', RULE_TEXT), '## Elevation & Depth', '', '## Shapes', '', '## Motion', '', ...block('Motion-01', RULE_TEXT), '## Components', '', ...block('Components-01', RULE_TEXT), '## Accessibility', '',
  '## Sources', '', '- S1: t の決まり(場所: rules.md、version: 0000)', '',
];

// 架空のプロジェクト(a.css は 20 行、b.css は 5 行)と結果のフォルダを作る
export function world(prefix = 'ui-test') {
  const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), `${prefix}-`));
  const proj = path.join(base, 'proj');
  const results = path.join(base, 'results');
  fs.mkdirSync(proj, { recursive: true });
  fs.mkdirSync(results, { recursive: true });
  const w = { base, proj, results, rounds: 0, design: path.join(proj, 'DESIGN.md') };
  w.cleanup = () => fs.rmSync(base, { recursive: true, force: true });
  w.writeFile = (rel, text) => { const p = path.join(proj, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
  w.writeFile('a.css', Array.from({ length: 20 }, (_, i) => `x${i + 1}: v${i + 1};`).join('\n'));
  w.writeFile('b.css', Array.from({ length: 5 }, (_, i) => `y${i + 1}: w${i + 1};`).join('\n'));
  w.writeFile('DESIGN.md', DESIGN_LINES.join('\n'));
  return w;
}

// レビュアーの返り値の 1 件(file は絶対パス)
export function finding(w, id, line, over = {}) {
  const file = over.file ?? 'a.css';
  const quote = over.quote ?? `x${line}: v${line};`;
  return {
    rule_file: 'DESIGN.md', rule_id: id, rule_viewpoint: `${id}: ${RULE_TEXT}`, rule_quote: RULE_TEXT, rule_line: 10, file: path.isAbsolute(file) ? file : path.join(w.proj, file), line, quote, occurrence: 1,
    problem: `問題 ${line}`, fix_before: quote, fix_after: `fixed ${line}`, fix_reason: '理由', decision_needed: false, checked_by: ['code'], kind: 'replace', ...over, ...(over.file ? { file: path.isAbsolute(over.file) ? over.file : path.join(w.proj, over.file) } : {}),
  };
}

export function run(script, ...args) {
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], { encoding: 'utf8', env: { ...process.env, CHECKING_UI_AGAINST_DESIGN_MD_TODAY: '2026-12-04', TEXTLINT_JS: '/nonexistent/textlint.js' } });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

// 確定した入力.json のすべての欄を持つ値。over の欄だけを替える
export const fullInput = (over = {}) => ({
  'DESIGN.md のパス': '/app/DESIGN.md', 調べる範囲: 'プロジェクト全体', 入口のファイルか: '入口のファイルでない', '画面のパスの一覧': [], 終わり方: '報告まで', プロジェクトのフォルダ: '/app', 開始日時: '2026-12-04-1030',
  結果の置き場: '/ui-check-results/app', 結果のフォルダ: '/ui-check-results/app/2026-12-04-1030', 書く先のフォルダ: '/ui-check-results/app/2026-12-04-1030', 直さないと決めた箇所の一覧: [], 直した画面のファイルの一覧: [],
  調べ直しか: '最初の照合', 調べ直しの回: null, '前の回の一覧の json': null, '前の回の DESIGN.md の版': null, 前の回の照合した画面のファイルの一覧: [], 'DESIGN.md の版': 'a'.repeat(64), ...over,
});

// DESIGN.mdの規則の一覧.json の規則 1 件と、一覧の全体。over の欄だけを替える
export const fullRule = (over = {}) => {
  const id = over.id ?? 'Colors-01';
  const section = over.section ?? id.split('-')[0];
  return { id, section, section_title: section === 'Elevation' ? 'Elevation & Depth' : section, line: 10, text: RULE_TEXT, weight: '直す', where: 'コード', pass_example: 'なし', fail_example: 'なし', scope: 'なし', ...over };
};
export const fullDesign = (rules, over = {}) => ({ rules: rules.map(fullRule), tokens: Object.fromEntries(['colors', 'typography', 'rounded', 'spacing', 'components', 'motion'].map((k) => [k, 'なし'])), mismatches: [], ...over });

// 1 回の突き合わせの一時フォルダと確定した入力を作る。pairs は照合した画面のファイル(プロジェクトの下の相対パス)。recheck を渡すと調べ直し
export function round(w, { pairs = ['a.css'], urls = [], recheck = false, fixed = [] } = {}) {
  w.rounds += 1;
  const tmp = path.join(w.base, `tmp-${w.rounds}`);
  fs.mkdirSync(path.join(tmp, '照合'), { recursive: true });
  const n = recheck ? w.rounds : 1;
  const target = recheck ? path.join(w.results, `調べ直し-${n}`) : w.results;
  const prev = recheck ? (n === 2 ? path.join(w.results, '指摘の一覧.json') : path.join(w.results, `調べ直し-${n - 1}`, '調べ直しの結果.json')) : null;
  const input = fullInput({
    調べ直しか: recheck ? '調べ直し' : '最初の照合', 結果のフォルダ: slash(w.results), 書く先のフォルダ: slash(target), プロジェクトのフォルダ: slash(w.proj), 'DESIGN.md のパス': slash(w.design),
    'DESIGN.md の版': crypto.createHash('sha256').update(fs.readFileSync(w.design)).digest('hex'), 調べる範囲: 'プロジェクト全体', 入口のファイルか: '入口のファイルでない', '画面のパスの一覧': urls, 終わり方: '報告まで',
    直した画面のファイルの一覧: fixed.map((f) => slash(path.join(w.proj, f))), 調べ直しの回: recheck ? n : null, '前の回の一覧の json': prev ? slash(prev) : null, '前の回の DESIGN.md の版': null,
  });
  fs.writeFileSync(path.join(tmp, '確定した入力.json'), JSON.stringify(input));
  fs.writeFileSync(path.join(tmp, '画面のファイルと当てる節の組.json'), JSON.stringify(pairs.map((f) => ({ file: path.join(w.proj, f), sections: ['Colors'] }))));
  fs.writeFileSync(path.join(tmp, 'CSSの変数.json'), JSON.stringify({ root: slash(w.proj), vars: {}, insert_target: '' }));
  const r = run('read-design-md.mjs', w.design, path.join(tmp, 'DESIGN.mdの規則の一覧.json'));
  if (r.status !== 0) throw new Error(`read-design-md.mjs が失敗した: ${r.stderr}`);
  return { tmp, input, target, listFile: path.join(target, recheck ? '調べ直しの結果.json' : '指摘の一覧.json') };
}

// レビュアー 2 人の返り値を書き、まとめて(merge-findings.js)、突き合わせ(compare-findings.mjs)、一覧の JSON を書く(references/まとめ.sql/一覧を書く.sql)。途中で止まったら、その結果を返す
export function checkAndWrite(w, r, findings) {
  for (const who of ['1-1', '1-2']) fs.writeFileSync(path.join(r.tmp, '照合', `${who}.json`), JSON.stringify({ 判定: [], 指摘: findings }));
  const m = run('merge-findings.js', '--design', w.design, '--root', w.proj, '--out', path.join(r.tmp, 'まとめた指摘.json'), '--dropped', path.join(r.tmp, '外した指摘.json'), path.join(r.tmp, '照合', '1-1.json'), path.join(r.tmp, '照合', '1-2.json'));
  if (m.status !== 0) return { step: 'merge', ...m };
  const c = run('compare-findings.mjs', r.tmp);
  if (c.status !== 0) return { step: 'compare', ...c };
  const j = writeList(r.tmp);
  return { step: 'write', ...j, compare: c.status === 0 ? JSON.parse(c.stdout.trim().split('\n').at(-1)) : null };
}

// 書き出す.mjs で references/<決まり> を流す。files は 名前: [形のファイルの名前, パス]、values は 名前: 値。値が undefined の物は渡さない
export function runSql(rules, files, values = {}, before = []) {
  const given = Object.entries(files).filter(([, [, p]]) => p !== undefined);
  return run('../../共通/scripts/shared/書き出す.mjs', `../references/${rules}`, ...Object.entries(files).flatMap(([n, [form]]) => ['--確かめ', `${n}=../references/${form}.schema.json:../references/まとめ.sql/確かめるだけ.sql`]), ...before, ...given.map(([n, [, p]]) => `${n}=${p}`), ...Object.entries(values).filter(([, x]) => x !== undefined).map(([n, x]) => `${n}:=${x}`));
}
// step 8-2。references/まとめ.sql/案を並べる.sql を流す
export const rankOptions = ({ findings, vars, measured, design, out }) => runSql('まとめ.sql/案を並べる.sql', { 指摘: ['一覧の指摘', findings], 変数: ['CSSの変数', vars], 測った: ['測った値', measured] }, { 設計: design, 先: out });

// step 8-1。references/まとめ.sql/一覧を書く.sql を、流れ.md の引数の形で流す
export function writeList(tmp) {
  const shape = (n) => `../references/${n}.schema.json:../references/まとめ.sql/確かめるだけ.sql`;
  const files = [['入力', '確定した入力'], ['突き合わせ', '突き合わせた結果'], ['組', '画面のファイルと当てる節の組'], ['設計の規則', 'DESIGN.mdの規則の一覧'], ['外した', '外した指摘'], ['決まらない', '決まらなかった箇所'], ['測った', '測った値']];
  return run('../../共通/scripts/shared/書き出す.mjs', '../references/まとめ.sql/一覧を書く.sql', ...files.flatMap(([n, f]) => ['--確かめ', `${n}=${shape(f)}`]), '--事実', 'list-sarif.mjs', `一時:=${tmp}`, ...files.map(([n, f]) => `${n}=${path.join(tmp, `${f}.json`)}`));
}
// step 8-4。一覧の HTML を書く
export function writeHtml(tmp, list) {
  const def = path.join(SCRIPTS, '決まり/一覧の画面.json');
  return run('../../共通/scripts/shared/HTMLを作る.mjs', def, def, list.replace(/\.json$/, '.html'), `一時:=${tmp}`, '--yes');
}

// 一覧の JSON の確かめ(形、規則の番号、引用)。step 8-1 と 8-3 が書く前に行う確かめと同じ決まりを、書いたファイルに掛ける
export function checkList(file, design, root) {
  const ref = path.join(SCRIPTS, '..', 'references');
  const p = judgeSync({ rules: path.join(ref, 'まとめ.sql/一覧の確かめの合否.sql'), schemas: { 一覧: path.join(ref, '指摘の一覧.schema.json') }, inputs: { 一覧: { パス: file }, 根: { 値: root }, 設計: { 値: design } } }).問題;
  const lines = p.map((x) => (x.場所 ? `${x.場所.replace(/^一覧 の /, '')}: ${x.理由}。直し方: ${x.直し方}` : x.理由));
  return { status: lines.length ? 1 : 0, stderr: lines.join('\n') };
}

// step 8-3。references/まとめ.sql/勧める案を足す.sql を、流れ.md の引数の形で流す
export function recommend(tmp, list) {
  const shape = (n) => `../references/${n}.schema.json:../references/まとめ.sql/確かめるだけ.sql`;
  return run('../../共通/scripts/shared/書き出す.mjs', '../references/まとめ.sql/勧める案を足す.sql', '--確かめ', `入力=${shape('確定した入力')}`, '--確かめ', `規則=${shape('DESIGN.mdの規則の一覧')}`, '--確かめ', `案=${shape('勧める案')}`, '--確かめ', `一覧=${shape('指摘の一覧')}`,
    `一時:=${tmp}`, `入力=${path.join(tmp, '確定した入力.json')}`, `規則=${path.join(tmp, 'DESIGN.mdの規則の一覧.json')}`, `案=${path.join(tmp, '勧める案.json')}`, `一覧=${list}`);
}

// 一覧の JSON から、勧める案、HTML まで流す
export function renderAll(w, r) {
  const steps = [
    ['まとめ.sql/案を並べる.sql'],
    ['まとめ.sql/勧める案を足す.sql'],
    ['一覧の HTML'],
  ];
  for (const s of steps) {
    const x = s[0] === 'まとめ.sql/案を並べる.sql' ? rankOptions({ findings: path.join(r.tmp, '一覧の指摘.json'), vars: path.join(r.tmp, 'CSSの変数.json'), design: w.design, out: path.join(r.tmp, '勧める案.json') }) : s[0] === 'まとめ.sql/勧める案を足す.sql' ? recommend(r.tmp, r.listFile) : s[0] === '一覧の HTML' ? writeHtml(r.tmp, r.listFile) : run(...s);
    if (x.status !== 0) return { step: s[0], ...x };
  }
  return { step: 'done', status: 0 };
}

export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
export const resultsOf = (listFile) => readJson(listFile).runs[0].results;
