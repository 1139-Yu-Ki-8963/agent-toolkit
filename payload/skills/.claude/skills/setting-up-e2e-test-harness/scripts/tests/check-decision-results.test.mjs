#!/usr/bin/env node
// 目的: 決めた結果の決まりと形のファイルが、結果の JSON の形、根拠の引用、件数、食い違いの外れを、終了コード 1 と標準エラーで返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 2 つ上の references/決めた結果/*.sql と形のファイルと references/決めた結果の JSON の形.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decide } from './decision-run.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ref = path.join(here, '..', '..', 'references');
const UNDECIDED = '決まらない';
const OLD_MARKS = ['// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──', '// ── 汎用の DB の操作、ここまで ──'];
const schema = (name) => JSON.parse(fs.readFileSync(path.join(ref, `${name}.schema.json`), 'utf8')).properties;
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'decision-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); return p; };
const repo = path.join(tmp, 'app');
w(path.join(repo, 'src', 'a.ts'), 'export const label = "確定";\n');
w(path.join(repo, 'e2e', 'e2e.config.ts'), "web({ locale: 'ja-JP' })\n");
w(path.join(repo, 'e2e', 'lib', 'users.mjs'), 'const ADDED_IN_TEST = false;\n');
const run = (kind, obj) => {
  const j = w(path.join(tmp, `r-${Math.random()}.json`), JSON.stringify(obj));
  return decide(kind, repo, j);
};
const ev = { file: 'src/a.ts', line: 1, quote: 'label' };

test('prep: locale の引用と ADDED_IN_TEST が合えば合格し、食い違うと外れる', { skip: AJV_SKIP }, () => {
  const ok = { 決めたファイル: ['e2e.config.ts', 'lib/users.mjs'], 中身: {}, addedInTest: false, locale: { value: 'ja-JP', file: 'e2e.config.ts', line: 1, quote: "locale: 'ja-JP'" } };
  assert.equal(run('prep', ok).status, 0);
  assert.equal(run('prep', { ...ok, addedInTest: true }).status, 1);
  assert.equal(run('prep', { ...ok, 決めたファイル: ['lib/ない.ts'] }).status, 1);
  assert.equal(run('prep', { ...ok, 中身: undefined }).status, 1);
});

test('prep: まだ書いていないファイルは、欄「中身」の決めた全文で確かめる', { skip: AJV_SKIP }, () => {
  const decided = { 'lib/新しい.ts': 'export const a = 1;\n', 'e2e.config.ts': "x\nweb({ locale: 'en-US' })\n", 'lib/users.mjs': 'const ADDED_IN_TEST = true;\n' };
  const ok = { 決めたファイル: Object.keys(decided), 中身: decided, addedInTest: true, locale: { value: 'en-US', file: 'e2e.config.ts', line: 2, quote: "locale: 'en-US'" } };
  assert.equal(run('prep', ok).status, 0, run('prep', ok).stderr);
  const r = run('prep', { ...ok, addedInTest: false, locale: { ...ok.locale, line: 1 } });
  assert.equal(r.status, 1);
  // addedInTest が lib/users.mjs の値と違うことが出るのを確かめるため
  assert.match(r.stderr, /addedInTest が lib\/users\.mjs の ADDED_IN_TEST\(true\)と違う/);
  // e2e.config.ts の引用が合わないことが出るのを確かめるため
  assert.match(r.stderr, /e2e\.config\.ts の 1 行目が、引用/);
});

