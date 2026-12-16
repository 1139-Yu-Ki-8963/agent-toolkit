#!/usr/bin/env node
// 目的: check-test-file-plan.mjs が、テストのファイルの案の JSON の形、元の md の ID、パス、実行しない行と突き合わせの提案、部品、決まらない行を見分け、合格は 0、外れは 1、呼び出しの誤りと読めないファイルは 2 で終わり、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-test-file-plan.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-test-file-plan-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const TSUKI = (rows) => `# 結合の突き合わせ\n\n## 突き合わせ\n\n| ID | 種類 |\n|---|---|\n| RS-03 | 不一致 |\n\n## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n${rows}`;
// 例(予約と確定): RS-03 と RS-05 はテストのファイルを書き、RS-08 は画面の URL を決めていない実行しない行。
const make = (tsuki = TSUKI('| RS-08 | 画面: 予約の確認(仮-2)。 | 画面: 予約の確認(<決める値: URL>)。 | テストケースが画面の URL を決めていない(仮-2)。決める値がない | |\n')) => {
  const repo = fs.mkdtempSync(path.join(tmp, 'app-'));
  const e2e = path.join(repo, 'e2e');
  const md = path.join(repo, 'テストケース-結合.md');
  w(md, '# 結合のテストケース\n\n| ID | 前提条件 |\n|---|---|\n| RS-03 | 画面: 予約の一覧(/reservations)。 |\n| RS-05 | 画面: 予約の一覧(/reservations)。 |\n| RS-08 | 画面: 予約の確認(仮-2)。 |\n');
  w(path.join(e2e, 'cases', '結合', 'テストケースの場所.txt'), `${md}\n`);
  if (tsuki !== null) w(path.join(e2e, 'cases', '結合', '突き合わせ.md'), tsuki);
  return e2e;
};
const file = (id) => ({ ID: id, パス: `cases/結合/結合-${id}.e2e.ts`, 全文: `// 結合-${id}: x\n` });
const PLAN = () => ({ 工程: '結合', 戻ったとき: false, テストのファイル: [file('RS-03'), file('RS-05')], 部品: [], 実行しない行: ['RS-08'], 実行しない行の提案: [], 決まらない: [] });
const run = (e2e, obj) => {
  const json = path.join(e2e, '..', `plan-${Math.random().toString(36).slice(2)}.json`);
  w(json, typeof obj === 'string' ? obj : JSON.stringify(obj));
  return spawnSync(process.execPath, [script, e2e, json], { encoding: 'utf8' });
};
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('正しい案は 0 で、標準出力に「合格: 」の 1 行を出す', () => {
  const r = run(make(), PLAN());
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^合格: テストのファイル 2 件、部品 0 件、実行しない行 1 件、実行しない行の提案 0 件/);
  assert.equal(r.stdout.trim().split('\n').length, 1);
});

test('欄の形の外れは 1 で、外れた箇所の行と 2 行を出す', () => {
  const p = { ...PLAN(), 戻ったとき: 'no', 部品: {}, 決まらない: null };
  const r = run(make(), p);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^戻ったとき: /m);
  assert.match(r.stderr, /^部品: 欄「部品」が配列でない/m);
  assert.match(r.stderr, /^決まらない: 欄「決まらない」が配列でない/m);
  assert.match(r.stderr, /^理由: テストのファイルの案が確かめに合わない\(.+\)。$/m);
  assert.match(r.stderr, /^ユーザーが次にすること: 標準エラーの行が指す箇所を、/m);
});

test('工程が文字の値でないときは 1', () => {
  const r = run(make(), { ...PLAN(), 工程: 3 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^工程: /m);
  twoLines(r);
});

test('テストのファイルの ID、パス、全文、重なり、実行しない行との重なりを見分ける', () => {
  const p = PLAN();
  p.テストのファイル = [{ ...file('RS-03'), パス: 'cases/結合/RS-03.e2e.ts' }, { ...file('RS-05'), 全文: ' ' }, file('RS-05'), file('RS-99'), file('RS-08')];
  const r = run(make(), p);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /テストのファイル\[0\]\(RS-03\): パス「cases\/結合\/RS-03\.e2e\.ts」が/);
  assert.match(r.stderr, /テストのファイル\[1\]\(RS-05\): 全文が空でない文字でない/);
  assert.match(r.stderr, /テストのファイル\[2\]\(RS-05\): ID「RS-05」のテストのファイルが 2 件以上ある/);
  assert.match(r.stderr, /テストのファイル\[3\]\(RS-99\): ID「RS-99」が元の md の列「ID」にない/);
  assert.match(r.stderr, /テストのファイル\[4\]\(RS-08\): ID「RS-08」が実行しない行にある/);
});

