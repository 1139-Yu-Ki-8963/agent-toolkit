#!/usr/bin/env node
// 目的: 決まり/判断の確かめ.sql が、実行者の判断の結果の抜け、閉じた選択肢の外、根拠の引用の外れ、決まらないの選択を見つけるかを確かめる
// 引数: なし
// 読むもの: なし(見本の DESIGN.md を make-sample.mjs から読む)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { DESIGN_MD } from '../make-sample.mjs';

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
const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const schema = (n) => path.join(S, '..', 'references', `${n}.schema.json`);
// 一時フォルダに 3 ファイルを置いて、SKILL.md の step と同じコマンドを動かす
function call(judged, { files = true } = {}) {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'judge-'));
  try {
    const design = path.join(d, 'DESIGN.md');
    if (files) {
      fs.writeFileSync(path.join(d, '仕分け結果.json'), JSON.stringify(sorted));
      fs.writeFileSync(path.join(d, '判断の結果.json'), JSON.stringify(judged));
      fs.writeFileSync(design, DESIGN_MD);
    }
    return spawnSync(process.execPath, [path.join(S, '../../共通/scripts/shared', '確かめる.mjs'), path.join(S, '決まり/判断の確かめ.sql'), '--形', `判断=${schema('判断の結果')}`, '--形', `仕分け=${schema('仕分け結果')}`, '--終了', '判断=2,1', '--終了', '仕分け=1,1',
      `判断=${path.join(d, '判断の結果.json')}`, `仕分け=${path.join(d, '仕分け結果.json')}`, `DESIGN:=${design}`], { encoding: 'utf8' });
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
}
// 終了コード 1 の行は外れ、3 の行は決まらない
const run = (judged) => {
  const r = call(judged);
  const lines = JSON.parse(r.stdout).問題.map((p) => p.理由);
  return { problems: r.status === 1 ? lines : [], undecided: r.status === 3 ? lines : [] };
};
const withEdit = (f) => { const j = structuredClone(good); f(j); return run(j); };

test('合格する判断の結果は、外れも決まらないも 0 件になる', { skip: AJV_SKIP }, () => {
  const r = run(good);
  assert.deepEqual(r, { problems: [], undecided: [] });
});

test('判断の抜けと、状態に当たらない単位と、同じ単位の重なりを見つける', { skip: AJV_SKIP }, () => {
  assert.match(withEdit((j) => { j.書き戻し.pop(); }).problems.join('\n'), /単位 lint:x の判断がない/);
  assert.match(withEdit((j) => { j.写し先[0].単位 = 'lint:x'; }).problems.join('\n'), /単位 Colors-02 の判断がない/);
  assert.match(withEdit((j) => { j.書き戻し.push(structuredClone(j.書き戻し[0])); }).problems.join('\n'), /2 件以上ある/);
});

test('スクリプトが決めた規則の番号と食い違う判断と、閉じた選択肢の外を見つける', { skip: AJV_SKIP }, () => {
  assert.match(withEdit((j) => { j.書き戻し[0].原因の規則の番号 = 'なし'; }).problems.join('\n'), /なしとしている|でない/);
  assert.match(withEdit((j) => { j.書き戻し[1].原因の規則の番号 = 'Colors-77'; }).problems.join('\n'), /規則の候補にない/);
  assert.match(withEdit((j) => { j.書き戻し[1].トークン = ['colors.nothing']; }).problems.join('\n'), /トークンの候補にない/);
});

test('根拠の引用が DESIGN.md の行にないとき、と、写し先の形に合わない規則の文を見つける', { skip: AJV_SKIP }, () => {
  assert.match(withEdit((j) => { j.写し先[0].根拠.引用 = 'ない引用'; }).problems.join('\n'), /引用「ない引用」がない/);
  assert.match(withEdit((j) => { j.写し先[0].規則の文 = '文字の色をそろえる'; }).problems.join('\n'), /写し先 color の形でない/);
  assert.match(withEdit((j) => { j.写し先[0].写し先 = 'なし'; }).problems.join('\n'), /写し先がなしなのに規則の文がある/);
  assert.match(withEdit((j) => { j.書き戻し[0].規則の文 = '1 行目\n2 行目'; }).problems.join('\n'), /1 行で 200 字以内/);
});

test('決まらないが選ばれたときは、外れでなく undecided に入る', { skip: AJV_SKIP }, () => {
  assert.equal(withEdit((j) => { j.写し先[0].写し先 = '決まらない'; }).undecided.length, 1);
  assert.equal(withEdit((j) => { j.書き戻し[1].原因の規則の番号 = '決まらない'; }).undecided.length, 1);
});

test('ファイルがないと 1 か 2、引数が足りないと 2 で終わる', { skip: AJV_SKIP }, () => {
  const r = call(good, { files: false });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  // 読めないときも、ユーザーが次にすることを出す
  assert.match(r.stdout + r.stderr, /ユーザーが次にすること:|"直し方": ?"[^"]+"/);
  assert.equal(spawnSync(process.execPath, [path.join(S, '../../共通/scripts/shared', '確かめる.mjs'), path.join(S, '決まり/判断の確かめ.sql')], { encoding: 'utf8' }).status, 2);
});
