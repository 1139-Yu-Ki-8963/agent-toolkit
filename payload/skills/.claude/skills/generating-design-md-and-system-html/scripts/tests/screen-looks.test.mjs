#!/usr/bin/env node
// 目的: 決定の記録が項目「画面に出た部品の見た目」を持つとき、見本の画面の部品の使いみちが、決めた見た目の 10 の欄で描かれ、印が「決めた(画面で測った): <部品の使いみち>」になり、独自のタグの部品も使いみちの見本の部品に当てはめて描かれ、DESIGN.md の Components の規則に見た目の値が入り、確かめが取り違えを見つけることと、項目を持たない決定の記録は今までのとおり動くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-html.mjs、決まり/check-html.sql、find-inputs.mjs、build-html.mjs、decision-record.mjs、make-sample.mjs、sample/決定の記録.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { documentOf } from '../build-html.mjs';
import { checkHtml } from './html-points.mjs';
import { MARK_MEASURED, MARK_UNDECIDED, looksCss, partState, renderScreen, undrawnParts } from '../build-html.mjs';
import { parseRecord, recordProblems } from '../decision-record.mjs';
import { parseDecisions } from '../read-decisions.mjs';
import { withLooks, writeProject } from '../make-sample.mjs';
import { inputStop, REMEASURE } from '../find-inputs.mjs';

const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'screen-looks-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const sampleRecord = () => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'sample', '決定の記録.json'), 'utf8');
const buttonLook = (decisions) => decisions.looks.find((l) => l.use === 'ボタン');

