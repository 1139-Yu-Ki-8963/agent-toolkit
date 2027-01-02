#!/usr/bin/env node
// 目的: write-case-files.mjs が、テストのファイルの案と直し方の案から書く中身を作り、compare で上書きするテスト準備のファイルを数え、proposals で突き合わせだけを書き、write で違うファイルだけを書き、パスワードの値を伏せた形で同じ中身を「同じ」とし、置き場の外のパスと引数の誤りを 2 で断り、読めないファイルと書けないファイルを 1 で断るかを確かめる(step 3-2、3-4、3-10、5-9、5-11)
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の write-case-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'e2e-write.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-case-files-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const r = (e2e, rel) => fs.readFileSync(path.join(e2e, rel), 'utf8');
// 中止のときの「理由: 」と「ユーザーが次にすること: 」が、どちらも「。」で終わる形を見分ける
const twoLines = (x) => assert.match(x.stderr, /^理由: .+。\nユーザーが次にすること: .+。$/m);
// secrets/users.env の値は、read-masked.mjs と同じく node の parseEnv で読むので、# から後ろを注記として読まない字にする。
const SECRET = 'Zq7-kd92xY';
const HEAD = '// 雛形: なし なし\n// プロジェクトが持つ。スキルは上書きしない\n';
// 例 1(図書の貸し出しと返却)の突き合わせ.json。欄「テストケースの修正の提案」のほかに、行の表を持つ。
const MATCH_OBJ = {
  工程: '結合',
  行: [{ ID: 'TC-01', 種類: '一致', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: 'a.ts:1' }],
  テストケースの修正の提案: [{ ID: 'TC-03', 元の文: `1. 「${SECRET}」を入れる。`, 直す案: '1. 利用者のパスワードを入れる。', 根拠: 'docs/設計/返却.md:10', 承認: 'しない' }],
};
const MATCH = `${JSON.stringify(MATCH_OBJ, null, 2)}\n`;
const jr = (e2e, rel) => JSON.parse(r(e2e, rel));
// e2e のフォルダを作る。secrets/users.env に利用者のパスワードを置き、lib/fixtures.ts はその値を字のまま持つ。
const make = () => {
  const e2e = fs.mkdtempSync(path.join(tmp, 'e2e-'));
  w(path.join(e2e, 'secrets', 'users.env'), `E2E_USER_LIB_ID=librarian01\nE2E_USER_LIB_ROLE=司書\nE2E_USER_LIB_PASSWORD=${SECRET}\n`);
  w(path.join(e2e, 'cases', '結合', '突き合わせ.json'), MATCH);
  w(path.join(e2e, 'cases', '結合', 'テストデータの計画.json'), '{"工程":"結合","行":[]}\n');
  w(path.join(e2e, 'lib', 'fixtures.ts'), `${HEAD}export const password = '${SECRET}';\nexport const books = [];\n`);
  return e2e;
};
const run = (e2e, mode, obj, stage = '結合') => {
  const json = path.join(e2e, 'work', 'logs', `${mode}-案.json`);
  w(json, typeof obj === 'string' ? obj : JSON.stringify(obj));
  return spawnSync(process.execPath, [script, 'cases', mode, stage, json], { encoding: 'utf8', cwd: e2e });
};
const PROPOSAL = { ID: 'TC-08', 元の文: '2. 司書が別のブラウザで返却を押す。', 直す案: '<決める値: 1 つのブラウザで行える手順>', 根拠: 'テストケースの手順を、この e2e のパッケージではそのまま行えない(ログインの状態を分けたブラウザを 2 つ持つ機能がない)' };
const TEST = { ID: 'TC-01', パス: 'cases/結合/結合-TC-01.e2e.ts', 全文: "// 結合-TC-01: 本を返す\nimport { expect } from 'e2e';\n" };
const PLAN = { 工程: '結合', 戻ったとき: false, テストのファイル: [TEST], 部品: [], 実行しない行: ['TC-08'], 実行しない行の提案: [PROPOSAL], 決まらない: [] };
const ROW = { ID: 'TC-01', 落ちた実行: 'work/results/all-1', 分類: 'コードの誤り', 原因: '「返す|返却」のボタンが見つからない', '4 点の点検': '操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 見ていない', '判定(はいの数/人数)': 'なし', 根拠: 'cases/結合/結合-TC-01.e2e.ts:9', 直したファイル: 'cases/結合/結合-TC-01.e2e.ts', 直したか: 'はい', 変える前の確かめる文: 'なし', 変えた後の確かめる文: 'なし' };
const FIX = { 工程: '結合', 直すファイル: [{ パス: 'cases/結合/結合-TC-01.e2e.ts', ID: ['TC-01'], 根拠: [], 全文: TEST.全文 }, { パス: 'cases/結合/テストデータの計画.json', ID: ['TC-01'], 根拠: [], 全文: '# 結合のテストデータの計画\n\n本を 1 冊追加する。\n' }], 追加する提案: [], 改造した部品: [], 仕分けの行: [ROW] };

