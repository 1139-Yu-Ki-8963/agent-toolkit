#!/usr/bin/env node
// 目的: check-test-file-plan.mjs が、テストのファイルの案の JSON の形、元のテストケースの JSON の ID、パス、実行しない行と突き合わせの提案、部品、決まらない行を見分け、合格は 0、外れは 1、呼び出しの誤りと読めないファイルは 2 で終わり、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-test-file-plan.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeCaseSet, writeIdCaseSet, writeMatch } from './case-fixture.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-test-file-plan.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-test-file-plan-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
// 突き合わせ.json の提案の行を、| ID | 元の文 | 直す案 | 根拠 | 承認 | の形の表の行の文字列から作る(承認の空は「未承認」)。
const TSUKI = (rows) => rows.split('\n').filter((l) => l.trim() !== '').map((l) => { const c = l.replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((x) => x.trim().replace(/\\\|/g, '|')); return { ID: c[0], 元の文: c[1], 直す案: c[2], 根拠: c[3], 承認: c[4] === '' ? '未承認' : c[4] }; });
// 例(予約と確定): TC-03 と TC-05 はテストのファイルを書き、TC-08 は画面の URL を決めていない実行しない行。
const make = (tsuki = TSUKI('| TC-08 | 画面: 予約の確認(仮-2)。 | 画面: 予約の確認(<決める値: URL>)。 | テストケースが画面の URL を決めていない(仮-2)。決める値がない | |\n')) => {
  const repo = fs.mkdtempSync(path.join(tmp, 'app-'));
  const e2e = path.join(repo, 'e2e');
  writeIdCaseSet(e2e, ['TC-03', 'TC-05', 'TC-08']);
  if (tsuki !== null) writeMatch(e2e, '結合', { rows: [{ ID: 'TC-03', 種類: '不一致', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: 'a.ts:1' }], proposals: tsuki });
  return e2e;
};
const file = (id) => ({ ID: id, パス: `cases/結合/結合-${id}.e2e.ts`, 全文: `// 結合-${id}: x\n` });
const PLAN = () => ({ 工程: '結合', 戻ったとき: false, テストのファイル: [file('TC-03'), file('TC-05')], 部品: [], 実行しない行: ['TC-08'], 実行しない行の提案: [], 決まらない: [] });
const run = (e2e, obj) => {
  const json = path.join(e2e, '..', `plan-${Math.random().toString(36).slice(2)}.json`);
  w(json, typeof obj === 'string' ? obj : JSON.stringify(obj));
  return spawnSync(process.execPath, [script, e2e, json], { encoding: 'utf8' });
};
// 中止のときの「理由: 」と「ユーザーが次にすること: 」の連続する 2 行を見分ける
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('正しい案は 0 で、標準出力に「合格: 」の 1 行を出す', () => {
  const r = run(make(), PLAN());
  assert.equal(r.status, 0, r.stderr);
  // 正しい案の件数の行が、ファイル、部品、実行しない行、提案の数を持って出ることを確かめる
  assert.match(r.stdout, /^合格: テストのファイル 2 件、部品 0 件、実行しない行 1 件、実行しない行の提案 0 件/);
  assert.equal(r.stdout.trim().split('\n').length, 1);
});

test('欄の形の外れは 1 で、外れた箇所の行と 2 行を出す', () => {
  const p = { ...PLAN(), 戻ったとき: 'no', 部品: {}, 決まらない: null };
  const r = run(make(), p);
  assert.equal(r.status, 1);
  // 「戻ったとき: 」で始まる外れの行が出ることを確かめる
  assert.match(r.stderr, /^戻ったとき: /m);
  // 配列でない欄「部品」の行が出ることを確かめる
  assert.match(r.stderr, /^部品: 欄「部品」が配列でない/m);
  // null の欄「決まらない」が、配列の外れの行になることを確かめる
  assert.match(r.stderr, /^決まらない: 欄「決まらない」が配列でない/m);
  // 「理由: 」の行が、括弧の中に外れの中身を持つことを確かめる
  assert.match(r.stderr, /^理由: テストのファイルの案が確かめに合わない\(.+\)。$/m);
  // 「ユーザーが次にすること: 」の行が、標準エラーの指す箇所を見る指示を持つことを確かめる
  assert.match(r.stderr, /^ユーザーが次にすること: 標準エラーの行が指す箇所を、/m);
});