// add は secrets/users.env を読むので、ほかのテストの架空のアプリと分けたリポジトリに置く
const addRepo = path.join(tmp, 'app-add');
w(path.join(addRepo, 'e2e', 'secrets', 'users.env'), 'E2E_USER_TANAKA_ID=tanaka\nE2E_USER_TANAKA_ROLE=店長\nE2E_USER_TANAKA_PASSWORD=abcdefgh\n');
w(path.join(addRepo, 'e2e', 'secrets', 'generated.env'), 'E2E_USER_E2E_OLD_ID=e2e-old\nE2E_USER_E2E_OLD_ROLE=店員\nE2E_USER_E2E_OLD_PASSWORD=abcdefgh\n');
w(path.join(addRepo, 'seeds', 'orders.sql'), 'insert into orders values (1);\n');
const runAdd = (obj) => decide('add', addRepo, w(path.join(tmp, `a-${Math.random()}.json`), JSON.stringify(obj)));
const addEv = { file: 'seeds/orders.sql', line: 1, quote: 'insert into orders' };
const addOk = () => ({
  追加する利用者: [],
  追加しない役割: [],
  追加するもの: [{ 種類: '既にある利用者', 中身: 'TANAKA', ID: [], 手段: '初期データの仕組み', コマンド: ['psql', '-f', 'seeds/users.sql'], 根拠: addEv }],
});

test('add: 追加する利用者を持たず、追加するものの根拠の引用が行にあれば合格する', { skip: AJV_SKIP }, () => {
  assert.equal(runAdd(addOk()).status, 0, runAdd(addOk()).stderr);
  // 環境の不足の追加した利用者の件は合格し、generated.env にない名前は外れる
  const back = { ...addOk(), 追加するもの: [{ 種類: '追加した利用者', 中身: 'E2E_OLD', ID: [], 手段: 'アプリの管理の画面', コマンド: ['node', 'e2e/lib/users.mjs'], 根拠: addEv }] };
  assert.equal(runAdd(back).status, 0, runAdd(back).stderr);
  back.追加するもの[0].中身 = 'E2E_NONE';
  // 追加した利用者が generated.env にないことが出るのを確かめるため
  assert.match(runAdd(back).stderr, /追加した利用者 E2E_NONE が、secrets\/generated\.env の利用者にない/);
  // 追加できない件は、理由だけを持てば合格する
  const no = { ...addOk(), 追加するもの: [{ 種類: '既にある利用者', 中身: 'TANAKA', ID: [], 手段: '追加できない', 理由: '作る手段がない' }] };
  assert.equal(runAdd(no).status, 0, runAdd(no).stderr);
});

test('add: 追加する利用者、データの件、ID、パスワードを書く手段、根拠の外れで外れる', { skip: AJV_SKIP }, () => {
  const bad = addOk();
  bad.追加するもの[0] = { ...bad.追加するもの[0], 手段: 'データベース', 根拠: { ...addEv, quote: '存在しない字' } };
  const r = runAdd(bad);
  assert.equal(r.status, 1);
  // 5 つの違反の理由が、すべて標準エラーに出ることを確かめるため
  for (const x of [/パスワードを書く手段「データベース」/, /引用「存在しない字」/]) assert.match(r.stderr, x);
  // 形の外れ(追加する利用者、ID、種類)は、形のファイルの行で出る
  const shape = addOk();
  shape.追加する利用者 = [{ 名前: 'E2E_X', 呼び名: '店長' }];
  shape.追加するもの[0] = { ...shape.追加するもの[0], ID: ['TC-001'], 種類: 'データ' };
  const s = runAdd(shape);
  assert.equal(s.status, 1);
  for (const x of [/\/追加する利用者: /, /\/追加するもの\/0\/ID: /, /\/追加するもの\/0\/種類: /]) assert.match(s.stderr, x);
  // 手段が「決まらない」の件は、決まらない欄として外れる
  const und = addOk();
  und.追加するもの[0].手段 = UNDECIDED;
  // 手段が「決まらない」ことが、欄の場所つきで出るのを確かめるため
  assert.match(runAdd(und).stderr, /追加するもの\[0\]\.手段: 値が「決まらない」/);
});

test('呼び出しの誤り(結果の JSON を読めない)は終了コード 2 で止まる', () => {
  assert.equal(decide('prep', repo, path.join(tmp, 'ない.json')).status, 2);
});

test('結果が「決まらない」を持つと、終了コード 1 と、決まらない欄の名前を出す', () => {
  const r = run('prep', { 決めたファイル: [UNDECIDED], 中身: {}, addedInTest: false, locale: { value: 'ja-JP', file: 'e2e.config.ts', line: 1, quote: 'ja-JP' } });
  assert.equal(r.status, 1);
  // 決めたファイルが「決まらない」ことが出るのを確かめるため
  assert.match(r.stderr, /決めたファイル\[0\]: 値が「決まらない」/);
});

