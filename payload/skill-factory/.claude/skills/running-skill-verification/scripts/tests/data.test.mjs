#!/usr/bin/env node
// 目的: data.mjs が、形の名前を決め、形とつながりの外れを止め、同じ中身から同じ識別を作るかを確かめる
// 引数: なし
// 読むもの: ../../references/ の下のすべての .schema.json と、プロンプトの結果.つながり.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { expandLinks, formName, identity, linkProblems, readJson, shapeProblems, writeJson, writeJsonIfChanged } from '../data.mjs';
import { run as checkShape } from '../check-shape.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

const references = path.join(import.meta.dirname, '..', '..', 'references');

test('形の名前と識別', () => {
  assert.deepEqual(['判定-3.json', '直しの判定-1.json', '外の状態-前.json', '回.json'].map(formName), ['判定者の返り値', '直しの判定者の返り値', '外の状態', '回']);
  assert.equal(identity('a', 1), identity('a', 1));
  assert.notEqual(identity('a', 1), identity('a', 2));
});

test('形とつながりの外れを止める', { skip: AJV_SKIP }, () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'data-'));
  try {
    const file = path.join(dir, 'プロンプトの結果.json');
    writeJson(path.join(dir, '差分.json'), { 直し: [{ 番号: 1, skill: 'a', ファイル: 'SKILL.md', 位置: '先頭', 前の文: '', 後の文: 'x' }] });
    const value = { 理由: [{ 番号: 1, 理由: 'x' }] };
    assert.equal(writeJsonIfChanged(file, value, { 番号: dir }), true);
    assert.equal(writeJsonIfChanged(file, value, { 番号: dir }), false);
    const nested = [{ 配列: '/回/*/外れ', 先のファイル: 'runs/<番号>/採点.json' }];
    assert.deepEqual(expandLinks(nested, { 回: [{ 番号: 1, 外れ: [] }, { 番号: 2, 外れ: [{}] }] }), [{ 配列: '/回/1/外れ', 先のファイル: 'runs/2/採点.json' }], '親の項目ごとの行に開く');
    assert.deepEqual(expandLinks([{ 配列: '/回/*/結果/条件', 先のファイル: 'x' }], { 回: [{ 結果: null }, { 結果: { 条件: [{}] } }] }), [{ 配列: '/回/1/結果/条件', 先のファイル: 'x' }], '値が null の欄の下は除く');
    assert.deepEqual(readJson(file), value);
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.throws(() => writeJson(file, { ...value, 余り: 1 }), /形にない欄/);
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.throws(() => readJson(file), /形にない欄/);
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.throws(() => writeJson(file, { ...value, 理由: [{ 番号: 2, 理由: 'x' }] }, { 番号: dir }), /値 2 が 差分\.json/);
    assert.equal(linkProblems(file, { 番号: dir }).length, 1);
    fs.writeFileSync(file, 'JSON でない');
    assert.equal(shapeProblems(file).length, 1);
    // 形のファイル自体が、Ajv の厳密な検査で読める閉じた形かを、全件で確かめる
    for (const name of fs.readdirSync(references).filter((n) => n.endsWith('.schema.json'))) {
      fs.writeFileSync(file, 'null');
      const lines = checkShape(path.join(references, name), file).lines.join('\n');
      assert.ok(!/形のファイル/.test(lines), name + ': ' + lines);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