test('見た目の決定を持つ部品の使いみちは、決めた見た目の 10 の欄で描き、印は「決めた(画面で測った): <部品の使いみち>」で、同じタグの最初の要素の横に 1 つ出る', () => {
  const decisions = parseDecisions(withLooks(sampleRecord()));
  const r = renderScreen({ decisions, inventory: {} });
  const buttons = r.slots.filter((s) => s.tag === 'button');
  assert.ok(buttons.length > 1 && buttons.every((s) => s.state === MARK_MEASURED), 'ボタンの使いみちは、すべて画面で測った見た目の状態');
  assert.equal([...r.html.matchAll(/data-ds-mark="決めた\(画面で測った\)">決めた\(画面で測った\): ボタン</g)].length, 1);
  assert.match(r.html, /<button [^>]*data-ds-look="ボタン"/);
  assert.match(r.css, /\[data-ds-look="ボタン"\]\[data-ds-role\]\{background-color:#0b6e4f;color:#ffffff;font-family:Noto Sans JP;font-size:16px;font-weight:700;line-height:24px;padding:12px 24px 12px 24px;margin:0px 0px 0px 0px;border:0px none #0b6e4f;border-radius:8px\}/);
  assert.equal(r.css.includes(looksCss(decisions.looks)), true);
  // 見た目の決定がない部品の使いみちは、今までの状態のまま。
  assert.equal(r.slots.filter((s) => s.tag === 'input').every((s) => s.state !== MARK_MEASURED), true);
});

test('独自のタグの部品は、画面に出た見た目の決定があれば、使いみちの見本の部品に当てはめて描き、見本の画面に描けない部品に挙げない', () => {
  const decisions = parseDecisions(withLooks(sampleRecord()));
  assert.equal(buttonLook(decisions).tag, 'x-widget');
  assert.deepEqual(undrawnParts(decisions.parts).map((p) => p.tag), ['x-widget'], '見た目の決定を渡さなければ、描けない部品に挙がる');
  assert.deepEqual(undrawnParts(decisions.parts, decisions.looks).map((p) => p.tag), []);
  const state = partState('button', decisions.parts, {}, decisions.looks);
  assert.equal(state.state, MARK_MEASURED);
  assert.equal(state.look.use, 'ボタン');
});

test('見た目の決定を持たない決定の記録は、今までのとおり(状態にも CSS にも画面で測ったが出ない)', () => {
  const decisions = parseDecisions(sampleRecord());
  assert.deepEqual(decisions.looks, []);
  const r = renderScreen({ decisions, inventory: {} });
  assert.equal(r.slots.some((s) => s.state === MARK_MEASURED), false);
  assert.doesNotMatch(r.html, /data-ds-look|決めた\(画面で測った\)/);
  assert.doesNotMatch(r.css, /data-ds-look/);
  assert.equal(r.slots.some((s) => s.state === MARK_UNDECIDED), true);
});

test('決定の記録の確かめは、見た目の決定に対応する規則が 1 件でないときと、使いみちが重なるときと、決定の番号が重なるときに挙げる', () => {
  const text = withLooks(sampleRecord());
  assert.deepEqual(recordProblems(text), []);
  const r = JSON.parse(text);
  r.規則 = r.規則.filter((x) => x.番号の由来 !== '画面の見た目の決定 D7');
  assert.match(recordProblems(JSON.stringify(r)).join('\n'), /画面に出た見た目の決定 D7 に対応する規則が、0 件ある/);
  const dup = JSON.parse(text);
  dup['画面に出た部品の見た目'][1] = { ...dup['画面に出た部品の見た目'][0], 決定の番号: 'D3' };
  const problems = recordProblems(JSON.stringify(dup)).join('\n');
  assert.match(problems, /使いみち「ボタン」が重なっている/);
  assert.match(problems, /決定の番号 D3 が重なっている/);
});

test('入力の確かめは、画面に出た部品の見た目を最後に持つ決定の記録を通し、前の方に置いた記録を並びの誤りとして止める', { skip: AJV_SKIP }, () => {
  const dir = path.join(D, 'order');
  fs.mkdirSync(dir, { recursive: true });
  writeProject(dir, { looks: true });
  assert.equal(inputStop(dir), null);
  const file = path.join(dir, 'DESIGN.mdの決定の記録.json');
  const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
  const moved = { 画面に出た部品の見た目: rec['画面に出た部品の見た目'], ...Object.fromEntries(Object.entries(rec).filter(([k]) => k !== '画面に出た部品の見た目')) };
  fs.writeFileSync(file, `${JSON.stringify(moved, null, 2)}\n`);
  assert.match(inputStop(dir)?.reason ?? '', /項目の並びが形のファイルの required の順/);
});

test('DESIGN.md の Components の規則に見た目の値が入り、デザインシステムの HTML の確かめを通り、見た目の CSS を直すと確かめが挙げる', { skip: AJV_SKIP }, () => {
  const dir = path.join(D, 'p');
  fs.mkdirSync(dir, { recursive: true });
  writeProject(dir, { looks: true });
  const design = fs.readFileSync(path.join(dir, 'DESIGN.md'), 'utf8');
  assert.match(design, /### Components-05: ボタンの部品 `x-widget\[type=text\]\.wide` は、画面で測った見た目\(背景の色 `#0b6e4f`、文字の色 `#ffffff`、書体 `Noto Sans JP`/);
  assert.match(design, /- 確かめる場所: コードと画面/);
  const html = documentOf(dir, '2026-12-04 10:30').html;
  assert.deepEqual(checkHtml(html, dir), []);
  assert.match(html, /data-screen-measured/);
  const bad = html.replace('#0b6e4f;color:#ffffff', '#0b6e50;color:#ffffff');
  assert.match(checkHtml(bad, dir).join('\n'), /画面に出た見た目の決定の見た目が、見本の画面の CSS に決定の値のまま入っていない/);
  const wrongMark = html.replace('決めた(画面で測った): ボタン&lt;', '決めた(画面で測った): ボタンX&lt;');
  assert.notEqual(wrongMark, html);
  assert.match(checkHtml(wrongMark, dir).join('\n'), /「決めた\(画面で測った\)」の印「決めた\(画面で測った\): ボタンX」が、画面に出た見た目の決定と合わない/);
});

test('見た目の番号が、見た目から作る番号と違うときと、画面の見た目の現状調査結果の同じ使いみちの見た目の種類にないときは、理由と次にすることを出して止める', { skip: AJV_SKIP }, () => {
  const p = path.join(D, 'numbers');
  fs.mkdirSync(p);
  writeProject(p, { looks: true });
  const rec = path.join(p, 'DESIGN.mdの決定の記録.json');
  const text = fs.readFileSync(rec, 'utf8');
  assert.equal(inputStop(p), null);
  const other = JSON.parse(text);
  other['画面に出た部品の見た目'][0].見た目の番号 = 'm-ffffffffffffffff';
  fs.writeFileSync(rec, JSON.stringify(other, null, 2));
  assert.match(inputStop(p).reason, /\/画面に出た部品の見た目\/0\/見た目の番号: 値 m-ffffffffffffffff が、使いみちとタグと種類の属性とクラスと見た目から作る番号 m-[0-9a-f]{16} と違う/);
  // 画面を測る前の結果に置き換えると、番号の指す先がなくなる。
  writeProject(p);
  fs.writeFileSync(rec, text);
  const stop = inputStop(p);
  assert.match(stop.reason, /使いみち ボタン の見た目の種類にない/);
  assert.equal(stop.next, REMEASURE);
});
