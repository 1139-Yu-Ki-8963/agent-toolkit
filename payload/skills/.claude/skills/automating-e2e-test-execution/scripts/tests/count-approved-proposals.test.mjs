#!/usr/bin/env node
// 目的: count-approved-proposals.mjs が、表「テストケースの修正の提案」の承認が「する」の行だけの ID と数を出し、ほかのセルの字を出さず、表がないときを断るかを確かめる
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'count-approved-proposals.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'count-approved-proposals-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// e2e のフォルダを作り、cases/結合/突き合わせ.md に中身を書く。
const make = (match) => {
  const e2e = fs.mkdtempSync(path.join(tmp, 'e2e-'));
  fs.mkdirSync(path.join(e2e, 'cases', '結合'), { recursive: true });
  if (match !== null) fs.writeFileSync(path.join(e2e, 'cases', '結合', '突き合わせ.md'), match);
  return e2e;
};
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
// 例 1(図書の貸し出しと返却)。BK-03 の元の文は、パスワードになりうる字を持つ。
const MATCH = `# 結合の突き合わせ

| ID | 種類 | 扱い | アプリの実際 | 不具合の候補 | つながり | 根拠 |
|---|---|---|---|---|---|---|
| BK-01 | 一致 | 期待結果のまま書く | なし | いいえ | なし | a.ts:1 |

## テストケースの修正の提案

| ID | 元の文 | 直す案 | 根拠 | 承認 |
|---|---|---|---|---|
| BK-03 | 1. 「Zq7#kd92」を入れる。 | 1. 利用者のパスワードを入れる。 | docs/設計/返却.md:10 | する |
| BK-08 | 2. 司書が別のブラウザで返却を押す。 | <決める値: 1 つのブラウザで行える手順> | テストケースの手順を、この e2e の道具ではそのまま行えない(ログインの状態を分けたブラウザを 2 つ持つ機能がない) | |
| BK-22 | 画面: 返却の一覧。 | 画面: 返却の一覧(/returns)。 | テストケースが画面の URL を決めていない(括弧のない画面)。決める値がない | しない |
| BK-30 | 1. 押す。 | 1. 「返す」を押す。 | docs/設計/返却.md:20 |  する  |
`;

test('承認が「する」の行の ID と数だけを出し、終了コード 1 で終わる', () => {
  const r = run(make(MATCH), '結合');
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stdout, '承認が「する」の行: 2 件\n承認が「する」の ID: BK-03、BK-30\n');
  assert.ok(!r.stdout.includes('Zq7#kd92'));
  // 中止の表示に写す 2 行を、承認が「する」の ID の一覧で埋めて標準エラーに出し、ほかのセルの字を出さない。
  assert.equal(r.stderr, '理由: 突き合わせの表「テストケースの修正の提案」に、承認が「する」の提案 BK-03、BK-30 がある。このスキルは提案をどのファイルにも入れないので、このまま実行すると、人が承認した中身と違う中身を確かめることになる。\nユーザーが次にすること: designing-black-box-test-cases で元の md を直して承認し、setting-up-e2e-test-data から実行し直してから、もう一度依頼する。\n');
  assert.ok(!r.stderr.includes('Zq7#kd92'));
});

test('承認が「する」の行がないときは、0 件と「なし」を出し、終了コード 0 で終わる', () => {
  const r = run(make(MATCH.replace(/\| する \|/, '| しない |').replace(/\|  する  \|/, '| |')), '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '承認が「する」の行: 0 件\n承認が「する」の ID: なし\n');
});

test('コードの囲みの中の同じ見出しの表は数えない', () => {
  const fenced = MATCH.replace('## テストケースの修正の提案', '```\n## テストケースの修正の提案\n| ID | 承認 |\n|---|---|\n| X-1 | する |\n```\n\n## テストケースの修正の提案');
  const r = run(make(fenced), '結合');
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /承認が「する」の ID: BK-03、BK-30\n/);
});

test('表「テストケースの修正の提案」がないときと、突き合わせがないときと、引数の誤りは、終了コード 2 で直し方を出す', () => {
  const noTable = run(make('# 結合の突き合わせ\n\n本文だけ。\n'), '結合');
  assert.equal(noTable.status, 2);
  assert.match(noTable.stderr, /見出し「テストケースの修正の提案」の下の表がない。直し方: /);
  const noFile = run(make(null), '結合');
  assert.equal(noFile.status, 2);
  assert.match(noFile.stderr, /突き合わせ\.md を読めない。直し方: /);
  // 中止の表示に写す 2 行を、標準エラーの 1 行目の理由を括弧に入れて出す。
  assert.match(noFile.stderr, /^理由: 承認を数えるスクリプトの呼び出しが誤っているか、突き合わせの表「テストケースの修正の提案」を読めない\(.*突き合わせ\.md を読めない\)。$/m);
  assert.match(noFile.stderr, /^ユーザーが次にすること: setting-up-e2e-test-data で突き合わせを作り直してから、もう一度依頼する。$/m);
  const noArg = run(make(MATCH));
  assert.equal(noArg.status, 2);
  assert.match(noArg.stderr, /^理由: .*\(呼び出しの誤り: 引数が <工程> の 1 つでない\)。$/m);
  assert.match(noArg.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run(make(MATCH), '../結合').status, 2);
});

test('列「承認」がない表は、終了コード 2 で断る', () => {
  const r = run(make(MATCH.replace('| 根拠 | 承認 |', '| 根拠 | 確認 |')), '結合');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /列「ID」か「承認」がない/);
});
