#!/usr/bin/env node
// 目的: 書いた hook の検査のスクリプトに、違反の見本と合格の見本のファイルを合成した PostToolUse の JSON で渡し、違反が終了コード 2、合格が終了コード 0 になるかを確かめる。見本のファイルは終わりに消す
// 引数: "<プロジェクトのフォルダ>" "<値の JSON(extract-design-tokens.mjs の結果)>"
// 読むもの: <プロジェクトのフォルダ>/.design-md-lint/runner.json と check-file.mjs と lint の設定、プロジェクトの node_modules の lint、値の JSON、references/ の形のファイル(runner、値、確かめ結果)
// 書くもの: <プロジェクトのフォルダ>/.design-md-lint/samples/ の下の見本のファイル(終わりに、フォルダごと消す)。標準出力に 1 行の JSON({"確かめた": [...], "飛ばした": [...]})
// 終了コード: 0 は、確かめた見本のすべてが期待の終了コードだった。1 は、期待と違う見本があった(標準エラーに 1 件 1 行)か、確かめられる見本が 0 件。2 は引数の誤りか、runner.json がない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { guardOrExit } from './guard-shape.mjs';

// 種類ごとに、違反の見本に使う性質と値。値は、トークンにない値を探して決める
const PROPS = [
  ['colors', 'color', (v) => v, 'bg-[%V%]', (n) => `#0a0b${String(n).padStart(2, '0')}`],
  ['rounded', 'border-radius', (v) => v, 'rounded-[%V%]', (n) => `${n}px`],
  ['spacing', 'padding', (v) => v, 'p-[%V%]', (n) => `${n}px`],
  ['fontSize', 'font-size', (v) => v, 'text-[%V%]', (n) => `${n}px`],
];

export function pickCategory(tokens) {
  for (const [key, prop, , tw, make] of PROPS) {
    const t = tokens.トークン[key] || {};
    if (!Object.keys(t).length) continue;
    const used = Object.values(t).map((x) => String(x).toLowerCase());
    let n = 13;
    while (used.includes(make(n).toLowerCase())) n++;
    return { prop, bad: make(n), twBad: tw.replace('%V%', make(n)) };
  }
  return null;
}

export function samplesFor(runner, cat) {
  const s = [];
  const css = (v) => `.x { ${cat.prop}: ${v}; }\n`;
  const html = (style, body) => `<!doctype html>\n<html lang="en"><head><title>t</title>${style}</head><body>${body}</body></html>\n`;
  if (runner.ツール.stylelint) {
    const ex = runner.ツール.stylelint.拡張子;
    if (ex.includes('css')) s.push({ name: 'bad.css', body: css(cat.bad), want: 2 }, { name: 'clean.css', body: css('var(--x)'), want: 0 });
    if (ex.includes('scss')) s.push({ name: 'bad.scss', body: css(cat.bad), want: 2 }, { name: 'clean.scss', body: css('var(--x)'), want: 0 });
    if (ex.includes('html')) s.push({ name: 'bad.html', body: html(`<style>${css(cat.bad)}</style>`, ''), want: 2 }, { name: 'clean.html', body: html(`<style>${css('var(--x)')}</style>`, '<p>x</p>'), want: 0 });
  }
  if (runner.ツール.htmlhint) s.push({ name: 'inline-bad.html', body: html('', '<div style="margin: 0">x</div>'), want: 2 }, { name: 'inline-clean.html', body: html('', '<div>x</div>'), want: 0 });
  if (runner.ツール.eslint) s.push({ name: 'bad.tsx', body: `export const A = () => <div className="${cat.twBad}">x</div>;\n`, want: 2 }, { name: 'clean.tsx', body: 'export const A = () => <div className="flex">x</div>;\n', want: 0 });
  return s;
}

// プロジェクトの CSS(.css、.scss)のうち、検査のスクリプトが構文の誤りを出すファイルの、ファイルと最初の行を返す
const SKIP_DIRS = new Set(['node_modules', '.git', '.design-md-lint', 'dist', 'build', '.next', 'coverage', 'vendor']);
export function cssFiles(project) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name)); } else if (/\.(css|scss)$/i.test(e.name)) out.push(path.join(dir, e.name));
    }
  };
  walk(project);
  return out.sort();
}
export function findSyntaxErrorFiles(project, checkFile) {
  const found = [];
  for (const file of cssFiles(project)) {
    const input = JSON.stringify({ tool_name: 'Write', tool_input: { file_path: file }, cwd: project });
    const r = spawnSync(process.execPath, [checkFile], { input, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: project } });
    if (!/構文の誤りが \d+ 件ある/.test(r.stderr || '')) continue;
    const m = (r.stderr || '').split('\n').map((l) => /^- (.+):(\d+):\d+ /.exec(l)).find(Boolean);
    found.push({ ファイル: path.relative(project, file).split(path.sep).join('/'), 行: m ? Number(m[2]) : 1 });
  }
  return found;
}

function main() {
  const [project, tokensFile] = process.argv.slice(2);
  if (!tokensFile) { console.error('引数が 2 つない。プロジェクトのフォルダと値の JSON を渡す'); process.exit(2); }
  const dir = path.join(project, '.design-md-lint');
  if (!fs.existsSync(path.join(dir, 'runner.json'))) { console.error(`${dir}/runner.json がない。generate-lint-config.mjs を実行してから、もう一度実行する`); process.exit(2); }
  const runner = JSON.parse(fs.readFileSync(path.join(dir, 'runner.json'), 'utf8'));
  const tokens = JSON.parse(fs.readFileSync(tokensFile, 'utf8'));
  guardOrExit('runner', runner, '入力(runner.json)');
  guardOrExit('値', tokens, '入力');
  const cat = pickCategory(tokens);
  if (!cat) { console.error('確かめられる見本が 0 件。DESIGN.md が colors、rounded、spacing、fontSize のどの値も持たない'); process.exit(1); }
  const sampleDir = path.join(dir, 'samples');
  fs.mkdirSync(sampleDir, { recursive: true });
  const checked = [];
  const bad = [];
  try {
    for (const s of samplesFor(runner, cat)) {
      const file = path.join(sampleDir, s.name);
      fs.writeFileSync(file, s.body);
      const input = JSON.stringify({ tool_name: 'Write', tool_input: { file_path: file }, cwd: project });
      const r = spawnSync(process.execPath, [path.join(dir, 'check-file.mjs')], { input, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: project } });
      const ok = r.status === s.want;
      checked.push({ ファイル: `.design-md-lint/samples/${s.name}`, 期待: s.want, 結果: r.status, 合否: ok ? '合格' : '不合格' });
      if (!ok) bad.push(`${s.name}: 期待の終了コード ${s.want}、結果 ${r.status}。${(r.stderr || '').trim().split('\n')[0]}`);
    }
  } finally {
    fs.rmSync(sampleDir, { recursive: true, force: true });
  }
  const result = { 確かめた: checked, 飛ばした: [] };
  if (runner.ツール.stylelint) {
    const broken = findSyntaxErrorFiles(project, path.join(dir, 'check-file.mjs'));
    if (broken.length) result.構文の誤りのファイル = broken;
  }
  guardOrExit('確かめ結果', result, '出力');
  console.log(JSON.stringify(result));
  if (bad.length || !checked.length) { for (const b of bad) console.error(b); if (!checked.length) console.error('確かめられる見本が 0 件'); process.exit(1); }
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