test('工程が文字の値でないときは 1', () => {
  const r = run(make(), { ...PLAN(), 工程: 3 });
  assert.equal(r.status, 1);
  // 数の工程が「工程: 」の行になることを確かめる
  assert.match(r.stderr, /^工程: /m);
  twoLines(r);
});

test('テストのファイルの ID、パス、全文、重なり、実行しない行との重なりを見分ける', () => {
  const p = PLAN();
  p.テストのファイル = [{ ...file('TC-03'), パス: 'cases/結合/TC-03.e2e.ts' }, { ...file('TC-05'), 全文: ' ' }, file('TC-05'), file('TC-99'), file('TC-08')];
  const r = run(make(), p);
  assert.equal(r.status, 1);
  // 決まった形でないパスが、番号、ID、パスを持つ行で出ることを確かめる
  assert.match(r.stderr, /テストのファイル\[0\]\(TC-03\): パス「cases\/結合\/TC-03\.e2e\.ts」が/);
  // 空白だけの全文が外れになることを確かめる
  assert.match(r.stderr, /テストのファイル\[1\]\(TC-05\): 全文が空でない文字でない/);
  // 同じ ID のテストのファイルが重なる外れを確かめる
  assert.match(r.stderr, /テストのファイル\[2\]\(TC-05\): ID「TC-05」のテストのファイルが 2 件以上ある/);
  // 元のテストケースにない ID が外れになることを確かめる
  assert.match(r.stderr, /テストのファイル\[3\]\(TC-99\): ID「TC-99」が元のテストケースの JSON の列「ID」にない/);
  // 実行しない行にある ID のファイルが外れになることを確かめる
  assert.match(r.stderr, /テストのファイル\[4\]\(TC-08\): ID「TC-08」が実行しない行にある/);
});

test('戻ったときが false で、元のテストケースの JSON の ID が抜けるか、部品があるか、実行しない行が元のテストケースの JSON にないときは 1', () => {
  const p = PLAN();
  p.テストのファイル = [file('TC-03')];
  p.実行しない行 = ['TC-08', 'TC-77'];
  p.部品 = [{ パス: 'lib/fixtures.ts', 全文: '// 雛形: x 1\n// プロジェクトが持つ。スキルは上書きしない\n', 何を調べて書いたか: 'x' }];
  const r = run(make(), p);
  assert.equal(r.status, 1);
  // 案のどちらにもない元の行 TC-05 が出ることを確かめる
  assert.match(r.stderr, /元のテストケースの JSON の行\(TC-05\): テストのファイルにも実行しない行にもない/);
  // 戻ったときが false の案の部品が外れになることを確かめる
  assert.match(r.stderr, /^部品: 戻ったときが false なのに、部品が 0 件でない/m);
  // 実行しない行の、元にない ID が外れになることを確かめる
  assert.match(r.stderr, /実行しない行\[1\]\(TC-77\): ID「TC-77」が元のテストケースの JSON の列「ID」にない/);
});

test('突き合わせの提案の根拠が実行しない行の根拠で始まる ID が、実行しない行にないときは 1', () => {
  const rows = '| TC-08 | 画面: 予約の確認(仮-2)。 | x | テストケースが画面の URL を決めていない(仮-2) | しない |\n| TC-05 | 2. 別のブラウザで押す。 | x \\| y | テストケースの手順を、この e2e の道具ではそのまま行えない(機能がない) | |\n| TC-03 | 準備: 値(仮-1)。 | x | テストケースが値を決めていない(仮-1) | |\n';
  const r = run(make(TSUKI(rows)), PLAN());
  assert.equal(r.status, 1);
  // 根拠が決まった書き出しで始まる TC-05 が、実行しない行にない外れを確かめる
  assert.match(r.stderr, /突き合わせの提案\(TC-05\): .*「テストケースの手順を、この e2e の道具ではそのまま行えない」で始まる/);
  // TC-03 が外れの行に出ないことを確かめる
  assert.doesNotMatch(r.stderr, /TC-03/);
  // TC-08 の提案が外れの行に出ないことを確かめる
  assert.doesNotMatch(r.stderr, /突き合わせの提案\(TC-08\)/);
});

