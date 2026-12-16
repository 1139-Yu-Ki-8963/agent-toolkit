#!/usr/bin/env node
// 目的: write-case-files.mjs が、テストのファイルの案と直し方の案から書く中身を作り、compare で上書きするテスト準備のファイルを数え、proposals で突き合わせだけを書き、write で違うファイルだけを書き、パスワードの値を伏せた形で同じ中身を「同じ」とし、置き場の外のパスと引数の誤りを 2 で断り、読めないファイルと書けないファイルを 1 で断るかを確かめる(step 3-2、3-4、3-10、5-9、5-11)
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の write-case-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-case-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-case-files-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const r = (e2e, rel) => fs.readFileSync(path.join(e2e, rel), 'utf8');
const twoLines = (x) => assert.match(x.stderr, /^理由: .+。\nユーザーが次にすること: .+。$/m);
// secrets/users.env の値は、read-masked.mjs と同じく node の parseEnv で読むので、# から後ろを注記として読まない字にする。
const SECRET = 'Zq7-kd92xY';
const HEAD = '// 雛形: なし なし\n// プロジェクトが持つ。スキルは上書きしない\n';
// 例 1(図書の貸し出しと返却)の突き合わせ。表「テストケースの修正の提案」のあとに節を持つ。
const MATCH = `# 結合の突き合わせ

| ID | 種類 | 扱い | アプリの実際 | 不具合の候補 | つながり | 根拠 |
|---|---|---|---|---|---|---|
| BK-01 | 一致 | 期待結果のまま書く | なし | いいえ | なし | a.ts:1 |

## テストケースの修正の提案

| ID | 元の文 | 直す案 | 根拠 | 承認 |
|---|---|---|---|---|
| BK-03 | 1. 「${SECRET}」を入れる。 | 1. 利用者のパスワードを入れる。 | docs/設計/返却.md:10 | しない |

## 次の節

本文。
`;
// e2e のフォルダを作る。secrets/users.env に利用者のパスワードを置き、lib/fixtures.ts はその値を字のまま持つ。
const make = () => {
  const e2e = fs.mkdtempSync(path.join(tmp, 'e2e-'));
  w(path.join(e2e, 'secrets', 'users.env'), `E2E_USER_LIB_ID=librarian01\nE2E_USER_LIB_ROLE=司書\nE2E_USER_LIB_PASSWORD=${SECRET}\n`);
  w(path.join(e2e, 'cases', '結合', '突き合わせ.md'), MATCH);
  w(path.join(e2e, 'cases', '結合', 'テストデータの計画.md'), '# 結合のテストデータの計画\n');
  w(path.join(e2e, 'lib', 'fixtures.ts'), `${HEAD}export const password = '${SECRET}';\nexport const books = [];\n`);
  return e2e;
};
const run = (e2e, mode, obj, stage = '結合') => {
  const json = path.join(e2e, 'work', 'logs', `${mode}-案.json`);
  w(json, typeof obj === 'string' ? obj : JSON.stringify(obj));
  return spawnSync(process.execPath, [script, mode, stage, json], { encoding: 'utf8', cwd: e2e });
};
const PROPOSAL = { ID: 'BK-08', 元の文: '2. 司書が別のブラウザで返却を押す。', 直す案: '<決める値: 1 つのブラウザで行える手順>', 根拠: 'テストケースの手順を、この e2e の道具ではそのまま行えない(ログインの状態を分けたブラウザを 2 つ持つ機能がない)' };
const TEST = { ID: 'BK-01', パス: 'cases/結合/結合-BK-01.e2e.ts', 全文: "// 結合-BK-01: 本を返す\nimport { expect } from 'e2e';\n" };
const PLAN = { 工程: '結合', 戻ったとき: false, テストのファイル: [TEST], 部品: [], 実行しない行: ['BK-08'], 実行しない行の提案: [PROPOSAL], 決まらない: [] };
const ROW = { ID: 'BK-01', 落ちた実行: 'work/results/all-1', 分類: 'コードの誤り', 原因: '「返す|返却」のボタンが見つからない', '4 点の点検': '操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 見ていない', '判定(はいの数/人数)': 'なし', 根拠: 'cases/結合/結合-BK-01.e2e.ts:9', 直したファイル: 'cases/結合/結合-BK-01.e2e.ts', 直したか: 'はい', 変える前の確かめる文: 'なし', 変えた後の確かめる文: 'なし' };
const FIX = { 工程: '結合', 直すファイル: [{ パス: 'cases/結合/結合-BK-01.e2e.ts', ID: ['BK-01'], 根拠: [], 全文: TEST.全文 }, { パス: 'cases/結合/テストデータの計画.md', ID: ['BK-01'], 根拠: [], 全文: '# 結合のテストデータの計画\n\n本を 1 冊追加する。\n' }], 追加する提案: [], 改造した部品: [], 仕分けの行: [ROW] };

