#!/usr/bin/env node
// 目的: assign-spec-numbers.mjs が、新しい記載に工程ごとの番号を振り、文の識別コードが同じ記載と文書の番号が同じ記載の番号を引き継ぎ、消えた仕様を「削除」にして番号を使い回さず、同じ仕様かが決まらない 8 つの形を問い合わせとして pending に書き、問い合わせ中の記載に番号を振らないことを確かめる
// 引数: なし
// 読むもの: ../assign-spec-numbers.mjs と、見本の準備と結果の確かめに使う ../decide-marks.mjs、../link-by-number.mjs、../parse-sources.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_READING, addRun, allSpecs, createLedger, getSpec } from '../../../共通/scripts/台帳の部品.mjs';
import { decideMarks, needCheck } from '../../../共通/scripts/台帳の部品.mjs';
import { assignNumbers } from '../仕様台帳.mjs';
import { linkByNumber } from '../仕様台帳.mjs';
import { parseSources } from '../仕様台帳.mjs';
import { runScript } from './pipeline-helper.mjs';
import { put, tmpDir, writeLoanSample } from './ledger-fixture.mjs';

const tmp = tmpDir('assign-spec-numbers-');
try {
  const root = path.join(tmp, 'p');
  writeLoanSample(root);
  const db = createLedger(path.join(tmp, 'a.db'));
  const rerun = () => {
    addRun(db, JSON.stringify(DEFAULT_READING));
    parseSources(db, { docsDir: path.join(root, 'docs'), codeDir: path.join(root, 'src'), testsDir: path.join(root, 'tests'), reading: DEFAULT_READING });
    return assignNumbers(db);
  };
  const REQ = path.join(root, 'docs', '要件', '貸出業務.md');
  const reqText = fs.readFileSync(REQ, 'utf8');
  const noOf = (doc_no) => allSpecs(db, '要件').find((s) => s.doc_no === doc_no)?.spec_no;
  const specOf = (text) => allSpecs(db, '要件').find((s) => s.text === text);

  // 初回: 工程ごとの形の番号が、解析した順に振られる
  assert.deepEqual(rerun(), { 振った件数: 14, 引き継いだ件数: 0, 削除にした件数: 0, 同じ仕様かの問い合わせの件数: 0 });
  assert.deepEqual(allSpecs(db, '要件').map((s) => s.spec_no), ['REQ-0001', 'REQ-0002', 'REQ-0003', 'REQ-0004', 'REQ-0005', 'REQ-0006', 'REQ-0007']);
  assert.deepEqual(allSpecs(db, '基本設計').map((s) => s.spec_no), ['BD-0001', 'BD-0002', 'BD-0003', 'BD-0004']);
  assert.deepEqual(allSpecs(db, '詳細設計').map((s) => s.spec_no), ['DD-00001', 'DD-00002', 'DD-00003']);
  assert.equal(noOf('R-02'), 'REQ-0002');
  assert.equal(getSpec(db, '要件', 'REQ-0001').doc_no, 'R-01');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM entry_version').get().n, 14);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM entry_now WHERE spec_no IS NULL").get().n, 0);

  // 同じ入力を流し直すと、番号は同じで、全件を引き継ぐ
  assert.deepEqual(rerun(), { 振った件数: 0, 引き継いだ件数: 14, 削除にした件数: 0, 同じ仕様かの問い合わせの件数: 0 });
  assert.equal(noOf('R-02'), 'REQ-0002');

  // 受入条件 1(文書の番号がある記載): 文を 1 字変えても、文書の番号が同じで重なりが大きいので、同じ番号のまま
  fs.writeFileSync(REQ, reqText.replace('貸出期間は 14 日とする', '貸出期間は 14 日間とする'));
  assert.deepEqual(rerun(), { 振った件数: 0, 引き継いだ件数: 14, 削除にした件数: 0, 同じ仕様かの問い合わせの件数: 0 });
  assert.match(getSpec(db, '要件', 'REQ-0002').text, /14 日間とする/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM entry_version WHERE spec_no = 'REQ-0002'").get().n, 3, '回ごとの文を版に残す');

  // 受入条件 1(文書の番号がない記載): 1 字変えると、同じ仕様かの問い合わせになり、番号を振らない。前の仕様は有効のまま、✕(問い合わせ中)になる
  fs.writeFileSync(REQ, reqText.replace('再発行を受け付ける', '再発行を受け付けること'));
  const c1 = rerun();
  assert.deepEqual(c1, { 振った件数: 0, 引き継いだ件数: 13, 削除にした件数: 0, 同じ仕様かの問い合わせの件数: 1 });
  const p = db.prepare('SELECT kind, col, req, up_no, question, detail FROM pending').all();
  assert.equal(p.length, 1);
  assert.equal(p[0].kind, '同じ仕様か');
  assert.equal(p[0].col, '基本設計');
  assert.equal(p[0].up_no, 'REQ-0005');
  assert.equal(p[0].req, 'REQ-0005');
  assert.match(p[0].question, /同じ見出しの 1 件と 1 件の組/);
  assert.equal(JSON.parse(p[0].detail).cur[0].text, '会員証をなくしたときは、再発行を受け付けること');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM entry_now WHERE spec_no IS NULL').get().n, 1, '問い合わせ中の記載には番号を振らない');
  assert.equal(getSpec(db, '要件', 'REQ-0005').status, '有効');
  linkByNumber(db);
  assert.ok(needCheck(decideMarks(db).get('REQ-0005')[0]), '基本設計の欄が ✕');

  // 受入条件 6: 文書から消えた要件は「削除」になり番号を使い回さず、新しい要件には新しい番号を振る
  fs.writeFileSync(REQ, reqText.replace('| R-03 | 返却は、閉館時間外でも受け付ける | 返却箱を使う |\n', '').replace('延滞した会員には、延滞した日数の分だけ、貸出を止める。', '延滞した会員には、延滞した日数の分だけ、貸出を止める。\n\n## 追加\n\n- 全く別の話として、館内の案内表示を多言語にする'));
  const c2 = rerun();
  assert.deepEqual(c2, { 振った件数: 1, 引き継いだ件数: 13, 削除にした件数: 1, 同じ仕様かの問い合わせの件数: 0 });
  assert.equal(getSpec(db, '要件', 'REQ-0003').status, '削除');
  assert.equal(specOf('全く別の話として、館内の案内表示を多言語にする').spec_no, 'REQ-0008');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pending').get().n, 0);
  linkByNumber(db);
  assert.deepEqual(decideMarks(db).get('REQ-0003'), [4, 4, 4, 4, 4, 4], '孤立は ✕');

  // 1 件が 2 件に分かれた形、2 件が入れ替わった形、2 件が 1 件にまとまった形
  const questions = () => { rerun(); return db.prepare('SELECT question FROM pending').all().map((x) => x.question); };
  const LOST = '- 会員証をなくしたときは、再発行を受け付ける\n';
  const LEFT = '- 退会した会員の貸出の履歴は、1 年たったら消す\n';
  // 要件の 1 行を、前の文と違う 2 行にする
  fs.writeFileSync(REQ, reqText.replace(LOST, '- 会員証の紛失の届けを窓口で受ける\n- 新しい会員証を翌日に渡す\n'));
  const split = questions();
  assert.equal(split.length, 1);
  assert.match(split[0], /1 件が 2 件以上に分かれた形/);
  // 同じ見出しの要件の 2 行を、どちらも前の文と違う行にする
  fs.writeFileSync(REQ, reqText.replace(LOST + LEFT, '- 会員証の紛失の届けを窓口で受ける\n- 新しい会員証を翌日に渡す\n'));
  const swapped = questions();
  assert.equal(swapped.length, 1);
  assert.match(swapped[0], /同じ見出しで 2 件以上が入れ替わった形/);
  // 1 行の中で文を追加し、同じ見出しの 1 件と 1 件の組にする
  fs.writeFileSync(REQ, reqText.replace('- 会員証をなくしたときは、再発行を受け付ける\n', '- 会員証をなくしたときは、再発行を受け付ける。本人確認をする\n'));
  rerun();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pending').get().n, 1);
  // 要件の 2 行を 1 行にまとめ、前の番号のどれと同じ仕様かが決まらない入力にする
  fs.writeFileSync(REQ, reqText.replace('- 会員証をなくしたときは、再発行を受け付ける\n- 退会した会員の貸出の履歴は、1 年たったら消す\n', '- 会員証をなくしたときは、再発行を受け付け、退会した会員の貸出の履歴は、1 年たったら消す\n'));
  rerun();
  const merged = db.prepare('SELECT question FROM pending').all();
  assert.equal(merged.length, 1);
  assert.match(merged[0].question, /2 件以上が 1 件にまとまった形/);

  // 文書の番号を振り直した形(文書の番号が同じで、重なりが 0.5 未満)
  fs.writeFileSync(REQ, reqText.replace('| R-01 | 会員は、本を 1 回に 5 冊まで借りられる | 会員証を使う |', '| R-01 | 返却箱は、夜間に使えるように別の場所へ置く | 設備 |'));
  rerun();
  assert.ok(db.prepare('SELECT question FROM pending').all().some((x) => x.question.includes('文書の番号を振り直した形')));

  // 同じ文書の番号を持つ記載が 2 件以上ある形
  fs.writeFileSync(REQ, reqText.replace('| R-01 | 会員は、本を 1 回に 5 冊まで借りられる | 会員証を使う |', '| R-01 | 会員は、本を 1 回に 6 冊まで借りられる | 会員証を使う |\n| R-01 | 会員は、雑誌を 1 回に 2 冊まで借りられる | 会員証を使う |'));
  assert.ok(questions().some((x) => x.includes('同じ文書の番号を持つ記載が 2 件以上ある形')));

  // 文が同じ記載が 2 件以上ある形
  fs.writeFileSync(REQ, reqText.replace('延滞した会員には、延滞した日数の分だけ、貸出を止める。', '延滞した会員には、延滞した日数の分だけ、貸出を止める。\n延滞した会員には、延滞した日数の分だけ、貸出を止める。'));
  rerun();
  assert.ok(db.prepare('SELECT question FROM pending').all().some((x) => x.question.includes('同じ文の記載が 2 件以上ある形')));

  // 別の見出しへ移った形(文を少し変えた記載)と、文が同じまま移った記載(同じ番号のまま)
  fs.writeFileSync(REQ, reqText.replace('- 会員証をなくしたときは、再発行を受け付ける\n- 退会した会員の貸出の履歴は、1 年たったら消す\n', '').replace('延滞した会員には、延滞した日数の分だけ、貸出を止める。', '延滞した会員には、延滞した日数の分だけ、貸出を止める。\n\n## 移動\n\n- 退会した会員の貸出の履歴は、1 年たったら消すこと\n- 会員証をなくしたときは、再発行を受け付ける'));
  const c3 = rerun();
  assert.equal(c3.同じ仕様かの問い合わせの件数, 1);
  assert.ok(db.prepare('SELECT question FROM pending').all()[0].question.includes('別の見出しか別の文書へ移った形'));
  assert.equal(specOf('会員証をなくしたときは、再発行を受け付ける').spec_no, 'REQ-0005', '文が同じまま移った記載は、同じ番号のまま');
  db.close();

  // コマンドの終了コード
  const work = path.join(tmp, 'work');
  assert.equal(runScript('assign-spec-numbers.mjs', [work]).status, 1, '作業中の spec.db がないとき');
  assert.equal(runScript('assign-spec-numbers.mjs', []).status, 2);
  console.log('assign-spec-numbers.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
