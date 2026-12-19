#!/usr/bin/env node
// 目的: DESIGN.md の値と、plan-lint.mjs の結果と、規則の仕分けの結果から、プロジェクトの .design-md-lint/ に、lint の設定と、hook が呼ぶ検査のスクリプトを書く。既にある lint の設定は、そのまま残す
// 引数: "<値の JSON(extract-design-tokens.mjs の結果)>" "<plan-lint.mjs の結果の JSON>" "<規則の仕分けの JSON か、なしを表す - >" "<プロジェクトのフォルダ>"
// 読むもの: 引数の 3 つの JSON、references/ の形のファイル(値、lintの計画、規則の仕分け結果、runner、書いた設定)、assets/check-file.template.mjs
// 書くもの: <プロジェクトのフォルダ>/.design-md-lint/ の下の stylelint.config.mjs、htmlhint.json、eslint.config.mjs、runner.json、check-file.mjs(使う lint の分だけ)。書く中身が同じファイルは書かない。標準出力に 1 行の JSON(書いたファイルと変更なしのファイル)
// 終了コード: 0 は書いたか変更なし。1 は入力の JSON の形の違い。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardOrExit } from './guard-shape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const KEYWORDS = ['inherit', 'initial', 'unset'];
const VAR = 'var\\(--[^)]*\\)';
// 値の文字列を、正規表現の中の文字として使えるようにする(. や # や ( を文字のまま扱う)
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const alts = (tokens, extra) => [...new Set([...Object.values(tokens).map(esc), VAR, ...extra])].join('|');
// 空白で区切った複数の値のそれぞれが、許す値のどれかに当たる文字列
const seq = (a) => `/^(?:${a})(?:\\s+(?:${a}))*$/i`;
const single = (a) => `/^(?:${a})$/i`;

export function buildConfigs(tokensJson, plan, mapping) {
  const t = tokensJson.トークン;
  const has = (k) => Object.keys(t[k] || {}).length > 0;
  const inlineStyle = !!mapping && mapping.規則.some((r) => r.写し先 === 'inline-style' && r.答え === 'はい');
  const files = {};
  const tools = {};
  const toolNames = plan.ツール.map((x) => x.名前);
  const kindsOf = (n) => plan.ツール.find((x) => x.名前 === n).種類;

  if (toolNames.includes('stylelint')) {
    const rules = {};
    if (has('colors')) rules['/^(color|background-color|border(-(top|right|bottom|left))?-color|outline-color|fill|stroke|text-decoration-color|caret-color)$/'] = [single(alts(t.colors, ['transparent', 'currentcolor', ...KEYWORDS]))];
    if (has('rounded')) rules['/^border(-(top|bottom)-(left|right))?-radius$/'] = [seq(alts(t.rounded, ['0', '50%', '100%', ...KEYWORDS]))];
    if (has('spacing')) rules['/^(padding|margin)(-(top|right|bottom|left|block|inline)(-(start|end))?)?$|^(row-|column-)?gap$/'] = [seq(alts(t.spacing, ['0', 'auto', ...KEYWORDS]))];
    if (has('fontSize')) rules['font-size'] = [single(alts(t.fontSize, KEYWORDS))];
    files['stylelint.config.mjs'] = `export default ${JSON.stringify({ rules: { 'declaration-property-value-allowed-list': rules } }, null, 2)};\n`;
    const exts = kindsOf('stylelint').flatMap((k) => (k === 'html' ? ['html', 'htm'] : [k]));
    tools.stylelint = { 拡張子: exts, 規則: ['declaration-property-value-allowed-list'] };
  }
  if (toolNames.includes('htmlhint') && inlineStyle) {
    files['htmlhint.json'] = `${JSON.stringify({ 'inline-style-disabled': true }, null, 2)}\n`;
    tools.htmlhint = { 拡張子: ['html', 'htm'], 規則: ['inline-style-disabled'] };
  }
  if (toolNames.includes('eslint')) {
    const restrict = [];
    if (has('colors')) restrict.push({ pattern: '^[a-z-]+-\\[(#|rgb|hsl|oklch|color:)', message: '色の任意値は使わず、DESIGN.md の colors の値(@theme の色)を使う' });
    if (has('rounded')) restrict.push({ pattern: '^rounded(-[a-z]{1,2})?-\\[', message: '角の丸みの任意値は使わず、DESIGN.md の rounded の値を使う' });
    if (has('spacing')) restrict.push({ pattern: '^-?(p|m)[trblxyse]?-\\[|^gap(-[xy])?-\\[|^space-[xy]-\\[', message: '余白の任意値は使わず、DESIGN.md の spacing の値を使う' });
    if (has('fontSize')) restrict.push({ pattern: '^text-\\[\\d', message: '文字の大きさの任意値は使わず、DESIGN.md の typography の fontSize の値を使う' });
    const cfg = `import tseslint from 'typescript-eslint';
import tailwind from 'eslint-plugin-better-tailwindcss';

export default [
  {
    files: ['**/*.{jsx,tsx}'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'better-tailwindcss': tailwind },
    settings: { 'better-tailwindcss': { entryPoint: ${JSON.stringify(plan.tailwind.entryのCSS)} } },
    rules: { 'better-tailwindcss/no-restricted-classes': ['error', { restrict: ${JSON.stringify(restrict, null, 2)} }] },
  },
];
`;
    files['eslint.config.mjs'] = cfg;
    tools.eslint = { 拡張子: ['jsx', 'tsx'], 規則: ['better-tailwindcss/no-restricted-classes'] };
  }
  files['runner.json'] = `${JSON.stringify({ ツール: tools }, null, 2)}\n`;
  files['check-file.mjs'] = fs.readFileSync(path.join(HERE, '..', 'assets', 'check-file.template.mjs'), 'utf8');
  return files;
}

