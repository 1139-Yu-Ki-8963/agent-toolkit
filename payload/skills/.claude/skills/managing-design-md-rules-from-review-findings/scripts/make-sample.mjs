#!/usr/bin/env node
// 目的: 架空のプロジェクトで、同じ指摘を繰り返し持つ見本の回の記録から、書き戻す、機械へ移す、剪定するの 3 段階を通して流し、案と結果の見本を書く(見本を作るコマンド)
// 引数: "<見本のフォルダ>"
// 読むもの: このスキルの scripts/ のスクリプトと references/ の形のファイル
// 書くもの: <見本のフォルダ>/project/ の下の DESIGN.md、DESIGN.mdの決定の記録.json、画面のファイル、指摘の一覧、ui-review-writeback/ の記録と案と結果の表示
// 終了コード: 0 は書いた。1 は、流したスクリプトのどれかが失敗した(その標準エラーを出す)。2 は引数の誤り
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { HERE, StopError, main, writeJson } from './common.mjs';
import { addRecordIds } from '../../共通/scripts/record-ids.mjs';
import { fileQuote } from '../../共通/scripts/fingerprint.mjs';
import { SARIFの形 } from '../../共通/scripts/shared/SARIFの形.mjs';
import { SARIFの版 } from '../../共通/scripts/shared/決まった値.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

export const SAMPLE_DAY = '2026-12-20';

export const DESIGN_MD = `---
version: alpha
name: 見本の画面
description: 架空の画面の見本
colors:
  primary: "#0017C1"
  text: "#1A1A1C"
rounded:
  sm: 4px
spacing:
  md: 16px
typography:
  body-md:
    fontFamily: Example Sans
    fontSize: 16px
---

# 見本の画面 のデザインの決まり

## Overview

見本の画面のための、架空のデザインの決まり。

## Colors

### Colors-01: 本文の文字の色は \`colors.text\` とする
- 出典: S1 「文字の色は本文の色を使う」
- 重さ: 直す
- 確かめる場所: コード
- 合格の例: \`color: #1A1A1C\`
- 違反の例: \`color: #333333\`
- トークン: colors.text
- 番号の由来: 新規

## Typography

## Layout

## Elevation & Depth

## Shapes

## Motion

## Components

## Accessibility

## Sources

- S1: 見本のルール
`;

