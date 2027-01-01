#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/結果の書き出し.sql が、元のテストケースの JSON の写しに、行ごとの結果の欄を全件入れた結果入りの JSON を cases/<工程>/テストケース-結果-<番号>.json に書き、元の JSON を書き換えず、実施した環境を決め(決まらないときは理由を書く)、違反のときは書かずに止まるかを確かめる(step 6-1)
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/まとめ.sql/結果の書き出し.sql と、shared/まとめ.sql/テストケース.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { writeCaseSet, writeMatch } from './case-fixture.mjs';

const require = createRequire(import.meta.url);
const { validate } = require('./テストケースの確かめ.js');
const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'build-results-json-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 呼び方: 結果:=<工程>(引数がないときは、結果 を渡さない)
const run = (cwd, ...a) => spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), path.join(scripts, '決まり/まとめ.sql/結果の書き出し.sql'), ...a.map((x) => `結果:=${x}`)], { cwd, encoding: 'utf8' });
// 中止の出力が、理由とユーザーが次にすることの両方の行を持つかを見分けるため
const aborts = (r) => /^理由: .+/m.test(r.stderr) && /^ユーザーが次にすること: .+/m.test(r.stderr);
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

const row = (id, pre, expected, steps = '1. 押す。') => `| ${id} | 画面：注文の一覧 | 観点 | こと | 技法 | ${pre} | なし | 値 | ${steps} | ${expected} |  |  |  |  |  |`;
const PRE = 'だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。';
// 例 1(注文の一覧と詳細)の 6 行。TC-002 は不合格、TC-003 は提案を持つ行、TC-004 は利用者を決めていない行、TC-005 は外した項目の文を持つ行。
const ROWS = [
  row('TC-001', PRE, '1. 注文の状態が「受付」と出る。'),
  row('TC-002', PRE, '1. 注文の状態が「取り消し済み」と出る。'),
  row('TC-003', PRE, '1. 一覧に「取り消し」と出る。'),
  row('TC-004', 'だれ: 仮-1 の店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。', '1. 一覧が出る。'),
  row('TC-005', PRE, '1. 出る 外した項目: 注文の最後の状態の名前(設計書の矛盾。指摘-4)'),
  row('TC-006', PRE, '1. 合計が「3,000 円」になる。'),
];
const IDS = ROWS.map((r) => r.split('|')[1].trim());
const SORT = (rows) => ({ 工程: '結合', 行: rows });
const sortRow = (o) => ({ ID: 'TC-002', 落ちた実行: 'work/results/all-1', 分類: 'アプリの不具合', 原因: '取り消した注文の状態が「受付」のまま', '4 点の点検': '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った', '判定(はいの数/人数)': '2/2', 根拠: 'cases/結合/結合-TC-002.e2e.ts:3、src/orders/cancel.ts:40', 直したファイル: 'なし', 直したか: '不要', 変える前の確かめる文: 'なし', 変えた後の確かめる文: 'なし', ...o });
const PROP = { ID: 'TC-003', 元の文: '1. 一覧に「取り消し」と出る。', 直す案: '1. 一覧に「取り消し済み」と出る。', 根拠: 'docs/設計/注文.md:88', 承認: 'しない' };
const report = (ids, fails = [], browser = 'chromium 120.0', startedAt = '2026-12-05T23:30:00.000Z') => JSON.stringify({ run: { status: fails.length ? 'failed' : 'passed', startedAt, summary: {}, errors: [], results: ids.map((id) => ({ kind: 'test', selected: true, file: `cases/結合/結合-${id}.e2e.ts`, status: fails.includes(id) ? 'failed' : 'passed', attempts: browser ? [{ environment: { browser } }] : [] })) } });
let n = 0;
// e2e のフォルダを作る。opts: fails、browser(all-1 と all-2 のブラウザ)、browser2(all-2 だけ)、proposals、sort、version
function setup(opts = {}) {
  const d = path.join(tmp, `e2e-${++n}`);
  const json = writeCaseSet(d, ROWS);
  const fails = opts.fails ?? ['TC-002'];
  const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true }); fs.writeFileSync(path.join(d, p), s); };
  writeMatch(d, '結合', { rows: [], proposals: opts.proposals ?? [PROP] });
  w('cases/結合/仕分け.json', JSON.stringify(opts.sort ?? SORT([sortRow({})])));
  w('cases/結合/結合-TC-002.e2e.ts', 'x\n');
  const b1 = opts.browser === undefined ? 'chromium 120.0' : opts.browser;
  w('work/results/all-1/report.json', report(IDS, fails, b1));
  w('work/results/all-2/report.json', report(IDS, fails, opts.browser2 ?? b1));
  for (const id of IDS) w(`work/results/single/結合-${id}/report.json`, report([id], fails.filter((x) => x === id), b1));
  w('package.json', JSON.stringify(opts.version === null ? {} : { devDependencies: { e2e: opts.version ?? '1.2.3' } }));
  return { d, json };
}
const read = (d, rel) => JSON.parse(fs.readFileSync(path.join(d, rel), 'utf8'));
const byId = (obj) => Object.fromEntries(obj.テストケース.map((c) => [c.ID, c.結果]));