// 例(図書の貸し出しと返却): TC-01 は仮の番号を持たず、TC-02 は利用者が、TC-03 は事前のデータが仮の番号。
const makePerson = () => {
  const e2e = path.join(fs.mkdtempSync(path.join(tmp, 'lib-')), 'e2e');
  const row = (id, who, data) => `| ${id} | 対象 | 観点 | こと | 技法 | だれ: ${who}。画面: 返却の一覧(/returns)。データ: ${data}。 | なし | 値 | 1. 押す。 | 1. 出る。 |  |  |  |  |  |`;
  writeCaseSet(e2e, [row('TC-01', '司書', '貸し出し中の本が 1 冊ある'), row('TC-02', '利用者(仮-1)', '貸し出し中の本が 1 冊ある'), row('TC-03', '司書', '延滞中の本がある(仮-2)')]);
  writeMatch(e2e, '結合', {});
  return e2e;
};
const personPlan = (written, skipped) => ({ ...PLAN(), テストのファイル: written.map(file), 実行しない行: skipped });

test('利用者か事前のデータが仮の番号の行が、実行しない行にないときは 1', () => {
  const r = run(makePerson(), personPlan(['TC-01', 'TC-02', 'TC-03'], []));
  assert.equal(r.status, 1);
  // 仮の番号を持つ TC-02 が、実行しない行にない外れで出ることを確かめる
  assert.match(r.stderr, /元のテストケースの JSON の行\(TC-02\): .*仮の番号を持つのに、実行しない行にない/);
  // 仮の番号を持つ TC-03 も、同じ外れで出ることを確かめる
  assert.match(r.stderr, /元のテストケースの JSON の行\(TC-03\): .*仮の番号を持つのに、実行しない行にない/);
  // 仮の番号のない TC-01 が出ないことを確かめる
  assert.doesNotMatch(r.stderr, /TC-01/);
});

test('仮の番号を持つ行を実行しない行に入れ、持たない行のテストのファイルを書く案は 0', () => {
  const r = run(makePerson(), personPlan(['TC-01'], ['TC-02', 'TC-03']));
  assert.equal(r.status, 0, r.stderr);
});

test('値を決めていない提案だけを持つ行は、実行しない行になくても 0', () => {
  const e2e = make(TSUKI('| TC-03 | 準備: 値(仮-1)。 | x | テストケースが値を決めていない(仮-1) | |\n'));
  const r = run(e2e, { ...PLAN(), テストのファイル: [file('TC-03'), file('TC-05'), file('TC-08')], 実行しない行: [] });
  assert.equal(r.status, 0, r.stderr);
});

test('実行しない行の提案の ID と、3 つの欄と、根拠の頭を見分ける', () => {
  const p = PLAN();
  p.実行しない行の提案 = [
    { ID: 'TC-08', 元の文: '画面: 予約の確認(仮-2)。', 直す案: '画面: 予約の確認(<決める値: URL>)。', 根拠: 'テストケースが画面の URL を決めていない(仮-2)。決める値がない' },
    { ID: 'TC-03', 元の文: '', 直す案: 'x', 根拠: 'テストケースが値を決めていない(仮-1)' },
  ];
  const r = run(make(), p);
  assert.equal(r.status, 1);
  // 実行しない行にない ID の提案が外れになることを確かめる
  assert.match(r.stderr, /実行しない行の提案\[1\]\(TC-03\): ID「TC-03」が実行しない行にない/);
  // 提案の空の元の文が外れになることを確かめる
  assert.match(r.stderr, /実行しない行の提案\[1\]\(TC-03\): 元の文が空でない文字でない/);
  // 根拠が決まった書き出しで始まらない提案の外れが出ることを確かめる
  assert.match(r.stderr, /実行しない行の提案\[1\]\(TC-03\): 根拠が「/);
  // 正しい 1 件目の提案が出ないことを確かめる
  assert.doesNotMatch(r.stderr, /実行しない行の提案\[0\]/);
});

