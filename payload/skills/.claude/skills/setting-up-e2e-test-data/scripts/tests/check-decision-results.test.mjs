#!/usr/bin/env node
// 目的: 決めた結果の決まり(references/決めた結果/*.sql を shared/確かめる.mjs で流す)が、このスキルが使う 9 の結果の JSON の形(元の JSON を渡す呼び出し)、根拠の引用、件数、食い違いの外れを、終了コード 1 と標準エラーで返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の shared/確かめる.mjs と 決まり/まとめ.sql/check-users-env.sql、2 つ上の references/決めた結果/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validCases } from './fixtures-json.mjs';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = path.join(scripts, '..', 'references', '決めた結果');
const UNDECIDED = '決まらない';
// 結果の JSON の閉じた選択肢。決まりの .sql とリファレンスの両方が、この語を持つ
const SHAPES = {"survey":{},"needs":{"所属なしの値":"なし","決めていない行の根拠の頭":"テストケースが役割か所属を決めていない。"},"add":{"種類":["データ","既にある利用者","追加した利用者"],"手段":["アプリの管理の画面","初期データの仕組み","データベース","追加できない","決まらない"],"名前の形":"^E2E_[A-Z0-9_]+$"},"running":{"答え":["使う","使わない","聞く","聞けない","決まらない"],"引用の要る答え":["使う","使わない"]},"plan":{"作るデータなしの値":"なし"},"prep":{},"status":{"合格":["はい","いいえ","決まらない"],"確認の状態":["できている","まだ","決まらない"],"確認の行":["アプリが応答する","ログインできる","DB の操作ができる"],"委任":["要る","要らない","決まらない"],"DBの群":"[準備] テスト用の DB の操作","データのテスト":["手順の最初の画面に対象のデータが出る","読む手段で対象のデータを読める"]},"draft":{"種類":["一致","値を決めていない","できない","不一致","決まらない"]},"inspect":{"答え":["はい","いいえ","決まらない"],"点":["1 点目","2 点目","3 点目","4 点目"],"種類":["なし","不一致","できない","決まらない"],"直しの種類":["環境の不足","試しの直し","準備のファイルの直し","提案"],"役割の提案の根拠の頭":"テストケースが役割か所属を決めていない。"},"matching":{"種類":["一致","値を決めていない","できない","不一致"],"扱い":"期待結果のまま書く","不具合の候補":["はい","いいえ","決まらない"],"つながり":["合う","合わない","なし","決まらない"]}};
// SKILL.md の呼び方で決まりを流す。stderr には、問題の行と知らせの行を並べて返す
const check = (kind, repoPath, json, cases) => {
  const args = [path.join(scripts, '../../共通/scripts/shared', '確かめる.mjs'), path.join(rules, `まとめ.sql/${kind}.sql`), `リポジトリ:=${repoPath}`, `結果=${json}`];
  if (cases !== undefined) args.push(`元:=${cases}`);
  if (kind === 'add') args.push('利用者を調べる:=はい');
  if (cases !== undefined || kind === 'add') args.push(`スキルのフォルダ:=${path.join(scripts, '..')}`);
  const r = spawnSync(process.execPath, [...args, '--読めない終了', '2', '--BOMを残す'], { encoding: 'utf8' });
  const out = r.status === 2 || !r.stdout ? null : JSON.parse(r.stdout);
  return { status: r.status, stdout: r.stdout, stderr: out ? [...out.問題.map((p) => `${p.場所}: ${p.理由}(直し方: ${p.直し方})`), ...out.知らせ].join('\n') : r.stderr };
};
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'decision-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); return p; };
// 元のテストケースの JSON は、表の字で書いた見本から、決まった形の JSON にして書く
const wj = (p, table) => w(p, JSON.stringify(validCases(table), null, 2));
const repo = path.join(tmp, 'app');
const md = wj(path.join(tmp, 'cases.json'), '| ID | 前提条件 |\n|---|---|\n| TC-001 | a |\n| TC-002 | b |\n');
w(path.join(repo, 'README.md'), '# app\n');
w(path.join(repo, 'src', 'a.ts'), 'export const label = "確定";\n');
w(path.join(repo, 'e2e', 'e2e.config.ts'), "web({ locale: 'ja-JP' })\n");
w(path.join(repo, 'e2e', 'lib', 'users.mjs'), 'const ADDED_IN_TEST = false;\n');
const run = (kind, obj, withMd = true) => {
  const j = w(path.join(tmp, `r-${Math.random()}.json`), JSON.stringify(obj));
  return check(kind, repo, j, withMd ? md : undefined);
};
const ev = { file: 'src/a.ts', line: 1, quote: 'label' };

