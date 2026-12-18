#!/usr/bin/env node
// 目的: write-scenarios-json.js が、架空の受注の資料の部分の JSON から、結合と総合のシナリオの JSON(シナリオ-<工程>.json)を書き、シナリオがすべて出典を持つこと、網羅の × の行が足りない箇所を持つこと、資料にない差戻しの行き先が仮に決めた点になること、同じ入力で流し直しても ID が変わらないこと、前の回のシナリオが残ることを確かめる。外れがあるときに何も書かないことも確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../write-scenarios-json.js、../../scripts/tests/受注の見本/部分-結合.json、../../scripts/tests/受注の見本/部分-総合.json、../../scripts/tests/受注の見本/業務の資料/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validate } = require('../check-scenarios-json.js');
const { validateScenarios } = require('../check-scenarios.js');

const skill = path.join(__dirname, '..', '..');
const script = path.join(skill, 'scripts', 'write-scenarios-json.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-scenarios-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: skill });
const part = (stage) => path.join(skill, 'scripts', 'tests', '受注の見本', `部分-${stage}.json`);
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const writePart = (name, obj) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(obj)); return p; };
const flow = fs.readFileSync(path.join(skill, 'scripts', 'tests', '受注の見本', '業務の資料', '受注の業務フロー.md'), 'utf8');

