#!/usr/bin/env node
// 目的: render-html.js が、シナリオ入りでテストケースが 0 件のテストケースの JSON(結合と総合の見本)から、シナリオの ID と名前と流れの段と網羅の表と仮に決めた点を持つ HTML を書くことを確かめる。render-html.js がシナリオのページを持たないときは、飛ばす。
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、../../scripts/tests/受注の見本/テストケース-結合.json、../../scripts/tests/受注の見本/テストケース-総合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const skill = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const render = path.join(skill, 'scripts', 'render-html.js');
const skip = !fs.readFileSync(render, 'utf8').includes('シナリオ') && 'render-html.js がシナリオのページを持たない';
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-html-scenarios-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

for (const stage of ['結合', '総合']) {
  test(`${stage}: シナリオの ID と名前と流れと網羅の × の行と仮に決めた点が、HTML にある`, { skip }, () => {
    const json = JSON.parse(fs.readFileSync(path.join(skill, 'scripts', 'tests', '受注の見本', `テストケース-${stage}.json`), 'utf8'));
    const out = path.join(tmp, `${stage}.html`);
    const r = spawnSync(process.execPath, [render, path.join(skill, 'scripts', 'tests', '受注の見本', `テストケース-${stage}.json`), out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const html = fs.readFileSync(out, 'utf8');
    for (const sc of json['シナリオ']) {
      assert.ok(html.includes(sc['ID']), `${sc['ID']} がない`);
      assert.ok(html.includes(sc['名前']), `${sc['名前']} がない`);
      for (const step of sc['流れ']) assert.ok(html.includes(step['名前'].replace(/&/g, '&amp;')), `流れの段 ${step['名前']} がない`);
    }
    assert.ok(html.includes('出荷指示メールが届かなかったとき'), '網羅の × の行がない');
    for (const row of json['節']['仮に決めた点']) assert.ok(html.includes(`仮-${row['番号']}`), `仮-${row['番号']} がない`);
  });
}