test('案: compare は突き合わせの上書きだけを 3 で出し、proposals は表の最後の行のあとに提案を追加し、write はテストのファイルと 0 行の仕分けを書いて突き合わせを書かない', () => {
  const e2e = make();
  let x = run(e2e, 'compare', PLAN);
  assert.equal(x.status, 3, x.stderr);
  assert.equal(x.stdout, '上書き: cases/結合/突き合わせ.md\n');
  assert.equal(r(e2e, 'cases/結合/突き合わせ.md'), MATCH);
  x = run(e2e, 'proposals', PLAN);
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, '書いた: cases/結合/突き合わせ.md\n');
  const after1 = r(e2e, 'cases/結合/突き合わせ.md');
  // 追加した行は、表の最後の行のすぐあとにあり、表のあとの節と前の行の字(伏せていない字)を残す。
  assert.ok(after1.includes(`docs/設計/返却.md:10 | しない |\n| BK-08 | ${PROPOSAL.元の文} | ${PROPOSAL.直す案} | ${PROPOSAL.根拠} | |\n\n## 次の節`), after1);
  assert.ok(after1.includes(SECRET));
  // 同じ ID と元の文の行が既にあるので、もう一度呼んでも追加しない。
  x = run(e2e, 'proposals', PLAN);
  assert.equal(x.status, 0);
  assert.equal(x.stdout, '');
  assert.equal(run(e2e, 'compare', PLAN).status, 0);
  x = run(e2e, 'write', PLAN);
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, '書いた: cases/結合/結合-BK-01.e2e.ts\n書いた: cases/結合/仕分け.md\n');
  assert.equal(r(e2e, TEST.パス), TEST.全文);
  assert.equal(r(e2e, 'cases/結合/仕分け.md'), '# 結合の失敗の仕分け\n\n| ID | 落ちた実行 | 分類 | 原因 | 4 点の点検 | 判定(はいの数/人数) | 根拠 | 直したファイル | 直したか | 変える前の確かめる文 | 変えた後の確かめる文 |\n|---|---|---|---|---|---|---|---|---|---|---|\n');
  assert.equal(r(e2e, 'cases/結合/突き合わせ.md'), after1);
  // 2 回目の write は、どのファイルも同じなので書かない。
  x = run(e2e, 'write', PLAN);
  assert.equal(x.stdout, '同じなので書かない: cases/結合/結合-BK-01.e2e.ts\n同じなので書かない: cases/結合/仕分け.md\n');
});

test('案: 部品を持つ戻ったときの案は、部品を書いて 3 で終わり、仕分けを書かない。伏せた字の元の文を持つ提案は、パスワードの字のまま持つ行と同じ行とする', () => {
  const e2e = make();
  const part = { パス: 'lib/nav.ts', 全文: `${HEAD}export const go = () => 1;\n`, 何を調べて書いたか: '返却の一覧へたどる部品を書いた' };
  const plan = { ...PLAN, 戻ったとき: true, 部品: [part], 実行しない行の提案: [{ ...PROPOSAL, ID: 'BK-03', 元の文: '1. 「<パスワードの字>」を入れる。' }] };
  let x = run(e2e, 'compare', plan);
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, '');
  x = run(e2e, 'write', plan);
  assert.equal(x.status, 3, x.stderr);
  assert.equal(x.stdout, '書いた: cases/結合/結合-BK-01.e2e.ts\n書いた: lib/nav.ts\n');
  assert.equal(fs.existsSync(path.join(e2e, 'cases/結合/仕分け.md')), false);
});

