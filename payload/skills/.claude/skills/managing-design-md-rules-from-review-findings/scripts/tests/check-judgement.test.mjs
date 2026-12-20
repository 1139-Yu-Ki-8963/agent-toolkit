#!/usr/bin/env node
// 目的: check-judgement.mjs が、実行者の判断の結果の抜け、閉じた選択肢の外、根拠の引用の外れ、決まらないの選択を見つけるかを確かめる
// 引数: なし
// 読むもの: なし(見本の DESIGN.md を make-sample.mjs から読む)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { DESIGN_MD } from '../make-sample.mjs';
import { check } from '../check-judgement.mjs';

const unit = (name, state, extra = {}) => ({ 単位: name, 出どころ: ['lint'], 規則の文: name, 回数: 2, 箇所数: 2, 回の識別: ['a', 'b'], 最初の回: 'a', 最後の回: 'b', 状態: state, 状態の理由: '理由', 既にある規則の番号: null, 重さ: '直す', 確かめる場所: 'コード', 違反の例: { ファイル: null, 行: null, 引用: null }, 書き戻しの記録の最新の件: null, ...extra });
const heading = DESIGN_MD.split('\n').findIndex((l) => l.startsWith('### Colors-01:')) + 1;
const sorted = {
  基準: { 繰り返しの回数: 2, 剪定の回数: 3 },
  単位: [unit('Colors-01', '書き戻す', { 既にある規則の番号: 'Colors-01', 出どころ: ['checking-ui-against-design-md'] }), unit('lint:x', '書き戻す'), unit('Colors-02', '機械へ移す', { 既にある規則の番号: 'Colors-01' })],
  規則の候補: ['Colors-01'], トークンの候補: ['colors.text', 'spacing.md'],
};
const good = {
  書き戻し: [
    { 単位: 'Colors-01', 頭の語: 'Colors', 原因の規則の番号: 'Colors-01', 根拠: null, 規則の文: '文字の色は `colors.text` とする', 合格の例: '`color: #1A1A1C`', トークン: ['colors.text'] },
    { 単位: 'lint:x', 頭の語: 'Layout', 原因の規則の番号: 'なし', 根拠: null, 規則の文: '余白は `spacing.md` とする', 合格の例: '`padding: 16px`', トークン: ['spacing.md'] },
  ],
  写し先: [{ 単位: 'Colors-02', 写し先: 'color', 規則の文: '文字の色は `colors.text` の値だけにする', 根拠: { ファイル: 'DESIGN.md', 行: heading, 引用: '### Colors-01' } }],
};
const run = (judged) => check({ sorted, judged, designText: DESIGN_MD });
const withEdit = (f) => { const j = structuredClone(good); f(j); return run(j); };

test('合格する判断の結果は、外れも決まらないも 0 件になる', () => {
  const r = run(good);
  assert.deepEqual(r, { problems: [], undecided: [] });
});

test('判断の抜けと、状態に当たらない単位と、同じ単位の重なりを見つける', () => {
  assert.match(withEdit((j) => { j.書き戻し.pop(); }).problems.join('\n'), /単位 lint:x の判断がない/);
  assert.match(withEdit((j) => { j.写し先[0].単位 = 'lint:x'; }).problems.join('\n'), /単位 Colors-02 の判断がない/);
  assert.match(withEdit((j) => { j.書き戻し.push(structuredClone(j.書き戻し[0])); }).problems.join('\n'), /2 件以上ある/);
});

test('スクリプトが決めた規則の番号と食い違う判断と、閉じた選択肢の外を見つける', () => {
  assert.match(withEdit((j) => { j.書き戻し[0].原因の規則の番号 = 'なし'; }).problems.join('\n'), /なしとしている|でない/);
  assert.match(withEdit((j) => { j.書き戻し[1].原因の規則の番号 = 'Colors-77'; }).problems.join('\n'), /規則の候補にない/);
  assert.match(withEdit((j) => { j.書き戻し[1].トークン = ['colors.nothing']; }).problems.join('\n'), /トークンの候補にない/);
});

test('根拠の引用が DESIGN.md の行にないとき、と、写し先の形に合わない規則の文を見つける', () => {
  assert.match(withEdit((j) => { j.写し先[0].根拠.引用 = 'ない引用'; }).problems.join('\n'), /引用「ない引用」がない/);
  assert.match(withEdit((j) => { j.写し先[0].規則の文 = '文字の色をそろえる'; }).problems.join('\n'), /写し先 color の形でない/);
  assert.match(withEdit((j) => { j.写し先[0].写し先 = 'なし'; }).problems.join('\n'), /写し先がなしなのに規則の文がある/);
  assert.match(withEdit((j) => { j.書き戻し[0].規則の文 = '1 行目\n2 行目'; }).problems.join('\n'), /1 行で 200 字以内/);
});

test('決まらないが選ばれたときは、外れでなく undecided に入る', () => {
  assert.equal(withEdit((j) => { j.写し先[0].写し先 = '決まらない'; }).undecided.length, 1);
  assert.equal(withEdit((j) => { j.書き戻し[1].原因の規則の番号 = '決まらない'; }).undecided.length, 1);
});

test('読めないファイルを渡すと、終了コード 2 で、ユーザーが次にすることを標準エラーに出す', () => {
  const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-judgement.mjs'), '/ない/a.json', '/ない/b.json', '/ない/DESIGN.md'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /ユーザーが次にすること:/);
});
