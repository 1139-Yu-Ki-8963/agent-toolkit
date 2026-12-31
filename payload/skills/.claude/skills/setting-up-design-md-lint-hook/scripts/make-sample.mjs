#!/usr/bin/env node
// 目的: 見本を作るコマンド。架空の DESIGN.md を持つ架空のプロジェクトに、値と規則の JSON と lint の設定と settings.json と報告の文の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: assets/check-file.template.mjs、references/ の形のファイル(値、runner)(架空の値は、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ>/ の下の DESIGN.md、値.json、.design-md-lint/ の設定、.claude/settings.json、報告.txt。日時と乱数は持たない
// 終了コード: 0 は書いた。1 は見本のフォルダに書けないか、書いた JSON が形のファイルに合わないか、前提ツールの Ajv 一式がない(入れてよいかを 1 回だけ聞き、入れて続ける)。2 は引数の誤り
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { judgeSync, loadAjv } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

export function stop(code, reason, next) {
  console.error(止まる文(`${reason}。`, `${next}。`));
  process.exit(code);
}
// 読み書きの失敗を、2 行と終了コード 1 にする
export function runMain(main, next) {
  try { main(); } catch (e) { stop(1, `処理の途中で止まった(${e.message})`, next); }
}

// 値と計画と仕分けから作る lint の設定を、ファイルの名前と中身で返す(テストも、この関数で作る)
export function buildConfigs(tokens, plan, mapping) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'design-md-'));
  try {
    const put = (name, data) => { const file = path.join(dir, name); fs.writeFileSync(file, JSON.stringify(data)); return file; };
    const run = spawnSync(process.execPath, [fileURLToPath(new URL('../../共通/scripts/shared/書き出す.mjs', import.meta.url)), '決まり/generate-lint-config.sql', `値=${put('値.json', tokens)}`, `計画=${put('計画.json', plan)}`, `仕分け=${mapping ? put('仕分け.json', mapping) : '-'}`, `出力:=${dir}`], { encoding: 'utf8' });
    if (run.status !== 0) throw new Error(run.stderr);
    const out = path.join(dir, '.design-md-lint');
    return Object.fromEntries(fs.readdirSync(out).map((name) => [name, fs.readFileSync(path.join(out, name), 'utf8')]));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// DESIGN.md の文の値と規則を、決まり/extract-design-tokens.sql で読む。読めないときは null(テストも、この関数で読む)
export function extract(text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'design-md-'));
  try {
    const [from, to] = [path.join(dir, 'DESIGN.md'), path.join(dir, '値と規則.json')];
    fs.writeFileSync(from, text);
    const run = spawnSync(process.execPath, [fileURLToPath(new URL('../../共通/scripts/shared/書き出す.mjs', import.meta.url)), '決まり/extract-design-tokens.sql', `設計:=${from}`, `出力:=${to}`], { encoding: 'utf8' });
    return run.status === 0 ? JSON.parse(fs.readFileSync(to, 'utf8')) : null;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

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
  if (!dir) stop(2, '引数がない', '見本のフォルダを渡す');
  // 前提ツールの Ajv 一式がないと、値と規則を読めない。AI が、聞いて入れて続けられるように、先に確かめる
  try { loadAjv(); } catch (e) { stop(1, `前提ツールの Ajv 一式を読めない(${e.message})`, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの、前提ツールの行)'); }
  fs.mkdirSync(path.join(dir, '.design-md-lint'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'DESIGN.md'), SAMPLE_DESIGN);
  const tokens = extract(SAMPLE_DESIGN);
  fs.writeFileSync(path.join(dir, '値.json'), `${JSON.stringify(tokens, null, 2)}\n`);
  const plan = { ツール: [{ 名前: 'stylelint', 種類: ['css'], 規則: ['declaration-property-value-allowed-list'] }], 入れるパッケージ: [{ 名前: 'stylelint', 版: '18.2.0' }], 入れるパッケージの引数: 'stylelint@18.2.0', すでにあるパッケージ: [], 対応外: [], tailwind: { 版: 'なし', entryのCSS: null } };
  const c1 = tokens.規則[0];
  const mapping = { 規則: [{ 規則の番号: c1.番号, ファイル: 'DESIGN.md', 行: c1.行, 引用: c1.見出し, 答え: 'はい', 写し先: 'color', 根拠: '文字の色の値を、colors の値だけに限る stylelint の規則で違反を出せる' }] };
  for (const [name, body] of Object.entries(buildConfigs(tokens, plan, mapping))) fs.writeFileSync(path.join(dir, '.design-md-lint', name), body);
  // 書いた 値.json と runner.json の形の合否と止まる文は、決まり/書いた見本の形.sql が決める
  const { 問題: [bad] } = judgeSync({ rules: fileURLToPath(new URL('決まり/書いた見本の形.sql', import.meta.url)), inputs: { フォルダ: { 値: dir }, スキル: { 値: fileURLToPath(new URL('..', import.meta.url)) } } });
  if (bad) stop(1, bad.理由, bad.直し方);
  register(dir);
  const verify = { 確かめた: [{ ファイル: '.design-md-lint/samples/bad.css', 期待: 2, 結果: 2, 合否: '合格' }, { ファイル: '.design-md-lint/samples/clean.css', 期待: 0, 結果: 0, 合否: '合格' }], 飛ばした: [] };
  fs.writeFileSync(path.join(dir, '報告.txt'), report({ 値: tokens, 計画: plan, 仕分け: mapping, 登録: { 変更: true, パス: '.claude/settings.json' }, 確かめ: verify }));
}

// hook の登録は、SKILL.md と同じ呼び方(決まり 決まり/register-hook.sql)で作る。今の settings.json がないものとして作る
function register(dir) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sample-'));
  try {
    const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '../../共通/scripts/shared', '書き出す.mjs'), '決まり/register-hook.sql', `current=${path.join(work, 'settings.json')}`, `out:=${dir}`, `result:=${path.join(work, '登録結果.json')}`], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr.trim());
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

// 報告の文は、SKILL.md と同じ呼び方(決まり 決まり/make-report.sql)で作る
function report(values) {
  const forms = { 値: '値', 計画: 'lintの計画', 仕分け: '規則の仕分け結果', 登録: '登録結果', 確かめ: '確かめ結果' };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sample-'));
  try {
    const args = [path.join(path.dirname(fileURLToPath(import.meta.url)), '../../共通/scripts/shared', '書き出す.mjs'), '決まり/make-report.sql'];
    for (const [name, form] of Object.entries(forms)) args.push('--形', `${name}=../references/${form}.schema.json`);
    for (const [name, value] of Object.entries(values)) { const file = path.join(work, `${name}.json`); fs.writeFileSync(file, JSON.stringify(value)); args.push(`${name}=${file}`); }
    const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr.trim());
    return r.stdout;
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}
// リンクを通ったパスで実行しても動くように、実体のパスで、直接の実行かを見分ける
if (直接か(import.meta.url)) runMain(main, '見本のフォルダに書けるかを確かめてから、もう一度実行する');