test('失敗の文は、直す箇所と直し方を持ち、running のほかの種類は中止の 2 行を出す', { skip: AJV_SKIP }, () => {
  const r = run('prep', { 決めたファイル: ['lib/ない.ts'], 中身: {}, addedInTest: false, locale: { value: 'ja-JP', file: 'e2e.config.ts', line: 1, quote: "locale: 'ja-JP'" } });
  assert.equal(r.status, 1);
  const lines = r.stderr.trim().split('\n');
  // 外れの行がファイルと直し方を持ち、最後の行が理由と次にすることを持つ
  for (const line of lines.slice(0, -1)) assert.match(line, /^決めたファイル: .+\(直し方: .+\)$/);
  assert.match(lines.at(-1), /^理由: 準備のファイルの決定が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、準備のファイルを確かめてから、もう一度実行する。$/);
});

test('add: コマンドがシェルの記号を持つか、標準入力のファイルがないと外れる', { skip: AJV_SKIP }, () => {
  const bad = addOk();
  Object.assign(bad.追加するもの[0], { コマンド: ['psql', '<', 'seeds/users.sql'], 標準入力のファイル: 'seeds/ない.sql' });
  const r = runAdd(bad);
  assert.equal(r.status, 1);
  // 2 つの違反の理由が、どちらも出ることを確かめるため
  for (const x of [/シェルの記号「<」/, /標準入力のファイル seeds\/ない\.sql がない/]) assert.match(r.stderr, x);
});

test('find: secrets の利用者と読むコマンドがそろえば合格し、片方だけか、ない利用者で外れる', { skip: AJV_SKIP }, () => {
  const run2 = (obj) => decide('find', addRepo, w(path.join(tmp, `f-${Math.random()}.json`), JSON.stringify(obj)));
  assert.equal(run2({ 確かめる利用者: ['TANAKA', 'E2E_OLD'], 読むコマンド: ['psql', '-c', 'SELECT id FROM users'] }).status, 0);
  assert.equal(run2({ 確かめる利用者: [], 読むコマンド: [] }).status, 0);
  assert.equal(run2({ 確かめる利用者: ['TANAKA'], 読むコマンド: [] }).status, 1);
  assert.equal(run2({ 確かめる利用者: ['SATO'], 読むコマンド: ['psql'] }).status, 1);
  assert.equal(run2({ 確かめる利用者: ['TANAKA'], 読むコマンド: [UNDECIDED] }).status, 1);
});

test('rows: 件数の増えた表と cleanupRows の表が同じで、users があるときに条件がその行を含めば合格する', { skip: AJV_SKIP }, () => {
  const dir = path.join(tmp, 'rows');
  const run2 = (values, obj) => { w(path.join(dir, '手順の進め方の値.json'), JSON.stringify(values)); return decide('rows', repo, w(path.join(dir, 'ログインが書く表の決定.json'), JSON.stringify(obj))); };
  const could = { 'ログインの前とあとの件数': { ログイン: 'できた', 増えた表: { sessions: 1 } }, 利用者の確かめの結果: { users: ['TANAKA'] } };
  const ok = { 決めたか: '決めた', 理由: 'なし', cleanupRows: [{ name: 'sessions', value: 'ユーザー名の頭が e2e- の行と、secrets/users.env の利用者の行のうち起動の時刻より後の行' }] };
  assert.equal(run2(could, ok).status, 0, run2(could, ok).stderr);
  assert.equal(run2(could, { ...ok, cleanupRows: [] }).status, 1);
  assert.equal(run2(could, { ...ok, cleanupRows: [{ name: 'sessions', value: 'ユーザー名の頭が e2e- の行' }] }).status, 1);
  const none = { 決めたか: '決めない', 理由: '使える利用者がいない', cleanupRows: [] };
  assert.equal(run2(could, none).status, 1);
  assert.equal(run2({ 'ログインの前とあとの件数': null }, none).status, 0);
  assert.equal(run2({ 'ログインの前とあとの件数': null }, ok).status, 1);
  assert.equal(run('rows', none).status, 2, '手順の進め方の値がない');
});