test('パスワードの値を持つ今の部品を、伏せた形の同じ中身で書こうとしたときは「同じ」になり、書かない', () => {
  const e2e = make();
  const before = r(e2e, 'lib/fixtures.ts');
  const masked = `${HEAD}export const password = '<パスワードの字>';\nexport const books = [];\n`;
  const fix = { ...FIX, 直すファイル: [{ パス: 'lib/fixtures.ts', ID: ['BK-01'], 根拠: [], 全文: masked }], 改造した部品: [{ パス: 'lib/fixtures.ts', 何を調べて書いたか: 'x' }], 仕分けの行: [] };
  let x = run(e2e, 'compare', fix);
  assert.equal(x.status, 0, x.stderr);
  assert.ok(!x.stdout.includes('lib/fixtures.ts'));
  x = run(e2e, 'write', fix);
  assert.equal(x.status, 3, x.stderr);
  assert.match(x.stdout, /^同じなので書かない: lib\/fixtures\.ts$/m);
  assert.equal(r(e2e, 'lib/fixtures.ts'), before);
  assert.ok(!x.stdout.includes(SECRET) && !x.stderr.includes(SECRET));
  // 伏せた形でも違う中身(本の数を変えた)は「上書き:」に出す。
  const changed = { ...fix, 直すファイル: [{ ...fix.直すファイル[0], 全文: masked.replace('[]', '[1]') }] };
  x = run(e2e, 'compare', changed);
  assert.equal(x.status, 3);
  assert.equal(x.stdout, '上書き: lib/fixtures.ts\n');
});

test('パスワードの語のない行の値も、secrets/generated.env にあれば伏せた形で比べ、「同じ」として書かない', () => {
  const e2e = make();
  const GEN = 'Gv4-pq81Tz';
  w(path.join(e2e, 'secrets', 'generated.env'), `E2E_USER_GEN_ID=e2e-gen\nE2E_USER_GEN_ROLE=利用者\nE2E_USER_GEN_PASSWORD=${GEN}\n`);
  w(path.join(e2e, 'lib', 'seed.ts'), `${HEAD}export const seed = ['${GEN}'];\n`);
  const before = r(e2e, 'lib/seed.ts');
  const fix = { ...FIX, 直すファイル: [{ パス: 'lib/seed.ts', ID: ['BK-01'], 根拠: [], 全文: `${HEAD}export const seed = ['<パスワードの字>'];\n` }], 改造した部品: [{ パス: 'lib/seed.ts', 何を調べて書いたか: 'x' }], 仕分けの行: [] };
  let x = run(e2e, 'compare', fix);
  assert.equal(x.status, 0, x.stdout + x.stderr);
  x = run(e2e, 'write', fix);
  assert.match(x.stdout, /^同じなので書かない: lib\/seed\.ts$/m);
  assert.equal(r(e2e, 'lib/seed.ts'), before);
  assert.ok(!x.stdout.includes(GEN) && !x.stderr.includes(GEN));
});

test('直し方: compare はテストデータの計画の上書きを出し、write は直すファイルと、追加する提案を追加した突き合わせと、今の仕分けの最初の表に行を追加した仕分けを書く', () => {
  const e2e = make();
  w(path.join(e2e, 'cases/結合/仕分け.md'), '# 結合の失敗の仕分け\n\n| ID | 落ちた実行 | 分類 | 原因 | 4 点の点検 | 判定(はいの数/人数) | 根拠 | 直したファイル | 直したか | 変える前の確かめる文 | 変えた後の確かめる文 |\n|---|---|---|---|---|---|---|---|---|---|---|\n| BK-02 | work/results/all-1 | 時々落ちる | a | なし | なし | b | c.ts | はい | なし | なし |\n\n## 注\n\n| x | y |\n|---|---|\n| 1 | 2 |\n');
  const fix = { ...FIX, 追加する提案: [PROPOSAL] };
  let x = run(e2e, 'compare', fix);
  assert.equal(x.status, 3, x.stderr);
  assert.equal(x.stdout, '上書き: cases/結合/テストデータの計画.md\n上書き: cases/結合/突き合わせ.md\n');
  x = run(e2e, 'write', fix);
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, '書いた: cases/結合/結合-BK-01.e2e.ts\n書いた: cases/結合/テストデータの計画.md\n書いた: cases/結合/突き合わせ.md\n書いた: cases/結合/仕分け.md\n');
  const triage = r(e2e, 'cases/結合/仕分け.md');
  // 追加した行は最初の表の最後の行のすぐあとにあり、セルの中の縦棒を逃がす。
  assert.ok(triage.includes('| c.ts | はい | なし | なし |\n| BK-01 | work/results/all-1 | コードの誤り | 「返す\\|返却」のボタンが見つからない | 操作する人 通った、'), triage);
  assert.ok(triage.endsWith('| x | y |\n|---|---|\n| 1 | 2 |\n'));
  assert.match(r(e2e, 'cases/結合/突き合わせ.md'), /\| BK-08 \| 2\. 司書が別のブラウザで返却を押す。 \|/);
});

