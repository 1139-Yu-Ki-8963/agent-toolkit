#!/usr/bin/env node
// 目的: 架空の受注の業務の資料から、結合と総合を 1 回ずつ流した出力のフォルダに、シナリオ-<工程>.json と シナリオ-<工程>.html だけができ、テストケース-<工程>.json と テスト仕様書-<工程>.html ができないこと、SKILL.md の最終出力の表のとおりであること、シナリオがすべて出典を持つこと、網羅の × が足りない箇所の行にあること、資料に無いことが仮に決めた点になること、流し直しても ID が変わらないことを、書き込みのスクリプト(write-scenarios-json.js、write-html.mjs)の流しで確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../../SKILL.md、受注の見本/部分-結合.json、受注の見本/部分-総合.json、受注の見本/業務の資料/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

// 最終出力の確かめは、共有の 1 本(../共通/scripts/shared/)を呼ぶ。指摘は標準出力の JSON に出る
function finalCheck(cwd, skillMd, work, ...pairs) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared');
  const r = spawnSync(process.execPath, [path.join(dir, '確かめる.mjs'), path.join(dir, '最終出力.sql'), `skill:=${skillMd}`, `作業:=${work}`, ...pairs.map((p) => `埋:${p.replace('=', ':=')}`)], { encoding: 'utf8', cwd });
  return { status: r.status, stdout: r.stdout, stderr: `${r.stdout}${r.stderr}` };
}

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'outputs-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const node = (script, args, cwd = skill) => spawnSync(process.execPath, [path.join(skill, 'scripts', script), ...args], { encoding: 'utf8', cwd });
const { command } = createRequire(import.meta.url)('./シナリオの確かめ.js');
const part = (stage) => path.join(here, '受注の見本', `部分-${stage}.json`);

test('同じ業務のフォルダに結合、総合、テストケースの出力があっても、最終出力の確かめに通る', () => {
  const work = path.join(tmp, '同じフォルダ');
  const out = path.join(work, '出力', '受注');
  fs.mkdirSync(out, { recursive: true });
  fs.mkdirSync(path.join(work, '.tools'));
  for (const name of ['シナリオ-結合.json', 'シナリオ-結合.html', 'シナリオ-総合.json', 'シナリオ-総合.html', 'テストケース-結合.json', 'テスト仕様書-結合.html']) fs.writeFileSync(path.join(out, name), 'x');
  for (const stage of ['結合', '総合']) {
    const r = finalCheck(skill, path.join(skill, 'SKILL.md'), work, '出力先のフォルダ=出力', '業務の名前=受注', `工程=${stage}`, 'ツールのフォルダのパス=.tools');
    assert.equal(r.status, 0, r.stderr);
  }
});

