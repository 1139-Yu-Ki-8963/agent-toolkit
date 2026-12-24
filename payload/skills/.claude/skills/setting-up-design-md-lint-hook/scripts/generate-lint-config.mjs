#!/usr/bin/env node
// 目的: DESIGN.md の値と、lint の計画と、規則の仕分け結果から、プロジェクトの .design-md-lint/ に書く lint の設定と、hook が呼ぶ検査のスクリプトの下書きを作る
// 引数: "<値と規則の JSON>" "<lint の計画の JSON>" "<規則の仕分け結果の JSON か、なしを表す - >" "<書く中身のフォルダ>"
// 読むもの: 引数の 3 つの JSON、references/ の形のファイル(値、lintの計画、規則の仕分け結果、runner)、assets/check-file.template.mjs、assets/eslint.config.template.mjs(eslint を使うときだけ)
// 書くもの: <書く中身のフォルダ>/.design-md-lint/ の下の stylelint.config.mjs、htmlhint.json、eslint.config.mjs、runner.json、runner.schema.json、check-file.mjs(使う lint の分だけ)
// 終了コード: 0 は書いた。1 は入力の JSON を読めないか、入力か書いた JSON が形のファイルに合わないか、書けない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from './guard-shape.mjs';
import { runMain, stop } from './stop-with-reason.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const KEYWORDS = ['inherit', 'initial', 'unset'];
// 値を変数で書いた宣言は、変数の元の値が別の行で検査されるので、どの変数の名前も許す
const VAR = 'var\\(--[^)]*\\)';
// トークンの値は「.」や「(」を含むので、4.5px の「.」がどの文字にも当たって違う値を許すことがないように、記号を文字として扱わせる
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
// stylelint の許す値の一覧は、値の全体を正規表現 1 つと比べるので、許す値を「|」で 1 つにつなぐ
const alts = (tokens, extra) => [...new Set([...Object.values(tokens).map(esc), VAR, ...extra])].join('|');
// padding: 8px 16px のように 1 つの宣言に値を 2 つ以上書けるので、空白で区切ったすべての値を確かめる。色の 16 進の大文字と小文字は同じ値なので、区別しない
const seq = (a) => `/^(?:${a})(?:\\s+(?:${a}))*$/i`;
// 色と文字の大きさは値を 1 つだけ書くので、値の全体が許す値の 1 つと同じかを見る
const single = (a) => `/^(?:${a})$/i`;