const surveyOk = () => ({ 工程: '結合', '元の JSON の絶対パス': md, 場所のファイルのパス: path.join(repo, 'e2e', 'cases', '結合', 'テストケースの場所.json'), 標準の文書: ['README.md'], 読まなかった範囲: [] });

test('survey: リポジトリの直下の標準の文書がすべて挙がっていれば合格し、挙がっていないと外れる', () => {
  assert.equal(run('survey', surveyOk(), false).status, 0);
  const r = run('survey', { ...surveyOk(), 標準の文書: [] }, false);
  assert.equal(r.status, 1);
  // 標準の文書が直下のファイルと違うことを知らせるエラーが出ることを確かめるため
  assert.match(r.stderr, /標準の文書が、リポジトリの直下にあるファイル/);
});

test('survey: 場所のファイルのパスが決まった形でないときと、元の JSON の絶対パスがないときと、工程が空のときに外れる', () => {
  assert.equal(run('survey', { ...surveyOk(), 場所のファイルのパス: '/x' }, false).status, 1);
  // 元の JSON の絶対パスが「なし」のときのエラーが出ることを確かめるため
  assert.match(run('survey', { ...surveyOk(), '元の JSON の絶対パス': 'なし' }, false).stderr, /元の JSON の絶対パスが、絶対パスでないか、ファイルがない/);
  // 工程が空のときのエラーが出ることを確かめるため
  assert.match(run('survey', { ...surveyOk(), 工程: '' }, false).stderr, /工程が空/);
});

const row = (ID, 作るデータ = 'なし') => (作るデータ === 'なし'
  ? { ID, 作るデータ, 作るとき: 'なし', 消すとき: 'なし', 消し方: 'なし', 読むデータ: 'なし', fixture: 'なし' }
  : { ID, 作るデータ, 作るとき: 'テストの前', 消すとき: 'テストのあと', 消し方: '名前の頭で消す', 読むデータ: '件数', fixture: 'f', 根拠: ev });

test('plan: ID が元の JSON と同じで、根拠の引用が行にあれば合格し、引用が違うと外れる', () => {
  assert.equal(run('plan', { 行: [row('TC-001'), row('TC-002', '会員')] }).status, 0);
  const bad = run('plan', { 行: [row('TC-001'), { ...row('TC-002', '会員'), 根拠: { ...ev, quote: '存在しない字' } }] });
  assert.equal(bad.status, 1);
  // 元の JSON にない引用を外すエラーが出ることを確かめるため
  assert.match(bad.stderr, /引用/);
  assert.equal(run('plan', { 行: [row('TC-001')] }).status, 1);
});

test('plan: 作るデータが「なし」なのに消し方が「なし」でないと外れる', () => {
  const r = run('plan', { 行: [{ ...row('TC-001'), 消し方: '消す' }, row('TC-002')] });
  assert.equal(r.status, 1);
});

test('prep: locale の引用と ADDED_IN_TEST が合えば合格し、食い違うと外れる', () => {
  const ok = { 決めたファイル: ['e2e.config.ts', 'lib/users.mjs'], 中身: {}, addedInTest: false, locale: { value: 'ja-JP', file: 'e2e.config.ts', line: 1, quote: "locale: 'ja-JP'" } };
  assert.equal(run('prep', ok, false).status, 0);
  assert.equal(run('prep', { ...ok, addedInTest: true }, false).status, 1);
  assert.equal(run('prep', { ...ok, 決めたファイル: ['lib/ない.ts'] }, false).status, 1);
  assert.equal(run('prep', { ...ok, 中身: undefined }, false).status, 1);
});

