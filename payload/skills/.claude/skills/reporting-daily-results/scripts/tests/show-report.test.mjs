#!/usr/bin/env node
// 目的: show-report.mjs が、見出しと、種類の順の成果の行と、作業した人の一言を出し、形に合わない JSON に 1、引数の誤りに 2 で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../show-report.mjs、../../samples/本日の成果の報告.txt
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { render } from '../show-report.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, '..', 'show-report.mjs');
const TMP = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-report-'));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const item = (番号, 種類, 文, 作業した人 = 'ユーザー', 次の作業を変えるか = 'はい') => ({ 番号, 種類, 作業した人, 次の作業を変えるか, 文 });
const outcome = (成果) => ({ 成果, 根拠: [], 決まらない: [] });
const launch = (args, script = SCRIPT) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('成果を、種類の順に並べ、同じ種類の中は元の順のまま出す', () => {
  const got = render(outcome([item('D1', '改善の方向', 'う'), item('D2', '調べたこと', 'い'), item('D3', '調べたこと', 'あ')]));
  assert.equal(got, '**本日の成果**\n- い\n- あ\n- う');
});

test('6 個を超えるときは、次の作業を変える成果を先に残す', () => {
  const list = [1, 2, 3, 4, 5, 6, 7].map((n) => item(`D${n}`, '調べたこと', `文${n}`, 'ユーザー', n === 2 ? 'いいえ' : 'はい'));
  assert.equal(render(outcome(list)), ['**本日の成果**', ...[1, 3, 4, 5, 6, 7].map((n) => `- 文${n}`)].join('\n'));
});

test('作業した人を判別できない成果は、一言を添える', () => {
  assert.equal(render(outcome([item('D1', '問題点', 'あ', '判別できない')])), '**本日の成果**\n- あ(だれの作業かは、材料から判別できない)');
});

test('出力の見本と同じ文面を、リンクを通ったパスでも出す', { skip: AJV_SKIP }, () => {
  const sample = fs.readFileSync(path.join(HERE, '..', '..', 'samples', '本日の成果の報告.txt'), 'utf8');
  const kinds = ['調べたこと', '問題点', '優先順位', '改善の方向'];
  const file = path.join(TMP, 'o.json');
  fs.writeFileSync(file, JSON.stringify(outcome(sample.trim().split('\n').slice(1).map((l, i) => item(`D${i + 1}`, kinds[i], l.slice(2))))));
  const link = path.join(TMP, 'link.mjs');
  fs.symlinkSync(SCRIPT, link);
  for (const script of [SCRIPT, link]) {
    const r = launch([file], script);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), sample.trim());
  }
});

test('形に合わない JSON は 1、引数の誤りは 2', { skip: AJV_SKIP }, () => {
  const file = path.join(TMP, 'bad.json');
  fs.writeFileSync(file, '{}');
  assert.equal(launch([file]).status, 1);
  assert.equal(launch([]).status, 2);
});