export function buildConfigs(tokensJson, plan, mapping) {
  const t = tokensJson.トークン;
  const has = (k) => Object.keys(t[k] || {}).length > 0;
  const inlineStyle = !!mapping && mapping.規則.some((r) => r.写し先 === 'inline-style' && r.答え === 'はい');
  const files = {};
  const tools = [];
  // 識別はツールの名前、番号は人が読む通し番号とし、作り直しても同じツールを同じ識別で指せるようにする
  const addTool = (識別, 拡張子, 規則) => tools.push({ 識別, 番号: `T${String(tools.length + 1).padStart(3, '0')}`, 拡張子, 規則 });
  const toolNames = plan.ツール.map((x) => x.名前);
  const kindsOf = (n) => plan.ツール.find((x) => x.名前 === n).種類;

  if (toolNames.includes('stylelint')) {
    const rules = {};
    // 性質の名前を正規表現で書くのは、上下左右を分けて書く性質(border-top-color、padding-left)でも、同じ値の制限を抜けられないようにするため
    if (has('colors')) rules['/^(color|background-color|border(-(top|right|bottom|left))?-color|outline-color|fill|stroke|text-decoration-color|caret-color)$/'] = [single(alts(t.colors, ['transparent', 'currentcolor', ...KEYWORDS]))];
    if (has('rounded')) rules['/^border(-(top|bottom)-(left|right))?-radius$/'] = [seq(alts(t.rounded, ['0', '50%', '100%', ...KEYWORDS]))];
    if (has('spacing')) rules['/^(padding|margin)(-(top|right|bottom|left|block|inline)(-(start|end))?)?$|^(row-|column-)?gap$/'] = [seq(alts(t.spacing, ['0', 'auto', ...KEYWORDS]))];
    if (has('fontSize')) rules['font-size'] = [single(alts(t.fontSize, KEYWORDS))];
    files['stylelint.config.mjs'] = `export default ${JSON.stringify({ rules: { 'declaration-property-value-allowed-list': rules } }, null, 2)};\n`;
    const exts = kindsOf('stylelint').flatMap((k) => (k === 'html' ? ['html', 'htm'] : [k]));
    addTool('stylelint', exts, ['declaration-property-value-allowed-list']);
  }
  if (toolNames.includes('htmlhint') && inlineStyle) {
    files['htmlhint.json'] = `${JSON.stringify({ 'inline-style-disabled': true }, null, 2)}\n`;
    addTool('htmlhint', ['html', 'htm'], ['inline-style-disabled']);
  }
  if (toolNames.includes('eslint')) {
    const restrict = [];
    // pattern は、角括弧の任意値(bg-[#123456])だけを止め、@theme の名前のクラス(bg-primary)を通すために、「-[」までの頭の形で見分ける。text-[ は、色と文字の大きさの両方に使うので、続く文字(# か、数字)で分ける
    if (has('colors')) restrict.push({ pattern: '^[a-z-]+-\\[(#|rgb|hsl|oklch|color:)', message: '色の任意値は使わず、DESIGN.md の colors の値(@theme の色)を使う' });
    if (has('rounded')) restrict.push({ pattern: '^rounded(-[a-z]{1,2})?-\\[', message: '角の丸みの任意値は使わず、DESIGN.md の rounded の値を使う' });
    if (has('spacing')) restrict.push({ pattern: '^-?(p|m)[trblxyse]?-\\[|^gap(-[xy])?-\\[|^space-[xy]-\\[', message: '余白の任意値は使わず、DESIGN.md の spacing の値を使う' });
    if (has('fontSize')) restrict.push({ pattern: '^text-\\[\\d', message: '文字の大きさの任意値は使わず、DESIGN.md の typography の fontSize の値を使う' });
    // 置き換える文字の中の「$」が特別な意味を持たないように、値は関数で渡す
    files['eslint.config.mjs'] = fs.readFileSync(path.join(HERE, '..', 'assets', 'eslint.config.template.mjs'), 'utf8')
      .replace("'<entry の CSS>'", () => JSON.stringify(plan.tailwind.entryのCSS))
      .replace("['<止めるクラスの一覧>']", () => JSON.stringify(restrict, null, 2));
    addTool('eslint', ['jsx', 'tsx'], ['better-tailwindcss/no-restricted-classes']);
  }
  files['runner.json'] = `${JSON.stringify({ ツール: tools }, null, 2)}\n`;
  // 検査のスクリプトは、スキルのないプロジェクトの中で runner.json を読むので、同じ形のファイルをそばに置く
  files['runner.schema.json'] = fs.readFileSync(path.join(HERE, '..', 'references', 'runner.schema.json'), 'utf8');
  files['check-file.mjs'] = fs.readFileSync(path.join(HERE, '..', 'assets', 'check-file.template.mjs'), 'utf8');
  return files;
}

function main() {
  const [tokensFile, planFile, mapFile, draft] = process.argv.slice(2);
  if (!draft) stop(2, '引数が 4 つない', '値と規則の JSON、lint の計画の JSON、規則の仕分け結果の JSON(なければ -)、書く中身のフォルダを渡す');
  const tokens = readJson('値', tokensFile);
  const plan = readJson('lintの計画', planFile);
  const mapping = mapFile === '-' ? null : readJson('規則の仕分け結果', mapFile);
  const dir = path.join(draft, '.design-md-lint');
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, body] of Object.entries(buildConfigs(tokens, plan, mapping))) fs.writeFileSync(path.join(dir, name), body);
  readJson('runner', path.join(dir, 'runner.json'));
}
// リンクを通ったパスで実行しても動くように、実体のパスで、直接の実行かを見分ける
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main, '一時フォルダに書けるかを確かめてから、もう一度実行する');