test('prep: まだ書いていないファイルは、欄「中身」の決めた全文で確かめる', () => {
  const decided = { 'lib/新しい.ts': 'export const a = 1;\n', 'e2e.config.ts': "x\nweb({ locale: 'en-US' })\n", 'lib/users.mjs': 'const ADDED_IN_TEST = true;\n' };
  const ok = { 決めたファイル: Object.keys(decided), 中身: decided, addedInTest: true, locale: { value: 'en-US', file: 'e2e.config.ts', line: 2, quote: "locale: 'en-US'" } };
  assert.equal(run('prep', ok, false).status, 0, run('prep', ok, false).stderr);
  const r = run('prep', { ...ok, addedInTest: false, locale: { ...ok.locale, line: 1 } }, false);
  assert.equal(r.status, 1);
  // addedInTest が lib/users.mjs の定義と違うエラーが出ることを確かめるため
  assert.match(r.stderr, /addedInTest が lib\/users\.mjs の ADDED_IN_TEST\(true\)と違う/);
  // locale の根拠の行が引用と合わないエラーが出ることを確かめるため
  assert.match(r.stderr, /e2e\.config\.ts の 1 行目が、引用/);
});

test('draft: 不一致は根拠とアプリの実際が要り、値を決めていない行に試しを書くと外れる', () => {
  const ok = { 行: [{ ID: 'TC-001', 種類: '一致', アプリの実際: 'なし', 試しを書く: true }, { ID: 'TC-002', 種類: '不一致', アプリの実際: '確定と出る', 根拠: ev, 試しを書く: true }] };
  assert.equal(run('draft', ok).status, 0);
  const noEv = { 行: [ok.行[0], { ...ok.行[1], 根拠: undefined }] };
  assert.equal(run('draft', noEv).status, 1);
  const tried = { 行: [{ ...ok.行[0], 種類: '値を決めていない' }, ok.行[1]] };
  assert.equal(run('draft', tried).status, 1);
});

const matchMd = wj(path.join(tmp, 'match.json'), '| ID | 前提条件 |\n|---|---|\n| TC-001 | 会員の名前: 仮-1 |\n| TC-002 | データ: 出荷前の注文が 1 件ある。 |\n');
const runMatch = (obj) => check('matching', repo, w(path.join(tmp, `m-${Math.random()}.json`), JSON.stringify(obj)), matchMd);
const matchOk = () => ({
  行: [
    { ID: 'TC-001', 種類: '値を決めていない', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: 'テストケースが値を決めていない(仮-1)。' },
    { ID: 'TC-002', 種類: '一致、不一致', 扱い: '期待結果のまま書く', アプリの実際: '出荷済みと出る', 不具合の候補: 'いいえ', つながり: '合わない', 根拠: '試し-TC-002' },
  ],
  提案: [
    { ID: 'TC-001', 元の文: '会員の名前: 仮-1', 直す案: '会員の名前: <決める値: 登録する会員の名前>', 根拠: 'テストケースが値を決めていない(仮-1)。決める値がない' },
    { ID: 'TC-002', 元の文: 'データ: 出荷前の注文が 1 件ある。', 直す案: 'データ: 出荷済みの注文が 1 件ある。', 根拠: '判定者 1、2: docs/x.md:1', 承認: '未承認' },
  ],
});

test('matching: 行の ID と列の選択肢が合い、提案の元の文が元の JSON にあれば合格する', () => {
  assert.equal(runMatch(matchOk()).status, 0);
});

test('matching: JSON にない元の文、未承認でない承認、提案のない合わない行と値を決めていない行、選択肢にない種類で外れる', () => {
  const notInMd = matchOk(); notInMd.提案[1].元の文 = 'データ: ない文。';
  const approved = matchOk(); approved.提案[0].承認 = 'する';
  const noLinkProposal = matchOk(); noLinkProposal.提案 = [noLinkProposal.提案[0]];
  const noValueProposal = matchOk(); noValueProposal.提案 = [noValueProposal.提案[1]];
  const badKind = matchOk(); badKind.行[0].種類 = '似ている';
  const badOrder = matchOk(); badOrder.行.reverse();
  // 外れの種類ごとの結果が、それぞれ対のエラーの字を出すことを確かめるため
  for (const [bad, re] of [[notInMd, /元の文が元の JSON にない/], [approved, /承認が「未承認」でも欄の省略でもない/], [noLinkProposal, /つながりが「合わない」なのに/], [noValueProposal, /種類が「値を決めていない」なのに/], [badKind, /種類が、/], [badOrder, /行の ID が/]]) {
    const r = runMatch(bad);
    assert.equal(r.status, 1);
    assert.match(r.stderr, re);
  }
});

