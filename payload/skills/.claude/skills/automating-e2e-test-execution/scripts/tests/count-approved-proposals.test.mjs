#!/usr/bin/env node
// 目的: count-approved-proposals.mjs が、突き合わせ.json の欄「テストケースの修正の提案」の承認が「する」の行と「未承認」の行の ID と数を出し、ほかの欄の字を出さず、欄がないときと承認が決まった値の外のときを断るかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の count-approved-proposals.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeMatch } from './case-fixture.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'count-approved-proposals.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'count-approved-proposals-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const make = (proposals) => {
  const e2e = fs.mkdtempSync(path.join(tmp, 'e2e-'));
  fs.mkdirSync(path.join(e2e, 'cases', '結合'), { recursive: true });
  if (proposals !== null) writeMatch(e2e, '結合', { proposals });
  return e2e;
};
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
// 例 1(図書の貸し出しと返却)。TC-03 の元の文は、パスワードになりうる字を持つ。
const P = [
  { ID: 'TC-03', 元の文: '1. 「Zq7#kd92」を入れる。', 直す案: '1. 利用者のパスワードを入れる。', 根拠: 'docs/設計/返却.md:10', 承認: 'する' },
  { ID: 'TC-08', 元の文: '2. 司書が別のブラウザで返却を押す。', 直す案: '<決める値: 1 つのブラウザで行える手順>', 根拠: 'テストケースの手順を、この e2e の道具ではそのまま行えない(ブラウザを 2 つ持つ機能がない)', 承認: '未承認' },
  { ID: 'TC-22', 元の文: '画面: 返却の一覧。', 直す案: '画面: 返却の一覧(/returns)。', 根拠: 'テストケースが画面の URL を決めていない(括弧のない画面)。決める値がない', 承認: 'しない' },
  { ID: 'TC-30', 元の文: '1. 押す。', 直す案: '1. 「返す」を押す。', 根拠: 'docs/設計/返却.md:20', 承認: 'する' },
];

test('承認が「する」と「未承認」の行の ID と数だけを出し、「する」があるときは終了コード 1 で終わる', () => {
  const r = run(make(P), '結合');
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stdout, '承認が「未承認」の行: 1 件\n承認が「未承認」の ID: TC-08\n承認が「する」の行: 2 件\n承認が「する」の ID: TC-03、TC-30\n');
  assert.ok(!r.stdout.includes('Zq7#kd92'));
  assert.equal(r.stderr, '理由: 突き合わせ.json の欄「テストケースの修正の提案」に、承認が「する」の提案 TC-03、TC-30 がある。このスキルは提案を元のテストケースの JSON に入れないので、このまま実行すると、承認した中身と違う中身を確かめることになる。\nユーザーが次にすること: designing-black-box-test-cases で元のテストケースの JSON を直し、setting-up-e2e-test-data から実行し直してから、もう一度依頼する。\n');
  assert.ok(!r.stderr.includes('Zq7#kd92'));
});

test('承認が「する」の行がないときは、0 件と「なし」を出し、終了コード 0 で終わる', () => {
  const r = run(make(P.map((p) => ({ ...p, 承認: p.承認 === 'する' ? 'しない' : p.承認 }))), '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '承認が「未承認」の行: 1 件\n承認が「未承認」の ID: TC-08\n承認が「する」の行: 0 件\n承認が「する」の ID: なし\n');
});

test('提案が 0 件のときは、未承認も「する」も 0 件で終了コード 0', () => {
  const r = run(make([]), '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '承認が「未承認」の行: 0 件\n承認が「未承認」の ID: なし\n承認が「する」の行: 0 件\n承認が「する」の ID: なし\n');
});

test('欄がないときと、突き合わせがないときと、承認が決まった値の外のときと、引数の誤りは、終了コード 2 で直し方を出す', () => {
  const e2e = make(null);
  fs.writeFileSync(path.join(e2e, 'cases', '結合', '突き合わせ.json'), JSON.stringify({ 行: [] }));
  const noList = run(e2e, '結合');
  assert.equal(noList.status, 2);
  // 提案の配列がないことが、直し方を添えて出ることを確かめる
  assert.match(noList.stderr, /欄「テストケースの修正の提案」の配列がない。直し方: /);
  const noFile = run(make(null), '結合');
  assert.equal(noFile.status, 2);
  // 突き合わせ.json がないことが、直し方を添えて出ることを確かめる
  assert.match(noFile.stderr, /突き合わせ\.json を JSON として読めない。直し方: /);
  // 「理由: 」の行が、読めないファイル名を括弧に持つことを確かめる
  assert.match(noFile.stderr, /^理由: 承認を数えるスクリプトの呼び出しが誤っているか、突き合わせ\.json の欄「テストケースの修正の提案」を読めない\(.*突き合わせ\.json を JSON として読めない\)。$/m);
  // 「ユーザーが次にすること: 」の行が、突き合わせを作り直す指示を持つことを確かめる
  assert.match(noFile.stderr, /^ユーザーが次にすること: setting-up-e2e-test-data で突き合わせを作り直してから、もう一度依頼する。$/m);
  const bad = run(make([{ ...P[0], 承認: '' }]), '結合');
  assert.equal(bad.status, 2);
  // 空の欄「承認」が、ID と値を持って出ることを確かめる
  assert.match(bad.stderr, /欄「承認」が決まった値\(未承認、する、しない\)の外: TC-03: ""/);
  const noArg = run(make(P));
  assert.equal(noArg.status, 2);
  // 工程のない呼び出しの理由の行が、引数の誤りを持つことを確かめる
  assert.match(noArg.stderr, /^理由: .*\(呼び出しの誤り: 引数が <工程> の 1 つでない\)。$/m);
  assert.equal(run(make(P), '../結合').status, 2);
});
