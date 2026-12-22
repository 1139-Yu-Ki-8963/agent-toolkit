#!/usr/bin/env node
// 目的: checkSentence が、総合と結合の例の文を合格にし、決まりの外れを 1 つずつ見つけ、check-sentences.mjs の終了コードが 0、1、2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../sentences.mjs、../check-sentences.mjs、受注の見本/シナリオ-結合.json、受注の見本/シナリオ-総合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkSentence } from '../sentences.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-sentences.mjs');
const all = {
  シナリオ文: '締め日を過ぎた受注を持つ担当者が、返品の申し出を受けた状態で、受注を取り消し、翌月に返金の請求が立つまで。',
  要素: { 誰が: '担当者', 状態: '返品の申し出を受けた状態', 行い: '受注を取り消し', 結果まで: '翌月に返金の請求が立つ' },
};
const join = {
  シナリオ文: '受注の画面から、受注の内容が、承認を通って出荷の台帳へ渡り、台帳に出荷の指示が登録される。',
  要素: { どこから: '受注の画面', データ: '受注の内容', どこへ: '出荷の台帳', 渡った先: '台帳に出荷の指示が登録される' },
};
const found = (base, stage, patch) => checkSentence(patch.シナリオ文 ?? base.シナリオ文, { ...base, ...patch }, stage).map((v) => v.内容).join(' / ');

test('例の文は、総合も結合も合格する', () => {
  assert.deepEqual(checkSentence(all.シナリオ文, all, '総合'), []);
  assert.deepEqual(checkSentence(join.シナリオ文, join, '結合'), []);
  assert.deepEqual(checkSentence(`${all.シナリオ文}【仮-1】`, all, '総合'), []);
});

test('総合の外れを見つける', () => {
  const t = all.シナリオ文;
  const cases = [
    [{ 要素: { ...all.要素, 誰が: '' } }, '誰が が空'],
    [{ 要素: { ...all.要素, 行い: '受注を消し' } }, 'が文にない'],
    [{ シナリオ文: t.replace('まで。', '。') }, '「まで。」で終わらない'],
    [{ シナリオ文: t.replace('受注を取り消し', '受注を取り消し(SC-001)') }, '英字'],
    [{ シナリオ文: t.replace('締め日', '受注画面で締め日') }, '語「画面」'],
    [{ シナリオ文: t.replace('締め日を', '状態: 締め日を') }, 'コロン'],
    [{ シナリオ文: t.replace('締め日を', '通常の状態で締め日を') }, '資料にない言い方'],
    [{ シナリオ文: t.replace('受注を持つ', '受注の受注を持つ') }, '重なっている'],
    [{ シナリオ文: t.replace('締め日', 'あ'.repeat(120)) }, '上限 120 字'],
    [{ シナリオ文: t.replace('締め日', 'あ、あ、あ、あ、あ、あ、') }, '読点が'],
    [{ シナリオ文: t.replace('受けた状態で、', '受けた状態で【仮-1】、') }, '参照が文の中にある'],
    [{ シナリオ文: `確かめる。${t}` }, '2 文以上'],
    [{ 担い手: '上長' }, '欄 担い手'],
  ];
  for (const [patch, want] of cases) assert.ok(found(all, '総合', patch).includes(want), `${want}: ${found(all, '総合', patch)}`);
});

test('結合の外れを見つける', () => {
  assert.ok(found(join, '結合', { シナリオ文: join.シナリオ文.replace('登録される。', '登録されることを見る。') }).includes('「渡った先」で終わらない'));
  assert.ok(found(join, '結合', { 要素: { ...join.要素, 渡った先: '出荷の台帳へ渡り、台帳に出荷の指示が登録される' } }).includes('繰り返している'));
  assert.ok(found(join, '結合', { 受け渡すデータ: ['数量'] }).includes('受け渡すデータ'));
});

test('見本の JSON のシナリオ文は、決まりに合う', () => {
  for (const stage of ['結合', '総合']) {
    const r = spawnSync(process.execPath, [script, path.join(here, '受注の見本', `シナリオ-${stage}.json`)], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  }
});

test('check-sentences.mjs は、外れで終了コード 1、引数の誤りと工程が分からないときは 2 を返す', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-sentences-'));
  try {
    const p = path.join(tmp, '案.json');
    fs.writeFileSync(p, JSON.stringify({ シナリオ: [{ 名前: '返品', ...all, シナリオ文: '返品する。' }] }));
    const r = spawnSync(process.execPath, [script, p, '総合'], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes('返品'));
    assert.equal(spawnSync(process.execPath, [script, p], { encoding: 'utf8' }).status, 2);
    assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