test('move: 範囲の外の関数をすべて app-data.ts に移し、前の版の利用者の関数の名前を残さなければ合格する', { skip: AJV_SKIP }, () => {
  const app = path.join(tmp, 'app-move');
  w(path.join(app, 'e2e', 'lib', 'data.ts'), `export function createOrder() {}\nexport async function addTestUsers() {}\n${OLD_MARKS[0]}\nexport function insertRow() {}\n${OLD_MARKS[1]}\nexport const removeOrder = () => {};\n`);
  const run2 = (obj) => decide('move', app, w(path.join(tmp, `m-${Math.random()}.json`), JSON.stringify(obj)));
  const text = 'export function createOrder() {}\nexport const removeOrder = () => {};\n';
  const ok = { 移す関数: ['createOrder', 'removeOrder'], 中身: { 'lib/services/app-data.ts': text } };
  assert.equal(run2(ok).status, 0, run2(ok).stderr);
  assert.equal(run2({ ...ok, 移す関数: ['createOrder'] }).status, 1);
  assert.equal(run2({ ...ok, 中身: { 'lib/services/app-data.ts': 'export function createOrder() {}\n' } }).status, 1);
  assert.equal(run2({ ...ok, 中身: { ...ok.中身, 'lib/fixtures.ts': 'addTestUsers();\n' } }).status, 1);
  assert.equal(run('move', ok).status, 2, '前の版の lib/data.ts がない');
});

test('OLD_MARKS は、決まり/lib-data.sql が見分ける 2 行と同じ字', () => {
  const crud = fs.readFileSync(path.join(here, '..', '決まり/lib-data.sql'), 'utf8');
  const marks = fs.readFileSync(path.join(ref, '決めた結果', 'move.sql'), 'utf8').match(/'\/\/ ── 汎用の DB の操作[^']*'/g);
  assert.equal(marks.length, 2);
  for (const m of marks) assert.ok(crud.includes(m), m);
});

test('browsers: あるフォルダの絶対パスと引用か、「示さない」と「なし」の組だけが合格する', { skip: AJV_SKIP }, () => {
  assert.equal(run('browsers', { 置き場: tmp, 引用: `ブラウザは ${tmp} にある` }).status, 0);
  assert.equal(run('browsers', { 置き場: '示さない', 引用: 'なし' }).status, 0);
  for (const bad of [{ 置き場: '示さない', 引用: 'ある' }, { 置き場: tmp, 引用: 'なし' }, { 置き場: path.join(tmp, 'ない'), 引用: 'x' }, { 置き場: UNDECIDED, 引用: 'なし' }]) assert.equal(run('browsers', bad).status, 1, JSON.stringify(bad));
});

test('trial: 3 つのファイルが e2e/ の設定と setup を読み、決まった題名と URL の確かめを持てば合格する', { skip: AJV_SKIP }, () => {
  const ok = { 'e2e.config.ts': "import base from '../../e2e.config.ts';\n", 'tests/auth.setup.e2e.ts': "import '../../../lib/auth.setup.e2e.ts';\n", 'tests/試し-最初の画面.e2e.ts': "test('ログインのあとの最初の画面を開ける', async ({ app, browser }) => { await expect(browser).toHaveURL('/'); });\n" };
  assert.equal(run('trial', { 中身: ok }).status, 0, run('trial', { 中身: ok }).stderr);
  for (const f of Object.keys(ok)) assert.equal(run('trial', { 中身: { ...ok, [f]: 'x\n' } }).status, 1, f);
});