const needsMd = wj(path.join(tmp, 'needs.json'), '| ID | 前提条件 |\n|---|---|\n| TC-001 | だれ: 北店の店員。画面: 一覧(/list)。データ: 注文が 1 件ある。 |\n| TC-002 | だれ: 倉庫係か仮-1。画面: 一覧(/list)。データ: なし。 |\n');
const runNeeds = (obj) => check('needs', repo, w(path.join(tmp, `n-${Math.random()}.json`), JSON.stringify(obj)), needsMd);
const needsOk = {
  利用者: [{ 呼び名: '北店の店員', 役割: '店員', 所属: '北店', ID: ['TC-001'], 作らない: false }, { 呼び名: '倉庫係か仮-1', 役割: '倉庫係', 所属: 'なし', ID: ['TC-002'], 作らない: true }],
  データ: [{ 文: '注文が 1 件ある', ID: ['TC-001'], 作らない: false }],
  役割か所属を決めていない行: [{ ID: 'TC-001', 元の文: '北店の店員', 直す案: '北店の店長', 根拠: 'テストケースが役割か所属を決めていない。docs/x.md:1' }],
};

test('needs: 呼び名と文が元の JSON にあり、ID が元の JSON の ID で、仮-番号の組だけが作らないなら合格する', () => {
  assert.equal(runNeeds(needsOk).status, 0, runNeeds(needsOk).stderr);
});

test('needs: JSON にない呼び名、呼び名の外の役割、ない ID、仮-番号の作らないの食い違い、根拠の頭の違いで外れる', () => {
  const bad = structuredClone(needsOk);
  bad.利用者[0].呼び名 = '南店の店員';
  bad.利用者[1].作らない = false;
  bad.データ[0].ID = ['TC-009'];
  bad.役割か所属を決めていない行[0].根拠 = '役割がない';
  const r = runNeeds(bad);
  assert.equal(r.status, 1);
  // 呼び名、仮-番号、ID、根拠の 4 つの外れのエラーがすべて出ることを確かめるため
  for (const x of [/呼び名「南店の店員」が元の JSON にない/, /仮-番号を持つ呼び名だけ/, /ID TC-009 が元の JSON の ID にない/, /根拠が「テストケースが役割か所属を決めていない。」で始まらない/]) assert.match(r.stderr, x);
});

// add は secrets/users.env を読むので、ほかのテストの架空のアプリと分けたリポジトリに置く
const addRepo = path.join(tmp, 'app-add');
w(path.join(addRepo, 'e2e', 'secrets', 'users.env'), 'E2E_USER_TANAKA_ID=tanaka\nE2E_USER_TANAKA_ROLE=店長\nE2E_USER_TANAKA_PASSWORD=abcdefgh\n');
w(path.join(addRepo, 'e2e', 'secrets', 'generated.env'), 'E2E_USER_E2E_OLD_ID=e2e-old\nE2E_USER_E2E_OLD_ROLE=店員\nE2E_USER_E2E_OLD_PASSWORD=abcdefgh\n');
w(path.join(addRepo, 'seeds', 'orders.sql'), 'insert into orders values (1);\n');
const addMd = wj(path.join(tmp, 'add.json'), '| ID | 前提条件 |\n|---|---|\n| TC-001 | だれ: 北店の店員。画面: 一覧(/list)。データ: 注文が 1 件ある。 |\n| TC-002 | だれ: 店長。画面: 一覧(/list)。データ: なし。 |\n| TC-003 | だれ: 倉庫係か仮-1。画面: 一覧(/list)。データ: なし。 |\n');
const runAdd = (obj, withMd = true) => check('add', addRepo, w(path.join(tmp, `a-${Math.random()}.json`), JSON.stringify(obj)), withMd ? addMd : undefined);
const addEv = { file: 'seeds/orders.sql', line: 1, quote: 'insert into orders' };
const addOk = () => ({
  追加する利用者: [{ 名前: 'E2E_CLERK_NORTH', 呼び名: '北店の店員' }],
  追加しない役割: [],
  追加するもの: [
    { 種類: 'データ', 中身: '注文が 1 件ある', ID: ['TC-001'], 手段: '初期データの仕組み', コマンド: 'psql -f seeds/orders.sql', 根拠: addEv },
    { 種類: '既にある利用者', 中身: 'TANAKA', ID: [], 手段: '初期データの仕組み', コマンド: 'psql -f seeds/users.sql', 根拠: addEv },
  ],
});

