#!/usr/bin/env node
// 目的: lib-figure.mjs の、文字の置き換え、半角を 0.5 字に数える折り返し、4 つの雛形の置き方(幅、高さ、箱の形、線の種類、色)が、雛形の章の式のとおりになるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の lib-figure.mjs と、skill-factory の design-systems/skill-output/DESIGN.md(ないときは、色の値の確かめを飛ばす)
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { C, esc, wrap, textWidth, perLineOf, renderFigure, FIGURE_KINDS, SOURCE_STAGES } from '../lib-figure.mjs';

const size = (svg) => svg.match(/^<svg [^>]*width="([0-9.]+)" height="([0-9.]+)"/).slice(1).map(Number);

test('対応表は 15 種類で、描ける図は 4 種類、段階の番号は 4 つ', () => {
  assert.equal(FIGURE_KINDS.length, 15);
  assert.equal(FIGURE_KINDS.filter(([, t]) => t).length, 4);
  assert.deepEqual(SOURCE_STAGES, { '構成の案.md': 3, 'SKILL.md': 4, 'テスト計画書.md': 7, '判定の記録.md': 8 });
});

test('文字の置き換えと折り返し', () => {
  assert.equal(esc('a&b<c>'), 'a&amp;b&lt;c&gt;');
  assert.equal(textWidth('4-3 図'), 3);
  assert.equal(perLineOf(300), 23);
  // 幅 300 の箱で、ちょうど 23 字は 1 行に収まり、28 字は次の行に送る
  assert.equal(wrap('3-3 雛形の章の図の要素を元の成果物から取り出す', 23).length, 1);
  assert.equal(wrap('2-2 依頼から読み取れなかった開始時の入力をユーザーに聞く', 23).length, 2);
  assert.deepEqual(wrap('全スキル共通の決まりの読み込み', 9), ['全スキル共通の決ま', 'りの読み込み']);
});

