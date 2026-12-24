#!/usr/bin/env node
// 目的: check-count-service.mjs が、件数の答えの JSON の形と根拠の行の引用を確かめ、答え「はい」を 0、形の外れと「いいえ」「決まらない」を 1、引数の誤りと読めない JSON を 2 にし、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-count-service.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-count-service.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-count-service-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// アプリのリポジトリ app/ の下に e2e のフォルダを置き、作業フォルダを tmp にして、引数の e2e のフォルダを app/e2e とする。
const E2E = 'app/e2e';
const put = (rel, s) => { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.writeFileSync(path.join(tmp, rel), s); };
put(`${E2E}/lib/services/db.ts`, [
  "// プロジェクトが持つ。スキルは上書きしない",
  "const tables = db.prepare(\"select name from sqlite_master where type = 'table'\").all();",
  'for (const t of tables) counts[t.name] = db.prepare(`select count(*) from ${t.name}`).get();',
  "fs.writeFileSync('work/logs/counts.json', JSON.stringify(counts));",
  "const fixed = { users: 3, orders: 0 };",
  "const pw = 'secret-pw';",
  "import { countAll } from 'count-helper';",
  '',
].join('\n'));
put('app/src/server.ts', "export const db = open('app.db');\n");
const answerFile = path.join(tmp, '件数の答え.json');
const OK = () => ({ 工程: '結合', 答え: 'はい', サービスのファイル: 'lib/services/db.ts', 根拠: [{ file: 'lib/services/db.ts', line: 3, quote: 'select count(*) from' }] });
const run = (answer, ...a) => {
  if (answer !== undefined) fs.writeFileSync(answerFile, typeof answer === 'string' ? answer : JSON.stringify(answer));
  return spawnSync(process.execPath, [script, ...(a.length > 0 ? a : [E2E, answerFile])], { encoding: 'utf8', cwd: tmp });
};
// 標準エラーの最後の 2 行が、「理由: 」と「ユーザーが次にすること: 」で始まるかを確かめ、その 2 行を返す。
const lastTwo = (r) => {
  const l = r.stderr.trimEnd().split('\n');
  const [reason, next] = l.slice(-2);
  // 末尾から 2 行目が「理由: …。」の形であることを確かめるため
  assert.match(reason, /^理由: .+。$/);
  // 最後の行が「ユーザーが次にすること: …。」の形であることを確かめるため
  assert.match(next, /^ユーザーが次にすること: .+。$/);
  return [reason, next];
};

test('答えが「はい」で形が合うときは 0 で、標準出力に 1 行出し、標準エラーに何も出さない', () => {
  const r = run(OK());
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `合格: 件数を数えるサービス lib/services/db.ts が DB から数える(${answerFile})\n`);
  assert.equal(r.stderr, '');
});

test('根拠は、アプリのリポジトリからのパスと、伏せた字「<パスワードの字>」を含む引用も受ける', () => {
  const a = OK();
  a.根拠.push({ file: 'src/server.ts', line: 1, quote: "open('app.db')" }, { file: 'lib/services/db.ts', line: 6, quote: "const pw = '<パスワードの字>';" });
  assert.equal(run(a).status, 0);
});

test('答えが「いいえ」のときは 1 で、サービスのファイルと根拠の file:line の一覧を持つ理由を出す', () => {
  const r = run({ ...OK(), 答え: 'いいえ', 根拠: [{ file: 'lib/services/db.ts', line: 5, quote: 'users: 3' }, { file: 'lib/services/db.ts', line: 4, quote: 'counts.json' }] });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.deepEqual(lastTwo(r), [
    '理由: lib/services/db.ts が、DB から数えずに件数のファイルを書いている(lib/services/db.ts:5、lib/services/db.ts:4)。',
    'ユーザーが次にすること: setting-up-e2e-test-harness で件数を数えるサービスを直してから、もう一度依頼する。',
  ]);
});

test('答えが「決まらない」のときは 1 で、根拠の file:line の一覧を持つ理由を出す', () => {
  const r = run({ ...OK(), 答え: '決まらない', 根拠: [{ file: 'lib/services/db.ts', line: 7, quote: 'count-helper' }] });
  assert.equal(r.status, 1);
  assert.deepEqual(lastTwo(r), [
    '理由: `lib/services/` のサービスのファイルから、件数を数えるサービスが DB から数えるかが決まらない(lib/services/db.ts:7)。',
    'ユーザーが次にすること: setting-up-e2e-test-harness で件数を数えるサービスを確かめてから、もう一度依頼する。',
  ]);
});