function main() {
  const [tokensFile, planFile, mapFile, project] = process.argv.slice(2);
  if (!project) { console.error('理由: 引数が 4 つない。\nユーザーが次にすること: 値の JSON、plan-lint の結果、規則の仕分けの JSON(なければ -)、プロジェクトのフォルダを渡す。'); process.exit(2); }
  let tokens, plan, mapping = null;
  try {
    tokens = JSON.parse(fs.readFileSync(tokensFile, 'utf8'));
    plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
    if (mapFile !== '-') mapping = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
  } catch (e) { console.error(`理由: 入力の JSON を読めない(${e.message})。\nユーザーが次にすること: 前の step の出力のファイルを確かめる。`); process.exit(1); }
  if (!tokens.トークン || !Array.isArray(plan.ツール)) { console.error('理由: 入力の JSON が、トークンか ツール の欄を持たない。\nユーザーが次にすること: extract-design-tokens.mjs と plan-lint.mjs の出力をそのまま渡す。'); process.exit(1); }
  guardOrExit('値', tokens, '入力');
  guardOrExit('lintの計画', plan, '入力');
  if (mapping) guardOrExit('規則の仕分け結果', mapping, '入力');
  const files = buildConfigs(tokens, plan, mapping);
  guardOrExit('runner', JSON.parse(files['runner.json']), '書く runner.json');
  const dir = path.join(project, '.design-md-lint');
  fs.mkdirSync(dir, { recursive: true });
  const written = [];
  const unchanged = [];
  for (const [name, body] of Object.entries(files)) {
    const p = path.join(dir, name);
    if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') === body) { unchanged.push(`.design-md-lint/${name}`); continue; }
    fs.writeFileSync(p, body);
    written.push(`.design-md-lint/${name}`);
  }
  const result = { 書いた: written, 変更なし: unchanged };
  guardOrExit('書いた設定', result, '出力');
  console.log(JSON.stringify(result));
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