test('案: compare は突き合わせの上書きだけを 4 で出し、proposals は欄「テストケースの修正の提案」の最後に提案を追加し、write はテストのファイルと 0 行の仕分けを書いて突き合わせを書かない', () => {
  const e2e = make();
  let x = run(e2e, 'compare', PLAN);
  assert.equal(x.status, 4, x.stderr);
  assert.equal(x.stdout, '上書き: cases/結合/突き合わせ.json\n');
  assert.equal(r(e2e, 'cases/結合/突き合わせ.json'), MATCH);
  x = run(e2e, 'proposals', PLAN);
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, '書いた: cases/結合/突き合わせ.json\n');
  const after1 = r(e2e, 'cases/結合/突き合わせ.json');
  // 追加した提案は、欄「テストケースの修正の提案」の最後にあり、承認は「未承認」で、今の提案の伏せていない字を残す。
  const added = JSON.parse(after1).テストケースの修正の提案;
  assert.deepEqual(added.map((p) => [p.ID, p.承認]), [['TC-03', 'しない'], ['TC-08', '未承認']]);
  assert.deepEqual(Object.keys(added[1]), ['ID', '元の文', '直す案', '根拠', '承認']);
  assert.deepEqual(JSON.parse(after1).行, MATCH_OBJ.行);
  assert.ok(after1.includes(SECRET));
  // 同じ ID と元の文の行が既にあるので、もう一度呼んでも追加しない。
  x = run(e2e, 'proposals', PLAN);
  assert.equal(x.status, 0);
  assert.equal(x.stdout, '');
  assert.equal(run(e2e, 'compare', PLAN).status, 0);
  x = run(e2e, 'write', PLAN);
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, '書いた: cases/結合/結合-TC-01.e2e.ts\n書いた: cases/結合/仕分け.json\n');
  assert.equal(r(e2e, TEST.パス), TEST.全文);
  assert.deepEqual(jr(e2e, 'cases/結合/仕分け.json'), { 工程: '結合', 行: [] });
  assert.equal(r(e2e, 'cases/結合/突き合わせ.json'), after1);
  // 2 回目の write は、どのファイルも同じなので書かない。
  x = run(e2e, 'write', PLAN);
  assert.equal(x.stdout, '同じなので書かない: cases/結合/結合-TC-01.e2e.ts\n同じなので書かない: cases/結合/仕分け.json\n');
});

test('案: 部品を持つ戻ったときの案は、部品を書いて 5 で終わり、仕分けを書かない。伏せた字の元の文を持つ提案は、パスワードの字のまま持つ行と同じ行とする', () => {
  const e2e = make();
  const part = { パス: 'lib/nav.ts', 全文: `${HEAD}export const go = () => 1;\n`, 何を調べて書いたか: '返却の一覧へたどる部品を書いた' };
  const plan = { ...PLAN, 戻ったとき: true, 部品: [part], 実行しない行の提案: [{ ...PROPOSAL, ID: 'TC-03', 元の文: '1. 「<パスワードの字>」を入れる。' }] };
  let x = run(e2e, 'compare', plan);
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, '');
  x = run(e2e, 'write', plan);
  assert.equal(x.status, 5, x.stderr);
  assert.equal(x.stdout, '書いた: cases/結合/結合-TC-01.e2e.ts\n書いた: lib/nav.ts\n');
  assert.equal(fs.existsSync(path.join(e2e, 'cases/結合/仕分け.json')), false);
});

