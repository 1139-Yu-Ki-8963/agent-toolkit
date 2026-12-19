#!/usr/bin/env node
// 目的: 見本を作るコマンド。架空の DESIGN.md を持つ架空のプロジェクトに、値の JSON と lint の設定と settings.json と報告の文の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: なし(架空の値を、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ>/ の下の DESIGN.md、値.json、.design-md-lint/ の設定、.claude/settings.json、報告.txt。日時と乱数は持たない
// 終了コード: 0 は書いた。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extract } from './extract-design-tokens.mjs';
import { buildConfigs } from './generate-lint-config.mjs';
import { addRegistration } from './register-hook.mjs';
import { makeReport } from './make-report.mjs';

export const SAMPLE_DESIGN = `---
version: alpha
name: 見本の店
description: 架空の店の画面
colors:
  primary: "#0017C1"
  text: "#1A1A1C"
rounded:
  sm: 4px
spacing:
  sm: 8px
  md: 16px
typography:
  body-md:
    fontFamily: Example Sans
    fontSize: 16px
---

# 見本の店 のデザインの決まり

## Colors

### Colors-01: 文字の色は colors.text とする
- 出典: 既存の DESIGN.md
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: color: #1A1A1C
- 違反の例: color: #999999

## Layout

### Layout-01: 画面の余白は、見た目の写真で確かめる
- 出典: 既存の DESIGN.md
- 重さ: できれば直す
- 確かめる場所: 画面
- 合格の例: 余白が 16px
- 違反の例: 余白が 3px
`;

function main() {
  const [dir] = process.argv.slice(2);
  if (!dir) { console.error('引数がない。見本のフォルダを渡す'); process.exit(2); }
  fs.mkdirSync(path.join(dir, '.design-md-lint'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'DESIGN.md'), SAMPLE_DESIGN);
  const tokens = extract(SAMPLE_DESIGN);
  fs.writeFileSync(path.join(dir, '値.json'), `${JSON.stringify(tokens, null, 2)}\n`);
  const plan = { ツール: [{ 名前: 'stylelint', 種類: ['css'], 規則: ['declaration-property-value-allowed-list'] }], 入れるパッケージ: [{ 名前: 'stylelint', 版: '18.2.0' }], すでにあるパッケージ: [], 対応外: [], tailwind: { 版: 'なし', entryのCSS: null } };
  const c1 = tokens.規則[0];
  const mapping = { 規則: [{ 規則の番号: c1.番号, ファイル: 'DESIGN.md', 行: c1.行, 引用: c1.見出し, 答え: 'はい', 写し先: 'color', 根拠: '文字の色の値を、colors の値だけに限る stylelint の規則で違反を出せる' }] };
  for (const [name, body] of Object.entries(buildConfigs(tokens, plan, mapping))) fs.writeFileSync(path.join(dir, '.design-md-lint', name), body);
  fs.writeFileSync(path.join(dir, '.claude', 'settings.json'), `${JSON.stringify(addRegistration({}).settings, null, 2)}\n`);
  const verify = { 確かめた: [{ ファイル: '.design-md-lint/samples/bad.css', 期待: 2, 結果: 2, 合否: '合格' }, { ファイル: '.design-md-lint/samples/clean.css', 期待: 0, 結果: 0, 合否: '合格' }], 飛ばした: [] };
  fs.writeFileSync(path.join(dir, '報告.txt'), `${makeReport(tokens, plan, mapping, { 変更: true, パス: '.claude/settings.json' }, verify)}\n`);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
