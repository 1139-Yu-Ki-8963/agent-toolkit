#!/usr/bin/env node
// 目的: check-outputs.mjs が、書いた 4 つのファイル(spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json)が決めた形に合うときに終了コード 0 と件数を出し、ファイルがない、spec.sql が .dump と違う、HTML が作り直した中身と違うか外のファイルを参照する、SARIF の results の件数が抜けとずれの合計と違うか JSON として読めないときに、終了コード 1 で外れた箇所を理由に出すことを確かめる
// 引数: なし
// 読むもの: ../check-outputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildBaseline, inputArgs, reconcile, runScript } from './pipeline-helper.mjs';
import { tmpDir, writeLoanSample } from './ledger-fixture.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

// 書いた検査の指摘の形の確かめは Ajv を使うので、.tools/ に Ajv 一式がそろわないときは、理由を出して飛ばす
if (AJV_SKIP) {
  console.log(`check-outputs.test.mjs: 飛ばした(${AJV_SKIP})`);
  process.exit(0);
}
const tmp = tmpDir('check-outputs-');
try {
  const root = path.join(tmp, 'p');
  writeLoanSample(root);
  const spec = path.join(tmp, '仕様管理');
  buildBaseline(root, spec);
  const out = reconcile(root, spec);
  assert.equal(out['check-outputs.mjs'].status, 0, out['check-outputs.mjs'].stderr);
  const ok = JSON.parse(out['check-outputs.mjs'].stdout);
  const counts = JSON.parse(out['check-layers.mjs'].stdout).検査の結果;
  assert.deepEqual(ok, { 要確認の件数: counts.要確認の件数, 仕様の件数: counts.仕様の件数 });
  // 外れる箇所ごとに、1 つのファイルだけを壊して、理由にそのファイルが出る
  const names = ['spec.sql', '仕様管理票.html', '検査の指摘.sarif.json'];
  const good = Object.fromEntries(names.map((n) => [n, fs.readFileSync(path.join(spec, n), 'utf8')]));
  const check = () => runScript('check-outputs.mjs', [spec]);
  const broken = (name, text, pattern) => {
    fs.writeFileSync(path.join(spec, name), text);
    const r = check();
    assert.equal(r.status, 1, `${name} を壊すと 1`);
    assert.match(r.stderr, /理由: 書いたファイルが決めた形に合わない\(/);
    assert.match(r.stderr, pattern, r.stderr);
    assert.match(r.stderr, /ユーザーが次にすること: /);
    fs.writeFileSync(path.join(spec, name), good[name]);
    assert.equal(check().status, 0, `${name} を戻すと 0`);
  };
  broken('spec.sql', `${good['spec.sql']}-- 手で足した行\n`, /spec\.sql が、.*の \.dump の文字と違う/);
  broken('仕様管理票.html', good['仕様管理票.html'].replace('<th class="m" data-open="files:総合テスト"><span>総合テスト</span></th>', ''), /表の見出しが 8 列/);
  broken('仕様管理票.html', good['仕様管理票.html'].replace('</head>', '<link rel="stylesheet" href="x.css"></head>'), /外のファイルへの参照がある/);
  broken('仕様管理票.html', good['仕様管理票.html'].replace('placeholder="探す"', 'placeholder="さがす"'), /検索欄の「探す」がない/);
  broken('検査の指摘.sarif.json', '{', /JSON として読めない/);
  const s = JSON.parse(good['検査の指摘.sarif.json']);
  s.runs[0].results.pop();
  broken('検査の指摘.sarif.json', `${JSON.stringify(s, null, 2)}\n`, /results の件数 \d+ が.*合計.*違う/);
  broken('検査の指摘.sarif.json', JSON.stringify({ version: '2.0.0', runs: [] }), /SARIF 2\.1\.0 の形/);
  // 件数と中身が合っていても、形のファイル references/検査の指摘.schema.json に外れる箇所は、欄の場所と直し方を添えて外れにする
  const levelBad = JSON.parse(good['検査の指摘.sarif.json']);
  levelBad.runs[0].results[0].level = 'fatal';
  broken('検査の指摘.sarif.json', `${JSON.stringify(levelBad, null, 2)}\n`, /results\/0\/level: 値が/);
  const extraBad = JSON.parse(good['検査の指摘.sarif.json']);
  extraBad.runs[0].results[0].properties.メモ = 'x';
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
  assert.equal(runScript('check-outputs.mjs', []).status, 2);
  assert.equal(runScript('check-outputs.mjs', [spec, 'x']).status, 2);
  assert.equal(runScript('check-outputs.mjs', [spec], { SPEC_LEDGER_NO_SQLITE: '1' }).status, 2);
  assert.equal(inputArgs(root).length, 6);
  console.log('check-outputs.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
