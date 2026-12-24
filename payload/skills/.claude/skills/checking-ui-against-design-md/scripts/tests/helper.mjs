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

// レビュアー 2 人の返り値を書き、まとめて(merge-findings.js)、突き合わせ(compare-findings.mjs)、一覧の JSON を書く(write-list-json.mjs)。途中で止まったら、その結果を返す
export function checkAndWrite(w, r, findings) {
  for (const who of ['1-1', '1-2']) fs.writeFileSync(path.join(r.tmp, '照合', `${who}.json`), JSON.stringify(findings));
  const m = run('merge-findings.js', '--design', w.design, '--root', w.proj, '--out', path.join(r.tmp, 'まとめた指摘.json'), '--dropped', path.join(r.tmp, '外した指摘.json'), path.join(r.tmp, '照合', '1-1.json'), path.join(r.tmp, '照合', '1-2.json'));
  if (m.status !== 0) return { step: 'merge', ...m };
  const c = run('compare-findings.mjs', r.tmp);
  if (c.status !== 0) return { step: 'compare', ...c };
  const j = run('write-list-json.mjs', r.tmp);
  return { step: 'write', ...j, compare: c.status === 0 ? JSON.parse(c.stdout.trim().split('\n').at(-1)) : null };
}

// 一覧の JSON から、勧める案、HTML まで流す
export function renderAll(w, r) {
  const steps = [
    ['rank-options.js', '--findings', path.join(r.tmp, '一覧の指摘.json'), '--design', w.design, '--css-vars', path.join(r.tmp, 'CSSの変数.json'), '--out', path.join(r.tmp, '勧める案.json')],
    ['write-recommendations.mjs', r.tmp],
    ['write-list-files.mjs', r.tmp],
  ];
  for (const s of steps) {
    const x = run(...s);
    if (x.status !== 0) return { step: s[0], ...x };
  }
  return { step: 'done', status: 0 };
}

export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
export const resultsOf = (listFile) => readJson(listFile).runs[0].results;
