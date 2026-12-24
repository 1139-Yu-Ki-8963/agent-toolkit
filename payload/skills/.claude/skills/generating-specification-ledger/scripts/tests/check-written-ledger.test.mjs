#!/usr/bin/env node
// 目的: check-written-ledger.mjs が、書いた spec.db、spec.sql、仕様管理票.html が決まりに合うときに件数を出して終了コード 0 で終わり、ファイルがないとき、spec.sql が .dump と違うとき、HTML が作り直した中身と違うとき、決まりから外れた HTML のときに、終了コード 1 で外れた箇所を出し、node:sqlite を使えない版で終了コード 5 で止まることを確かめる
// 引数: なし
// 読むもの: ../check-written-ledger.mjs と、見本の準備と結果の確かめに使う ../write-ledger.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { answerAll, prepare, runScript } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';
import { test } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('check-written-ledger の確かめ', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('check-written-ledger-');
try {
  const root = path.join(tmp, 'p');
  const work = path.join(tmp, 'work');
  prepare(root, work, 'link');
  answerAll(work);
  const out = path.join(tmp, '仕様管理');
  assert.equal(runScript('write-ledger.mjs', [work, out]).status, 0);
  const ok = runScript('check-written-ledger.mjs', [out]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout), { 要確認の件数: 7, 仕様の件数: 7 });
  const html = fs.readFileSync(path.join(out, '仕様管理票.html'), 'utf8');
  const sql = fs.readFileSync(path.join(out, 'spec.sql'), 'utf8');
  const bad = (name, text, pattern) => {
    fs.writeFileSync(path.join(out, name), text);
    const r = runScript('check-written-ledger.mjs', [out]);
    assert.equal(r.status, 1, `${name} を壊したとき`);
    assert.match(r.stderr, pattern);
    assert.match(r.stderr, /ユーザーが次にすること: /);
    fs.writeFileSync(path.join(out, name), name === 'spec.sql' ? sql : html);
  };
  // 台帳の一部を 1 か所ずつ書き換えて壊し、その壊れ方を見つけることを確かめる
  // 「.dump」の点を、任意の 1 文字でなく点だけに合わせるため、\ を付ける
  bad('spec.sql', `${sql}-- 余計な行\n`, /\.dump の文字と違う/);
  bad('仕様管理票.html', html.replace('要確認 7 件(仕様 7 件)', '要確認 5 件(仕様 7 件)'), /件数/);
  bad('仕様管理票.html', html.replace('placeholder="探す"', 'placeholder="x"'), /探す/);
  bad('仕様管理票.html', html.replace('</head>', '<link rel="stylesheet" href="https://example.com/a.css"></head>'), /外のファイル/);
  bad('仕様管理票.html', html.replace('<h1>', '<p>余計な説明の文</p><h1>'), /表の外の文/);
  bad('仕様管理票.html', html.replace('<th class="m" data-open="files:単体テスト"><span>単体テスト</span></th>', ''), /8 列/);
  bad('仕様管理票.html', `${html}\n<!-- 作り直した中身と違う -->`, /作り直した中身と違う/);
  assert.equal(runScript('check-written-ledger.mjs', [out]).status, 0, '直したあとは、また合う');
  for (const n of ['spec.db', 'spec.sql', '仕様管理票.html']) {
    const keep = fs.readFileSync(path.join(out, n));
    fs.rmSync(path.join(out, n));
    const r = runScript('check-written-ledger.mjs', [out]);
    assert.equal(r.status, 1);
    // 3 つのファイルのうち、消したファイルの名前が出ることを確かめるため、名前から式を作る
    assert.match(r.stderr, new RegExp(`${n} がない`));
    fs.writeFileSync(path.join(out, n), keep);
  }
  fs.writeFileSync(path.join(out, 'spec.db'), 'sqlite ではない');
  const r = runScript('check-written-ledger.mjs', [out]);
  assert.equal(r.status, 1);
  // 名前の点を、点だけに合わせるため、\. で書く
  assert.match(r.stderr, /spec\.db を開けない/);
  assert.equal(runScript('check-written-ledger.mjs', []).status, 2);
  assert.equal(runScript('check-written-ledger.mjs', [out], { SPEC_LEDGER_NO_SQLITE: '1' }).status, 5, 'node:sqlite を使えない版');
  console.log('check-written-ledger.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