// running は、4 つ目の引数に準備情報の下書きを受け、起動済みの環境の URL を中止の理由に書く
const draftInfo = w(path.join(tmp, '準備情報.json'), JSON.stringify({ categories: { 環境: { shape: { shape: { value: '許す文がない' }, runningUrl: { value: 'http://127.0.0.1:4100/health' } } } } }));
const runR = (obj, withDraft = true) => {
  const j = w(path.join(tmp, `r-${Math.random()}.json`), JSON.stringify(obj));
  return decide('running', repo, j, withDraft ? draftInfo : undefined);
};

test('running: 「聞く」は引用なしで、「使う」「使わない」は引用つきで合格し、引用の抜けと選択肢の外れと「決まらない」は外れる', { skip: AJV_SKIP }, () => {
  for (const r of [{ 答え: '聞く' }, { 答え: '使う', 引用: '検証用の環境で E2E を流して' }, { 答え: '使わない', 引用: 'テスト用の環境は毎回立てて' }]) assert.equal(runR(r).status, 0, JSON.stringify(r));
  const noQuote = runR({ 答え: '使う' });
  assert.equal(noQuote.status, 1);
  // 引用がないことが、直し方つきで出るのを確かめるため
  assert.match(noQuote.stderr, /引用: 答えが「使う」なのに、引用がない\(直し方: .+\)/);
  // 「理由: 」の行が出ることを確かめるため
  assert.match(noQuote.stderr, /^理由: 起動済みの環境の使い方の答えが確かめに合わない/m);
  // 「ユーザーが次にすること: 」の文が出ることを確かめるため
  assert.match(noQuote.stderr, /ユーザーが次にすること: /);
  const extra = runR({ 答え: '聞く', 引用: 'あいう' });
  assert.equal(extra.status, 1);
  // 答えが「聞く」のときの引用が、違反に出ることを確かめるため
  assert.match(extra.stderr, /答えが「聞く」なのに、引用がある/);
  const other = runR({ 答え: 'たぶん使う' });
  assert.equal(other.status, 1);
  // 決まった 4 つの外の答えが、違反に出ることを確かめるため
  assert.match(other.stderr, /\/答え: 値が .*のどれでもない/);
  const undecided = runR({ 答え: UNDECIDED });
  assert.equal(undecided.status, 1);
  // 答えが「決まらない」ことが、違反に出るのを確かめるため
  assert.match(undecided.stderr, /答え: 値が「決まらない」/);
});

test('running: 「聞けない」は、引用なしで 0 で終わり、引用があると 1 で終わる', { skip: AJV_SKIP }, () => {
  const r = runR({ 答え: '聞けない' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  assert.equal(runR({ 答え: '聞けない', 引用: 'あいう' }).status, 1);
});

test('running: 準備情報の下書きを渡さないと 2', () => {
  assert.equal(runR({ 答え: '聞く' }, false).status, 2);
});

test('形のファイルの閉じた選択肢は、リファレンスの章の形と同じ語を持つ', () => {
  const text = fs.readFileSync(path.join(ref, '決めた結果の JSON の形.md'), 'utf8');
  // 結果の JSON の形の章(見出しが「の形」で終わる章)だけが、閉じた選択肢「決まらない」を持つ。決め方の章は、判定の基準だけを持つ
  const chapters = text.split(/^## /m).slice(1).filter((c) => /の形\n/.test(c.split('\n')[0] + '\n'));
  // このスキルのリファレンスは、このスキルの決める手順(running、find、add、rows、prep、move、browsers、trial、status)と、ログインの手段と、依存と e2e の入れ方の結果の形の章だけを持つ
  assert.equal(chapters.length, 11);
  for (const c of chapters) assert.ok(c.includes(UNDECIDED), c.split('\n')[0]);
  const add = schema('追加する利用者とデータの決定').追加するもの.items.properties;
  const status = schema('準備の確かめの結果の決定');
  const words = [...schema('起動済みの環境の使い方の答え').答え.enum, ...add.種類.enum, ...add.手段.enum, ...status['DB の操作'].enum, ...status.確認の方法.properties.ログインできる.enum, ...status.利用者の追加の仕方の委任が要るか.enum, '[準備] テスト用の DB の操作'];
  for (const v of words) assert.ok(text.includes(`「${v}」`), v);
});
