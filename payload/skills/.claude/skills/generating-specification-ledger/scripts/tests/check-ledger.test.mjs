#!/usr/bin/env node
// 目的: apply-answers.mjs の checkGroupNumbers が、組の一覧の候補の番号が承認の候補の一覧にあるときは合格にし、ないときは外れを返すことを確かめる。決まり/書いた設定.sql が、書いた設定が一時フォルダの中のファイルと同じときは合格にし、違うときと引数が足りないときは止まることを確かめる。check-ledger-ready.mjs が、人の答えがない項目(承認したときの両端の指紋が今と違い聞き直しの答えもないつながり、答えのない記載、答えを待つ候補)が 1 件でもあれば外れの一覧を返し、すべてに答えたあとは 0 件を返すことを確かめる。check-written-ledger.mjs が、書いた spec.db、spec.sql、仕様管理票.html が決まりに合うときに件数を出して終了コード 0 で終わり、ファイルがないとき、spec.sql が .dump と違うとき、HTML が作り直した中身と違うとき、決まりから外れた HTML のときに、終了コード 1 で外れた箇所を出し、node:sqlite を使えない版で終了コード 5 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../apply-answers.mjs、../決まり/書いた設定.sql と、見本の準備と結果の確かめに使う ../write-ledger.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { test } from 'node:test';
import { checkGroupNumbers } from '../仕様台帳.mjs';
import { put, tmpDir } from './ledger-fixture.mjs';
import path from 'node:path';
import { runScript, answerAll, prepare } from './pipeline-helper.mjs';
import { openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { findOpenItems } from '../仕様台帳.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

test('check-group-numbers', () => {
  const tmp = tmpDir('check-group-numbers-');
  try {
    put(tmp, '承認の候補の一覧.json', JSON.stringify({ 候補: [{ 候補の番号: 1 }, { 候補の番号: 2 }] }));
    assert.deepEqual(checkGroupNumbers({ 組の一覧: [{ 候補の番号: [1, 2] }] }, tmp), []);
    assert.equal(checkGroupNumbers({ 組の一覧: [{ 候補の番号: [1, 3] }] }, tmp).length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('check-written-setting', () => {
  const tmp = tmpDir('check-written-setting-');
  try {
    const work = path.join(tmp, 'work');
    const ledger = path.join(tmp, 'ledger');
    const judge = (...a) => runScript('../../共通/scripts/shared/確かめる.mjs', [fileURLToPath(new URL('../決まり/書いた設定.sql', import.meta.url)), ...a]).status;
    const run = () => judge(`一時:=${work}`, `仕様管理:=${ledger}`);
    assert.equal(run(), 0, '書く設定がないときは合格');
    put(work, '文書の読み方の設定.json', '{}\n');
    assert.equal(run(), 1, '書いていないときは不合格');
    put(ledger, '文書の読み方の設定.json', '{ }\n');
    assert.equal(run(), 1, '違う中身は不合格');
    put(ledger, '文書の読み方の設定.json', '{}\n');
    assert.equal(run(), 0);
    assert.equal(judge(), 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('書き出す前の確かめ', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('check-ledger-ready-');
try {
  const work = path.join(tmp, 'work');
  prepare(path.join(tmp, 'p'), work, 'link');
  // 答えのない記載がある間は、外れる
  let db = openLedger(path.join(work, 'spec.db'));
  const open0 = findOpenItems(db);
  assert.equal(open0.length, 1);
  assert.ok(open0[0].includes('上流か下流のつながりがなく、上流なしか下流なしの答えも、今は決めないの答えもない記載が'));
  db.close();
  // すべてに答えると、0 件
  answerAll(work);
  db = openLedger(path.join(work, 'spec.db'));
  assert.deepEqual(findOpenItems(db), []);
  // 承認したつながりの端の指紋が今と違うのに、聞き直しの答えがないときは、外れる
  db.prepare("UPDATE req_basic_link SET origin = '承認', req_fp = 'ちがう' WHERE req = 'REQ-0001' AND bd = 'BD-0001'").run();
  const open1 = findOpenItems(db);
  assert.equal(open1.length, 1);
  assert.ok(open1[0].includes('聞き直しの答えも、今は決めないの答えもない承認(つながり、上流なし、下流なし)が 1 件ある(REQ-0001 と BD-0001)'), open1[0]);
  // 今は決めないの答えがあれば、通る
  db.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('聞き直し', NULL, NULL, 'REQ-0001', 'BD-0001', '質問', ?)").run(JSON.stringify({ deferred: true, 元: { 表: 'req_basic_link', 上流: 'REQ-0001', 下流: 'BD-0001' } }));
  assert.deepEqual(findOpenItems(db), []);
  // 答えを待つ候補が残るときは、外れる
  db.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('つながりの案', '基本設計', 'REQ-0003', 'REQ-0003', 'BD-0004', '質問', '{}')").run();
  const open2 = findOpenItems(db);
  assert.equal(open2.length, 1);
  assert.ok(open2[0].includes('答えを待つ候補が 1 件ある'), open2[0]);
  db.close();
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});

test('書いたファイルの確かめ(--verify)', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('check-written-ledger-');
try {
  const root = path.join(tmp, 'p');
  const work = path.join(tmp, 'work');
  prepare(root, work, 'link');
  answerAll(work);
  const out = path.join(tmp, '仕様管理');
  assert.equal(runScript('write-ledger.mjs', [work, out]).status, 0);
  const ok = runScript('write-ledger.mjs', ['--verify', out]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout), { 要確認の件数: 7, 仕様の件数: 7 });
  const html = fs.readFileSync(path.join(out, '仕様管理票.html'), 'utf8');
  const sql = fs.readFileSync(path.join(out, 'spec.sql'), 'utf8');
  const bad = (name, text, pattern) => {
    fs.writeFileSync(path.join(out, name), text);
    const r = runScript('write-ledger.mjs', ['--verify', out]);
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
  assert.equal(runScript('write-ledger.mjs', ['--verify', out]).status, 0, '直したあとは、また合う');
  for (const n of ['spec.db', 'spec.sql', '仕様管理票.html']) {
    const keep = fs.readFileSync(path.join(out, n));
    fs.rmSync(path.join(out, n));
    const r = runScript('write-ledger.mjs', ['--verify', out]);
    assert.equal(r.status, 1);
    // 3 つのファイルのうち、消したファイルの名前が出ることを確かめるため、名前から式を作る
    assert.match(r.stderr, new RegExp(`${n} がない`));
    fs.writeFileSync(path.join(out, n), keep);
  }
  fs.writeFileSync(path.join(out, 'spec.db'), 'sqlite ではない');
  const r = runScript('write-ledger.mjs', ['--verify', out]);
  assert.equal(r.status, 1);
  // 名前の点を、点だけに合わせるため、\. で書く
  assert.match(r.stderr, /spec\.db を開けない/);
  assert.equal(runScript('write-ledger.mjs', ['--verify']).status, 2);
  assert.equal(runScript('write-ledger.mjs', ['--verify', out], { SPEC_LEDGER_NO_SQLITE: '1' }).status, 5, 'node:sqlite を使えない版');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
