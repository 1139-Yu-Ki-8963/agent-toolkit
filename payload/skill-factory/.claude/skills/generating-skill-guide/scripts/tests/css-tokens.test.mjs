#!/usr/bin/env node
// 目的: assets/sample-viewer.css と assets/guide.css の色、書体、文字の大きさと太さ、行の高さ、余白、角の丸みが、共通の CSS(assets/skill-output.css)の値だけであることと、色の組が読めることを確かめる。
// 引数: なし
// 読むもの: assets/sample-viewer.css、assets/guide.css、assets/skill-output.css、assets/sample-viewer.js、assets/guide.js、scripts/generate-guide.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets');
const read = (n) => fs.readFileSync(path.join(assets, n), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const common = read('skill-output.css');
const vars = (block) => Object.fromEntries([...block.matchAll(/(--so-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const light = vars(common.match(/^:root \{([\s\S]*?)\n\}/m)[1]);
const dark = { ...light, ...vars(common.match(/^:root\[data-theme="dark"\] \{([\s\S]*?)\n\}/m)[1]) };
let failed = 0;
const test = (name, fn) => {
  try { fn(); console.log(`OK ${name}`); } catch (e) { failed++; console.log(`NG ${name}: ${e.message}`); }
};

// var(...) を、入れ子の丸かっこ(既定の値の中のものを含む)ごと取り出して置き換える。
const replaceVars = (value, fn) => {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    if (!value.startsWith('var(', i)) { out += value[i]; continue; }
    let depth = 0, j = i + 3;
    for (; j < value.length; j++) { if (value[j] === '(') depth++; else if (value[j] === ')' && --depth === 0) break; }
    const [name, ...rest] = value.slice(i + 4, j).split(',');
    out += fn(name.trim(), rest.join(',').trim());
    i = j;
  }
  return out;
};
const declarations = (css) => [...css.matchAll(/\{([^{}]*)\}/g)].flatMap((m) => m[1].split(';')).map((d) => /^\s*([\w-]+)\s*:\s*([\s\S]+?)\s*$/.exec(d)).filter(Boolean).map((m) => ({ prop: m[1], value: m[2] }));

// 対象の性質ごとの、変数の頭の名前と、変数を除いた残りに書いてよい語。
const COLOR = /^(color|background(-color)?|border(-(top|right|bottom|left))?(-color)?|outline(-color)?|fill|stroke|box-shadow)$/;
const COLOR_REST = /^(\s|,|\(|\)|\d+(\.\d+)?(px|%)?|solid|dashed|none|transparent|inherit|currentColor|light-dark|color-mix|in srgb)*$/;
const RULES = [
  [/^font-family$/, /^$/],
  [/^font$/, /^inherit$/],
  [/^font-size$/, /^$/],
  [/^(font-weight|line-height)$/, /^$/],
  [/^((padding|margin)(-(top|right|bottom|left))?|gap|row-gap|column-gap)$/, /^(\s|\b0\b|auto|calc\(|\)|\* \d+|-)*$/],
  [/^border(-[a-z]+)*-radius$/, /^(\s|\b0\b)*$/],
];

// 宣言の一覧のうち、共通の CSS の値でないものを返す。
const violations = (list) => {
    const bad = [];
    for (const { prop, value } of list) {
      const rest = replaceVars(value, (name) => { if (!(name in light)) bad.push(`${prop}: ${name} が共通の CSS にない`); return ''; }).trim();
      const rule = COLOR.test(prop) ? COLOR_REST : RULES.find(([p]) => p.test(prop))?.[1];
      if (rule && !rule.test(rest)) bad.push(`${prop}: ${value}`);
      if (/#[0-9a-fA-F]{3,8}\b|\b(rgb|hsl)a?\(/.test(replaceVars(value, () => ''))) bad.push(`${prop}: ${value}`);
      if (prop.startsWith('--')) bad.push(`独自の変数 ${prop}`);
    }
    return [...new Set(bad)];
};

for (const file of ['sample-viewer.css', 'guide.css']) {
  test(`${file} の色、書体、文字、余白、角の丸みは、共通の CSS の変数だけ`, () => {
    assert.deepEqual(violations(declarations(read(file))), []);
  });
}

// JS が作る style 属性の値と、el.style への代入。文字列の連結で入る式は、数の 1 に置き換えて読む。
const scripts = ['assets/sample-viewer.js', 'assets/guide.js', 'scripts/generate-guide.mjs'];
const styleAttributes = (js) => [...js.matchAll(/style="((?:'\s*\+[^+]*\+\s*'|\$\{[^}]*\}|[^"'\n])*)"/g)].map((m) => m[1].replace(/'\s*\+[^+]*\+\s*'|\$\{[^}]*\}/g, '1'));

test('JS が作る style 属性の色、書体、文字、余白、角の丸みは、共通の CSS の変数だけ', () => {
  const found = [];
  for (const file of scripts) {
    const js = fs.readFileSync(path.join(assets, '..', file), 'utf8');
    // 読み取れない形の style の書き方があれば、不合格にする。
    assert.equal(styleAttributes(js).length, (js.match(/style=["']/g) || []).length, `${file} に、読み取れない style 属性がある`);
    assert.ok(!/\.style\b|cssText|setAttribute\(\s*['"]style/.test(js), `${file} が、JS から style を書き換える`);
    for (const value of styleAttributes(js)) found.push(...violations(declarations(`{${value}}`)).map((x) => `${file}: ${x}`));
  }
  assert.deepEqual(found, []);
});

test('sample-viewer.css の var() の既定の値は、共通の CSS の明るい表示の値と同じ', () => {
  const css = read('sample-viewer.css');
  let n = 0;
  replaceVars(css, (name, fallback) => { n++; assert.equal(fallback, light[name], name); return ''; });
  assert.ok(n > 0);
});

test('文字と背景の色の組は、明るい表示と暗い表示の両方で、比が 4.5 以上', () => {
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const pairs = [
    ...['surface', 'bg', 'th'].flatMap((bg) => ['fg', 'sub', 'accent'].map((fg) => [fg, bg])),
    ['on-accent', 'accent'], ['warn', 'warn-bg'],
  ];
  for (const [name, set] of [['明るい', light], ['暗い', dark]]) {
    for (const [fg, bg] of pairs) {
      const r = ratio(set[`--so-${fg}`], set[`--so-${bg}`]);
      assert.ok(r >= 4.5, `${name}表示の ${fg} と ${bg} が ${r.toFixed(2)}`);
    }
  }
});

process.exit(failed > 0 ? 1 : 0);