test('パスワードの値を持つ今の部品を、伏せた形の同じ中身で書こうとしたときは「同じ」になり、書かない', () => {
  const e2e = make();
  const before = r(e2e, 'lib/fixtures.ts');
  const masked = `${HEAD}export const password = '<パスワードの字>';\nexport const books = [];\n`;
  const fix = { ...FIX, 直すファイル: [{ パス: 'lib/fixtures.ts', ID: ['TC-01'], 根拠: [], 全文: masked }], 改造した部品: [{ パス: 'lib/fixtures.ts', 何を調べて書いたか: 'x' }], 仕分けの行: [] };
  let x = run(e2e, 'compare', fix);
  assert.equal(x.status, 0, x.stderr);
  assert.ok(!x.stdout.includes('lib/fixtures.ts'));
  x = run(e2e, 'write', fix);
  assert.equal(x.status, 5, x.stderr);
  // 中身の同じ lib/fixtures.ts を書かないと出ることを確かめる
  assert.match(x.stdout, /^同じなので書かない: lib\/fixtures\.ts$/m);
  assert.equal(r(e2e, 'lib/fixtures.ts'), before);
  assert.ok(!x.stdout.includes(SECRET) && !x.stderr.includes(SECRET));
  // 伏せた形でも違う中身(本の数を変えた)は「上書き:」に出す。
  const changed = { ...fix, 直すファイル: [{ ...fix.直すファイル[0], 全文: masked.replace('[]', '[1]') }] };
  x = run(e2e, 'compare', changed);
  assert.equal(x.status, 4);
  assert.equal(x.stdout, '上書き: lib/fixtures.ts\n');
});

test('パスワードの語のない行の値も、secrets/generated.env にあれば伏せた形で比べ、「同じ」として書かない', () => {
  const e2e = make();
  const GEN = 'Gv4-pq81Tz';
  w(path.join(e2e, 'secrets', 'generated.env'), `E2E_USER_GEN_ID=e2e-gen\nE2E_USER_GEN_ROLE=利用者\nE2E_USER_GEN_PASSWORD=${GEN}\n`);
  w(path.join(e2e, 'lib', 'seed.ts'), `${HEAD}export const seed = ['${GEN}'];\n`);
  const before = r(e2e, 'lib/seed.ts');
  const fix = { ...FIX, 直すファイル: [{ パス: 'lib/seed.ts', ID: ['TC-01'], 根拠: [], 全文: `${HEAD}export const seed = ['<パスワードの字>'];\n` }], 改造した部品: [{ パス: 'lib/seed.ts', 何を調べて書いたか: 'x' }], 仕分けの行: [] };
  let x = run(e2e, 'compare', fix);
  assert.equal(x.status, 0, x.stdout + x.stderr);
  x = run(e2e, 'write', fix);
  // 中身の同じ lib/seed.ts を書かないと出ることを確かめる
  assert.match(x.stdout, /^同じなので書かない: lib\/seed\.ts$/m);
  assert.equal(r(e2e, 'lib/seed.ts'), before);
  assert.ok(!x.stdout.includes(GEN) && !x.stderr.includes(GEN));
});

test('直し方: compare はテストデータの計画の上書きを出し、write は直すファイルと、追加する提案を追加した突き合わせと、今の仕分けの最初の表に行を追加した仕分けを書く', () => {
  const e2e = make();
  w(path.join(e2e, 'cases/結合/仕分け.json'), `${JSON.stringify({ 工程: '結合', 行: [{ ID: 'TC-02', 落ちた実行: 'work/results/all-1', 分類: '時々落ちる', 原因: 'a', '4 点の点検': 'なし', '判定(はいの数/人数)': 'なし', 根拠: 'b', 直したファイル: 'c.ts', 直したか: 'はい', 変える前の確かめる文: 'なし', 変えた後の確かめる文: 'なし' }] }, null, 2)}\n`);
  const fix = { ...FIX, 追加する提案: [PROPOSAL] };
  let x = run(e2e, 'compare', fix);
  assert.equal(x.status, 4, x.stderr);
  assert.equal(x.stdout, '上書き: cases/結合/テストデータの計画.json\n上書き: cases/結合/突き合わせ.json\n');
  x = run(e2e, 'write', fix);
  assert.equal(x.status, 0, x.stderr);
  assert.equal(x.stdout, '書いた: cases/結合/結合-TC-01.e2e.ts\n書いた: cases/結合/テストデータの計画.json\n書いた: cases/結合/突き合わせ.json\n書いた: cases/結合/仕分け.json\n');
  const triage = jr(e2e, 'cases/結合/仕分け.json');
  // 追加した行は、今の行のあとにあり、セルの中の縦棒をそのまま持つ。
  assert.deepEqual(triage.行.map((x) => x.ID), ['TC-02', 'TC-01']);
  assert.equal(triage.行[1].原因, '「返す|返却」のボタンが見つからない');
  assert.equal(triage.行[1]['4 点の点検'], ROW['4 点の点検']);
  assert.ok(jr(e2e, 'cases/結合/突き合わせ.json').テストケースの修正の提案.some((p) => p.ID === 'TC-08' && p.承認 === '未承認'));
});