for (const stage of ['結合', '総合']) {
  const out = path.join(tmp, `${stage}.json`);
  test(`${stage}: 1 回流すと、形とシナリオの決まりに合う JSON が書かれ、テストケースの欄もテストケースの JSON も持たない`, () => {
    const r = run(out, stage, part(stage));
    assert.equal(r.status, 0, r.stderr);
    const json = readJson(out);
    assert.deepEqual(validate(json), []);
    assert.deepEqual(validateScenarios(json, skill), []);
    assert.equal(json['工程'], stage);
    assert.equal('テストケース' in json, false, 'シナリオの JSON がテストケースの欄を持つ');
    assert.deepEqual(json['業務の資料'].sort(), ['scripts/tests/受注の見本/業務の資料/受注の業務フロー.md', 'scripts/tests/受注の見本/業務の資料/受注の状態の移り変わり.md']);
    assert.deepEqual(Object.keys(json['節']), ['今回の状態', '網羅', '仮に決めた点', '足りない箇所', '業務の資料への指摘', '読んだ範囲']);
    assert.deepEqual(fs.readdirSync(tmp).filter((f) => /^テストケース-/.test(f)), [], 'テストケースの JSON ができている');
    assert.ok(json['シナリオ'].length >= 5);
  });

  test(`${stage}: シナリオがすべて出典を持ち、出典の見出しと行の範囲が資料にある`, () => {
    const json = readJson(out);
    for (const sc of json['シナリオ']) {
      assert.ok(sc['出典'].length >= 1, `${sc['ID']} が出典を持たない`);
      for (const src of sc['出典']) {
        const text = fs.readFileSync(path.join(skill, src['ファイル']), 'utf8').split('\n');
        assert.ok(text.some((l) => l.replace(/^#+\s+/, '') === src['見出し'] && l.startsWith('#')), `${src['ファイル']} に見出し ${src['見出し']} がない`);
      }
    }
  });

  test(`${stage}: 網羅の × が 0 件か、× の行が足りない箇所と指摘を持つ`, () => {
    const json = readJson(out);
    const crosses = json['節']['網羅'].filter((r) => r['網羅'] === '×');
    for (const row of crosses) {
      const missing = json['節']['足りない箇所'].find((m) => m['名前'] === `${row['種類']}: ${row['確かめるべきもの']}`);
      assert.ok(missing, `${row['確かめるべきもの']} の足りない箇所がない`);
      assert.ok(json['節']['業務の資料への指摘'].some((f) => `指摘-${f['番号']}` === missing['指摘']));
      assert.ok(row['確かめていない理由'].includes(missing['指摘']));
    }
    assert.equal(crosses.length, 1, '見本は、出荷指示メールが届かなかったときだけが ×');
    assert.ok(json['節']['網羅'].filter((r) => r['網羅'] === '○').every((r) => r['シナリオ'].length > 0));
  });

  test(`${stage}: 資料に書かれていない差戻しの行き先が、仮に決めた点になり、差戻しのシナリオが指す`, () => {
    assert.ok(!/差戻し(のあと|の後|先|の行き先)/.test(flow), '見本の資料に差戻しの行き先が書かれている');
    const json = readJson(out);
    const row = json['節']['仮に決めた点'].find((r) => r['テストベースのどこが読めなかったか'].includes('差戻し'));
    assert.ok(row, '差戻しの仮に決めた点がない');
    const sc = json['シナリオ'].find((s) => /差戻し/.test(s['名前']));
    assert.ok(sc['仮の番号'].includes(row['番号']));
    assert.ok(JSON.stringify(sc).includes(`仮-${row['番号']}`));
    assert.ok(!JSON.stringify(sc).includes('仮-差戻しの行き先'), 'ラベルが番号に置き換わっていない');
  });

  test(`${stage}: 同じ入力で流し直すと、シナリオの ID と仮に決めた点の番号と指摘の番号が変わらない`, () => {
    const again = path.join(tmp, `${stage}-again.json`);
    const r = run(again, stage, part(stage), '--prev', out);
    assert.equal(r.status, 0, r.stderr);
    const a = readJson(out);
    const b = readJson(again);
    assert.deepEqual(b['シナリオ'].map((s) => [s['ID'], s['名前']]), a['シナリオ'].map((s) => [s['ID'], s['名前']]));
    assert.deepEqual(b['節']['仮に決めた点'].map((x) => x['番号']), a['節']['仮に決めた点'].map((x) => x['番号']));
    assert.deepEqual(b['節']['業務の資料への指摘'].map((x) => x['番号']), a['節']['業務の資料への指摘'].map((x) => x['番号']));
    assert.deepEqual(b['節']['今回の状態']['追加したシナリオ'], []);
    assert.equal(b['節']['今回の状態']['回'], '2 回目以降');
  });
}

test('2 回目の流しで新しいシナリオを追加すると、前のシナリオの ID が変わらず、新しいシナリオが次の番号になる', () => {
  const out = path.join(tmp, 'k1.json');
  assert.equal(run(out, '結合', part('結合')).status, 0);
  const before = readJson(out);
  const extra = writePart('extra.json', {
    覆うべきもの: [{ key: '例-9', 種類: '例外', 確かめるべきもの: '納期が過ぎた受注' }],
    シナリオ: [{ 名前: '納期が過ぎた受注の登録', 種類: '例外', 担い手: '受注担当者', 流れ: [{ 種類: '画面', 名前: '受注登録の画面' }], 始まりの状態: '受注がまだない', 期待する業務の結果: '受注の状態が「承認待ち」になる。', 出典: [{ ファイル: 'scripts/tests/受注の見本/業務の資料/受注の業務フロー.md', 見出し: '1 受注の流れ', 行の範囲: '5' }], 覆う: ['例-9'] }],
  });
  const out2 = path.join(tmp, 'k2.json');
  const r = run(out2, '結合', extra, '--prev', out);
  assert.equal(r.status, 0, r.stderr);
  const after = readJson(out2);
  for (const sc of before['シナリオ']) assert.deepEqual(after['シナリオ'].find((s) => s['ID'] === sc['ID']), sc);
  assert.equal(after['シナリオ'].length, before['シナリオ'].length + 1);
  assert.deepEqual(after['節']['今回の状態']['追加したシナリオ'], ['SC-006']);
  assert.equal(after['節']['今回の状態']['これまでに振った最大の番号']['SC'], 6);
  assert.ok(after['節']['網羅'].some((x) => x['確かめるべきもの'] === '納期が過ぎた受注' && x['網羅'] === '○'));
  assert.ok(after['節']['網羅'].some((x) => x['確かめるべきもの'] === '出荷指示メールが届かなかったとき' && x['網羅'] === '×'), '前の回の × の行が残らない');
});

test('外れがあるとき、終了コード 1 で何も書かず、理由とユーザーが次にすることを標準エラーに出す', () => {
  const base = readJson(part('結合'));
  const bad = (mutate, name) => {
    const o = JSON.parse(JSON.stringify(base));
    mutate(o);
    const out = path.join(tmp, `bad-${name}.json`);
    const r = run(out, '結合', writePart(`bad-${name}-part.json`, o));
    assert.equal(r.status, 1, `${name}: ${r.stdout}`);
    assert.ok(!fs.existsSync(out), `${name}: 外れなのに JSON を書いた`);
    assert.ok(r.stderr.includes('理由: ') && r.stderr.includes('ユーザーが次にすること: '), r.stderr);
  };
  bad((o) => { o['シナリオ'][0]['出典'][0]['ファイル'] = 'scripts/tests/受注の見本/業務の資料/ない.md'; }, 'no-file');
  bad((o) => { o['シナリオ'][0]['出典'][0]['行の範囲'] = '5-999'; }, 'range');
  bad((o) => { o['シナリオ'][0]['出典'] = []; }, 'no-source');
  bad((o) => { o['シナリオ'][1]['覆う'].push('ない-key'); }, 'unknown-key');
  bad((o) => { o['足りない箇所'] = []; }, 'no-missing');
  bad((o) => { o['シナリオ'][2]['名前'] = o['シナリオ'][1]['名前']; }, 'dup-name');
  bad((o) => { o['シナリオ'][1]['流れ'] = []; }, 'empty-flow');
});

test('引数が足りないか、工程が結合か総合でないとき、終了コード 2 を返す', () => {
  assert.equal(run().status, 2);
  assert.equal(run(path.join(tmp, 'x.json'), '単体', part('結合')).status, 2);
  assert.equal(run(path.join(tmp, 'x.json'), '結合').status, 2);
});

test('--parts-dir で、フォルダの部分の JSON を番号の順に読む。既にある同じ中身は書かず、違う中身は --yes がなければ終了コード 3 で止まる', () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'parts-'));
  fs.copyFileSync(part('結合'), path.join(dir, 'シナリオの部分-2.json'));
  const out = path.join(tmp, 'parts-out.json');
  const first = run(out, '結合', '--parts-dir', dir);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(JSON.parse(first.stdout)['変更なし'], false);
  assert.equal(JSON.parse(run(out, '結合', '--parts-dir', dir).stdout)['変更なし'], true);
  fs.appendFileSync(out, ' ');
  const blocked = run(out, '結合', '--parts-dir', dir);
  assert.equal(blocked.status, 3);
  assert.deepEqual(JSON.parse(blocked.stdout)['上書きするパス'], [out]);
  assert.equal(run(out, '結合', '--parts-dir', dir, '--yes').status, 0);
  assert.deepEqual(validate(readJson(out)), []);
});
