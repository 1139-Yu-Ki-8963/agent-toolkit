#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/多数を決める.sql が、判定者の返り値の表から件ごとの多数を決め、「数えない」と「決まらない」を分け、同数の件を判定者の人数で「判定者を 1 人追加する」か「判定が割れたまま」にし、形の違う返り値を断るかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/まとめ.sql/多数を決める.sql と shared/書き出す.mjs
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

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'decide-majority-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
// 返り値の文をファイルに書き、そのパスを返す。
const file = (text) => { const p = path.join(tmp, `判定者-${++n}.md`); fs.writeFileSync(p, text); return p; };
// 列 ID(か ファイル)、答え、根拠の表を作る。rows は [件, 答え, 根拠] の配列。
const table = (key, rows) => `| ${key} | 答え | 根拠 |\n|---|---|---|\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}\n`;
// 呼び方: 判定:=<url か bug> と、返り値<番号>:=<ファイル>
const run = (mode, ...files) => spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), path.join(scripts, '決まり/まとめ.sql/多数を決める.sql'), '--伏せる', 'read-masked.mjs:maskText', `判定:=${mode}`, ...files.map((f, i) => `返り値${i + 1}:=${f}`)], { encoding: 'utf8' });

// 例 1(注文の一覧と詳細。アプリの不具合の判定)。
test('判定者 2 人で多数が決まった件と同数の件を分け、同数の件は「判定者を 1 人追加する」にし、終了コード 1 で終わる', () => {
  const j1 = file(`判定しました。\n\n${table('ID', [['TC-001', 'はい', 'src/orders.ts:40'], ['TC-002', 'はい', 'docs/設計/注文.md:12'], ['TC-003', 'いいえ', 'docs/設計/注文.md:30']])}\n以上です。\n`);
  const j2 = file(table('ID', [['TC-001', 'はい', 'src/orders.ts:40'], ['TC-002', 'いいえ', 'docs/設計/注文.md:12'], ['TC-003', '判定できない', '']]));
  const r = run('bug', j1, j2);
  assert.equal(r.status, 1, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], 'TC-001: 多数 はい(はいの数/人数 2/2)。判定者 1: はい(src/orders.ts:40)、判定者 2: はい(src/orders.ts:40)');
  assert.equal(lines[1], 'TC-002: 多数 判定者を 1 人追加する(はいの数/人数 1/2)。判定者 1: はい(docs/設計/注文.md:12)、判定者 2: いいえ(docs/設計/注文.md:12)');
  // 数えた答えが 1 つだけの件は、同数と同じに扱う。
  assert.equal(lines[2], 'TC-003: 多数 判定者を 1 人追加する(はいの数/人数 0/1)。判定者 1: いいえ(docs/設計/注文.md:30)、判定者 2: 数えない');
  assert.deepEqual(lines.slice(3), ['多数が「はい」: TC-001', '同数: TC-002、TC-003', '「決まらない」を返した判定者: なし']);
  // 同数の件だけのときは中止しないので、中止の 2 行を出さない。
  assert.equal(r.stderr, '');
});

test('判定者を追加したあとに同数のまま残る件は「判定が割れたまま」にし、決まった件は多数の答えにする', () => {
  const j1 = file(table('ID', [['RS-05', 'はい', 'docs/設計/予約.md:40'], ['RS-06', 'はい', 'a.ts:1']]));
  const j2 = file(table('ID', [['RS-05', 'いいえ', 'docs/設計/予約.md:52'], ['RS-06', 'いいえ', 'a.ts:2']]));
  const j3 = file(table('ID', [['RS-05', '', ''], ['RS-06', 'いいえ', 'a.ts:2']]));
  const r = run('bug', j1, j2, j3);
  assert.equal(r.status, 1, r.stderr);
  // 割れた RS-05 の行が、はいの数と判定者ごとの答えと根拠を持って出ることを確かめる
  assert.match(r.stdout, /^RS-05: 多数 判定が割れたまま\(はいの数\/人数 1\/2\)。判定者 1: はい\(docs\/設計\/予約\.md:40\)、判定者 2: いいえ\(docs\/設計\/予約\.md:52\)、判定者 3: 数えない$/m);
  // RS-06 の行が、3 人中はい 1 人で「いいえ」になることを確かめる
  assert.match(r.stdout, /^RS-06: 多数 いいえ\(はいの数\/人数 1\/3\)/m);
  // 多数が「はい」の行がないとき「なし」と出ることを確かめる
  assert.match(r.stdout, /^多数が「はい」: なし$/m);
});