for (const stage of ['結合', '総合']) {
  const out = path.join(tmp, stage, '受注');
  fs.mkdirSync(out, { recursive: true });
  const jsonPath = path.join(out, `シナリオ-${stage}.json`);
  const htmlPath = path.join(out, `シナリオ-${stage}.html`);

  test(`${stage}: 1 回流すと、シナリオ-${stage}.json と シナリオ-${stage}.html だけができ、テストケースの JSON とテスト仕様書の HTML ができない`, { skip: AJV_SKIP }, () => {
    let r = node('write-scenarios-json.js', [jsonPath, stage, part(stage)]);
    assert.equal(r.status, 0, r.stderr);
    r = spawnSync(process.execPath, command(jsonPath), { encoding: 'utf8', cwd: skill });
    assert.equal(r.status, 0, r.stderr);
    r = node('../../共通/scripts/shared/書き出す.mjs', ['決まり/シナリオの決まり.sql', `対象=${jsonPath}`]);
    assert.equal(r.status, 0, r.stderr);
    r = node('../../共通/scripts/shared/HTMLを作る.mjs', [path.join(skill, 'assets', 'シナリオの画面.json'), jsonPath, htmlPath]);
    assert.equal(r.status, 0, r.stderr);
    r = node('../../共通/scripts/shared/確かめる.mjs', [path.join(skill, 'scripts', '決まり/check-html-written.sql'), 'ファイル:=' + htmlPath]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(fs.readdirSync(out).sort(), [`シナリオ-${stage}.html`, `シナリオ-${stage}.json`]);
    assert.ok(!fs.existsSync(path.join(out, `テストケース-${stage}.json`)));
    assert.ok(!fs.existsSync(path.join(out, `テスト仕様書-${stage}.html`)));
  });

  test(`${stage}: SKILL.md の最終出力の表の、ファイルとフォルダの行のとおりである`, { skip: AJV_SKIP }, () => {
    // 最終出力の表の行「ツールのフォルダ」は、ツールのフォルダがあることを求める
    fs.mkdirSync(path.join(tmp, '.tools'), { recursive: true });
    const r = finalCheck(skill, path.join(skill, 'SKILL.md'), tmp, `出力先のフォルダ=${stage}`, '業務の名前=受注', `工程=${stage}`, 'ツールのフォルダのパス=.tools');
    assert.equal(r.status, 0, r.stderr);
    // 最終出力の表のファイルの行は、シナリオの JSON とシナリオの HTML だけ(テストケースの JSON とテスト仕様書の HTML の行を持たない)
    const table = fs.readFileSync(path.join(skill, 'SKILL.md'), 'utf8').split('### 最終出力')[1].split('## できないこと')[0];
    assert.ok(table.includes('シナリオ-<工程>.json') && table.includes('シナリオ-<工程>.html'));
    assert.ok(!table.includes('テストケース-<工程>.json') && !table.includes('テスト仕様書-<工程>.html'));
  });

  test(`${stage}: すべてのシナリオが出典を持ち、網羅の × が足りない箇所の行にあり、資料に無い差戻しの行き先が仮に決めた点になる`, { skip: AJV_SKIP }, () => {
    const json = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    assert.ok(json['シナリオ'].length >= 4);
    for (const sc of json['シナリオ']) {
      assert.ok(sc['出典'].length >= 1, `${sc['ID']} が出典を持たない`);
      assert.equal(sc['業務'], '受注', `${sc['ID']} が、資料から取った業務を持たない`);
      assert.equal(sc['ドメイン'], '', `${sc['ID']} のドメインが空でない(この見本の資料は、フォルダの区切りもドメインの見出しも持たない)`);
      for (const src of sc['出典']) assert.ok(fs.existsSync(path.join(skill, src['ファイル'])), `${src['ファイル']} がない`);
    }
    const crosses = json['節']['網羅'].filter((r) => r['網羅'] === '×');
    for (const row of crosses) assert.ok(json['節']['足りない箇所'].some((m) => m['名前'] === `${row['種類']}: ${row['確かめるべきもの']}` && row['確かめていない理由'].includes(m['指摘'])), `${row['確かめるべきもの']} の足りない箇所がない`);
    assert.ok(json['節']['網羅'].filter((r) => r['網羅'] === '○').every((r) => r['シナリオ'].length > 0));
    const row = json['節']['仮に決めた点'].find((r) => r['テストベースのどこが読めなかったか'].includes(stage === '結合' ? '差戻し' : '取り消そうと'));
    assert.ok(row, '仮に決めた点がない');
    const sc = json['シナリオ'].find((s) => (stage === '結合' ? /差戻し/ : /取消の拒否/).test(s['名前']));
    assert.ok(sc['仮の番号'].includes(row['番号']));
  });

  test(`${stage}: --prev で流し直しても、シナリオの ID と仮に決めた点の番号と指摘の番号が変わらず、出力は シナリオ-${stage}.json だけを書き換える`, { skip: AJV_SKIP }, () => {
    const again = path.join(out, `again.json`);
    const r = node('write-scenarios-json.js', [again, stage, part(stage), '--prev', jsonPath]);
    assert.equal(r.status, 0, r.stderr);
    const a = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const b = JSON.parse(fs.readFileSync(again, 'utf8'));
    assert.deepEqual(b['シナリオ'].map((s) => [s['ID'], s['名前']]), a['シナリオ'].map((s) => [s['ID'], s['名前']]));
    assert.deepEqual(b['節']['仮に決めた点'].map((x) => x['番号']), a['節']['仮に決めた点'].map((x) => x['番号']));
    assert.deepEqual(b['節']['業務の資料への指摘'].map((x) => x['番号']), a['節']['業務の資料への指摘'].map((x) => x['番号']));
    assert.deepEqual(b['業務の資料'], a['業務の資料']);
    fs.rmSync(again);
  });
}
