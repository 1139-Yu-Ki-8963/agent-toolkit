#!/usr/bin/env node
// 目的: write-results.mjs --verify が、書いた 4 つのファイル(spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json)が決めた形に合うときに終了コード 0 と件数を出し、ファイルがない、spec.sql が .dump と違う、HTML が作り直した中身と違うか外のファイルを参照する、SARIF の results の件数が抜けとずれの合計と違うか JSON として読めない、つながりの一覧が決めた形に外れるときに、終了コード 1 で外れた箇所を理由に出すことを確かめる
// 引数: なし
// 読むもの: ../write-results.mjs、写しを作るためのスキルのフォルダ ../../scripts、../../references(検査の指摘.つながり.json を含む)、../../assets
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { NOW, SCRIPTS, buildBaseline, inputArgs, reconcile, runScript } from './pipeline-helper.mjs';
import { tmpDir, writeLoanSample } from './ledger-fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('check-outputs', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('check-outputs-');
try {
  const root = path.join(tmp, 'p');
  writeLoanSample(root);
  const spec = path.join(tmp, '仕様管理');
  buildBaseline(root, spec);
  const out = reconcile(root, spec);
  assert.equal(out['write-results.mjs --verify'].status, 0, out['write-results.mjs --verify'].stderr);
  const ok = JSON.parse(out['write-results.mjs --verify'].stdout);
  const counts = JSON.parse(out['check-layers.mjs'].stdout).検査の結果;
  assert.deepEqual(ok, { 要確認の件数: counts.要確認の件数, 仕様の件数: counts.仕様の件数 });
  // 外れる箇所ごとに、1 つのファイルだけを壊して、理由にそのファイルが出る
  const names = ['spec.sql', '仕様管理票.html', '検査の指摘.sarif.json'];
  const good = Object.fromEntries(names.map((n) => [n, fs.readFileSync(path.join(spec, n), 'utf8')]));
  const check = () => runScript('write-results.mjs', ['--verify', spec, ...inputArgs(root)]);
  const broken = (name, text, pattern) => {
    fs.writeFileSync(path.join(spec, name), text);
    const r = check();
    assert.equal(r.status, 1, `${name} を壊すと 1`);
    assert.ok(r.stderr.includes('理由: 書いたファイルが決めた形に合わない('), r.stderr);
    // 理由の文は、流すたびに変わるパスを持つので、変わらない部分を正規表現で探す
    assert.match(r.stderr, pattern, r.stderr);
    assert.ok(r.stderr.includes('ユーザーが次にすること: '), r.stderr);
    fs.writeFileSync(path.join(spec, name), good[name]);
    assert.equal(check().status, 0, `${name} を戻すと 0`);
  };
  // 次の 4 行は、どの外れが理由に出たかを 1 つに決められるように、決めた形の部分を 1 か所だけ置き換えるか足して壊す。.* は、文の途中に入るパスを、どの文字でもよいことにする
  broken('spec.sql', `${good['spec.sql']}-- 手で足した行\n`, /spec\.sql が、.*の \.dump の文字と違う/);
  broken('仕様管理票.html', good['仕様管理票.html'].replace('<th class="m" data-open="files:総合テスト"><span>総合テスト</span></th>', ''), /表の見出しが 8 列/);
  broken('仕様管理票.html', good['仕様管理票.html'].replace('</head>', '<link rel="stylesheet" href="x.css"></head>'), /外のファイルへの参照がある/);
  broken('仕様管理票.html', good['仕様管理票.html'].replace('placeholder="探す"', 'placeholder="さがす"'), /検索欄の「探す」がない/);
  broken('検査の指摘.sarif.json', '{', /JSON として読めない/);
  const s = JSON.parse(good['検査の指摘.sarif.json']);
  s.runs[0].results.pop();
  // 件数の数字とパスは見本で変わるので、数字は \d+、パスは .* で飛ばして探す
  broken('検査の指摘.sarif.json', `${JSON.stringify(s, null, 2)}\n`, /results の件数 \d+ が.*合計.*違う/);
  const lost = JSON.parse(good['検査の指摘.sarif.json']);
  lost.runs[0].results.find((r) => r.properties.引用の番号).properties.引用の番号 = 'F999';
  // 指摘の番号は見本で変わるので、数字は \d+ で飛ばして探す
  broken('検査の指摘.sarif.json', `${JSON.stringify(lost, null, 2)}\n`, /指摘 F\d+ の欄「引用の番号」が指す F999 が、引用の文を持たない/);
  // 形に外れる SARIF でも、想定していない誤りで落ちずに、外れた箇所を言う
  broken('検査の指摘.sarif.json', 'null\n', /SARIF 2.1.0 の形/);
  const numeric = JSON.parse(good['検査の指摘.sarif.json']);
  numeric.runs[0].results.push(null);
  numeric.runs[0].results[0].locations[0].physicalLocation.region.snippet.text = 1;
  // 欄の場所の区切りの / を、文字として探すために \ を付ける
  broken('検査の指摘.sarif.json', `${JSON.stringify(numeric, null, 2)}\n`, /snippet\/text: /);
  // 版の点を、どの文字でもよい記号でなく文字として探すために \ を付ける
  broken('検査の指摘.sarif.json', JSON.stringify({ version: '2.0.0', runs: [] }), /SARIF 2\.1\.0 の形/);
  // 件数と中身が合っていても、形のファイル references/検査の指摘.schema.json に外れる箇所は、欄の場所と直し方を添えて外れにする
  const levelBad = JSON.parse(good['検査の指摘.sarif.json']);
  levelBad.runs[0].results[0].level = 'fatal';
  // 欄の場所の区切りの / を、文字として探すために \ を付ける
  broken('検査の指摘.sarif.json', `${JSON.stringify(levelBad, null, 2)}\n`, /results\/0\/level: 値が/);
  const extraBad = JSON.parse(good['検査の指摘.sarif.json']);
  extraBad.runs[0].results[0].properties.メモ = 'x';
  // 欄の場所の区切りの / を、文字として探すために \ を付ける
  broken('検査の指摘.sarif.json', `${JSON.stringify(extraBad, null, 2)}\n`, /results\/0\/properties\/メモ: 形にない欄がある/);
  for (const n of [...names, 'spec.db']) {
    const f = path.join(spec, n);
    const keep = fs.readFileSync(f);
    fs.rmSync(f);
    const r = check();
    assert.equal(r.status, 1, `${n} がない`);
    assert.ok(r.stderr.includes(`${f} がない`), r.stderr);
    fs.writeFileSync(f, keep);
  }
  assert.equal(check().status, 0);
  // つながりの一覧が決めた形に外れるときは、引用を確かめないまま合格せずに止まる。スキルのファイルを変えないように、写しで流す
  const copy = path.join(tmp, 'スキルの写し');
  for (const d of ['scripts', 'references', 'assets']) fs.cpSync(path.join(SCRIPTS, '..', d), path.join(copy, d), { recursive: true });
  // 共通/ にまとまった assets/ の雛形は、SKILL.md のあるフォルダから引くので、SKILL.md も写す
  fs.copyFileSync(path.join(SCRIPTS, '..', 'SKILL.md'), path.join(copy, 'SKILL.md'));
  const list = path.join(copy, 'references/検査の指摘.つながり.json');
  const inCopy = () => spawnSync(process.execPath, [path.join(copy, 'scripts/仕様台帳の検査.mjs'), 'write-results', '--verify', spec, ...inputArgs(root)], { encoding: 'utf8', env: { ...process.env, SPEC_LEDGER_NOW: NOW, SKILL_DATA_CHECK_TOOLS: process.env.SKILL_DATA_CHECK_TOOLS || path.join(SCRIPTS, '..', '.tools') } });
  assert.equal(inCopy().status, 0, '写しでも合格する');
  // 一覧の場所が SARIF の欄と合わないときも、引用を確かめないまま合格せずに止まる
  const goodList = fs.readFileSync(list, 'utf8');
  for (const [from, to] of [['/runs/0/results', '/runs/0/引用'], ['artifactLocation/uri', 'artifactLocation/場所'], ['region/startLine', 'region/行'], ['region/snippet/text', 'region/snippet/文']]) {
    // 一覧の場所の 1 つだけを、SARIF にない場所に置き換える
    fs.writeFileSync(list, goodList.replace(from, to));
    const r = inCopy();
    assert.equal(r.status, 1, to);
    assert.ok(r.stderr.includes('検査の指摘.sarif.json の、つながりの一覧の場所にない'), r.stderr);
  }
  for (const text of ['{"つながり": []}', '{"つながり": [], "引用の元": {}}', '{']) {
    fs.writeFileSync(list, text);
    const r = inCopy();
    assert.equal(r.status, 1, text);
    assert.ok(r.stderr.includes('理由: references/検査の指摘.つながり.json の形の確かめに外れた('), r.stderr);
  }
  assert.equal(runScript('write-results.mjs', ['--verify']).status, 2);
  assert.equal(runScript('write-results.mjs', ['--verify', spec, 'x']).status, 2);
  assert.equal(runScript('write-results.mjs', ['--verify', spec], { SPEC_LEDGER_NO_SQLITE: '1' }).status, 5);
  assert.equal(inputArgs(root).length, 6);
  console.log('check-outputs.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
