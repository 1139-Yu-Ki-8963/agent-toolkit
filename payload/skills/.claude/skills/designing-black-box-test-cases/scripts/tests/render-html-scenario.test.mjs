#!/usr/bin/env node
// 目的: render-html.js が、シナリオを持つ JSON にだけ画面「シナリオ」を書くことと、シナリオだけでテストケースが 0 件の JSON でも HTML が壊れないことと、シナリオを持たない JSON(単体)の HTML に、シナリオの印が入らないことと、幅 1280px と 375px の確かめ(check-html.js)と見た目の確かめを通ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、../check-html.js、./scenario-fixtures.js、./visual-check.mjs、../../samples/*.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-scenario.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright の置き場を入れる)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { auditFile, launch, loadPlaywright } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const require = createRequire(import.meta.url);
const { scenarioOnly, withCases } = require('./scenario-fixtures.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-scenario-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const write = (name, J) => { const p = path.join(tmp, name + '.json'); fs.writeFileSync(p, JSON.stringify(J)); return p; };
const render = (jsonPath) => {
  const out = jsonPath.replace(/\.json$/, '.html');
  const r = spawnSync(process.execPath, [path.join(skill, 'scripts', 'render-html.js'), jsonPath, out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return fs.readFileSync(out, 'utf8');
};

const cases = [['結合', 'with', withCases('結合')], ['総合', 'with', withCases('総合')], ['結合', 'only', scenarioOnly('結合')], ['総合', 'only', scenarioOnly('総合')]];

for (const [stage, kind, J] of cases) {
  const label = stage + 'の' + (kind === 'with' ? 'シナリオとテストケースを持つ' : 'シナリオだけでテストケースが 0 件の') + ' JSON';
  test(label + ': 画面「シナリオ」と、サイドバーの項目「シナリオ」を書き、シナリオごとの流れと、属するテストケースを出す', () => {
    const html = render(write(`${kind}-${stage}`, J));
    assert.ok(html.includes('id="scn-' + stage + '"'), '画面「シナリオ」がない');
    assert.ok(new RegExp('<a class="item" href="#scn-' + stage + '"[^>]*data-n="3"').test(html), 'サイドバーの項目「シナリオ」の件数が 3 でない');
    assert.equal((html.match(/<details class="scn"/g) || []).length, 3);
    for (const sc of J.シナリオ) {
      assert.ok(html.includes('id="scn-' + stage + '-' + sc.ID.toLowerCase() + '"'), sc.ID + ' の開閉の枠がない');
      for (const f of sc.流れ) assert.ok(html.includes(f.名前.replace(/[()]/g, '')) || html.includes(f.名前), '流れの段 ' + f.名前 + ' がない');
    }
    for (const c of J.テストケース) assert.ok(html.includes('<a class="mono" href="#' + stage + '-' + c.ID.toLowerCase() + '">'), c.ID + ' へのリンクがない');
    assert.ok(/data-stat="全件">[\s\S]*?<div class="num">\d+ <small>件<\/small>/.test(html), '集計の箱「全件」がない');
    const summary = JSON.parse(html.match(/<script id="summary"[^>]*>([\s\S]*?)<\/script>/)[1]);
    assert.equal(summary.scenarios, 3);
    assert.equal(summary.total, J.テストケース.length);
  });
  test(label + ': 網羅の表に、シナリオの SC をリンクにして出す', () => {
    const html = render(write(`cover-${kind}-${stage}`, J));
    assert.ok(html.includes('<a class="mono" href="#scn-' + stage + '">SC-001</a>'), '網羅の表に SC-001 のリンクがない');
  });
}

test('シナリオだけの JSON: テストケースの画面の集計は「全件 0 件」で、絞り込みのボタンは 0 件を出し、一覧の行がない', () => {
  const html = render(write('zero', scenarioOnly('結合')));
  assert.ok(html.includes('data-f="すべて" aria-pressed="true">すべて 0</button>'));
  assert.equal((html.match(/<tr class="tc-row"/g) || []).length, 0);
  assert.equal((html.match(/<template id="[^"]+" class="tc">/g) || []).length, 0);
});

test('シナリオを持たない JSON(単体の見本)の HTML は、シナリオの画面、項目、見た目、SC- の字を持たない', () => {
  const samples = fs.readdirSync(path.join(skill, 'samples')).filter((n) => n.endsWith('.json'));
  assert.ok(samples.length >= 1);
  for (const n of samples) {
    const html = render(write('plain-' + n.replace(/\.json$/, ''), JSON.parse(fs.readFileSync(path.join(skill, 'samples', n), 'utf8'))));
    for (const bad of ['id="scn-', 'data-v="scn"', 'details.scn', 'scnflow', 'SC-0', '"scenarios"', 'scn|']) assert.ok(!html.includes(bad), n + ' の HTML に「' + bad + '」がある');
  }
});

for (const [stage, kind, J] of cases) {
  test(`${stage}の${kind === 'with' ? 'シナリオとテストケース' : 'シナリオだけ'}の JSON: check-html.js が、幅 1280px と 375px で問題 0 件`, { skip }, () => {
    const j = write(`chk-${kind}-${stage}`, J);
    const out = j.replace(/\.json$/, '.html');
    render(j);
    const r = spawnSync(process.execPath, [path.join(skill, 'scripts', 'check-html.js'), j, out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /問題なし/);
  });
  test(`${stage}の${kind === 'with' ? 'シナリオとテストケース' : 'シナリオだけ'}の JSON から書いた HTML は、幅 1280px と 375px、明るい表示と暗い表示で、共通の見た目の決まりの違反が 0 件`, { skip }, async () => {
    const j = write(`vis-${kind}-${stage}`, J);
    render(j);
    const v = await auditFile(pw, browser, j.replace(/\.json$/, '.html'));
    assert.deepEqual(v.map((x) => x.width + 'px ' + x.scheme + ' ' + x.check + ' ' + x.where + ' ' + x.text), []);
  });
}