// 形の外れごとに、終了コード 1 と、標準エラーの外れた箇所の行と、理由の 2 行を確かめる。
const shapes = [
  // 答えが決まった 3 つの値でないときに、出る行を確かめるため
  ['答えが 3 つの値のどれでもない', (a) => { a.答え = 'たぶん'; }, /^答え: 答え「たぶん」が はい、いいえ、決まらない のどれでもない/m],
  // 欄「工程」を消したときに、出る行を確かめるため
  ['工程がない', (a) => { delete a.工程; }, /^工程: 欄「工程」がないか、空/m],
  // サービスのファイルが lib/services/ の外のときに、出る行を確かめるため
  ['サービスのファイルが lib/services/ の外', (a) => { a.サービスのファイル = 'lib/fixtures.ts'; }, /^サービスのファイル: サービスのファイル「lib\/fixtures\.ts」が、e2e のフォルダからの lib\/services\/ の下のパスでない/m],
  // .. で lib/services/ の外に出るパスを、違反として出すことを確かめるため
  ['サービスのファイルが .. で外に出る', (a) => { a.サービスのファイル = 'lib/services/../../x.ts'; }, /^サービスのファイル: サービスのファイル「lib\/services\/\.\.\/\.\.\/x\.ts」が/m],
  // サービスのファイルがないときに、そのパスを出すことを確かめるため
  ['サービスのファイルがない', (a) => { a.サービスのファイル = 'lib/services/none.ts'; }, /^サービスのファイル: サービスのファイル lib\/services\/none\.ts が、e2e のフォルダにない/m],
  // 根拠が 0 件のときに、出る行を確かめるため
  ['根拠が空の配列', (a) => { a.根拠 = []; }, /^根拠: 根拠が 1 件もない/m],
  // 根拠の line が数値でなく文字列のときに、形の違反を出すことを確かめるため
  ['根拠が { file, line, quote } の形でない', (a) => { a.根拠 = [{ file: 'lib/services/db.ts', line: '3', quote: 'count' }]; }, /^根拠\[0\]: 根拠が \{ file, line, quote \} の形でない/m],
  // 根拠のファイルがないときに、そのパスを出すことを確かめるため
  ['根拠のファイルがない', (a) => { a.根拠[0].file = 'lib/services/gone.ts'; }, /^根拠\[0\]: 根拠のファイル lib\/services\/gone\.ts がない/m],
  // 根拠の行番号がファイルの行の数を超えるときに、出る行を確かめるため
  ['根拠の行がない', (a) => { a.根拠[0].line = 99; }, /^根拠\[0\]: lib\/services\/db\.ts に 99 行目がない/m],
  // 根拠の行が引用の字を持たないときに、行番号と引用を出すことを確かめるため
  ['根拠の行が引用を持たない', (a) => { a.根拠[0].quote = 'delete from'; }, /^根拠\[0\]: lib\/services\/db\.ts の 3 行目が、引用「delete from」を持たない/m],
  // 伏せた字のほかが短すぎる引用は、当たったことにしないことを確かめるため
  ['伏せた字のほかが 2 字より少ない引用', (a) => { a.根拠[0] = { file: 'lib/services/db.ts', line: 6, quote: '<パスワードの字>;' }; }, /^根拠\[0\]: lib\/services\/db\.ts の 6 行目が、引用/m],
];
for (const [name, change, line] of shapes) {
  test(`形の外れ(${name})は 1 で、外れた箇所と直し方と、理由の 2 行を出す`, () => {
    const a = OK();
    change(a);
    const r = run(a);
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, line);
    // 違反の行に、直し方が添えられることを確かめるため
    assert.match(r.stderr, /\(直し方: /);
    const [reason, next] = lastTwo(r);
    assert.ok(reason.startsWith('理由: 件数の答えが確かめに合わない('), reason);
    assert.equal(next, 'ユーザーが次にすること: `lib/services/` のサービスのファイルを読み直し、件数の答えの JSON を直してから、もう一度実行する。');
  });
}

test('答えが「いいえ」でも、形が外れているときは、形の外れの理由を出す', () => {
  const r = run({ ...OK(), 答え: 'いいえ', 根拠: [] });
  assert.equal(r.status, 1);
  assert.ok(lastTwo(r)[0].startsWith('理由: 件数の答えが確かめに合わない('));
});

test('JSON がオブジェクトでないときは、形の外れとして 1', () => {
  const r = run('[]');
  assert.equal(r.status, 1);
  // JSON が配列のときに、オブジェクトでないと出すことを確かめるため
  assert.match(r.stderr, /^件数の答え: JSON がオブジェクトでない/m);
  lastTwo(r);
});

test('引数の誤りと、読めない JSON は 2 で、理由の 2 行を出す', () => {
  for (const args of [[E2E], [E2E, answerFile, 'x'], ['app/none', answerFile]]) {
    const r = run(OK(), ...args);
    assert.equal(r.status, 2, args.join(' '));
    lastTwo(r);
  }
  // 引数がないときは、run が既定の引数を追加するので、直接起動する。
  const r0 = spawnSync(process.execPath, [script], { encoding: 'utf8', cwd: tmp });
  assert.equal(r0.status, 2);
  lastTwo(r0);
  let r = run('{ 答え: はい');
  assert.equal(r.status, 2);
  // 壊れた JSON は、JSON として読めないという理由を出すことを確かめるため
  assert.match(lastTwo(r)[0], /を JSON として読めない/);
  r = run(undefined, E2E, path.join(tmp, 'なし.json'));
  assert.equal(r.status, 2);
  // ファイルがないときは、読めない理由に ENOENT が出ることを確かめるため
  assert.match(lastTwo(r)[0], /を JSON として読めない\(ENOENT\)/);
});