test('直し方: 仕分けがないときは、0 行の JSON に行を追加した全文を書く', () => {
  const e2e = make();
  const x = run(e2e, 'write', { ...FIX, 直すファイル: [] });
  assert.equal(x.status, 0, x.stderr);
  assert.deepEqual(jr(e2e, 'cases/結合/仕分け.json').行.map((x) => x.ID), ['TC-01']);
});

test('置き場の外のパス、.. を持つパス、ほかの工程のパスは 2 で断り、どのファイルも書かない', () => {
  for (const p of ['lib/data.ts', 'lib/services/../../x.ts', 'cases/単体/単体-TC-01.e2e.ts', 'secrets/users.env', '/etc/passwd']) {
    const e2e = make();
    const x = run(e2e, 'write', { ...PLAN, テストのファイル: [TEST, { ID: 'TC-02', パス: p, 全文: 'x' }] });
    assert.equal(x.status, 2, p);
    twoLines(x);
    assert.ok(x.stderr.includes(p), x.stderr);
    assert.equal(fs.existsSync(path.join(e2e, TEST.パス)), false, p);
  }
});

test('引数の誤り、JSON でない案、どちらの形でもない案、工程の違う案、proposals に渡した直し方の案は 2 で断る', () => {
  const e2e = make();
  let x = spawnSync(process.execPath, [script, 'cases', 'compare', '結合'], { encoding: 'utf8', cwd: e2e });
  assert.equal(x.status, 2);
  twoLines(x);
  x = spawnSync(process.execPath, [script, 'cases', 'other', '結合', 'a.json'], { encoding: 'utf8', cwd: e2e });
  assert.equal(x.status, 2);
  x = run(e2e, 'compare', PLAN, '../結合');
  assert.equal(x.status, 2);
  x = run(e2e, 'compare', '{ 壊れた');
  assert.equal(x.status, 2);
  // 「理由: 」の行が、JSON として読めないことを持つことを確かめる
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
  let x = run(e2e, 'compare', { ...FIX, 直すファイル: [{ パス: 'lib/fixtures.ts', ID: ['TC-01'], 根拠: [], 全文: 'x' }] });
  assert.equal(x.status, 1);
  // 読めないファイル名と、権限を確かめる指示の 2 行を確かめる
  assert.match(x.stderr, /^理由: lib\/fixtures\.ts を読めない。\nユーザーが次にすること: ファイルの権限を確かめてから、もう一度実行する。$/m);
  e2e = make();
  fs.mkdirSync(path.join(e2e, 'cases', '結合'), { recursive: true });
  fs.chmodSync(path.join(e2e, 'cases', '結合'), 0o555);
  x = run(e2e, 'write', PLAN);
  fs.chmodSync(path.join(e2e, 'cases', '結合'), 0o755);
  assert.equal(x.status, 1);
  // 書けないファイル名と、フォルダの権限を確かめる指示の 2 行を確かめる
  assert.match(x.stderr, /^理由: cases\/結合\/結合-TC-01\.e2e\.ts を書けない。\nユーザーが次にすること: フォルダの権限を確かめてから、もう一度実行する。$/m);
});

test('突き合わせ.json に欄「テストケースの修正の提案」がないときは 2 で断る', () => {
  const e2e = make();
  w(path.join(e2e, 'cases', '結合', '突き合わせ.json'), '{"工程":"結合","行":[]}\n');
  const x = run(e2e, 'proposals', PLAN);
  assert.equal(x.status, 2);
  twoLines(x);
});