test('正常: 全件の結果の欄を入れた JSON を、番号 1 に書き、1 行目に相対パスを出し、スキーマの検査に合い、元の JSON を書き換えない', () => {
  const { d, json } = setup();
  const before = sha(json);
  const r = run(d, '結合');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.deepEqual(r.stdout.trim().split('\n'), ['cases/結合/テストケース-結果-1.json', '問題なし']);
  const got = read(d, 'cases/結合/テストケース-結果-1.json');
  assert.deepEqual(validate(got), []);
  assert.equal(sha(json), before);
  const res = byId(got);
  assert.deepEqual(IDS.map((id) => res[id].結果), ['合格', '不合格', '保留', '保留', '保留', '合格']);
  for (const id of IDS) {
    assert.equal(res[id].実施者, 'AI', id);
    assert.equal(res[id].実施した環境, 'chromium 120.0 / e2e 1.2.3', id);
    assert.equal(res[id].実施日, '2026-12-05', id);
    for (const e of res[id].証跡) assert.ok(!e.パス.startsWith('/') && !e.パス.includes('..'), e.パス);
  }
  assert.equal(got.テスト環境, 'chromium 120.0 / e2e 1.2.3');
});

test('合格の行は、期待結果の文と判定と、2 回目の全行の実行の記録を持つ', () => {
  const { d } = setup();
  run(d, '結合');
  const x = byId(read(d, 'cases/結合/テストケース-結果-1.json'))['TC-001'];
  assert.deepEqual(x.実際の結果, ['期待結果「注文の状態が「受付」と出る」のとおりになった']);
  // 判定の文が、すべて合格であることを示すのを確かめるため
  assert.match(x.判定, /すべて合格/);
  assert.deepEqual(x.証跡, [{ 名前: '2 回目の全行の実行の記録', パス: 'work/results/all-2/report.json' }]);
  assert.equal(x.保留の理由, '');
  assert.deepEqual(x.修正の提案, []);
});

test('不合格の行は、仕分けの原因を実際の結果に、判定者の数を判定に、落ちた実行と e2e のフォルダの中の根拠のファイルを証跡に入れる(アプリのソースのパスは入れない)', () => {
  const { d } = setup();
  run(d, '結合');
  const x = byId(read(d, 'cases/結合/テストケース-結果-1.json'))['TC-002'];
  assert.deepEqual(x.実際の結果, ['取り消した注文の状態が「受付」のまま']);
  assert.equal(x.判定, '判定者 2 人中 2 人が、アプリの不具合と判断');
  assert.deepEqual(x.証跡, [{ 名前: '最初に落ちた実行の記録', パス: 'work/results/all-1/report.json' }, { 名前: '仕分けの根拠のファイル', パス: 'cases/結合/結合-TC-002.e2e.ts' }]);
});

