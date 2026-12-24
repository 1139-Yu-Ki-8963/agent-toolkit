#!/usr/bin/env node
// 目的: 書いた hook の検査のスクリプトに、違反の見本と合格の見本のファイルを合成した PostToolUse の JSON で渡し、違反が終了コード 2、合格が終了コード 0 になるかを確かめる。見本のファイルは終わりに消す
// 引数: "<プロジェクトのフォルダ>" "<値と規則の JSON>" "<確かめ結果の JSON を書くパス>"
// 読むもの: <プロジェクトのフォルダ>/.design-md-lint/ の runner.json と check-file.mjs と lint の設定、プロジェクトの node_modules の lint、プロジェクトの全階層の拡張子が css、scss のファイル(node_modules、.git、.design-md-lint、dist、build、.next、coverage、vendor の下を除く。0 件のときは数えない)、値と規則の JSON、references/ の形のファイル(runner、値、確かめ結果)
// 書くもの: <プロジェクトのフォルダ>/.design-md-lint/samples/ の下の見本のファイル(終わりに、フォルダごと消す)、確かめ結果の JSON(確かめた、飛ばした。構文の誤りのある CSS があるときだけ、構文の誤りのファイル)。止まるときは標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行
// 終了コード: 0 は、確かめた見本のすべてが期待の終了コードだった。1 は、期待と違う見本があったか、確かめられる見本が 0 件か、JSON を読めないか形のファイルに合わないか、見本か確かめ結果を書けない。2 は引数の誤りか、runner.json がない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readJson, writeJson } from './guard-shape.mjs';
import { runMain, stop } from './stop-with-reason.mjs';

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
    // クラスの形ごとに値を書く位置が違うので、%V% を値の位置の目印にし、違反の値に置き換える
    return { prop, bad: make(n), twBad: tw.replace('%V%', make(n)) };
  }
  return null;
}

export function samplesFor(runner, cat) {
  const s = [];
  const tool = (name) => runner.ツール.find((t) => t.識別 === name);
  const css = (v) => `.x { ${cat.prop}: ${v}; }\n`;
  const html = (style, body) => `<!doctype html>\n<html lang="en"><head><title>t</title>${style}</head><body>${body}</body></html>\n`;
  if (tool('stylelint')) {
    const ex = tool('stylelint').拡張子;
    if (ex.includes('css')) s.push({ name: 'bad.css', body: css(cat.bad), want: 2 }, { name: 'clean.css', body: css('var(--x)'), want: 0 });
    if (ex.includes('scss')) s.push({ name: 'bad.scss', body: css(cat.bad), want: 2 }, { name: 'clean.scss', body: css('var(--x)'), want: 0 });
    if (ex.includes('html')) s.push({ name: 'bad.html', body: html(`<style>${css(cat.bad)}</style>`, ''), want: 2 }, { name: 'clean.html', body: html(`<style>${css('var(--x)')}</style>`, '<p>x</p>'), want: 0 });
  }
  if (tool('htmlhint')) s.push({ name: 'inline-bad.html', body: html('', '<div style="margin: 0">x</div>'), want: 2 }, { name: 'inline-clean.html', body: html('', '<div>x</div>'), want: 0 });
  if (tool('eslint')) s.push({ name: 'bad.tsx', body: `export const A = () => <div className="${cat.twBad}">x</div>;\n`, want: 2 }, { name: 'clean.tsx', body: 'export const A = () => <div className="flex">x</div>;\n', want: 0 });
  return s;
}

// プロジェクトの CSS(.css、.scss)のうち、検査のスクリプトが構文の誤りを出すファイルの、ファイルと最初の行を返す
const SKIP_DIRS = new Set(['node_modules', '.git', '.design-md-lint', 'dist', 'build', '.next', 'coverage', 'vendor']);
export function cssFiles(project) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name)); } else if (/\.(css|scss)$/i.test(e.name)) out.push(path.join(dir, e.name)); // 拡張子を大文字で書いたファイルも CSS なので、区別しない
    }
  };
  walk(project);
  // フォルダの中の並びは OS で変わるので、報告の行が同じ順になるように、文字の順にそろえる
  return out.sort();
}
export function findSyntaxErrorFiles(project, checkFile) {
  const found = [];
  for (const file of cssFiles(project)) {
    const input = JSON.stringify({ tool_name: 'Write', tool_input: { file_path: file }, cwd: project });
    const r = spawnSync(process.execPath, [checkFile], { input, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: project } });
    // 値の違反だけのファイルを数えないために、検査のスクリプトが構文の誤りのときだけ出す行の形で見分ける
    if (!/構文の誤りが \d+ 件ある/.test(r.stderr || '')) continue;
    // ファイルの名前にもコロンが入ることがあるので、行と桁の数字の並びの直前までを名前とし、最初の誤りの行の番号だけを取る
    const m = (r.stderr || '').split('\n').map((l) => /^- (.+):(\d+):\d+ /.exec(l)).find(Boolean);
    // 報告のパスをどの OS でも同じ書き方にするために、区切りを「/」にそろえる。行の番号を読めない誤りも報告から落とさないために、そのときは 1 行目とする
    found.push({ ファイル: path.relative(project, file).split(path.sep).join('/'), 行: m ? Number(m[2]) : 1 });
  }
  return found;
}

function main() {
  const [project, tokensFile, out] = process.argv.slice(2);
  if (!out) stop(2, '引数が 3 つない', 'プロジェクトのフォルダ、値と規則の JSON、確かめ結果の JSON を書くパスを渡す');
  const dir = path.join(project, '.design-md-lint');
  if (!fs.existsSync(path.join(dir, 'runner.json'))) stop(2, `${dir}/runner.json がない`, 'スキルをもう一度最初から実行する');
  const runner = readJson('runner', path.join(dir, 'runner.json'));
  const tokens = readJson('値', tokensFile);
  const cat = pickCategory(tokens);
  if (!cat) stop(1, '確かめられる見本が 0 件(DESIGN.md が colors、rounded、spacing、fontSize のどの値も持たない)', 'DESIGN.md の front matter に値を追加してから、もう一度実行する');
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
  if (runner.ツール.some((t) => t.識別 === 'stylelint')) {
    const broken = findSyntaxErrorFiles(project, path.join(dir, 'check-file.mjs'));
    if (broken.length) result.構文の誤りのファイル = broken;
  }
  writeJson('確かめ結果', out, result);
  if (!checked.length) stop(1, '確かめられる見本が 0 件', '画面のファイルの種類が lint の対応表にあるかを確かめてから、もう一度実行する');
  if (bad.length) stop(1, `hook の確かめが期待と違う(${bad.join(' / ')})`, 'プロジェクトの node_modules に lint のパッケージがあるかと、すでにあったパッケージの版が確かめた版と大きく違わないかを確かめてから、もう一度実行する');
}
// リンクを通ったパスで実行しても動くように、実体のパスで、直接の実行かを見分ける
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main, 'プロジェクトの .design-md-lint/ に書けるかを確かめてから、もう一度実行する');