test('add: 利用者のいない役割に secrets にない名前を追加し、追加するものの根拠の引用が行にあれば合格する', () => {
  const r = runAdd(addOk());
  assert.equal(r.status, 0, r.stderr);
  // 追加できない件は、理由だけを持てば合格する
  const no = addOk();
  no.追加するもの[0] = { 種類: 'データ', 中身: '注文が 1 件ある', ID: ['TC-001'], 手段: '追加できない', 理由: '作る手段がない' };
  assert.equal(runAdd(no).status, 0, runAdd(no).stderr);
});

test('add: 名前の形、secrets にある名前、重なる名前、決めていない呼び名、足りない役割、パスワードを書く手段、根拠の外れで外れる', () => {
  const bad = addOk();
  bad.追加する利用者 = [{ 名前: 'E2E_OLD', 呼び名: '北店の店員' }, { 名前: 'E2E_X', 呼び名: '倉庫係か仮-1' }, { 名前: 'E2E_X', 呼び名: '店長' }, { 名前: 'e2e_low', 呼び名: '北店の店員' }];
  bad.追加するもの[1].手段 = 'データベース';
  bad.追加するもの[0].根拠 = { ...addEv, quote: '存在しない字' };
  const r = runAdd(bad);
  assert.equal(r.status, 1);
  // 追加する利用者の名前、重なり、役割、手段、引用の外れのエラーがすべて出ることを確かめるため
  for (const x of [/E2E_ で始まる英大文字/, /secrets\/users\.env か secrets\/generated\.env の利用者と同じ/, /ほかの追加する利用者と同じ/, /テストケースが利用者を決めていない/, /利用者のいない役割(.*)にない/, /パスワードを書く手段「データベース」/, /引用「存在しない字」/]) assert.match(r.stderr, x);
  const lack = runAdd({ ...addOk(), 追加する利用者: [] });
  assert.equal(lack.status, 1);
  // 追加する利用者がない役割を知らせるエラーが出ることを確かめるため
  assert.match(lack.stderr, /利用者のいない役割「北店の店員」が、追加する利用者にも追加しない役割にもない/);
  // 手段が「決まらない」の件は、決まらない欄として外れる
  const und = addOk();
  und.追加するもの[0].手段 = UNDECIDED;
  // 手段が「決まらない」の件が、欄の名前を添えたエラーになることを確かめるため
  assert.match(runAdd(und).stderr, /追加するもの\[0\]\.手段: 値が「決まらない」/);
});

test('呼び出しの誤りは終了コード 2 で止まる', () => {
  assert.equal(check('x', repo, 'a').status, 2);
  assert.equal(run('plan', { 行: [] }, false).status, 2);
  assert.equal(run('needs', needsOk, false).status, 2);
});

test('結果が「決まらない」を持つと、終了コード 1 と、決まらない欄の名前を出す', () => {
  const s = run('survey', { ...surveyOk(), 工程: UNDECIDED }, false);
  assert.equal(s.status, 1);
  // survey の工程が「決まらない」とき、欄の名前を添えたエラーが出ることを確かめるため
  assert.match(s.stderr, /工程: 値が「決まらない」/);
  const d = run('draft', { 行: [{ ID: 'TC-001', 種類: UNDECIDED, 試しを書く: false }, { ID: 'TC-002', 種類: '一致', アプリの実際: 'なし', 試しを書く: true }] });
  assert.equal(d.status, 1);
  // draft の行の種類が「決まらない」とき、欄の位置を添えたエラーが出ることを確かめるため
  assert.match(d.stderr, /行\[0\]\.種類: 値が「決まらない」/);
});

test('失敗の文は、直す箇所と直し方を持つ', () => {
  const r = run('plan', { 行: [row('TC-001'), { ...row('TC-002', '会員'), 根拠: { ...ev, quote: '存在しない字' } }] });
  assert.equal(r.status, 1);
  const lines = r.stderr.split('\n');
  // 知らせの前の行が、すべて行の根拠の外れと直し方の形であることを確かめるため
  for (const line of lines.slice(0, -1)) assert.match(line, /^行 TC-002 の根拠: .+\(直し方: .+\)$/);
  // 最後の行は、中止の表示に写す理由と次にすること(知らせ)
  assert.match(lines.at(-1), /^理由: テストデータの計画の結果が確かめに合わない。ユーザーが次にすること: 欄「問題」の行が指す、元のテストケースの JSON の行か、アプリのコードを確かめてから、もう一度実行する。$/);
});

