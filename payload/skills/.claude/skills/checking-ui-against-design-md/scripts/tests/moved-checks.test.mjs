#!/usr/bin/env node
// 目的: 本体を決まりに移したテストのうち、表の行で書けない件を確かめる。結果のフォルダを作る決まりが、前の版の npm のキャッシュだけを消すことと、本物の compare-findings.mjs の件数から次に行うことが決まることの 2 つ
// 引数: なし(node --test で実行する)
// 読むもの: ../shared/、../../references/、./helper.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { SCRIPTS, checkAndWrite, finding, readJson, round, run, world } from './helper.mjs';

test('前の版がスキルの道具のフォルダに作った npm のキャッシュを消し、ほかは残す', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'result-folder-'));
  try {
    // 本物の道具のフォルダに触らないため、決まりと部品の写しを一時のスキルのフォルダで動かす
    const skill = path.join(tmp, 'skill');
    for (const f of ['../共通/scripts/shared/書き出す.mjs', '../共通/scripts/shared/確かめる.mjs', 'references/結果のフォルダを作る.sql']) fs.cpSync(path.join(SCRIPTS, '..', f), path.join(skill, f));
    fs.mkdirSync(path.join(skill, '.tools', '.npm-cache', '_cacache'), { recursive: true });
    fs.writeFileSync(path.join(skill, '.tools', 'package.json'), '{}');
    const out = path.join(tmp, 'r');
    const r = spawnSync(process.execPath, [path.join(skill, 'scripts', '../../共通/scripts/shared', '書き出す.mjs'), '--スキル', skill, '../references/結果のフォルダを作る.sql', `書く先:=${out}`, `結果:=${out}`, `スキル:=${skill}`], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(fs.readdirSync(path.join(skill, '.tools')), ['package.json']);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('本物の compare-findings.mjs の件数を読んで、次に行うことを決める', { skip: AJV_SKIP }, () => {
  const w = world('next-action');
  try {
    const r = round(w);
    const x = checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]);
    assert.equal(x.status, 0, x.stderr);
    const input = path.join(r.tmp, '確定した入力.json');
    const shape = (n) => `../references/${n}.schema.json:../references/確かめるだけ.sql`;
    const ask = (end) => {
      fs.writeFileSync(input, JSON.stringify({ ...readJson(input), 終わり方: end }));
      const a = run('../../共通/scripts/shared/書き出す.mjs', '../references/次に行うこと.sql', '--確かめ', `入力=${shape('確定した入力')}`, '--確かめ', `結果=${shape('突き合わせた結果')}`, `入力=${input}`, `結果=${path.join(r.tmp, '突き合わせた結果.json')}`);
      assert.equal(a.status, 0, a.stderr);
      return JSON.parse(a.stdout);
    };
    assert.deepEqual(ask('報告まで'), { 次に行うこと: '終える', 直した行の番号: [] });
    assert.deepEqual(ask('修正まで'), { 次に行うこと: '指摘を直す', 直した行の番号: [] });
  } finally { w.cleanup(); }
});

test('指示文を作る決まりは、レビュアーごとの空の作業用のフォルダを作り、束 2 の指示文の「なし」の欄が 5 つある', { skip: AJV_SKIP }, () => {
  // 入力は、指示文の表の 1 行目と同じ
  const table = readJson(path.join(SCRIPTS, 'tests', '表/指示文.表.json'));
  const c = table.場合[0];
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'prompts-')));
  try {
    const fill = (s) => s.replaceAll('<一時>', tmp).replaceAll('<スクリプト>', path.join(SCRIPTS, 'tests'));
    for (const [name, value] of Object.entries({ ...table.ファイル, ...c.ファイル })) fs.writeFileSync(path.join(tmp, name), fill(typeof value === 'string' ? value : JSON.stringify(value)));
    const r = run('../../共通/scripts/shared/書き出す.mjs', ...(c.引数 ?? table.引数).map(fill));
    assert.equal(r.status, 0, r.stderr);
    for (const who of ['1-1', '1-2']) assert.deepEqual(fs.readdirSync(path.join(tmp, '作業', who)), []);
    assert.equal(fs.readFileSync(path.join(tmp, '指示文', '2-1.md'), 'utf8').split('\n   なし\n').length - 1, 5);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