test('phase と step の流れ図: 帯の高さ、箱の形、次へ進む線、先へ飛ぶ線、戻る線、中止の線、条件で起きる中止の線', () => {
  const svg = renderFigure('phase と step の流れ図の雛形', {
    phase: [{ 番号: '1', 名前: '読み込み' }, { 番号: '2', 名前: '最終出力の確認' }],
    step: [
      { 番号: '1-1', 名前: '読む', 流れのパターン: '直列', 中止の条件: '読めない', 行き先: [] },
      { 番号: '1-2', 名前: '聞く', 流れのパターン: 'ユーザー確認', 中止の条件: 'なし', 行き先: [{ 選択肢: 'はい', 行き先: 'step 1-3' }, { 選択肢: '飛ばす', 行き先: 'step 2-1' }, { 選択肢: '戻す', 行き先: 'step 1-1' }, { 選択肢: 'やめる', 行き先: '中止' }] },
      { 番号: '1-3', 名前: '分ける', 流れのパターン: '分岐', 中止の条件: 'なし', 行き先: [] },
      { 番号: '2-1', 名前: '報告', 流れのパターン: '委任', 中止の条件: 'なし', 行き先: [] },
    ],
  });
  // 帯の高さは 16+96×n−36。phase 1 は 3 つで 268、phase 2 は 1 つで 76。高さは最後の帯の下の端+48
  assert.deepEqual(size(svg), [900, 276 + 76 + 48]);
  assert.match(svg, /<rect x="0" y="0" width="900" height="268" rx="10" fill="#f0f2f5"\/>/);
  assert.match(svg, /<rect x="0" y="276" width="900" height="76" rx="10" fill="#e8eef7"\/>/);
  assert.match(svg, /<polygon points="160,200 440,200/);
  assert.match(svg, /stroke-dasharray="4 3"\/>\n<text x="160" y="302" font-size="12">2-1 報告 \[委任\]/);
  assert.match(svg, /fill="#fff4e0" stroke="#8a5300" stroke-width="2"/);
  assert.match(svg, /<path d="M450,134 H540 V314 H451" fill="none" stroke="#5b6470"/);
  assert.match(svg, /<path d="M150,134 H126 V38 H149" fill="none" stroke="#1f4e8c"[^>]*arrow-blue/);
  assert.match(svg, />やめる → 中止</);
  assert.match(svg, /stroke-dasharray="4 3" marker-end="url\(#arrow-red\)"\/>\n<text x="516" y="60" font-size="11" fill="#b42318">中止: 読めない</);
  assert.match(svg, /<text x="306" y="186" font-size="11" fill="#5b6470">はい<\/text>/);
  assert.equal((svg.match(/<defs>/g) || []).length, 1);
});

test('描いた SVG に #000000 が出ず、ルートの <svg> が fill に C.black を持つ', () => {
  const svg = renderFigure('phase と step の流れ図の雛形', {
    phase: [{ 番号: '1', 名前: '読み込み' }],
    step: [{ 番号: '1-1', 名前: '読む', 流れのパターン: '直列', 中止の条件: '読めない', 行き先: [] }],
  });
  assert.match(svg, new RegExp(`^<svg [^>]*fill="${C.black}"`));
  assert.equal(/#000000|#000(?![0-9a-f])/i.test(svg), false, '#000000 も #000 も出ない');
});

test('シナリオテストが受け持つテストケース: 棒の幅、漏れの行、流さない行の色', () => {
  const svg = renderFigure('シナリオテストが受け持つテストケースの雛形', {
    テストケース: [1, 2, 3, 4].map((n) => ({ 番号: String(n), 確かめ方: n === 1 ? 'スクリプトで確かめる' : 'スキルを流して確かめる' })),
    シナリオ: [
      { 番号: 'S1', 流すか: '流す', 流さない理由: 'なし', 含むケース: ['2'], 終わり方: 'step 5-1' },
      { 番号: 'S2', 流すか: '流さない', 流さない理由: '環境で作れない', 含むケース: ['3'], 終わり方: '中止' },
    ],
  });
  assert.match(svg, /受け持つのは 2 件、漏れは 2 件\(ケース 3、4\)/);
  assert.match(svg, /<rect x="0" y="28" width="220" height="26" fill="#1f4e8c"\/>/);
  assert.match(svg, />S1 流す\(5-1\)</);
  assert.match(svg, /<rect x="0" y="166" width="900" height="34" fill="#f0f2f5"\/>/);
  assert.match(svg, />ケース 3: S2、環境で作れない。ケース 4: どのシナリオにもない</);
  // 行は 98 から 3 行で 200、漏れの行が 208 から 238、凡例の y が 246、高さは 274
  assert.deepEqual(size(svg), [900, 274]);
});

test('シナリオの経路の図: 幅、当たらない phase、固定の phase、作業にない箱、作業の段を出さないとき', () => {
  const phase = ['1', '2', '3', '4'].map((n, i) => ({ 番号: n, 名前: ['読み込み', '入力の確定', '要約', '最終出力の確認とユーザーへの完了の報告'][i], 作業の番号: n === '3' ? ['1'] : [] }));
  const base = {
    phase,
    作業の番号の読み方: '列',
    作業: [{ 番号: '1', 作業: '議事録を要約する' }],
    正常系のシナリオ: { 番号: 'S1', 流すか: '流す', '通す phase': ['1', '2', '4'] },
    '正常系で除いた phase': { 値: [] },
  };
  const svg = renderFigure('シナリオの経路の図の雛形', base);
  assert.equal(size(svg)[0], 900);
  assert.match(svg, /✗ 正常系 S1 は、4 つの phase のすべてには当たらない\(当たらない phase: 3\)/);
  assert.match(svg, /<title>議事録を要約する<\/title>/);
  assert.doesNotMatch(svg, /作業にない/);
  const wide = renderFigure('シナリオの経路の図の雛形', { ...base, phase: [...phase, ...['5', '6', '7', '8', '9'].map((n) => ({ 番号: n, 名前: '作る', 作業の番号: [] }))] });
  // n が 9 のとき、W は 1304
  assert.equal(size(wide)[0], 1304);
  assert.match(wide, /作業にない/);
  const noWork = renderFigure('シナリオの経路の図の雛形', { ...base, 作業の番号の読み方: '読めない', 作業: [], phase: phase.map((p) => ({ ...p, 作業の番号: [] })) });
  assert.match(noWork, /上の段が phase の順/);
  assert.doesNotMatch(noWork, /点線の箱: 作業に当たらない phase/);
});

test('判定の結果の図: 合計の箱、ケースの箱の色、不合格と判定できないの行、高さ', () => {
  const svg = renderFigure('判定の結果の図の雛形', {
    合計: [['合格', '1'], ['不合格', '1'], ['判定できない', '0'], ['未実施', '1']].map(([名前, 値]) => ({ 名前, 値 })),
    ケース: [
      { 番号: 'TC-01', 実施したか: '実施した', 合否: '合格', 実行ごとの合否: 'S-01-1: 合格', 根拠か未実施の理由: '一致した' },
      { 番号: 'TC-02', 実施したか: '実施した', 合否: '不合格', 実行ごとの合否: 'S-02-1: 不合格', 根拠か未実施の理由: '違った' },
      { 番号: 'TC-03', 実施したか: '未実施', 合否: '合格', 実行ごとの合否: '', 根拠か未実施の理由: '流さない' },
    ],
  });
  assert.deepEqual(size(svg), [900, 56 + 46 + 24 + 18]);
  assert.match(svg, /<rect x="182" y="56" width="81" height="36" rx="6" fill="#eef1f5" stroke="#9aa1ab"\/>/);
  assert.match(svg, /fill="#b42318">ケース TC-02 · S-02-1: 不合格 · 違った</);
});

// SVG の色の値は、skill-factory の design-systems/skill-output/DESIGN.md の色の値の中にあるものだけとする。
// DESIGN.md がない PC(公開先の利用者の PC)では、この確かめを飛ばし、飛ばしたことを表示する
const findDesignMd = () => {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i += 1) {
    const p = path.join(dir, 'design-systems', 'skill-output', 'DESIGN.md');
    if (fs.existsSync(p)) return p;
    dir = path.dirname(dir);
  }
  return null;
};
const designMd = findDesignMd() ?? path.join(os.homedir(), 'Projects', 'skill-factory', 'design-systems', 'skill-output', 'DESIGN.md');
test('SVG の色の値が、DESIGN.md の色の値の中にある', { skip: fs.existsSync(designMd) ? false : 'DESIGN.md がないので、色の値の確かめを飛ばした' }, () => {
  const hex = (t) => new Set((t.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((c) => c.toLowerCase()));
  const allowed = hex(fs.readFileSync(designMd, 'utf8'));
  const own = hex(fs.readFileSync(fileURLToPath(new URL('../lib-figure.mjs', import.meta.url)), 'utf8'));
  assert.ok(own.size > 0);
  assert.deepEqual([...own].filter((c) => !allowed.has(c)), []);
  for (const c of Object.values(C)) assert.ok(allowed.has(c), `${c} が DESIGN.md にない`);
});