test('結果の種類は、外れたときに中止の理由と次にすることを知らせる', () => {
  const r = run('plan', { 行: [] });
  assert.equal(r.status, 1);
  // 結果の種類の外れでも、理由の行が出ることを確かめるため
  assert.match(r.stderr, /^理由: テストデータの計画の結果が確かめに合わない。/m);
  // 結果の種類の外れでも、ユーザーが次にすることの行が出ることを確かめるため
  assert.match(r.stderr, /ユーザーが次にすること: .+もう一度実行する。$/m);
});


test('SHAPES の閉じた選択肢は、リファレンスの章の形と同じ語を持つ', () => {
  const ref = fs.readFileSync(path.join(rules, '..', '決めた結果の JSON の形.md'), 'utf8');
  // 結果の JSON の形の章(見出しが「の形」で終わる章)だけが、閉じた選択肢「決まらない」を持つ。決め方の章は、判定の基準だけを持つ
  const chapters = ref.split(/^## /m).slice(1).filter((c) => /の形\n/.test(c.split('\n')[0] + '\n'));
  assert.equal(chapters.length, 9);
  for (const c of chapters) assert.ok(c.includes(UNDECIDED), c.split('\n')[0]);
  for (const v of [...SHAPES.draft.種類, ...SHAPES.add.種類, ...SHAPES.add.手段, SHAPES.needs.所属なしの値, SHAPES.needs.決めていない行の根拠の頭, ...SHAPES.status.合格, ...SHAPES.status.確認の状態, ...SHAPES.status.委任, SHAPES.status.DBの群, ...SHAPES.status.データのテスト, ...SHAPES.inspect.答え, ...SHAPES.inspect.種類, ...SHAPES.inspect.直しの種類, ...SHAPES.inspect.点, SHAPES.inspect.役割の提案の根拠の頭, ...SHAPES.matching.種類, SHAPES.matching.扱い, ...SHAPES.matching.不具合の候補, ...SHAPES.matching.つながり]) assert.ok(ref.includes(`「${v}」`), v);
  const sql = fs.readdirSync(rules).map((n) => fs.readFileSync(path.join(rules, n), 'utf8')).join('');
  // 受け取り側の決まりも同じ語を持つことを確かめるため(根拠の頭と扱いを含む)
  for (const v of [...SHAPES.draft.種類, ...SHAPES.add.手段, ...SHAPES.inspect.直しの種類, SHAPES.matching.扱い]) assert.ok(sql.includes(v), v);
});

// status と inspect が読む report.json と trace.md と準備情報.json を、架空のアプリの e2e/ に置く
const t1 = (titlePath, status = 'passed') => ({ selected: true, kind: 'test', titlePath, status });
const dbGroup = SHAPES.status.DBの群;
const writeReports = (setup, prep) => {
  w(path.join(repo, 'e2e', 'work', 'results', 'setup', 'report.json'), JSON.stringify({ run: { results: setup } }));
  w(path.join(repo, 'e2e', 'work', 'results', 'prep', 'report.json'), JSON.stringify({ run: { results: prep } }));
};
const trace = 'e2e/work/.e2e/try/TC-002/trace.md';
w(path.join(repo, trace), '# trace\nログインに失敗しました\n');
w(path.join(repo, 'e2e', 'info', '準備情報.json'), JSON.stringify({ データ: { db: { kind: 'sqlite' } } }));
const statusOk = () => ({
  利用者: [{ 名前: 'E2E_CLERK', テスト: 'e2e-clerk でログインする', 合格: 'はい' }],
  要るデータの行: [{ ID: 'TC-002', 群: '[準備] 結合-TC-002', 合格: 'はい' }],
  'DB の操作': 'はい',
  確認の方法: { アプリが応答する: 'できている', ログインできる: 'できている', 'DB の操作ができる': 'できている' },
  利用者の追加の仕方の委任が要るか: '要らない',
  環境の不足: [],
  準備の確かめの違反: [],
});
const goodReports = () => writeReports([t1(['e2e-clerk でログインする'])], [t1(['[準備] 結合-TC-002', '手順の最初の画面に対象のデータが出る']), ...[1, 2, 3, 4, 5].map((n) => t1([dbGroup, `t${n}`]))]);

test('status: 合否が 2 つの report.json と合い、欄の間が食い違わなければ合格する', () => {
  goodReports();
  const r = run('status', statusOk());
  assert.equal(r.status, 0, r.stderr);
});

test('status: report.json と違う合否、確認の方法の食い違い、落ちた利用者のない委任、行き先のない不合格で外れる', () => {
  writeReports([t1(['e2e-clerk でログインする'], 'failed')], [t1(['[準備] 結合-TC-002', '手順の最初の画面に対象のデータが出る']), ...[1, 2, 3, 4, 5].map((n) => t1([dbGroup, `t${n}`]))]);
  const r = run('status', statusOk());
  assert.equal(r.status, 1);
  // 合格「はい」が report.json の結果と違うエラーが出ることを確かめるため
  assert.match(r.stderr, /合格「はい」が、report\.json の「e2e-clerk でログインする」の結果/);
  const bad = statusOk();
  bad.利用者[0].合格 = 'いいえ';
  const r2 = run('status', bad);
  // ログインできるの状態が利用者の合格と食い違うエラーが出ることを確かめるため
  assert.match(r2.stderr, /ログインできるの状態が、欄「利用者」の合格と食い違う/);
  // 不足も違反もないことを知らせるエラーが出ることを確かめるため
  assert.match(r2.stderr, /環境の不足も準備の確かめの違反もなく/);
  goodReports();
  const r3 = run('status', { ...statusOk(), 利用者の追加の仕方の委任が要るか: '要る' });
  // E2E_ の利用者のログインが落ちていないエラーが出ることを確かめるため
  assert.match(r3.stderr, /E2E_ で始まる利用者のログインが落ちていない/);
});

test('status: 環境の不足の根拠が trace.md の行の字を持たないと外れる', () => {
  goodReports();
  const ok = { ...statusOk(), 環境の不足: [{ ID: 'TC-002', 理由: '利用者がない', 根拠: { file: trace, line: 2, quote: 'ログインに失敗' } }] };
  assert.equal(run('status', ok).status, 0, run('status', ok).stderr);
  const r = run('status', { ...ok, 環境の不足: [{ ...ok.環境の不足[0], 根拠: { file: trace, line: 1, quote: 'ログインに失敗' } }] });
  assert.equal(r.status, 1);
  // trace にない引用を外すエラーが出ることを確かめるため
  assert.match(r.stderr, /引用/);
});

const inspectOk = () => ({
  ID: 'TC-002', 環境の不足: 'いいえ', 理由: 'なし',
  点検: { '1 点目': 'はい', '2 点目': 'いいえ', '3 点目': 'はい', '4 点目': 'はい' },
  種類: 'なし', アプリの実際: 'なし',
  直しの種類: ['準備のファイルの直し'], 試しの直し: [], 準備のファイルの直し: ['lib/fixtures.ts'], 提案: [],
  根拠: { file: trace, line: 2, quote: 'ログインに失敗しました' },
});

test('inspect: 外れた点の直しと、4 点とも通った不一致と、環境の不足が、欄の間で合えば合格する', () => {
  assert.equal(run('inspect', inspectOk()).status, 0, run('inspect', inspectOk()).stderr);
  const all = { ...inspectOk(), 点検: { '1 点目': 'はい', '2 点目': 'はい', '3 点目': 'はい', '4 点目': 'はい' }, 種類: '不一致', アプリの実際: '確定済みと出る', 直しの種類: [], 準備のファイルの直し: [] };
  assert.equal(run('inspect', all).status, 0);
  const env = { ...inspectOk(), 環境の不足: 'はい', 理由: '注文がない', 点検: 'なし', 直しの種類: ['環境の不足'], 準備のファイルの直し: [] };
  assert.equal(run('inspect', env).status, 0, run('inspect', env).stderr);
});

test('inspect: 直しのない外れた点、直しの種類と欄の食い違い、DB の種類に合わない lib/data.ts、試しの形でないパス、1 点目の外れのない役割の提案で外れる', () => {
  const r = run('inspect', { ...inspectOk(), 直しの種類: [], 準備のファイルの直し: [] });
  // 外れた点があるのに直しも提案もないエラーが出ることを確かめるため
  assert.match(r.stderr, /外れた点があるのに、試しの直しも準備のファイルの直しも提案もない/);
  // 直しの種類と準備のファイルの直しの件数が食い違うエラーが出ることを確かめるため
  assert.match(run('inspect', { ...inspectOk(), 準備のファイルの直し: [] }).stderr, /直しの種類の「準備のファイルの直し」と、欄「準備のファイルの直し」の件数が食い違う/);
  // DB の種類に合わない lib/data.ts の直しを外すエラーが出ることを確かめるため
  assert.match(run('inspect', { ...inspectOk(), 準備のファイルの直し: ['lib/data.ts'] }).stderr, /lib\/data\.ts を直す/);
  // 試しの直しのパスが試しのファイルの形でないエラーが出ることを確かめるため
  assert.match(run('inspect', { ...inspectOk(), 直しの種類: ['準備のファイルの直し', '試しの直し'], 試しの直し: ['lib/x.ts'] }).stderr, /cases\/<工程>\/試し-<ID>\.e2e\.ts の形でない/);
  const role = { ...inspectOk(), 直しの種類: ['準備のファイルの直し', '提案'], 提案: [{ 元の文: 'だれ: 倉庫係', 直す案: 'だれ: 第 2 倉庫の倉庫係。', 根拠: 'テストケースが役割か所属を決めていない。docs/x.md:1' }] };
  const rr = check('inspect', repo, w(path.join(tmp, `i-${Math.random()}.json`), JSON.stringify(role)), needsMd);
  // 1 点目の外れがないのに役割の提案があるエラーが出ることを確かめるため
  assert.match(rr.stderr, /1 点目が外れていないのに、根拠が「テストケースが役割か所属を決めていない。」で始まる提案がある/);
  assert.equal(run('inspect', inspectOk(), false).status, 2);
});

test('status: ADDED_IN_TEST が true のアプリは、setup にログインのテストのない generated の利用者を持たずに合格し、持つと外れる', () => {
  const users = path.join(repo, 'e2e', 'lib', 'users.mjs');
  const before = fs.readFileSync(users, 'utf8');
  try {
    fs.writeFileSync(users, 'const ADDED_IN_TEST = true;\n');
    writeReports([t1(['shop-owner でログインする'])], [t1(['[準備] 結合-TC-002', '手順の最初の画面に対象のデータが出る']), ...[1, 2, 3, 4, 5].map((n) => t1([dbGroup, `t${n}`]))]);
    const ok = { ...statusOk(), 利用者: [{ 名前: 'SHOP_OWNER', テスト: 'shop-owner でログインする', 合格: 'はい' }] };
    assert.equal(run('status', ok).status, 0, run('status', ok).stderr);
    const r = run('status', { ...ok, 利用者: [...ok.利用者, { 名前: 'E2E_CLERK', テスト: 'e2e-clerk でログインする', 合格: 'いいえ' }] });
    assert.equal(r.status, 1);
    // ADDED_IN_TEST が true のときに、作る利用者を持つエラーが出ることを確かめるため
    assert.match(r.stderr, /ADDED_IN_TEST が true なのに、テストの中で作る利用者 E2E_CLERK を持つ/);
  } finally { fs.writeFileSync(users, before); }
});

test('inspect: 待ち方の直しは 4 点目、部品の取り方の直しは 3 点目を外して、試しの直しを持てば合格する', () => {
  const fix = (p) => ({ ...inspectOk(), 点検: { '1 点目': 'はい', '2 点目': 'はい', '3 点目': 'はい', '4 点目': 'はい', ...p }, 直しの種類: ['試しの直し'], 試しの直し: ['cases/結合/試し-TC-002.e2e.ts'], 準備のファイルの直し: [] });
  assert.equal(run('inspect', fix({ '4 点目': 'いいえ' })).status, 0, run('inspect', fix({ '4 点目': 'いいえ' })).stderr);
  const locator = { ...fix({ '3 点目': 'いいえ' }), 直しの種類: ['試しの直し', '準備のファイルの直し'], 準備のファイルの直し: ['info/準備情報.json'] };
  assert.equal(run('inspect', locator).status, 0, run('inspect', locator).stderr);
  const allPass = fix({});
  // 4 点とも通ったのに直しがあるエラーが出ることを確かめるため
  assert.match(run('inspect', allPass).stderr, /4 点とも通ったのに、直しがある/);
});
