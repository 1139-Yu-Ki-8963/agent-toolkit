#!/usr/bin/env node
// 目的: check-inputs.mjs が、確定した入力から読み方を決め、依頼の文の設定の値(--setting)を形のファイルで確かめて仕様管理のフォルダに書き(今の中身と同じときは書かず、形が違うときは次にすることを「依頼の文の設定の値を直して、もう一度実行する」にして止まり)、node:sqlite を使えない版で終了コード 2 で止まり、フォルダを読めないとき、設定の形が違うとき、前の回の spec.db の版が違うときに終了コード 1 で理由と次にすることを出すことを確かめる
// 引数: なし
// 読むもの: ../check-inputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createLedger } from '../ledger-db.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { inputArgs, runScript } from './pipeline-helper.mjs';
import { put, tmpDir, writeLoanSample } from './ledger-fixture.mjs';

// 形の確かめは Ajv を使うので、.tools/ に Ajv 一式がそろわないときは、理由を出して飛ばす
if (AJV_SKIP) {
  console.log(`check-inputs.test.mjs: 飛ばした(${AJV_SKIP})`);
  process.exit(0);
}
const tmp = tmpDir('check-inputs-');
try {
  const root = path.join(tmp, 'p');
  writeLoanSample(root);
  const ok = runScript('check-inputs.mjs', inputArgs(root));
  assert.equal(ok.status, 0, ok.stderr);
  const r = JSON.parse(ok.stdout).読み方;
  assert.equal(r.工程ごとの文書のフォルダ.要件, path.join(root, 'docs', '要件'));
  assert.equal(r.工程ごとのテストのフォルダ.単体, path.join(root, 'tests', 'unit'));
  assert.equal(r.工程ごとのテストのフォルダ.結合, path.join(root, 'tests', 'integration'));
  assert.equal(r.工程ごとのテストのフォルダ.総合, path.join(root, 'tests', 'e2e'));
  assert.equal(r.見出しの深さ, 1);
  assert.equal(r.文書の番号の形, '[A-Z]{1,4}-[0-9]{1,5}');
  assert.equal(r.設定の出どころ, '既定の値');
  assert.equal(r.前の回の有無, false);
  // 設定があるときは、欄ごとに置き換える
  const cfg = put(tmp, 'cfg.json', JSON.stringify({ テストのフォルダ: { 単体: 'u' }, 見出しの深さ: 2 }));
  const withCfg = JSON.parse(runScript('check-inputs.mjs', [...inputArgs(root), '--config', cfg, '--prev', 'なし']).stdout).読み方;
  assert.equal(withCfg.工程ごとのテストのフォルダ.単体, path.join(root, 'tests', 'u'));
  assert.equal(withCfg.見出しの深さ, 2);
  assert.equal(withCfg.設定の出どころ, cfg);
  // 前の回の spec.db があるとき
  const prev = path.join(tmp, 'prev.db');
  createLedger(prev).close();
  assert.equal(JSON.parse(runScript('check-inputs.mjs', [...inputArgs(root), '--prev', prev]).stdout).読み方.前の回の有無, true);
  // 仕様管理のフォルダを渡すと、直下の設定と前の回の spec.db を、スクリプトが見つける。ないときは、「なし」と既定の値
  const ledgerDir = path.join(tmp, 'ledger');
  fs.mkdirSync(ledgerDir);
  const none = JSON.parse(runScript('check-inputs.mjs', [...inputArgs(root), '--ledger', ledgerDir]).stdout).読み方;
  assert.equal(none.設定のパス, 'なし');
  assert.equal(none['前の回の spec.db のパス'], 'なし');
  assert.equal(none.前の回の有無, false);
  put(ledgerDir, '文書の読み方の設定.json', JSON.stringify({ 見出しの深さ: 3 }));
  createLedger(path.join(ledgerDir, 'spec.db')).close();
  const found = JSON.parse(runScript('check-inputs.mjs', [...inputArgs(root), '--ledger', ledgerDir]).stdout).読み方;
  assert.equal(found.設定のパス, path.join(ledgerDir, '文書の読み方の設定.json'));
  assert.equal(found['前の回の spec.db のパス'], path.join(ledgerDir, 'spec.db'));
  assert.equal(found.見出しの深さ, 3);
  assert.equal(found.前の回の有無, true);
  // 異常 1: node:sqlite を使えない版では、理由「node を 22.5 以上にする」で、終了コード 2
  const old = runScript('check-inputs.mjs', inputArgs(root), { SPEC_LEDGER_NO_SQLITE: '1' });
  assert.equal(old.status, 2);
  assert.match(old.stderr, /理由: node を 22\.5 以上にする/);
  assert.match(old.stderr, /ユーザーが次にすること: /);
  // 異常 4: 文書のフォルダを読めない。コードとテストも同じ
  for (const [flag, name] of [['--docs', '設計の文書'], ['--code', 'コード'], ['--tests', 'テスト']]) {
    const args = inputArgs(root);
    args[args.indexOf(flag) + 1] = path.join(tmp, 'ない');
    const bad = runScript('check-inputs.mjs', args);
    assert.equal(bad.status, 1, flag);
    assert.match(bad.stderr, new RegExp(`理由: ${name}のフォルダ`));
    assert.match(bad.stderr, /ユーザーが次にすること: /);
  }
  // 設定の形が違う
  const badCfg = runScript('check-inputs.mjs', [...inputArgs(root), '--config', put(tmp, 'bad.json', '{"見出しの深さ": 0}')]);
  assert.equal(badCfg.status, 1);
  assert.match(badCfg.stderr, /見出しの深さ/);
  // 異常 5: 前の回の spec.db の版がスキルの版と違う
  const odb = createLedger(path.join(tmp, 'old.db'));
  odb.prepare("UPDATE db_meta SET value = '9' WHERE key = 'schema_version'").run();
  odb.close();
  const oldVer = runScript('check-inputs.mjs', [...inputArgs(root), '--prev', path.join(tmp, 'old.db')]);
  assert.equal(oldVer.status, 1);
  assert.match(oldVer.stderr, /理由: .*版.*スキルの版/);
  // 前の回の spec.db が sqlite でない
  assert.equal(runScript('check-inputs.mjs', [...inputArgs(root), '--prev', put(tmp, 'x.db', 'x')]).status, 1);
  // 依頼の文の設定の値(--setting): 形と値を確かめ、仕様管理のフォルダに書く。今の中身と同じときは書かない
  const sLedger = path.join(tmp, 'new-ledger');
  const sFile = path.join(sLedger, '文書の読み方の設定.json');
  const settingRun = (value, ledger = sLedger) => runScript('check-inputs.mjs', [...inputArgs(root), '--ledger', ledger, '--setting', value]);
  const first = settingRun('{"見出しの深さ":2,"テストのフォルダ":{"単体":"u"}}');
  assert.equal(first.status, 0, first.stderr);
  const fr = JSON.parse(first.stdout).読み方;
  assert.deepEqual([fr.設定の出どころ, fr.設定のパス, fr.設定の書き込み, fr.見出しの深さ], ['依頼の文の設定の値', sFile, '書いた', 2]);
  assert.equal(fr.工程ごとのテストのフォルダ.単体, path.join(root, 'tests', 'u'));
  assert.deepEqual(JSON.parse(fs.readFileSync(sFile, 'utf8')), { 見出しの深さ: 2, テストのフォルダ: { 単体: 'u' } });
  const mtime = fs.statSync(sFile).mtimeMs;
  const again = JSON.parse(settingRun('{ "見出しの深さ": 2, "テストのフォルダ": { "単体": "u" } }').stdout).読み方;
  assert.equal(again.設定の書き込み, '変更なし', '値が同じなら、書き方が違っても書かない');
  assert.equal(fs.statSync(sFile).mtimeMs, mtime);
  assert.equal(JSON.parse(settingRun('{"見出しの深さ":3}').stdout).読み方.設定の書き込み, '書いた', '値が違うときは書く');
  assert.equal(JSON.parse(fs.readFileSync(sFile, 'utf8')).見出しの深さ, 3);
  assert.equal(JSON.parse(runScript('check-inputs.mjs', [...inputArgs(root), '--ledger', sLedger]).stdout).読み方.設定の書き込み, 'なし', '--setting がないときは書かない');
  // 形が違う設定の値は、書かずに止まり、次にすることは、依頼の文の設定の値を直すこと
  const keep = fs.readFileSync(sFile, 'utf8');
  for (const [value, what] of [['{"見出しの深さ":9}', /見出しの深さ/], ['{"余計な欄":1}', /余計な欄/], ['{"文書のフォルダ":{"要件":"/abs"}}', /相対のフォルダの名前でない/], ['{ これは JSON ではない', /JSON として読めない/], ['{"文書の番号の形":"("}', /正規表現として読めない/]]) {
    const r = settingRun(value);
    assert.equal(r.status, 1, value);
    assert.match(r.stderr, /理由: 依頼の文の設定の値/);
    assert.match(r.stderr, what);
    assert.match(r.stderr, /ユーザーが次にすること: 依頼の文の設定の値を直して、もう一度実行する/);
    assert.doesNotMatch(r.stderr, /設定のファイルを/);
  }
  assert.equal(fs.readFileSync(sFile, 'utf8'), keep, '形が違う設定の値は、仕様管理のフォルダのファイルを変えない');
  // 今ある設定のファイルの形が違うときも、次にすることは、依頼の文の設定の値を直すこと
  fs.writeFileSync(sFile, '{"見出しの深さ": 0}');
  const oldBad = runScript('check-inputs.mjs', [...inputArgs(root), '--ledger', sLedger]);
  assert.equal(oldBad.status, 1);
  assert.match(oldBad.stderr, /ユーザーが次にすること: 依頼の文の設定の値を直して、もう一度実行する/);
  // --setting は仕様管理のフォルダと一緒に渡す
  assert.equal(runScript('check-inputs.mjs', [...inputArgs(root), '--setting', '{}']).status, 2);
  // 引数の誤り
  assert.equal(runScript('check-inputs.mjs', []).status, 2);
  assert.equal(runScript('check-inputs.mjs', ['--docs', 'a']).status, 2);
  console.log('check-inputs.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
