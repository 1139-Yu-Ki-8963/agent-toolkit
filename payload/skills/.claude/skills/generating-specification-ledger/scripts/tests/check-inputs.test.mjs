#!/usr/bin/env node
// 目的: check-inputs.mjs が、確定した入力から読み方を決め、依頼の文の設定の値(--setting)を形のファイルで確かめて一時フォルダに写しを書き(今の中身と同じときは書かず、形が違うときは次にすることを「依頼の文の設定の値を直して、もう一度実行する」にして止まり)、node:sqlite を使えない版で終了コード 5 で止まり、フォルダを読めないとき、設定の形が違うとき、前の回の spec.db の版が違うときに終了コード 1 で理由と次にすることを出すことと、check-written-setting.mjs が、書いた設定を写しと比べることを確かめる
// 引数: なし
// 読むもの: ../check-inputs.mjs、../決まり/書いた設定.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { inputArgs, runScript } from './pipeline-helper.mjs';
import test from 'node:test';
import { put, tmpDir, writeLoanSample } from './ledger-fixture.mjs';
import { fileURLToPath } from 'node:url';

const RULES = fileURLToPath(new URL('../決まり/書いた設定.sql', import.meta.url));
const judgeSetting = (...a) => runScript('../../共通/scripts/shared/確かめる.mjs', [RULES, ...a]);

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('check-inputs', { skip: AJV_SKIP }, async () => {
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
  // 異常 1: node:sqlite を使えない版では、理由「node を 22.5 以上にする」で、終了コード 5
  const old = runScript('check-inputs.mjs', inputArgs(root), { SPEC_LEDGER_NO_SQLITE: '1' });
  assert.equal(old.status, 5);
  // 版の点を、どの文字にも合わせず、点だけに合わせるため、\. で書く
  assert.match(old.stderr, /理由: node を 22\.5 以上にする/);
  assert.match(old.stderr, /ユーザーが次にすること: /);
  // 異常 4: 文書のフォルダを読めない。コードとテストも同じ
  for (const [flag, name] of [['--docs', '設計の文書'], ['--code', 'コード'], ['--tests', 'テスト']]) {
    const args = inputArgs(root);
    args[args.indexOf(flag) + 1] = path.join(tmp, 'ない');
    const bad = runScript('check-inputs.mjs', args);
    assert.equal(bad.status, 1, flag);
    // 3 つのフォルダのうち、壊したフォルダの名前が理由に出ることを確かめるため、名前から式を作る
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
  // 理由の行が、前の回の版とスキルの版の両方を言うことだけを確かめ、間の文の言い回しと版の値には左右されないようにするため、.* でつなぐ
  assert.match(oldVer.stderr, /理由: .*版.*スキルの版/);
  // 前の回の spec.db が sqlite でない
  assert.equal(runScript('check-inputs.mjs', [...inputArgs(root), '--prev', put(tmp, 'x.db', 'x')]).status, 1);
  // 依頼の文の設定の値(--setting): 形と値を確かめ、仕様管理のフォルダに書く。今の中身と同じときは書かない
  const sLedger = path.join(tmp, 'new-ledger');
  const sFile = path.join(sLedger, '文書の読み方の設定.json');
  const settingRun = (value, ledger = sLedger) => runScript('check-inputs.mjs', [...inputArgs(root), '--ledger', ledger, '--setting', put(tmp, '依頼の設定.json', value), '--tmp', tmp]);
  const copy = path.join(tmp, '文書の読み方の設定.json');
  const first = settingRun('{"見出しの深さ":2,"テストのフォルダ":{"単体":"u"}}');
  assert.equal(first.status, 0, first.stderr);
  const fr = JSON.parse(first.stdout).読み方;
  assert.deepEqual([fr.設定の出どころ, fr.設定のパス, fr.設定の書き込み, fr.見出しの深さ], ['依頼の文の設定の値', copy, '新規', 2]);
  assert.deepEqual(fr.書く一覧, [{ 一時フォルダのパス: copy, 書く先: sFile }]);
  assert.equal(fs.existsSync(sFile), false, '仕様管理のフォルダへは、スクリプトは書かない');
  // 書く step の前は、確かめが不合格になり、書いたあとは合格になる
  assert.equal(judgeSetting(`一時:=${tmp}`, `仕様管理:=${sLedger}`).status, 1);
  fs.mkdirSync(sLedger, { recursive: true });
  fs.copyFileSync(copy, sFile);
  assert.equal(judgeSetting(`一時:=${tmp}`, `仕様管理:=${sLedger}`).status, 0);
  assert.equal(judgeSetting(`一時:=${path.join(tmp, 'ない')}`, `仕様管理:=${sLedger}`).status, 0, '書く設定がないときは合格');
  assert.equal(judgeSetting().status, 2);
  assert.equal(fr.工程ごとのテストのフォルダ.単体, path.join(root, 'tests', 'u'));
  assert.deepEqual(JSON.parse(fs.readFileSync(sFile, 'utf8')), { 見出しの深さ: 2, テストのフォルダ: { 単体: 'u' } });
  const mtime = fs.statSync(sFile).mtimeMs;
  const again = JSON.parse(settingRun('{ "見出しの深さ": 2, "テストのフォルダ": { "単体": "u" } }').stdout).読み方;
  assert.equal(again.設定の書き込み, '変更なし', '値が同じなら、書き方が違っても書かない');
  assert.equal(fs.statSync(sFile).mtimeMs, mtime);
  // 中身が違う既存の設定のファイルは、書き換えず、写しを一時フォルダに書いて「上書き」を返す
  const cfgFile = path.join(sLedger, '文書の読み方の設定.json');
  const before = fs.readFileSync(cfgFile, 'utf8');
  const over = settingRun('{"見出しの深さ":3}');
  assert.equal(over.status, 4, '上書きのときは終了コード 4');
  assert.equal(JSON.parse(over.stdout).読み方.設定の書き込み, '上書き', over.stderr);
  assert.deepEqual(JSON.parse(over.stdout).読み方.書く一覧.map((x) => x.書く先), [cfgFile], '上書きするパスを標準出力に出す');
  assert.equal(fs.readFileSync(cfgFile, 'utf8'), before, '確認の前は書き換えない');
  fs.copyFileSync(copy, sFile);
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
});
