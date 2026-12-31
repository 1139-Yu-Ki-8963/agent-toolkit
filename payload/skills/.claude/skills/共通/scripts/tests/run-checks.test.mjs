#!/usr/bin/env node
// 目的: 決まり/e2eを動かす.json の行 run-checks が、「書く」のファイルがあるときだけ、package.json の scripts の build、typecheck、test のうちあるものをこの順に実行して結果を出し、「書く」が 0 件か package.json がないときは [] を出し、読めない package.json と失敗したコマンドは 1、呼び出しの誤りは 2 で、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する。npm を使う)
// 読むもの: このテストの 1 つ上の 決まり/e2eを動かす.json の行 run-checks と、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-checks-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const make = (status, pkg) => {
  const d = fs.mkdtempSync(path.join(tmp, 'case-'));
  const project = path.join(d, 'my-app');
  fs.mkdirSync(project);
  if (pkg !== undefined) fs.writeFileSync(path.join(project, 'package.json'), typeof pkg === 'string' ? pkg : JSON.stringify(pkg));
  const work = path.join(d, 'work');
  fs.mkdirSync(work);
  fs.writeFileSync(path.join(work, '直しの案.json'), JSON.stringify({ folder: '/r', project, files: [{ path: path.join(project, 'a.css'), file: 'a.css', guessed: false, status, edits: 'x', fixes: [{ number: 1, line: 1, change: '色を変えた' }] }], unresolved: [], skip: [], no_recommended: [], skip_rows: [] }));
  return { work, project };
};
const run = (...a) => spawnSync(process.execPath, [script, 'run-checks', ...a], { encoding: 'utf8' });
// 止まるときの 2 行が、理由、次にすることの順に続くことを見る
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const ok = 'node -e "process.exit(0)"';

test('build と test を、この順に実行して結果を出す(lint は実行しない)', { skip: AJV_SKIP }, () => {
  const c = make('書く', { scripts: { test: ok, lint: 'node -e "process.exit(3)"', build: ok } });
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), [{ command: `npm --prefix "${c.project}" run build`, code: 0 }, { command: `npm --prefix "${c.project}" run test`, code: 0 }]);
});

test('「書く」のファイルが 0 件か、package.json がないか、3 つの名前がないときは []', { skip: AJV_SKIP }, () => {
  for (const c of [make('変更なし', { scripts: { build: ok } }), make('書く'), make('書く', { scripts: { lint: ok } })]) {
    const r = run(c.work);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), []);
  }
});

test('失敗したコマンドは 1 で、終了コードと出力の最後の行を理由に持つ', { skip: AJV_SKIP }, () => {
  const c = make('書く', { scripts: { typecheck: 'node -e "console.log(\'型の誤り\');process.exit(2)"' } });
  const r = run(c.work);
  assert.equal(r.status, 1);
  // 理由が、コマンド、終了コード、出力の最後の行をこの順に持つことを見る
  assert.match(r.stderr, /^理由: 確かめのコマンド `npm --prefix ".+" run typecheck` が失敗した\(終了コード 2、出力の最後の 20 行: .*型の誤り.*\)。$/m);
  twoLines(r);
});

test('JSON として読めない package.json は 1、引数の誤りは 2', { skip: AJV_SKIP }, () => {
  const r = run(make('書く', '{').work);
  assert.equal(r.status, 1);
  twoLines(r);
  const r2 = run();
  assert.equal(r2.status, 2);
  twoLines(r2);
});
