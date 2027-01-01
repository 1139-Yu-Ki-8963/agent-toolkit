#!/usr/bin/env node
// 目的: 決まり/e2eを動かす.json の行 run-prep-checks が、表の準備の検査をすべて実行して、すべて 0 なら 0、0 でない検査があれば 5 と違反と戻る phase の文の JSON、確かめのスクリプトが 2 なら 2 と「理由: 」の行で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/e2eを動かす.json、決まり/まとめ.sql/準備の検査の一覧.sql、決まり/まとめ.sql/準備の検査の結果.sql と、read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(偽の表、偽の確かめのスクリプト、偽の npm。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/e2eを動かす.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-prep-checks-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(e2e);
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
// 偽の npm: 環境変数 FAKE_NPM_EXIT の終了コードで終わる。
fs.writeFileSync(path.join(bin, 'npm'), '#!/usr/bin/env node\nconsole.log("npm " + process.argv.slice(2).join(" "));\nprocess.exit(Number(process.env.FAKE_NPM_EXIT || 0));\n');
fs.chmodSync(path.join(bin, 'npm'), 0o755);
// 偽の確かめ: 環境変数 FAKE_CHECK_FAIL に名前が入った確かめは 1、FAKE_CHECK_BROKEN の確かめは 2 で終わる。proposals は注記を出す。
const checker = path.join(tmp, 'checker.mjs');
fs.writeFileSync(checker, [
  'const [, , , name, ...rest] = process.argv;',
  'if (name === "proposals") console.log("承認が外れた提案: TC-001(前の承認「する」。元の文か直す案が変わった)");',
  'if ((process.env.FAKE_CHECK_BROKEN || "") === name) { console.error("呼び出しの誤り: " + name); process.exit(2); }',
  'if ((process.env.FAKE_CHECK_FAIL || "").split(",").includes(name)) { console.error("違反: " + name + " " + rest.join(" ")); process.exit(1); }',
  'console.log("合格: " + name);',
].join('\n'));
const ref = path.join(tmp, 'ref.md');
fs.writeFileSync(ref, [
  '# 記録と準備の検査', '', '## 準備の検査のコマンドと戻る phase', '',
  '| 番号 | 準備の検査 | コマンド | 0 でないときに戻る phase |', '|---|---|---|---|',
  '| 1 | pins | `<確かめ> pins` | phase 7 |',
  '| 3 | doctor | `npm run e2e -- doctor --json` | phase 7 |',
  "| 6 | 突き合わせ | `<確かめ> table cases/<工程>/突き合わせ.json - '種類=^(一致\\|不一致)$'`、`<確かめ> proposals cases/<工程>/突き合わせ.json \"<元の JSON>\"` | phase 8 |",
  '', '- 表の下の箇条の行。', '',
  '| 番号 | 準備の検査 | コマンド | 0 でないときに戻る phase |', '|---|---|---|---|',
  '| 12 | 準備情報の形 | `<確かめ> info info/準備情報.json` | phase 5 |',
  '', '## 古い方法', '',
].join('\n'));
const run = (args, env = {}) => spawnSync(process.execPath, [script, table, 'run-prep-checks', ...args], {
  encoding: 'utf8',
  env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, PREP_CHECKS_REFERENCE: ref, PREP_CHECKS_CHECKER: checker, ...env },
});

test('工程と元の JSON を渡して、すべての検査が 0 なら 0 で、最初の表の検査を全件実行し、proposals の注記を集める', () => {
  const r = run([e2e, '結合', '/srv/md.md']);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.process, '結合');
  assert.deepEqual(j.checks.map((c) => c.number), [1, 3, 6]);
  assert.equal(j.checks[2].commands.length, 2);
  // コマンドが、工程「結合」の突き合わせのパスを持つことを確かめるため
  assert.match(j.checks[2].commands[0].command, /cases\/結合\/突き合わせ\.json/);
  assert.deepEqual(j.proposals, ['承認が外れた提案: TC-001(前の承認「する」。元の文か直す案が変わった)']);
  assert.equal(j.allPassed, true);
});

test('0 でない検査があれば 5 で、残りの検査も実行し、違反の行と戻る phase の文を持つ', () => {
  const r = run([e2e, '結合', '/srv/md.md'], { FAKE_CHECK_FAIL: 'pins', FAKE_NPM_EXIT: '1' });
  assert.equal(r.status, 5, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.checks[0].exitCode, 1);
  // 違反の 1 行目に、pins の違反の行が入ることを確かめるため
  assert.match(j.checks[0].violations[0], /違反: pins/);
  assert.equal(j.checks[1].exitCode, 1);
  // 違反の 1 行目が、doctor のコマンドと終了コードであることを確かめるため
  assert.match(j.checks[1].violations[0], /npm run e2e -- doctor --json: 終了コード 1/);
  assert.equal(j.checks[2].exitCode, 0);
  assert.equal(j.checks[0].returnPhase, 'phase 7');
  assert.equal(j.allPassed, false);
});

test('工程と元の JSON を渡さないときは、最初の表の検査を、山かっこを置き換えずに実行し、process を「なし」にする', () => {
  const r = run([e2e]);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.process, 'なし');
  // 2 つ目の表の検査を実行しないことを確かめるため
  assert.deepEqual(j.checks.map((c) => c.number), [1, 3, 6]);
  // 工程を渡さないときは、コマンドに <工程> が残ることを確かめるため
  assert.match(j.checks[2].commands[0].command, /cases\/<工程>\/突き合わせ\.json/);
});

test('確かめのスクリプトが 2 で終わったら、2 で終わり、理由とユーザーが次にすることを出す', () => {
  const r = run([e2e, '結合', '/srv/md.md'], { FAKE_CHECK_BROKEN: 'pins' });
  assert.equal(r.status, 2);
  // 検査のコマンドを実行できないという理由の行を確かめるため
  assert.match(r.stderr, /^理由: 準備の検査のコマンドを実行できない\(呼び出しの誤り: pins\)/m);
  // ユーザーが次にすることの行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});

test('引数が足りないときと、表を読めないときは 2', () => {
  assert.equal(run([]).status, 2);
  assert.equal(run([e2e, '結合']).status, 2);
  assert.equal(run([e2e, '結合', '/srv/md.md', 'x']).status, 2);
  assert.equal(run([e2e, '結合', '-'], { PREP_CHECKS_REFERENCE: path.join(tmp, 'ない.md') }).status, 2);
});

