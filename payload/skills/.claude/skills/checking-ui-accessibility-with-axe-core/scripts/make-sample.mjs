#!/usr/bin/env node
// 目的: 保存した生の結果の見本(scripts/tests/raw-sample/raw-sample.json)から、検査結果の JSON と HTML の見本を、ブラウザを使わずに作る
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/raw-sample/raw-sample.json、assets/skill-output.css、assets/skill-output-theme.js
// 書くもの: <見本のフォルダ>/アクセシビリティの検査結果.json、<見本のフォルダ>/アクセシビリティの検査結果.html
// 終了コード: 0 は見本を書いた。2 は引数がないか、読めないファイル(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build-result.mjs';
import { renderHtml } from './write-outputs.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2];
if (!out) {
  console.error('理由: 見本のフォルダの引数がない');
  console.error('ユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行する');
  process.exit(2);
}
try {
  const raw = JSON.parse(fs.readFileSync(path.join(HERE, 'tests', 'raw-sample', 'raw-sample.json'), 'utf8'));
  const css = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');
  const themeJs = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output-theme.js'), 'utf8');
  const result = build({ 検査したタグ: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, raw);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'アクセシビリティの検査結果.json'), JSON.stringify(result, null, 2) + '\n');
  fs.writeFileSync(path.join(out, 'アクセシビリティの検査結果.html'), renderHtml(result, css, themeJs));
} catch (e) {
  console.error(`理由: 見本を作れない(${e.message})`);
  console.error('ユーザーが次にすること: スキルのフォルダの scripts/tests/raw-sample/raw-sample.json と assets/ があるかを確かめてから、もう一度実行する');
  process.exit(2);
}