test('直し方: 仕分けがないときは、0 行の表に行を追加した全文を書く', () => {
  const e2e = make();
  const x = run(e2e, 'write', { ...FIX, 直すファイル: [] });
  assert.equal(x.status, 0, x.stderr);
  assert.equal(r(e2e, 'cases/結合/仕分け.md').split('\n').length, 6);
  assert.match(r(e2e, 'cases/結合/仕分け.md'), /^\|---\|.*\n\| BK-01 \| /m);
});

test('置き場の外のパス、.. を持つパス、ほかの工程のパスは 2 で断り、どのファイルも書かない', () => {
  for (const p of ['lib/data.ts', 'lib/services/../../x.ts', 'cases/単体/単体-BK-01.e2e.ts', 'secrets/users.env', '/etc/passwd']) {
    const e2e = make();
    const x = run(e2e, 'write', { ...PLAN, テストのファイル: [TEST, { ID: 'BK-02', パス: p, 全文: 'x' }] });
    assert.equal(x.status, 2, p);
    twoLines(x);
    assert.ok(x.stderr.includes(p), x.stderr);
    assert.equal(fs.existsSync(path.join(e2e, TEST.パス)), false, p);
  }
});

test('引数の誤り、JSON でない案、どちらの形でもない案、工程の違う案、proposals に渡した直し方の案は 2 で断る', () => {
  const e2e = make();
  let x = spawnSync(process.execPath, [script, 'compare', '結合'], { encoding: 'utf8', cwd: e2e });
  assert.equal(x.status, 2);
  twoLines(x);
  x = spawnSync(process.execPath, [script, 'other', '結合', 'a.json'], { encoding: 'utf8', cwd: e2e });
  assert.equal(x.status, 2);
  x = run(e2e, 'compare', PLAN, '../結合');
  assert.equal(x.status, 2);
  x = run(e2e, 'compare', '{ 壊れた');
  assert.equal(x.status, 2);
  assert.match(x.stderr, /^理由: .*JSON として読めない/m);
  twoLines(x);
  x = run(e2e, 'compare', { 工程: '結合' });
  assert.equal(x.status, 2);
  twoLines(x);
  x = run(e2e, 'compare', { ...PLAN, 工程: '単体' });
  assert.equal(x.status, 2);
  x = run(e2e, 'proposals', FIX);
  assert.equal(x.status, 2);
  twoLines(x);
});

test('読めないファイルと書けないフォルダは 1 で、理由と次にすることの決まった文を出す', { skip: process.getuid?.() === 0 }, () => {
  let e2e = make();
  fs.chmodSync(path.join(e2e, 'lib', 'fixtures.ts'), 0o000);
  let x = run(e2e, 'compare', { ...FIX, 直すファイル: [{ パス: 'lib/fixtures.ts', ID: ['BK-01'], 根拠: [], 全文: 'x' }] });
  assert.equal(x.status, 1);
  assert.match(x.stderr, /^理由: lib\/fixtures\.ts を読めない。\nユーザーが次にすること: ファイルの権限を確かめてから、もう一度実行する。$/m);
  e2e = make();
  fs.mkdirSync(path.join(e2e, 'cases', '結合'), { recursive: true });
  fs.chmodSync(path.join(e2e, 'cases', '結合'), 0o555);
  x = run(e2e, 'write', PLAN);
  fs.chmodSync(path.join(e2e, 'cases', '結合'), 0o755);
  assert.equal(x.status, 1);
  assert.match(x.stderr, /^理由: cases\/結合\/結合-BK-01\.e2e\.ts を書けない。\nユーザーが次にすること: フォルダの権限を確かめてから、もう一度実行する。$/m);
});

test('突き合わせに表「テストケースの修正の提案」がないときは 2 で断る', () => {
  const e2e = make();
  w(path.join(e2e, 'cases', '結合', '突き合わせ.md'), '# 結合の突き合わせ\n');
  const x = run(e2e, 'proposals', PLAN);
  assert.equal(x.status, 2);
  twoLines(x);
});