test('すべての件の多数が決まったときは、終了コード 0 で終わる(URL の判定)', () => {
  const key = 'ファイル';
  const j1 = file(table(key, [['cases/結合/結合-TC-001.e2e.ts', 'いいえ', 'cases/結合/結合-TC-001.e2e.ts:8'], ['cases/結合/結合-TC-002.e2e.ts', 'はい', 'lib/nav.ts:4']]));
  const j2 = file(table(key, [['cases/結合/結合-TC-001.e2e.ts', 'いいえ', '呼び出しがない'], ['cases/結合/結合-TC-002.e2e.ts', 'はい', 'lib/nav.ts:4']]));
  const r = run('url', j1, j2);
  assert.equal(r.status, 0, r.stderr);
  // TC-001 のファイルが、2 人中はい 0 人で「いいえ」になることを確かめる
  assert.match(r.stdout, /^cases\/結合\/結合-TC-001\.e2e\.ts: 多数 いいえ\(はいの数\/人数 0\/2\)/m);
  // 多数が「はい」の行に TC-002 のファイルが出ることを確かめる
  assert.match(r.stdout, /^多数が「はい」: cases\/結合\/結合-TC-002\.e2e\.ts$/m);
  // 同数の行が「なし」になることを確かめる
  assert.match(r.stdout, /^同数: なし$/m);
});

test('「決まらない」は数えない答えと分けて出し、それを返した判定者と件を出して、終了コード 5 で終わる', () => {
  const j1 = file(table('ID', [['BK-11', '決まらない', 'docs/設計/返却.md:5'], ['BK-12', 'はい', 'a.ts:1']]));
  const j2 = file(table('ID', [['BK-11', 'はい', 'a.ts:3'], ['BK-12', 'はい', 'a.ts:1']]));
  const r = run('bug', j1, j2);
  assert.equal(r.status, 5, r.stderr);
  // 「決まらない」が混じる BK-11 に、判定者の追加を求める行が出ることを確かめる
  assert.match(r.stdout, /^BK-11: 多数 判定者を 1 人追加する\(はいの数\/人数 1\/1\)。判定者 1: 決まらない\(docs\/設計\/返却\.md:5\)、判定者 2: はい\(a\.ts:3\)$/m);
  // 「決まらない」を返した判定者と ID が出ることを確かめる
  assert.match(r.stdout, /^「決まらない」を返した判定者: 判定者 1\(BK-11\)$/m);
  // 中止の表示に写す 2 行を、bug の文で、「決まらない」を返した判定者と件の一覧で埋めて出す。
  assert.equal(r.stderr, '理由: 判定者が、答え「決まらない」を返した(判定者 1(BK-11))。\nユーザーが次にすること: 判定者の根拠が指すテストベースとアプリのコードを見て、テストケースの期待結果を designing-black-box-test-cases で直すか、アプリの担当者に確かめてから、もう一度依頼する。\n');
});

