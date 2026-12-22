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
const AJV_SKIP = (() => { try { require('child_process').execFileSync(process.execPath, [path.join(__dirname, '..', 'load-ajv.mjs')], { stdio: 'ignore' }); return false; } catch (e) { return '道具(.tools/)がない'; } })();

const skill = path.join(__dirname, '..', '..');
const script = path.join(skill, 'scripts', 'write-scenarios-json.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-scenarios-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: skill });
const part = (stage) => path.join(skill, 'scripts', 'tests', '受注の見本', `部分-${stage}.json`);
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
// この関数で書く部分の JSON は、結合のシナリオ。工程ごとの欄(シナリオ文、区分、受け渡すデータ)を持たないシナリオには、この欄を足してから書く
const writePart = (name, obj) => {
  const filled = { ...obj, シナリオ: (obj['シナリオ'] || []).map((s) => (s['シナリオ文'] ? s : { ...s, シナリオ文: `${s['名前']}で、データが渡る`, 区分: '内部結合', 受け渡すデータ: ['データ'] })) };
  const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(filled)); return p;
};
const flow = fs.readFileSync(path.join(skill, 'scripts', 'tests', '受注の見本', '業務の資料', '受注の業務フロー.md'), 'utf8');

for (const stage of ['結合', '総合']) {
  const out = path.join(tmp, `${stage}.json`);
  test(`${stage}: 1 回流すと、形とシナリオの決まりに合う JSON が書かれ、テストケースの欄もテストケースの JSON も持たない`, { skip: AJV_SKIP }, () => {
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
    assert.ok(json['シナリオ'].length >= (stage === '結合' ? 5 : 4));
  });

  test(`${stage}: シナリオがすべて出典を持ち、出典の見出しと行の範囲が資料にある`, { skip: AJV_SKIP }, () => {
    const json = readJson(out);
    for (const sc of json['シナリオ']) {
      assert.ok(sc['出典'].length >= 1, `${sc['ID']} が出典を持たない`);
      for (const src of sc['出典']) {
        const text = fs.readFileSync(path.join(skill, src['ファイル']), 'utf8').split('\n');
        assert.ok(text.some((l) => l.replace(/^#+\s+/, '') === src['見出し'] && l.startsWith('#')), `${src['ファイル']} に見出し ${src['見出し']} がない`);
      }
    }
  });

  test(`${stage}: 網羅の × が 0 件か、× の行が足りない箇所と指摘を持つ`, { skip: AJV_SKIP }, () => {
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

  test(`${stage}: 資料に書かれていないこと(結合は差戻しの行き先、総合は取消不可の応答)が、仮に決めた点になり、そのシナリオが指す`, { skip: AJV_SKIP }, () => {
    assert.ok(!/差戻し(のあと|の後|先|の行き先)/.test(flow), '見本の資料に差戻しの行き先が書かれている');
    const [word, label, name] = stage === '結合' ? ['差戻し', '仮-差戻しの行き先', /差戻し/] : ['取り消そうと', '仮-取消不可の応答', /取消の拒否/];
    const json = readJson(out);
    const row = json['節']['仮に決めた点'].find((r) => r['テストベースのどこが読めなかったか'].includes(word));
    assert.ok(row, `${word}の仮に決めた点がない`);
    const sc = json['シナリオ'].find((s) => name.test(s['名前']));
    assert.ok(sc['仮の番号'].includes(row['番号']));
    assert.ok(JSON.stringify(sc).includes(`仮-${row['番号']}`));
    assert.ok(!JSON.stringify(sc).includes(label), 'ラベルが番号に置き換わっていない');
  });

  test(`${stage}: 同じ入力で流し直すと、シナリオの ID と仮に決めた点の番号と指摘の番号が変わらない`, { skip: AJV_SKIP }, () => {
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

test('2 回目の流しで新しいシナリオを追加すると、前のシナリオの ID が変わらず、新しいシナリオが次の番号になる', { skip: AJV_SKIP }, () => {
  const out = path.join(tmp, 'k1.json');
  assert.equal(run(out, '結合', part('結合')).status, 0);
  const before = readJson(out);
  const extra = writePart('extra.json', {
    覆うべきもの: [{ key: '例-9', 種類: '例外', 確かめるべきもの: '納期が過ぎた受注' }],
    シナリオ: [{ 名前: '納期が過ぎた受注の登録', 種類: '例外', 担い手: '受注担当者', 流れ: [{ 種類: '画面', 名前: '受注登録の画面', 担い手: '受注担当者', 出典: { ファイル: 'scripts/tests/受注の見本/業務の資料/受注の業務フロー.md', 見出し: '1 受注の流れ', 行の範囲: '5' } }], 始まりの状態: '受注がまだない', 期待する業務の結果: '受注の状態が「承認待ち」になる。', 出典: [{ ファイル: 'scripts/tests/受注の見本/業務の資料/受注の業務フロー.md', 見出し: '1 受注の流れ', 行の範囲: '5' }], 覆う: ['例-9'], 区分: '内部結合', 出典の区分: '業務の資料', シナリオ文: '受注登録の画面から、受注の内容が受注の表へ渡り、状態が更新される。', 受け渡すデータ: ['受注の内容'] }],
  });
  const out2 = path.join(tmp, 'k2.json');
  const r = run(out2, '結合', extra, '--prev', out);
  assert.equal(r.status, 0, r.stderr);
  const after = readJson(out2);
  for (const sc of before['シナリオ']) assert.deepEqual(after['シナリオ'].find((s) => s['ID'] === sc['ID']), sc);
  assert.equal(after['シナリオ'].length, before['シナリオ'].length + 1);
  assert.deepEqual(after['節']['今回の状態']['追加したシナリオ'], ['SC-007']);
  assert.equal(after['節']['今回の状態']['これまでに振った最大の番号']['SC'], 7);
  assert.ok(after['節']['網羅'].some((x) => x['確かめるべきもの'] === '納期が過ぎた受注' && x['網羅'] === '○'));
  assert.ok(after['節']['網羅'].some((x) => x['確かめるべきもの'] === '出荷指示メールが届かなかったときの経路' && x['網羅'] === '×'), '前の回の × の行が残らない');
});

test('外れがあるとき、終了コード 1 で何も書かず、理由とユーザーが次にすることを標準エラーに出す', { skip: AJV_SKIP }, () => {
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
  bad((o) => { o['シナリオ'][1]['流れ'][0]['出典']['行の範囲'] = '5-999'; }, 'step-range');
  bad((o) => { delete o['シナリオ'][1]['流れ'][0]['担い手']; }, 'step-actor');
});

test('引数が足りないか、工程が結合か総合でないとき、終了コード 2 を返す', { skip: AJV_SKIP }, () => {
  assert.equal(run().status, 2);
  assert.equal(run(path.join(tmp, 'x.json'), '単体', part('結合')).status, 2);
  assert.equal(run(path.join(tmp, 'x.json'), '結合').status, 2);
});

test('--parts-dir で、フォルダの部分の JSON を番号の順に読む。既にある同じ中身は書かず、違う中身は --yes がなければ終了コード 3 で止まる', { skip: AJV_SKIP }, () => {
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

test('販売と在庫の見本(2 つのドメインに受注、返品、出荷、棚卸の 4 つの業務)を流すと、すべてのシナリオが、資料から取った業務とドメインを持つ。AI が書いた部分の JSON は、2 つの欄を持たない', { skip: AJV_SKIP }, () => {
  const partPath = path.join(skill, 'scripts', 'tests', '販売と在庫の見本', '部分-結合.json');
  const p = readJson(partPath);
  for (const sc of p['シナリオ']) { assert.equal('業務' in sc, false); assert.equal('ドメイン' in sc, false); }
  const out = path.join(tmp, '販売と在庫.json');
  const r = run(out, '結合', partPath);
  assert.equal(r.status, 0, r.stderr);
  const json = readJson(out);
  assert.deepEqual(validate(json), []);
  assert.deepEqual(validateScenarios(json, skill), []);
  const pairs = [...new Set(json['シナリオ'].map((s) => `${s['ドメイン']}/${s['業務']}`))].sort();
  assert.deepEqual(pairs, ['在庫/出荷', '在庫/棚卸', '販売/受注', '販売/返品']);
  assert.equal(json['シナリオ'].filter((s) => s['業務'] === '受注').length, 4); // 登録、承認、差戻し、取消
  // 保存してある見本の JSON は、今の流し方で書いた JSON と同じ
  assert.equal(fs.readFileSync(out, 'utf8'), fs.readFileSync(path.join(skill, 'scripts', 'tests', '販売と在庫の見本', 'シナリオ-結合.json'), 'utf8'));
});

test('見出しがない業務の資料のシナリオは、業務の名前をファイル名から取り、足りない箇所と指摘(欠落)を持つ', { skip: AJV_SKIP }, () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'nohead-'));
  fs.writeFileSync(path.join(dir, '見出しなし.md'), '担当者が登録の画面で登録する。\n登録 API が動く。\n');
  const src = { ファイル: '見出しなし.md', 見出し: '(見出しの前)', 行の範囲: '1-2' };
  const sc = { 名前: '登録', 種類: '主要', 担い手: '担当者', 流れ: [{ 種類: '画面', 名前: '登録の画面', 担い手: '担当者', 出典: src }], 始まりの状態: '登録がない', 期待する業務の結果: '登録ができる。', 出典: [src], 覆う: ['業-1'], 区分: '内部結合', 出典の区分: '業務の資料', シナリオ文: '登録の画面から、登録の内容が登録の表へ渡り、登録が表示される。', 受け渡すデータ: ['登録の内容'] };
  const p = writePart('nohead-part.json', { 確かめる範囲: '登録の流れ', 読んだ範囲: { ファイル: [{ テストベースのファイル: '見出しなし.md', 行の数: 2, 読んだ行の範囲: '1-2' }], 候補: [] }, 見出しの分け方: [], 覆うべきもの: [{ key: '業-1', 種類: '業務の流れ(主要業務)', 確かめるべきもの: '登録の流れ' }], シナリオ: [sc], 仮に決めた点: [], 足りない箇所: [] });
  const out = path.join(dir, 'シナリオ-結合.json');
  const r = spawnSync(process.execPath, [script, out, '結合', p, '--root', dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const json = readJson(out);
  assert.equal(json['シナリオ'][0]['業務'], '見出しなし');
  const gap = json['節']['足りない箇所'].find((g) => g['種類'] === '業務の名前');
  assert.ok(gap && gap['名前'] === '業務の名前: 見出しなし.md');
  const f = json['節']['業務の資料への指摘'].find((x) => `指摘-${x['番号']}` === gap['指摘']);
  assert.equal(f['種類'], '欠落');
  assert.deepEqual(validate(json), []);
  assert.deepEqual(validateScenarios(json, dir), []);
});

test('識別と引用と指紋: 1 回目は指摘の状態がすべて「新しく出た」で、引用が業務の資料の行にあり、同じ入力で流し直すと、識別と指紋が変わらず、状態が「変わらない」になる', { skip: AJV_SKIP }, () => {
  const o1 = path.join(tmp, 'id1.json');
  const o2 = path.join(tmp, 'id2.json');
  assert.equal(run(o1, '結合', part('結合')).status, 0);
  const j1 = readJson(o1);
  assert.ok(j1['節']['業務の資料への指摘'].length > 0, '指摘が 0 件で、この確かめにならない');
  assert.ok(j1['節']['今回の状態']['指摘の状態'].every((s) => s['状態'] === '新しく出た'));
  for (const f of j1['節']['業務の資料への指摘']) {
    const line = fs.readFileSync(path.join(skill, f['ファイル']), 'utf8').split('\n')[f['行'] - 1].replace(/\s+/g, ' ').trim();
    assert.equal(f['引用'], line, '引用が、ファイルの行の文と違う');
  }
  const links = spawnSync(process.execPath, [path.join(skill, 'scripts', 'check-links.mjs'), path.join(skill, 'references', 'シナリオの JSON の形.つながり.json'), o1, skill], { encoding: 'utf8' });
  assert.equal(links.status, 0, links.stderr);
  const r2 = run(o2, '結合', part('結合'), '--prev', o1);
  assert.equal(r2.status, 0, r2.stderr);
  const j2 = readJson(o2);
  assert.deepEqual(j2['シナリオ'].map((s) => s['識別']), j1['シナリオ'].map((s) => s['識別']));
  assert.deepEqual(j2['節']['業務の資料への指摘'].map((f) => f['指紋']), j1['節']['業務の資料への指摘'].map((f) => f['指紋']));
  assert.deepEqual(j2['節']['今回の状態']['指摘の状態'].map((s) => s['状態']), j1['節']['業務の資料への指摘'].map(() => '変わらない'));
});

test('足りない箇所を持たない指摘と行の表は、出力の JSON に残り、2 回目の流しでも残る', { skip: AJV_SKIP }, () => {
  const part = readJson(path.join(skill, 'scripts', 'tests', '受注の見本', '部分-結合.json'));
  const file = part['読んだ範囲']['ファイル'][0]['テストベースのファイル'];
  part['指摘'] = [{ key: '指-1', 種類: '欠落', 場所: '受注の流れ', ファイル: file, 行: 3, 問題: '引戻しの扱いがない。', 直し方の案: '引戻しを書き足す。', 確かめる相手: '業務の担当者', 影響: '確かめられない。' }];
  part['読んだ範囲']['行の表'] = [{ ファイル: file, 行番号: 3, 原文: '## 1 受注の流れ', 分類: ['どれでもない'] }];
  const p = path.join(tmp, '指摘の部分.json');
  fs.writeFileSync(p, JSON.stringify(part));
  const out = path.join(tmp, '指摘.json');
  const r = run(out, '結合', p);
  assert.equal(r.status, 0, r.stderr);
  const has = (j) => j['節']['業務の資料への指摘'].some((f) => f['問題'] === '引戻しの扱いがない。');
  assert.ok(has(readJson(out)));
  assert.equal(readJson(out)['節']['読んだ範囲']['行の表'].length, 1);
  const empty = path.join(tmp, '空の部分.json');
  fs.writeFileSync(empty, JSON.stringify({}));
  const second = path.join(tmp, '指摘2.json');
  const r2 = run(second, '結合', empty, '--prev', out);
  assert.equal(r2.status, 0, r2.stderr);
  assert.ok(has(readJson(second)));
  assert.equal(readJson(second)['節']['読んだ範囲']['行の表'].length, 1);
});