const sh = (cwd, args) => execFileSync(process.execPath, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

export function decisionRecord() {
  const zero = { Colors: 0, Typography: 0, Layout: 0, Elevation: 0, Shapes: 0, Motion: 0, Components: 0, Accessibility: 0 };
  return addRecordIds({
    値: [], 部品: [], プロジェクト: { name: '見本の画面', description: '架空の画面の見本', 'Overview の文': [] },
    出典: [{ '文書の id': 'S1', 題名: '見本のルール', 場所: 'rules/sample.md', version: '1', 状態: '決定の記録' }],
    '既にある DESIGN.md': { 形: 'front matter のトークンの形', 出典: [], 規則の最大の番号: { ...zero, Colors: 1 }, sha256: 'なし' },
    ルールの文書のトークン: [], 規則: [], 消す規則: [], 入れなかった決まり: [], 雛形: null, 規則の番号の最大: { ...zero, Colors: 1 },
  });
}

// 見本の指摘の一覧(SARIF)を 1 つ書く。results は、{ruleId、file、line、quote} の並び
export function writeSarif(projectDir, folderName, runNumber, results, ruleLines) {
  const rules = [...new Set(results.map((r) => r.ruleId))].map((id) => ({ id, fullDescription: { text: '本文の文字の色は `colors.text` とする' }, properties: { rule_line: ruleLines[id], 重さ: '直す' } }));
  const sarif = {
    $schema: SARIFの形, version: SARIFの版,
    runs: [{
      tool: { driver: { name: 'checking-ui-against-design-md', rules } }, originalUriBaseIds: { '%SRCROOT%': { uri: 'file:///sample/' } },
      results: results.map((r, i) => ({
        ruleId: r.ruleId, level: 'error', message: { text: `文字の色が ${r.quote} で、colors.text の値でない` },
        locations: [{ physicalLocation: { artifactLocation: { uri: r.file }, region: { startLine: r.line, endLine: r.line, snippet: { text: r.quote } } } }],
        partialFingerprints: { 'fileQuote/v1': fileQuote(r.file, r.quote) },
        properties: { number: i + 1, 重さ: '直す', single: false, occurrence: 1, kind: 'replace', fix_before: r.quote, fix_after: 'color: #1A1A1C;', fix_reason: 'colors.text の値に合わせる', decision_needed: false, checked_by: ['code'], 前の回との比較: '新しく出た', 直さない記録との照合: 'なし' },
      })),
      properties: {
        回: runNumber, プロジェクトのフォルダ: '/sample', 'DESIGN.md のパス': 'DESIGN.md', 'DESIGN.md の版': 'a'.repeat(64), 範囲: 'プロジェクト全体', 入口のファイルか: false, 画面: [],
        照合した画面のファイル: ['src/a.css'], 合格: [], 画面で確かめていない規則: [], 直し方の案を出せなかった箇所: [], 'DESIGN.md の形に合わない点': [], 当たらなくなった直さない記録: [],
      },
    }],
  };
  writeJson(path.join(projectDir, 'ui-check-results', folderName, '指摘の一覧.json'), sarif);
  return path.join(projectDir, 'ui-check-results', folderName);
}

export function writeExternal(file, date, unit) {
  writeJson(file, {
    出どころ: 'axe-core', 日時: date,
    指摘: [{ 単位: unit, 規則の文: '文字と背景の色の比を 4.5:1 以上にする', 重さ: '直す', ファイル: null, 行: null, 引用: null, 画面の指摘: true, 文: '色の比が 2.9:1 で、4.5:1 に足りない' }],
  });
}

// 見本の架空のプロジェクトの、画面のファイルと DESIGN.md と決定の記録と画面の見た目の現状調査結果の代わりのファイルを書く
export function writeProject(projectDir) {
  fs.mkdirSync(path.join(projectDir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(projectDir, 'DESIGN.md'), DESIGN_MD);
  for (const [name, color] of [['a', '#333333'], ['b', '#444444'], ['c', '#555555']]) fs.writeFileSync(path.join(projectDir, 'src', `${name}.css`), `.${name} {\n  color: ${color};\n}\n`);
  writeJson(path.join(projectDir, 'DESIGN.mdの決定の記録.json'), decisionRecord());
  // つながりの確かめが指す先として、値と部品のまとまりを 0 件で持つ、最小の画面の見た目の現状調査結果の代わりのファイルを置く
  writeJson(path.join(projectDir, 'design-inventory-results', '2026-12-01-0900', '画面の見た目の現状調査結果.json'), { 値: {}, 部品: [], 部品のまとまり: [] });
}

export function build(out, stopAfter = 3) {
  const project = path.join(out, 'project');
  const rec = path.join(project, 'ui-review-writeback');
  if (fs.existsSync(out) && fs.readdirSync(out).length > 0) throw new StopError(2, `見本のフォルダ ${out} が空でない`, '空のフォルダか、まだないフォルダのパスを渡す');
  writeProject(project);
  const lineOf = (id) => DESIGN_MD.split('\n').findIndex((l) => l.startsWith(`### ${id}:`)) + 1;
  const ruleLines = { 'Colors-01': lineOf('Colors-01') };
  const script = (name, ...args) => sh(project, [path.join(HERE, name), ...args]);
  const stage = (n, collectArgs, judged, answer) => {
    if (n > stopAfter) return;
    const dir = path.join(rec, `結果-${n}`);
    fs.mkdirSync(dir, { recursive: true });
    // 仕分け結果と判断の結果は、一時フォルダに置いて、段階の終わりに消す
    const work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-work-'));
    try {
    script('common.mjs', '取り込む', project, rec, ...collectArgs);
    script('../../共通/scripts/shared/書き出す.mjs', '決まり/まとめ.sql/classify-repeats.sql', '--事実', 'common.mjs', `プロジェクト:=${project}`, `記録の置き場:=${rec}`, `出力:=${path.join(work, '仕分け結果.json')}`);
    writeJson(path.join(work, '判断の結果.json'), judged);
    script('../../共通/scripts/shared/確かめる.mjs', path.join(HERE, '決まり/まとめ.sql/判断の確かめ.sql'), '仕分け=' + path.join(work, '仕分け結果.json'), '判断=' + path.join(work, '判断の結果.json'), 'DESIGN:=' + path.join(project, 'DESIGN.md'));
    script('../../共通/scripts/shared/書き出す.mjs', '決まり/まとめ.sql/書き戻しの案.sql', '--事実', 'common.mjs', `プロジェクト:=${project}`, `記録の置き場:=${rec}`, `仕分け:=${path.join(work, '仕分け結果.json')}`, `判断:=${path.join(work, '判断の結果.json')}`, `結果:=${dir}`);
    fs.writeFileSync(path.join(work, '答えの文-1.txt'), `${answer}\n`);
    script('../../共通/scripts/shared/書き出す.mjs', '決まり/まとめ.sql/承認を記録.sql', '--形', '案=../references/書き戻しの案.schema.json:1:2', `置き場:=${rec}`, `案=${path.join(dir, '書き戻しの案.json')}`, `答え1:=${path.join(work, '答えの文-1.txt')}`, `決めた日:=${SAMPLE_DAY}`);
    fs.writeFileSync(path.join(dir, '結果の表示.txt'), `${script('common.mjs', '書き戻す', project, rec, path.join(dir, '書き戻しの案.json'), '--決めた日', SAMPLE_DAY)}\n`);
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  };
  const ui = (name, n, results) => ['--ui', writeSarif(project, name, n, results, ruleLines)];
  const css = (file, line, quote) => ({ ruleId: 'Colors-01', file, line, quote });
  const ext1 = path.join(project, 'axe-1.json');
  const ext2 = path.join(project, 'axe-2.json');
  writeExternal(ext1, '2026-12-18T11:00', 'color-contrast');
  writeExternal(ext2, '2026-12-19T11:00', 'color-contrast');
  const heading = ruleLines['Colors-01'];
  // 段階 1: 同じ規則 Colors-01 が別の回 2 回、axe-core の color-contrast が別の回 2 回出た → 書き戻す
  stage(1, [
    ...ui('2026-12-18-1030', 1, [css('src/a.css', 2, 'color: #333333;')]), ...ui('2026-12-19-0900', 2, [css('src/b.css', 2, 'color: #444444;')]),
    '--external', ext1, '--external', ext2,
  ], {
    書き戻し: [
      { 単位: 'Colors-01', 頭の語: 'Colors', 原因の規則の番号: 'Colors-01', 根拠: null, 規則の文: '本文の文字の色は `colors.text` の値とし、値を直接書かない', 合格の例: '`color: #1A1A1C`', トークン: ['colors.text'] },
      { 単位: 'color-contrast', 頭の語: 'Accessibility', 原因の規則の番号: 'なし', 根拠: null, 規則の文: '本文の文字と背景の色の比は 4.5:1 以上とする', 合格の例: '白の背景に `#1A1A1C` の本文(比 17.4:1)', トークン: [] },
    ], 写し先: [],
  }, 'すべて承認');
  // 段階 2: 書き戻したあとの回にも Colors-01 が出た → 機械へ移す
  stage(2, ui('2026-12-19-1500', 3, [css('src/c.css', 2, 'color: #555555;')]), {
    書き戻し: [],
    写し先: [{ 単位: 'Colors-01', 写し先: 'color', 規則の文: '文字の色は `colors.text` の値だけにする', 根拠: { ファイル: 'DESIGN.md', 行: heading, 引用: '### Colors-01' } }],
  }, '承認: 1');
  // 段階 3: 移したあと、Colors-01 が出ない回が 3 回続いた → 剪定する
  stage(3, [...ui('2026-12-20-0900', 4, []), ...ui('2026-12-20-1000', 5, []), ...ui('2026-12-20-1100', 6, [])], { 書き戻し: [], 写し先: [] }, '承認: 1');
}

if (直接か(import.meta.url)) {
  main(() => {
    if (process.argv.length !== 3) throw new StopError(2, '引数が足りない', 'node make-sample.mjs "<見本のフォルダ>" の形で実行する');
    try { build(path.resolve(process.argv[2])); } catch (e) {
      if (e.stderr !== undefined) throw new StopError(1, `見本の作成で流したスクリプトが失敗した:\n${e.stderr}`, '標準エラーの理由を直して、もう一度実行する');
      throw e;
    }
  });
}
