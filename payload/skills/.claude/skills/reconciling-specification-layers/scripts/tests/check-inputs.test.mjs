#!/usr/bin/env node
// 目的: check-inputs.mjs が、確定した入力から文書の読み方を(前の回、既定の値の順に)決め、node:sqlite を使えない版で終了コード 2、フォルダを読めないとき、spec.db を読めないとき、spec.db の版が違うときに終了コード 1 で理由と次にすることを出すことを確かめる
// 引数: なし
// 読むもの: ../check-inputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createLedger, addRun } from '../ledger-db.mjs';
import { buildBaseline, inputArgs, runScript } from './pipeline-helper.mjs';
import { put, tmpDir, writeLoanSample } from './ledger-fixture.mjs';

const tmp = tmpDir('check-inputs-');
try {
  const root = path.join(tmp, 'p');
  writeLoanSample(root);
  const spec = path.join(tmp, '仕様管理');
  buildBaseline(root, spec);
  const ok = runScript('check-inputs.mjs', [spec, ...inputArgs(root)]);
  assert.equal(ok.status, 0, ok.stderr);
  const r = JSON.parse(ok.stdout).確定した入力;
  assert.equal(r['spec.db のパス'], path.join(spec, 'spec.db'));
  assert.equal(r.仕様管理のフォルダ, spec);
  assert.equal(r.設計の文書のフォルダのパス, path.join(root, 'docs'));
  assert.equal(r.コードのフォルダのパス, path.join(root, 'src'));
  assert.equal(r.テストのフォルダのパス, path.join(root, 'tests'));
  // 前の回の reading_config から読む(設定のファイルがないとき)
  assert.equal(r.設定の出どころ, '前の回');
  assert.deepEqual(r.設定.テストのフォルダ, { 単体: 'unit', 結合: 'integration', 総合: 'e2e' });
  assert.equal(r.設定.見出しの深さ, 1);
  // 前の回の run が読み方を持たないときは、既定の値
  const bare = path.join(tmp, 'bare');
  fs.mkdirSync(bare);
  const bdb = createLedger(path.join(bare, 'spec.db'));
  addRun(bdb, '{}');
  bdb.close();
  const dflt = JSON.parse(runScript('check-inputs.mjs', [bare, ...inputArgs(root)]).stdout).確定した入力;
  assert.equal(dflt.設定の出どころ, '既定の値');
  assert.equal(dflt.設定.文書の番号の形, '[A-Z]{1,4}-[0-9]{1,5}');
  // 前の回の run が持つ読み方の欄は、欄ごとに既定の値を置き換えて使い、仕様管理のフォルダの設定のファイルは読まない
  const prevDir = path.join(tmp, 'prev');
  fs.mkdirSync(prevDir);
  const pdb = createLedger(path.join(prevDir, 'spec.db'));
  addRun(pdb, JSON.stringify({ 版: '1', 見出しの深さ: 2, テストのフォルダ: { 単体: 'u' } }));
  pdb.close();
  put(prevDir, '文書の読み方の設定.json', JSON.stringify({ 見出しの深さ: 3 }));
  const fromPrev = JSON.parse(runScript('check-inputs.mjs', [prevDir, ...inputArgs(root)]).stdout).確定した入力;
  assert.equal(fromPrev.設定の出どころ, '前の回');
  assert.equal(fromPrev.設定.見出しの深さ, 2);
  assert.equal(fromPrev.設定.テストのフォルダ.単体, 'u');
  assert.equal(fromPrev.設定.テストのフォルダ.結合, 'integration');
  // 異常 1: node:sqlite を使えない版(22.5 より前)は、理由「node を 22.5 以上にする」で終了コード 2
  const old = runScript('check-inputs.mjs', [spec, ...inputArgs(root)], { SPEC_LEDGER_NO_SQLITE: '1' });
  assert.equal(old.status, 2);
  assert.match(old.stderr, /理由: node を 22\.5 以上にする/);
  assert.match(old.stderr, /ユーザーが次にすること: /);
  // 異常 4: 設計の文書、コード、テストのフォルダを読めない
  for (const [flag, name] of [['--docs', '設計の文書'], ['--code', 'コード'], ['--tests', 'テスト']]) {
    const args = inputArgs(root);
    args[args.indexOf(flag) + 1] = path.join(tmp, 'ない');
    const bad = runScript('check-inputs.mjs', [spec, ...args]);
    assert.equal(bad.status, 1, flag);
    assert.match(bad.stderr, new RegExp(`理由: ${name}のフォルダ .*ない を読めない`));
    assert.match(bad.stderr, /ユーザーが次にすること: /);
  }
  // spec.db がない、sqlite のファイルでない
  const none = runScript('check-inputs.mjs', [path.join(tmp, '空'), ...inputArgs(root)]);
  assert.equal(none.status, 1);
  assert.match(none.stderr, /理由: .*spec\.db を読めない/);
  assert.match(none.stderr, /generating-specification-ledger で spec\.db を作ってから/);
  const junk = path.join(tmp, 'junk');
  put(junk, 'spec.db', 'sqlite ではない');
  const junkRun = runScript('check-inputs.mjs', [junk, ...inputArgs(root)]);
  assert.equal(junkRun.status, 1);
  assert.match(junkRun.stderr, /理由: .*spec\.db を読めない/);
  // 異常 5: spec.db の版がスキルの版と違う。理由は版の違いを言う
  const odb = createLedger(path.join(tmp, 'old', 'spec.db'));
  odb.prepare("UPDATE db_meta SET value = '9' WHERE key = 'schema_version'").run();
  odb.close();
  const oldVer = runScript('check-inputs.mjs', [path.join(tmp, 'old'), ...inputArgs(root)]);
  assert.equal(oldVer.status, 1);
  assert.match(oldVer.stderr, /理由: spec\.db の版 9 がスキルの版 1 と違う/);
  assert.match(oldVer.stderr, /ユーザーが次にすること: /);
  // 引数の誤り
  assert.equal(runScript('check-inputs.mjs', []).status, 2);
  assert.equal(runScript('check-inputs.mjs', [spec, '--docs', 'a']).status, 2);
  assert.equal(runScript('check-inputs.mjs', [...inputArgs(root)]).status, 2);
  console.log('check-inputs.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