test('戻ったときが false で、元の md の ID が抜けるか、部品があるか、実行しない行が元の md にないときは 1', () => {
  const p = PLAN();
  p.テストのファイル = [file('RS-03')];
  p.実行しない行 = ['RS-08', 'RS-77'];
  p.部品 = [{ パス: 'lib/fixtures.ts', 全文: '// 雛形: x 1\n// プロジェクトが持つ。スキルは上書きしない\n', 何を調べて書いたか: 'x' }];
  const r = run(make(), p);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /元の md の行\(RS-05\): テストのファイルにも実行しない行にもない/);
  assert.match(r.stderr, /^部品: 戻ったときが false なのに、部品が 0 件でない/m);
  assert.match(r.stderr, /実行しない行\[1\]\(RS-77\): ID「RS-77」が元の md の列「ID」にない/);
});

test('突き合わせの提案の根拠が実行しない行の根拠で始まる ID が、実行しない行にないときは 1', () => {
  const rows = '| RS-08 | 画面: 予約の確認(仮-2)。 | x | テストケースが画面の URL を決めていない(仮-2) | しない |\n| RS-05 | 2. 別のブラウザで押す。 | x \\| y | テストケースの手順を、この e2e の道具ではそのまま行えない(機能がない) | |\n| RS-03 | 準備: 値(仮-1)。 | x | テストケースが値を決めていない(仮-1) | |\n';
  const r = run(make(TSUKI(rows)), PLAN());
  assert.equal(r.status, 1);
  assert.match(r.stderr, /突き合わせの提案\(RS-05\): .*「テストケースの手順を、この e2e の道具ではそのまま行えない」で始まる/);
  assert.match(r.stderr, /突き合わせの提案\(RS-03\): .*「テストケースが値を決めていない」で始まる/);
  assert.doesNotMatch(r.stderr, /突き合わせの提案\(RS-08\)/);
});

test('実行しない行の提案の ID と、3 つの欄と、根拠の頭を見分ける', () => {
  const p = PLAN();
  p.実行しない行の提案 = [
    { ID: 'RS-08', 元の文: '画面: 予約の確認(仮-2)。', 直す案: '画面: 予約の確認(<決める値: URL>)。', 根拠: 'テストケースが画面の URL を決めていない(仮-2)。決める値がない' },
    { ID: 'RS-03', 元の文: '', 直す案: 'x', 根拠: 'テストケースが値を決めていない(仮-1)' },
  ];
  const r = run(make(), p);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /実行しない行の提案\[1\]\(RS-03\): ID「RS-03」が実行しない行にない/);
  assert.match(r.stderr, /実行しない行の提案\[1\]\(RS-03\): 元の文が空でない文字でない/);
  assert.match(r.stderr, /実行しない行の提案\[1\]\(RS-03\): 根拠が「/);
  assert.doesNotMatch(r.stderr, /実行しない行の提案\[0\]/);
});

test('戻ったときが true では、直したファイルだけを持ち、部品のパス、持ち主の行、何を調べて書いたかを見分ける', () => {
  const ok = { パス: 'lib/nav.ts', 全文: '// 雛形: なし なし\n// プロジェクトが持つ。スキルは上書きしない\nexport const go = 1;\n', 何を調べて書いたか: '画面をたどる部品を追加した' };
  let r = run(make(null), { ...PLAN(), 戻ったとき: true, テストのファイル: [file('RS-05')], 部品: [ok] });
  assert.equal(r.status, 0, r.stderr);
  const p = { ...PLAN(), 戻ったとき: true, テストのファイル: [], 部品: [
    { ...ok, パス: 'lib/data.ts' },
    { ...ok, 全文: '// 雛形: なし なし\n\n\n\n\n// プロジェクトが持つ。スキルは上書きしない\n' },
    { ...ok, 何を調べて書いたか: '1 行目\n2 行目' },
  ] };
  r = run(make(null), p);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /部品\[0\]\(lib\/data\.ts\): パス「lib\/data\.ts」が、持ち主がプロジェクトで/);
  assert.match(r.stderr, /部品\[1\]\(lib\/nav\.ts\): 全文の頭の 5 行に、持ち主の行/);
  assert.match(r.stderr, /部品\[2\]\(lib\/nav\.ts\): 何を調べて書いたかが空でない 1 行でない/);
});

test('決まらない行があるときは 1 で、理由に「決まらない: <ID>(<理由>)」を入れる', () => {
  const r = run(make(), { ...PLAN(), 決まらない: [{ ID: 'RS-05', 理由: '期待結果の画面が 2 通りに読める' }] });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*決まらない: RS-05\(期待結果の画面が 2 通りに読める\)/m);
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
  assert.match(r.stderr, /^理由: .*テストケースの場所\.txt/m);
  twoLines(r);
  r = run(make(null), PLAN());
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*突き合わせ\.md を読めない/m);
  r = run(make('# 突き合わせ\n'), PLAN());
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*見出し「テストケースの修正の提案」/m);
});
