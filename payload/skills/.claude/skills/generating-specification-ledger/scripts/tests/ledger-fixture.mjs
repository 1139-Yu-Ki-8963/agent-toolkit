#!/usr/bin/env node
// 目的: 仕様の DB の部品とスキルのテストが使う見本を作る部品。小さい見本(貸出業務の文書、コード、テスト)を一時のフォルダに書く関数と、疎通の記号の全場合を持つ DB を作る関数を持つ
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: なし
// 書くもの: 呼び出し側が渡したフォルダの下の見本のファイルと、呼び出し側が渡したパスの spec.db と、渡された DB の行。環境変数 TMPDIR の下の一時フォルダ(プロセスが終わるときに消す)
// 終了コード: 0 は正常
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addEntryVersion, addRun, createLedger, featureId, fingerprint, insertSpec, nowIso } from '../../../共通/scripts/台帳の部品.mjs';
import { 直接か } from '../../../共通/scripts/shared/動作を選ぶ.mjs';

// 一時フォルダを作る。作ったフォルダは、プロセスが終わるときに消す
const made = [];
process.on('exit', () => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
export const tmpDir = (prefix) => { const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), prefix)); made.push(d); return d; };
export const put = (root, rel, text) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  return p;
};

// 小さい見本。文書は docs/、コードは src/、テストは tests/ の下に書く。番号は、初回の実行で、要件 REQ-0001 から 0007、基本設計 BD-0001 から 0004、詳細設計 DD-00001 から 00003 になる
export function writeLoanSample(root) {
  put(root, 'docs/要件/貸出業務.md', [
    '# 貸出業務の要件', '', '## 貸出', '',
    '| 番号 | 要件 | 備考 |', '|---|---|---|',
    '| R-01 | 会員は、本を 1 回に 5 冊まで借りられる | 会員証を使う |',
    '| R-02 | 貸出期間は 14 日とする | 祝日は数えない |',
    '| R-03 | 返却は、閉館時間外でも受け付ける | 返却箱を使う |',
    '| R-04 | 貸出の履歴を、会員が自分で見られる | 画面は別に決める |', '',
    '## 会員の扱い', '',
    '- 会員証をなくしたときは、再発行を受け付ける',
    '- 退会した会員の貸出の履歴は、1 年たったら消す', '',
    '延滞した会員には、延滞した日数の分だけ、貸出を止める。', '',
  ].join('\n'));
  put(root, 'docs/基本設計/貸出.md', [
    '# 貸出の基本設計', '', '## 貸出の受付', '',
    '| 番号 | 設計 | 根拠 |', '|---|---|---|',
    '| B-01 | 貸出の受付画面で、会員証と本のバーコードを読み取る | 根拠: R-01 |',
    '| B-02 | 貸出期限は、貸出日から 14 日後の日付とする | 根拠: R-02 |',
    '| B-03 | 貸出の履歴を、会員の画面に一覧で出す | 根拠: R-04 |', '',
    '## 会員証', '',
    '- 会員証の再発行は、窓口で本人確認をしてから受け付ける', '',
  ].join('\n'));
  put(root, 'docs/基本設計/画面一覧.docx', 'docx は読めない拡張子の見本\n');
  put(root, 'docs/詳細設計/貸出/貸出処理.md', [
    '# 貸出処理の詳細設計', '', '## 処理', '',
    '| 番号 | 処理 | 根拠 |', '|---|---|---|',
    '| P-01 | 会員証の番号から会員を引き、借りている冊数が 5 冊未満かを確かめる | 根拠: B-01 |',
    '| P-02 | 貸出日に 14 日を足した日付を、貸出期限として保存する | 根拠: B-02 |',
    '| P-03 | バーコードから本を引き、貸出中でないことを確かめる | 根拠: B-01 |', '',
  ].join('\n'));
  put(root, 'src/loan.ts', [
    '// 貸出の処理', '',
    '// @impl P-01',
    'export function checkMember(card: string): boolean {',
    '  const count = lookup(card);',
    '  return count < 5;',
    '}', '',
    '// @impl P-02',
    'export const dueDate = (day: Date): Date => {',
    '  const d = new Date(day);',
    '  d.setDate(d.getDate() + 14);',
    '  return d;',
    '};', '',
    'export function findBook(barcode: string) {',
    '  return { barcode };',
    '}', '',
  ].join('\n'));
  put(root, 'src/legacy.py', 'def legacy():\n    pass\n');
  put(root, 'tests/unit/loan.test.ts', [
    "import { test } from 'node:test';", '',
    "test('[P-01] 5 冊未満なら貸出できる', () => {", '  checkMember("A");', '});', '',
    "test('番号のない単体テスト', () => {", '  findBook("B");', '});', '',
  ].join('\n'));
  put(root, 'tests/integration/loan.test.ts', ["test('[B-01] 受付画面で貸出できる', () => {", '  run();', '});', ''].join('\n'));
  put(root, 'tests/e2e/loan.spec.ts', ["test('[R-01] 会員が本を借りられる', () => {", '  run();', '});', ''].join('\n'));
}