test('保留の行は、保留の理由と、その ID の修正の提案(元の文、直す案、根拠、承認の 4 欄)を持つ', () => {
  const { d } = setup();
  run(d, '結合');
  const res = byId(read(d, 'cases/結合/テストケース-結果-1.json'));
  // TC-003 の保留の理由に、テストケースの修正の提案の件数が出ることを確かめるため
  assert.match(res['TC-003'].保留の理由, /テストケースの修正の提案がある\(1 件/);
  assert.deepEqual(res['TC-003'].修正の提案, [{ 元の文: PROP.元の文, 直す案: PROP.直す案, 根拠: PROP.根拠, 承認: 'しない' }]);
  // TC-004 の保留の理由に、実行していないわけが出ることを確かめるため
  assert.match(res['TC-004'].保留の理由, /実行していない\(テストケースが利用者かデータを決めていない\)/);
  assert.deepEqual(res['TC-004'].証跡, [{ 名前: 'テストケースの修正の提案', パス: 'cases/結合/突き合わせ.json' }]);
  // TC-005 の保留の理由に、設計書への質問の指摘の番号が出ることを確かめるため
  assert.match(res['TC-005'].保留の理由, /設計書への質問がある\(指摘-4\)/);
  assert.deepEqual(res['TC-005'].修正の提案, []);
});

test('番号は、同じ場所の既存の番号の次にする', () => {
  const { d } = setup();
  fs.writeFileSync(path.join(d, 'cases/結合/テストケース-結果-1.json'), '{}');
  fs.writeFileSync(path.join(d, 'cases/結合/テストケース-結果-3.json'), '{}');
  const r = run(d, '結合');
  assert.equal(r.stdout.split('\n')[0], 'cases/結合/テストケース-結果-2.json');
});

test('実施した環境は、決まらないときも空にせず、理由を書く(ブラウザの値がない、混ざる、e2e の版がない)', () => {
  let s = setup({ browser: null });
  run(s.d, '結合');
  assert.equal(read(s.d, 'cases/結合/テストケース-結果-1.json').テストケース[0].結果.実施した環境, '不明(実行の記録にブラウザの値がない) / e2e 1.2.3');
  s = setup({ browser: 'chromium 120.0', browser2: 'firefox 121.0' });
  run(s.d, '結合');
  assert.equal(read(s.d, 'cases/結合/テストケース-結果-1.json').テストケース[0].結果.実施した環境, 'chromium 120.0 と firefox 121.0 が混ざる / e2e 1.2.3');
  s = setup({ version: null });
  const r = run(s.d, '結合');
  assert.equal(r.status, 0, r.stdout);
  assert.equal(read(s.d, 'cases/結合/テストケース-結果-1.json').テストケース[0].結果.実施した環境, 'chromium 120.0 / 不明(package.json に e2e の版がない)');
});

test('承認が「する」の提案があるときと、4 点が外れた保留の行があるときと、提案のない保留(テストケースの修正の提案)の行があるときは、1 で止まり、何も書かない', () => {
  let s = setup({ proposals: [{ ...PROP, 承認: 'する' }] });
  let r = run(s.d, '結合');
  assert.equal(r.status, 1);
  // 承認が「する」の提案が残ると、TC-003 を挙げて止まることを確かめるため
  assert.match(r.stdout, /TC-003: .*承認が「する」の提案がある/);
  assert.ok(aborts(r));
  assert.equal(fs.existsSync(path.join(s.d, 'cases/結合/テストケース-結果-1.json')), false);
  s = setup({ sort: SORT([sortRow({ ID: 'TC-003', 分類: '保留(設計書への質問)', '4 点の点検': '操作する人 外れた、事前データと場面 見ていない、手順のとおり 見ていない、確かめる文 見ていない', '判定(はいの数/人数)': 'なし' })]) });
  r = run(s.d, '結合');
  assert.equal(r.status, 1);
  // 設計書への質問の行で 4 点の点検が合わないと、TC-003 を挙げることを確かめるため
  assert.match(r.stdout, /TC-003: 分類が「保留\(設計書への質問\)」で、4 点の点検が/);
  s = setup({ sort: SORT([sortRow({ ID: 'TC-001', 分類: '保留(テストケースの修正の提案)', '判定(はいの数/人数)': 'なし' })]) });
  r = run(s.d, '結合');
  assert.equal(r.status, 1);
  // 提案の表に行がない保留の行を、TC-001 として挙げることを確かめるため
  assert.match(r.stdout, /TC-001: 分類が保留\(テストケースの修正の提案\)で、.*この ID の行がない/);
});

test('落ちたのに、仕分けで分かれていない行は、1 で止まる', () => {
  const s = setup({ sort: SORT([]) });
  const r = run(s.d, '結合');
  assert.equal(r.status, 1);
  // 実行の結果で落ちたのに分類が「なし」の行を、TC-002 として挙げることを確かめるため
  assert.match(r.stdout, /TC-002: work\/results\/all-1\/report\.json で落ちたが、同じ回の仕分けの行の分類が「なし」/);
  assert.ok(aborts(r));
});

test('report.json か仕分けがないときと、引数の誤りは 2 で、中止の 2 行を出す', () => {
  let s = setup();
  fs.rmSync(path.join(s.d, 'work/results/all-2/report.json'));
  let r = run(s.d, '結合');
  assert.equal(r.status, 2);
  assert.ok(aborts(r));
  s = setup();
  fs.rmSync(path.join(s.d, 'cases/結合/仕分け.json'));
  r = run(s.d, '結合');
  assert.equal(r.status, 2);
  assert.ok(aborts(r));
  assert.equal(run(s.d).status, 2);
  assert.equal(run(s.d, '../結合').status, 2);
});

test('テストデータの計画の欄「保留にした行」の行は、実行した結果によらず保留にし、実際の結果と保留の理由に、欄の理由の字を出し、残りの行は今までどおり決める', () => {
  const { d } = setup();
  fs.writeFileSync(path.join(d, 'cases/結合/テストデータの計画.json'), JSON.stringify({ 工程: '結合', 行: [], 保留にした行: [{ ID: 'TC-006', 理由: '呼び名の対応が無い' }, { ID: 'TC-001', 理由: '事前のデータを追加できない' }] }));
  const r = run(d, '結合');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const got = read(d, 'cases/結合/テストケース-結果-1.json');
  assert.deepEqual(validate(got), []);
  const res = byId(got);
  assert.deepEqual(IDS.map((id) => res[id].結果), ['保留', '不合格', '保留', '保留', '保留', '保留']);
  assert.deepEqual(res['TC-006'].実際の結果, ['実行していない(呼び名の対応が無い)']);
  assert.ok(res['TC-006'].保留の理由.includes('呼び名の対応が無い'));
  assert.ok(res['TC-001'].実際の結果[0].includes('事前のデータを追加できない'));
  assert.ok(res['TC-001'].保留の理由.includes('事前のデータを追加できない'));
  assert.equal(res['TC-002'].結果, '不合格');
});