test('戻ったときが true では、直したファイルだけを持ち、部品のパス、持ち主の行、何を調べて書いたかを見分ける', () => {
  const ok = { パス: 'lib/nav.ts', 全文: '// 雛形: なし なし\n// プロジェクトが持つ。スキルは上書きしない\nexport const go = 1;\n', 何を調べて書いたか: '画面をたどる部品を追加した' };
  let r = run(make(null), { ...PLAN(), 戻ったとき: true, テストのファイル: [file('TC-05')], 部品: [ok] });
  assert.equal(r.status, 0, r.stderr);
  const p = { ...PLAN(), 戻ったとき: true, テストのファイル: [], 部品: [
    { ...ok, パス: 'lib/data.ts' },
    { ...ok, 全文: '// 雛形: なし なし\n\n\n\n\n// プロジェクトが持つ。スキルは上書きしない\n' },
    { ...ok, 何を調べて書いたか: '1 行目\n2 行目' },
  ] };
  r = run(make(null), p);
  assert.equal(r.status, 1);
  // 持ち主がプロジェクトの部品を案が書くと、パスを持つ行で外れることを確かめる
  assert.match(r.stderr, /部品\[0\]\(lib\/data\.ts\): パス「lib\/data\.ts」が、持ち主がプロジェクトで/);
  // 頭の 5 行に持ち主の行がない全文が外れになることを確かめる
  assert.match(r.stderr, /部品\[1\]\(lib\/nav\.ts\): 全文の頭の 5 行に、持ち主の行/);
  // 2 行にわたる「何を調べて書いたか」が外れになることを確かめる
  assert.match(r.stderr, /部品\[2\]\(lib\/nav\.ts\): 何を調べて書いたかが空でない 1 行でない/);
});

test('決まらない行があるときは 1 で、理由に「決まらない: <ID>(<理由>)」を入れる', () => {
  const r = run(make(), { ...PLAN(), 決まらない: [{ ID: 'TC-05', 理由: '期待結果の画面が 2 通りに読める' }] });
  assert.equal(r.status, 1);
  // 「理由: 」の行が、決まらない行の ID と理由を持つことを確かめる
  assert.match(r.stderr, /^理由: .*決まらない: TC-05\(期待結果の画面が 2 通りに読める\)/m);
  twoLines(r);
});

test('引数の誤りと、読めない JSON と、読めない場所のファイルと、読めない突き合わせは 2 で、2 行を出す', () => {
  let r = spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  twoLines(r);
  r = run(make(), '{ 壊れた');
  assert.equal(r.status, 2);
  twoLines(r);
  r = run(make(), { ...PLAN(), 工程: '単体' });
  assert.equal(r.status, 2);
  // 工程のフォルダが読めないとき、理由の行が場所のファイル名を持つことを確かめる
  assert.match(r.stderr, /^理由: .*テストケースの場所\.json/m);
  twoLines(r);
  r = run(make(null), PLAN());
  assert.equal(r.status, 2);
  // 突き合わせ.json がないとき、理由の行が読めないファイルを示すことを確かめる
  assert.match(r.stderr, /^理由: .*突き合わせ\.json を JSON として読めない/m);
  const noList = make(null);
  fs.writeFileSync(path.join(noList, 'cases', '結合', '突き合わせ.json'), '{"行":[]}');
  r = run(noList, PLAN());
  assert.equal(r.status, 2);
  // 欄の配列がないとき、理由の行がその欄の名前を持つことを確かめる
  assert.match(r.stderr, /^理由: .*欄「テストケースの修正の提案」の配列がない/m);
});