// どの工程にも読んだファイルがある状態にする(読んだファイルがない工程は、対象外になる)
export function addParsedSources(db) {
  for (const [p, l] of [['docs/要件.md', '要件'], ['docs/基本設計.md', '基本設計'], ['docs/詳細設計.md', '詳細設計'], ['src/a.ts', 'コード'], ['tests/u.test.ts', '単体テスト'], ['tests/i.test.ts', '結合テスト'], ['tests/e.test.ts', '総合テスト']]) db.prepare("INSERT INTO source_file(path, layer, status, lines, reason) VALUES(?, ?, '解析した', 10, NULL)").run(p, l);
}

// 疎通の印の全場合を持つ DB。要件ごとの、期待する 6 列の重さを返す
export function buildMarksScenario(file) {
  const db = createLedger(file);
  const run = addRun(db, '{}');
  const fa = featureId(db, '貸出');
  const fb = featureId(db, '返却');
  let line = 1;
  const spec = (layer, no, text, extra = {}) => {
    const e = { doc_no: extra.doc_no ?? null, feature: extra.feature ?? fa, doc: extra.doc ?? `docs/${layer}.md`, line: line++, heading: '見出し', text, fp: fingerprint(text) };
    insertSpec(db, layer, no, e, run);
    addEntryVersion(db, run, no, e);
    if (extra.status && extra.status !== '有効') db.prepare(layer === '要件' ? 'UPDATE requirement SET status = ? WHERE spec_no = ?' : layer === '基本設計' ? 'UPDATE basic_design SET status = ? WHERE spec_no = ?' : 'UPDATE detailed_design SET status = ? WHERE spec_no = ?').run(extra.status, no);
    return e.fp;
  };
  const fpOf = {};
  const rbl = (req, bd, o = {}) => db.prepare('INSERT INTO req_basic_link(req, bd, req_fp, bd_fp, origin, approval_id) VALUES(?, ?, ?, ?, ?, ?)').run(req, bd, o.reqFp ?? fpOf[req], o.bdFp ?? fpOf[bd], o.origin ?? '番号', o.approval ?? null);
  const bdl = (bd, dd, o = {}) => db.prepare('INSERT INTO basic_detail_link(bd, dd, bd_fp, dd_fp, origin, approval_id) VALUES(?, ?, ?, ?, ?, ?)').run(bd, dd, fpOf[bd], fpOf[dd], o.origin ?? '番号', null);
  const sym = (key, dd, fpWrong) => {
    const fp = fingerprint(key);
    db.prepare('INSERT INTO code_symbol(sym_key, file, line, name, fp, ref_raw, ref_no) VALUES(?, ?, ?, ?, ?, ?, ?)').run(key, 'src/a.ts', line++, key, fp, dd, dd);
    db.prepare('INSERT INTO detail_code_link(dd, sym_key, dd_fp, sym_fp, origin, approval_id) VALUES(?, ?, ?, ?, ?, ?)').run(dd, key, fpOf[dd], fpWrong ? 'x' : fp, '番号', null);
  };
  const test = (level, key, ref) => db.prepare('INSERT INTO test_case(test_key, level, file, line, name, fp, ref_raw, ref_no) VALUES(?, ?, ?, ?, ?, ?, ?, ?)').run(key, level, 't.ts', line++, key, fingerprint(key), ref, ref);
  const ndown = (no, layer, fp) => db.prepare('INSERT INTO no_downstream(no, layer, fp_at_approval, approved_by, approved_at, approval_id) VALUES(?, ?, ?, ?, ?, ?)').run(no, layer, fp, '鈴木', '2026-12-01', null);
  // 1: 6 列とも疎通あり
  for (const [l, no] of [['要件', 'REQ-0001'], ['基本設計', 'BD-0001'], ['詳細設計', 'DD-00001']]) fpOf[no] = spec(l, no, `${no} の文`);
  rbl('REQ-0001', 'BD-0001'); bdl('BD-0001', 'DD-00001'); sym('f1', 'DD-00001');
  test('単体', 'u1', 'DD-00001'); test('結合', 'i1', 'BD-0001'); test('総合', 'e1', 'REQ-0001');
  // 2: 基本設計への疎通がなく、承認もない
  fpOf['REQ-0002'] = spec('要件', 'REQ-0002', 'REQ-0002 の文', { feature: fb });
  // 3: 基本設計に書かないと承認済み。総合テストはある
  fpOf['REQ-0003'] = spec('要件', 'REQ-0003', 'REQ-0003 の文', { feature: fb });
  ndown('REQ-0003', '基本設計', fpOf['REQ-0003']); test('総合', 'e3', 'REQ-0003');
  // 4: 基本設計はあり、詳細設計がなく、承認もない。結合テストはある
  fpOf['REQ-0004'] = spec('要件', 'REQ-0004', 'REQ-0004 の文'); fpOf['BD-0002'] = spec('基本設計', 'BD-0002', 'BD-0002 の文');
  rbl('REQ-0004', 'BD-0002'); test('結合', 'i4', 'BD-0002');
  // 5: 基本設計はあり、詳細設計に書かないと承認済み
  fpOf['REQ-0005'] = spec('要件', 'REQ-0005', 'REQ-0005 の文'); fpOf['BD-0003'] = spec('基本設計', 'BD-0003', 'BD-0003 の文');
  rbl('REQ-0005', 'BD-0003'); ndown('BD-0003', '詳細設計', fpOf['BD-0003']); test('結合', 'i5', 'BD-0003');
  // 6: 詳細設計はあり、コードがなく、単体テストもない
  fpOf['REQ-0006'] = spec('要件', 'REQ-0006', 'REQ-0006 の文'); fpOf['BD-0004'] = spec('基本設計', 'BD-0004', 'BD-0004 の文'); fpOf['DD-00002'] = spec('詳細設計', 'DD-00002', 'DD-00002 の文');
  rbl('REQ-0006', 'BD-0004'); bdl('BD-0004', 'DD-00002'); test('結合', 'i6', 'BD-0004'); test('総合', 'e6', 'REQ-0006');
  // 7: 承認したあとに、基本設計の文が変わった(承認した指紋が今と違う)
  fpOf['REQ-0007'] = spec('要件', 'REQ-0007', 'REQ-0007 の文'); fpOf['BD-0005'] = spec('基本設計', 'BD-0005', 'BD-0005 の今の文'); fpOf['DD-00003'] = spec('詳細設計', 'DD-00003', 'DD-00003 の文');
  rbl('REQ-0007', 'BD-0005', { bdFp: fingerprint('BD-0005 の承認したときの文'), origin: '承認' }); bdl('BD-0005', 'DD-00003'); sym('f7', 'DD-00003');
  test('単体', 'u7', 'DD-00003'); test('結合', 'i7', 'BD-0005'); test('総合', 'e7', 'REQ-0007');
  // 8: 同じ仕様かの問い合わせ中(基本設計の列)。そのほかは疎通あり
  fpOf['REQ-0008'] = spec('要件', 'REQ-0008', 'REQ-0008 の文'); fpOf['BD-0006'] = spec('基本設計', 'BD-0006', 'BD-0006 の文'); fpOf['DD-00004'] = spec('詳細設計', 'DD-00004', 'DD-00004 の文');
  rbl('REQ-0008', 'BD-0006'); bdl('BD-0006', 'DD-00004'); sym('f8', 'DD-00004');
  test('単体', 'u8', 'DD-00004'); test('結合', 'i8', 'BD-0006'); test('総合', 'e8', 'REQ-0008');
  db.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('同じ仕様か', '基本設計', 'REQ-0008', 'BD-0006', NULL, '文が変わった基本設計と、同じ仕様か', '{}')").run();
  // 9: 文書から消えた要件(孤立)
  fpOf['REQ-0009'] = spec('要件', 'REQ-0009', 'REQ-0009 の文', { status: '削除' });
  // 10: 消えた基本設計につながる要件
  fpOf['REQ-0010'] = spec('要件', 'REQ-0010', 'REQ-0010 の文'); fpOf['BD-0007'] = spec('基本設計', 'BD-0007', 'BD-0007 の文', { status: '削除' });
  rbl('REQ-0010', 'BD-0007'); test('総合', 'e10', 'REQ-0010');
  // 11: 番号のない単体テストを、承認で DD-00005 につないだ(承認した指紋が今と同じ)。12: 同じつなぎで、テストの指紋が今と違う
  fpOf['REQ-0011'] = spec('要件', 'REQ-0011', 'REQ-0011 の文'); fpOf['BD-0008'] = spec('基本設計', 'BD-0008', 'BD-0008 の文'); fpOf['DD-00005'] = spec('詳細設計', 'DD-00005', 'DD-00005 の文');
  rbl('REQ-0011', 'BD-0008'); bdl('BD-0008', 'DD-00005'); sym('f11', 'DD-00005'); test('結合', 'i11', 'BD-0008'); test('総合', 'e11', 'REQ-0011');
  test('単体', 'u11', null);
  db.prepare("INSERT INTO test_link(spec_no, level, test_key, spec_fp, test_fp, origin, approval_id) VALUES('DD-00005', '単体', 'u11', ?, ?, '承認', NULL)").run(fpOf['DD-00005'], fingerprint('u11'));
  fpOf['REQ-0012'] = spec('要件', 'REQ-0012', 'REQ-0012 の文'); fpOf['BD-0009'] = spec('基本設計', 'BD-0009', 'BD-0009 の文'); fpOf['DD-00006'] = spec('詳細設計', 'DD-00006', 'DD-00006 の文');
  rbl('REQ-0012', 'BD-0009'); bdl('BD-0009', 'DD-00006'); sym('f12', 'DD-00006'); test('結合', 'i12', 'BD-0009'); test('総合', 'e12', 'REQ-0012');
  test('単体', 'u12', null);
  db.prepare("INSERT INTO test_link(spec_no, level, test_key, spec_fp, test_fp, origin, approval_id) VALUES('DD-00006', '単体', 'u12', ?, 'x', '承認', NULL)").run(fpOf['DD-00006']);
  db.prepare("INSERT INTO source_file(path, layer, status, lines, reason) VALUES('docs/基本設計/画面一覧.docx', '基本設計', '読めなかった', 0, '.docx は読めない')").run();
  addParsedSources(db);
  db.prepare("INSERT INTO code_symbol(sym_key, file, line, name, fp, ref_raw, ref_no) VALUES('src/b.ts::free', 'src/b.ts', 1, 'free', 'f', NULL, NULL)").run();
  const expected = {
    'REQ-0001': [1, 1, 1, 1, 1, 1],
    'REQ-0002': [4, 5, 5, 5, 5, 4],
    'REQ-0003': [0, 0, 0, 0, 0, 1],
    'REQ-0004': [1, 4, 5, 5, 1, 4],
    'REQ-0005': [1, 0, 0, 0, 1, 4],
    'REQ-0006': [1, 1, 4, 5, 1, 1],
    'REQ-0007': [3, 1, 1, 1, 1, 1],
    'REQ-0008': [2, 1, 1, 1, 1, 1],
    'REQ-0009': [4, 4, 4, 4, 4, 4],
    'REQ-0010': [4, 5, 5, 5, 5, 1],
    'REQ-0011': [1, 1, 1, 1, 1, 1],
    'REQ-0012': [1, 1, 1, 3, 1, 1],
  };
  return { db, expected, nowIso };
}

if (直接か(import.meta.url)) process.exit(0);