test('URL の判定で「決まらない」を返した判定者がいるときは、url の文の 2 行を出して、終了コード 5 で終わる', () => {
  const f = 'cases/結合/結合-TC-001.e2e.ts';
  const r = run('url', file(table('ファイル', [[f, '決まらない', 'lib/nav.ts:4']])), file(table('ファイル', [[f, 'いいえ', '呼び出しがない']])));
  assert.equal(r.status, 5, r.stderr);
  assert.equal(r.stderr, `理由: URL の判定者が、答え「決まらない」を返した(判定者 1(${f}))。\nユーザーが次にすること: 判定者の根拠が指すテストのファイルと \`lib/\` の部品の行を見て、画面を開く呼び出しが開く URL を、ファイルから読み取れる形に直してから、もう一度依頼する。\n`);
});

test('根拠にパスワードになりうる字があるときは、伏せて出す', () => {
  const j1 = file(table('ID', [['TC-009', 'はい', 'lib/auth.ts:3 password=Zq7kd92x']]));
  const j2 = file(table('ID', [['TC-009', 'はい', 'lib/auth.ts:3']]));
  const r = run('bug', j1, j2);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes('Zq7kd92x'));
  // 出力でパスワードが伏せ字になることを確かめる
  assert.match(r.stdout, /<パスワードの字>/);
});

test('表の形が違う返り値と、判定者の間で件が食い違う返り値と、引数の誤りは、終了コード 2 で直し方を出す', () => {
  const ok = file(table('ID', [['TC-001', 'はい', 'a.ts:1']]));
  const urlCols = file(table('ファイル', [['TC-001', 'はい', 'a.ts:1']]));
  const wrong = run('bug', ok, urlCols);
  assert.equal(wrong.status, 2);
  // 列の名前が違う返り値の誤りが、直し方を添えて出ることを確かめる
  assert.match(wrong.stderr, /判定者 2 の返り値 .* に、列が ID、答え、根拠の 3 列の表がない\)。\nユーザーが次にすること: .*直し方: /);
  const other = file(table('ID', [['TC-002', 'はい', 'a.ts:1']]));
  const differ = run('bug', ok, other);
  assert.equal(differ.status, 2);
  // 判定者の間の ID の食い違いが、ない ID と多い ID を持って出ることを確かめる
  assert.match(differ.stderr, /判定者 2 の返り値の ID が、判定者 1 と食い違う\(ない: TC-001。多い: TC-002\)/);
  // 中止の表示に写す 2 行を、bug の文で、誤りの 1 行を括弧に入れて出す。
  assert.match(differ.stderr, /^理由: 判定者の返り値が決めた形と違うか、判定者の間で行の ID が食い違う\(判定者 2 の返り値の ID が、判定者 1 と食い違う\(ない: TC-001。多い: TC-002\)\)。$/m);
  // 「ユーザーが次にすること: 」の行が、サブエージェントの返り値を確かめる指示を持つことを確かめる
  assert.match(differ.stderr, /^ユーザーが次にすること: サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度依頼する。直し方: 判定者に同じ委任の指示文を渡したかと、返り値がすべての件の行を持つかを確かめる$/m);
  // url のときは、url の文の理由にする。
  const urlWrong = run('url', urlCols, ok);
  assert.equal(urlWrong.status, 2);
  // url の誤りの理由の行が、ファイルの列の表を求める中身になることを確かめる
  assert.match(urlWrong.stderr, /^理由: URL の判定者の返り値が決めた形と違うか、判定者の間でテストのファイルが食い違う\(判定者 2 の返り値 .* に、列が ファイル、答え、根拠の 3 列の表がない\)。$/m);
  // url の誤りでも「ユーザーが次にすること: 」の行が出ることを確かめる
  assert.match(urlWrong.stderr, /^ユーザーが次にすること: /m);
  const dup = file(table('ID', [['TC-001', 'はい', 'a.ts:1'], ['TC-001', 'いいえ', 'a.ts:1']]));
  assert.equal(run('bug', ok, dup).status, 2);
  assert.equal(run('bug', ok).status, 2);
  assert.equal(run('other', ok, ok).status, 2);
  assert.equal(run('bug', ok, path.join(tmp, 'ない.md')).status, 2);
});
