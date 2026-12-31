#!/usr/bin/env node
// 目的: parse-sources.mjs が、文書を見出しの下の 1 文に、コードを関数に、テストをテストケースに切り、番号の書き方と指紋を付け、読めない拡張子を読めなかった資料に残して止まらず、要件が 0 件のとき、フォルダを読めないとき、引数の誤りのときの終了コードを持つことを確かめる
// 引数: なし
// 読むもの: ../parse-sources.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_READING, createLedger, fingerprint, openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { isSeparatorRow, parseDoc, parseSources, scanFunctions, scanTests } from '../../../共通/scripts/台帳の部品.mjs';
import { put, tmpDir, writeLoanSample } from './ledger-fixture.mjs';
import { test } from 'node:test';

// Ajv 一式を読む部品があるスキルのフォルダでだけ読む(共通部品の置き場には、形のファイルも部品もない)
const AJV_SKIP = fs.existsSync(new URL('../../../共通/scripts/tests/ajv-skip.mjs', import.meta.url)) ? (await import('../../../共通/scripts/tests/ajv-skip.mjs')).AJV_SKIP : false;

test('parse-sources の確かめ', { skip: AJV_SKIP }, async () => {
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '仕様台帳の検査.mjs');
const run = (...args) => spawnSync(process.execPath, [script, 'parse-sources', ...args], { encoding: 'utf8' });
const tmp = tmpDir('parse-sources-');
try {
  // 文書: 段落の 1 文、箇条書きの 1 項目、表の 1 行(見出しの行と区切りの行は除く)を記載にし、文書の番号を読む
  const doc = parseDoc(['# 機能 A', '', '## 節', '', '1 文目です。2 文目です。', '', '- R-05 箇条書きの項目', '  続きの行', '', '| 番号 | 中身 |', '|---|---|', '| B-02 | 表の行 |', '', '```', 'コードの囲みの中は除く。', '```', '', '<!-- 注釈 -->', '---', ''].join('\n'), DEFAULT_READING, 'x');
  assert.deepEqual(doc.map((e) => e.text), ['1 文目です。', '2 文目です。', 'R-05 箇条書きの項目 続きの行', 'B-02 | 表の行']);
  assert.deepEqual(doc.map((e) => e.doc_no), [null, null, 'R-05', 'B-02']);
  assert.equal(doc[0].line, 5);
  assert.equal(doc[0].heading, '機能 A > 節');
  assert.equal(doc[0].feature_name, '機能 A');
  assert.equal(doc[2].fp, fingerprint('R-05 箇条書きの項目 続きの行'), '続きの行を足した文の指紋');
  // 見出しの深さ 2 では、2 つ目の深さの見出しが機能の名前になる
  const d2 = parseDoc('# 文書\n\n## 機能 B\n\n文です。\n', { ...DEFAULT_READING, 見出しの深さ: 2 }, 'x');
  assert.equal(d2[0].feature_name, '機能 B');
  // 文書の番号の形は設定で変えられる
  const d3 = parseDoc('# 文書\n\n- 要求-7 文です。\n', { ...DEFAULT_READING, 文書の番号の形: '要求-[0-9]+' }, 'x');
  assert.equal(d3[0].doc_no, '要求-7');

  // コード: 関数の宣言、変数に入れた矢印関数、クラスのメソッドを関数 1 つとし、直前のコメントの番号を読む。関数の中の関数は、別の関数にしない
  const fns = scanFunctions([
    '// @impl DD-00001', 'export async function a(x) {', '  const inner = () => 1;', '  return inner();', '}', '',
    '/* @impl DD-00002, BD-0003 */', 'const b = (x: number): number => {', '  if (x) { return 1; }', '  return 2;', '};', '',
    'export const c = (y) => y + 1;', '',
    'class K {', '  private m(z: string): void {', '    log("}");', '  }', '  if (q) {', '  }', '}', '',
  ].join('\n'));
  assert.deepEqual(fns.map((f) => f.name), ['a', 'b', 'c', 'm']);
  assert.equal(fns[0].ref_raw, 'DD-00001');
  assert.equal(fns[1].ref_raw, 'DD-00002,BD-0003');
  assert.equal(fns[2].ref_raw, '');
  assert.equal(fns[3].line, 16);
  // 指紋は、16 進数の 16 字
  assert.match(fns[0].fp, /^[0-9a-f]{16}$/);
  assert.notEqual(fns[0].fp, scanFunctions('export async function a(x) {\n  return 2;\n}\n')[0].fp, '中身が違えば指紋も違う');
  assert.equal(scanFunctions('export async function a(x) {\n  return inner();\n}\n')[0].fp, scanFunctions('export async function a(x) {\n    return inner();\n}\n')[0].fp, '空白の違いは指紋に入らない');

  // テスト: test と it の名前と、名前の [番号] を読む。describe は数えない
  const ts = scanTests(["describe('群', () => {", "  it('[DD-00001] 一つ目', () => {", '    expect(1);', '  });', "  test('番号なし', () => { x(); });", '});', "test.skip('[BD-0002][REQ-0003] 二つ', () => {});", ''].join('\n'));
  assert.deepEqual(ts.map((t) => t.name), ['[DD-00001] 一つ目', '番号なし', '[BD-0002][REQ-0003] 二つ']);
  assert.deepEqual(ts.map((t) => t.ref_raw), ['DD-00001', '', 'BD-0002,REQ-0003']);

  // 小さい見本の全体
  const root = path.join(tmp, 'sample');
  writeLoanSample(root);
  const db = createLedger(path.join(tmp, 'a.db'));
  const c = parseSources(db, { docsDir: path.join(root, 'docs'), codeDir: path.join(root, 'src'), testsDir: path.join(root, 'tests'), reading: DEFAULT_READING });
  assert.deepEqual(c, { entries: 14, requirements: 7, functions: 3, tests: 4, unreadable: 2 });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM entry_now WHERE layer = '要件'").get().n, 7);
  // 落ちたときに見比べやすくするため、パスの順に並べる
  const sf = db.prepare('SELECT path, layer, status, reason FROM source_file ORDER BY path').all();
  const docx = sf.find((x) => x.path === 'docs/基本設計/画面一覧.docx');
  assert.equal(docx.status, '読めなかった');
  // 理由の文に、読めない拡張子の名前が出る
  assert.match(docx.reason, /\.docx は読めない/);
  assert.equal(sf.find((x) => x.path === 'src/legacy.py').status, '読めなかった');
  assert.equal(sf.filter((x) => x.status === '解析した').length, sf.length - 2, '読めない 2 件のほかは、解析した');
  assert.ok(sf.some((x) => x.layer === '単体テスト' && x.path === 'tests/unit/loan.test.ts'));
  // 期待の一覧と 1 件ずつ比べるため、行の順に並べる
  const syms = db.prepare('SELECT name, ref_raw FROM code_symbol ORDER BY line').all();
  assert.deepEqual(syms.map((s) => [s.name, s.ref_raw]), [['checkMember', 'P-01'], ['dueDate', 'P-02'], ['findBook', null]]);
  // 期待の一覧と 1 件ずつ比べるため、テストの鍵の順に並べる
  assert.deepEqual(db.prepare('SELECT level, ref_raw FROM test_case ORDER BY test_key').all().map((t) => `${t.level}:${t.ref_raw}`), ['総合:R-01', '結合:B-01', '単体:P-01', '単体:null']);
  // 続けて 2 回読んでも、今の回の行だけが残る
  parseSources(db, { docsDir: path.join(root, 'docs'), codeDir: path.join(root, 'src'), testsDir: path.join(root, 'tests'), reading: DEFAULT_READING });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM entry_now').get().n, 14);
  db.close();

  // 設定のフォルダの名前を変えると、そのフォルダを読む。node_modules/ は読まない
  put(root, 'docs/req/追加.md', '# 追加\n\n追加の要件です。\n');
  put(root, 'src/node_modules/dep/index.js', 'export function dep() {\n}\n');
  const cfg = put(tmp, 'cfg.json', JSON.stringify({ 文書のフォルダ: { 要件: 'req' } }));
  const w = path.join(tmp, 'work');
  const r1 = run(w, '--docs', path.join(root, 'docs'), '--code', path.join(root, 'src'), '--tests', path.join(root, 'tests'), '--config', cfg);
  assert.equal(r1.status, 0, r1.stderr);
  assert.deepEqual(JSON.parse(r1.stdout), { 文書の記載の件数: 8, 関数の件数: 3, テストケースの件数: 4, 読めなかった資料の件数: 2, 要件の記載の件数: 1 });
  const wdb = openLedger(path.join(w, 'spec.db'));
  assert.equal(wdb.prepare('SELECT COUNT(*) AS n FROM run').get().n, 1);
  assert.ok(JSON.parse(wdb.prepare('SELECT reading_config FROM run').get().reading_config).文書のフォルダ.要件 === 'req');
  wdb.close();

  // 前の回の spec.db があるときは、その写しに回を足す
  const w2 = path.join(tmp, 'work2');
  const r2 = run(w2, '--docs', path.join(root, 'docs'), '--code', path.join(root, 'src'), '--tests', path.join(root, 'tests'), '--prev', path.join(w, 'spec.db'), '--config', 'なし');
  assert.equal(r2.status, 0, r2.stderr);
  const db2 = openLedger(path.join(w2, 'spec.db'));
  assert.equal(db2.prepare('SELECT COUNT(*) AS n FROM run').get().n, 2);
  db2.close();

  // 前の回の spec.db がないのに、コードかテストに仕様の番号があるときは、終了コード 1 で場所と番号を出す。前の回があれば止めない
  for (const [name, rel, text] of [['code', 'src/n.ts', '// @impl DD-00001\nexport function n() {\n}\n'], ['test', 'tests/unit/n.test.ts', "test('[REQ-0001] n', () => {\n});\n"]]) {
    const nroot = path.join(tmp, `no-${name}`);
    put(nroot, 'docs/要件/a.md', '# a\n\n要件の文です。\n');
    fs.mkdirSync(path.join(nroot, 'src'), { recursive: true });
    fs.mkdirSync(path.join(nroot, 'tests'), { recursive: true });
    put(nroot, rel, text);
    const args = ['--docs', path.join(nroot, 'docs'), '--code', path.join(nroot, 'src'), '--tests', path.join(nroot, 'tests')];
    const stopped = run(path.join(tmp, `wn-${name}`), ...args);
    assert.equal(stopped.status, 1);
    assert.match(stopped.stderr, /理由: 前の回の spec\.db がないのに.*(DD-00001|REQ-0001)/);
    assert.match(stopped.stderr, /ユーザーが次にすること: /);
    const kept = run(path.join(tmp, `wp-${name}`), ...args, '--prev', path.join(w, 'spec.db'));
    assert.equal(kept.status, 0, kept.stderr);
  }
  // 要件が 0 件のときは終了コード 1 で、理由とユーザーが次にすることを出す
  const empty = path.join(tmp, 'empty');
  fs.mkdirSync(path.join(empty, 'docs', '基本設計'), { recursive: true });
  fs.mkdirSync(path.join(empty, 'src'));
  fs.mkdirSync(path.join(empty, 'tests'));
  const r3 = run(path.join(tmp, 'w3'), '--docs', path.join(empty, 'docs'), '--code', path.join(empty, 'src'), '--tests', path.join(empty, 'tests'));
  assert.equal(r3.status, 1);
  // 止まるときの文は、理由とユーザーが次にすることの両方を持つ
  assert.match(r3.stderr, /理由: 要件の記載が 0 件/);
  assert.match(r3.stderr, /ユーザーが次にすること: /);
  // フォルダを読めないとき
  const r4 = run(path.join(tmp, 'w4'), '--docs', path.join(tmp, 'ない'), '--code', path.join(root, 'src'), '--tests', path.join(root, 'tests'));
  assert.equal(r4.status, 1);
  // 理由の文が、足りないフォルダの種類を言う
  assert.match(r4.stderr, /理由: 設計の文書のフォルダ/);
  // 設定の形が違うとき
  const r5 = run(path.join(tmp, 'w5'), '--docs', path.join(root, 'docs'), '--code', path.join(root, 'src'), '--tests', path.join(root, 'tests'), '--config', put(tmp, 'bad.json', '{"見出しの深さ": 9}'));
  assert.equal(r5.status, 1);
  // 理由の文が、値の違う欄の名前を言う
  assert.match(r5.stderr, /見出しの深さ/);
  // 前の回の spec.db の版が違うとき
  const odb = createLedger(path.join(tmp, 'old.db'));
  odb.prepare("UPDATE db_meta SET value = '7' WHERE key = 'schema_version'").run();
  odb.close();
  const r6 = run(path.join(tmp, 'w6'), '--docs', path.join(root, 'docs'), '--code', path.join(root, 'src'), '--tests', path.join(root, 'tests'), '--prev', path.join(tmp, 'old.db'));
  assert.equal(r6.status, 1);
  // 理由の文が、前の回の spec.db の版が違うことを言う
  assert.match(r6.stderr, /版/);
  // 引数の誤り
  assert.equal(run().status, 2);
  assert.equal(run(w, '--docs', 'a').status, 2);
  assert.equal(run(w, '--ほか', 'a').status, 2);
  // 表の区切りの行が「:-:」「:--|--:」「-」の形でも、区切りの行と、そのすぐ上の見出しの行は記載にならず、データの行だけが記載になる
  for (const sep of ['|:-:|---|', '|:--|--:|', '|-|-|']) {
    const head = '| 番号 | 項目 |';
    const rows = parseDoc(['# 機能', '', head, sep, '| R-01 | 1 行目のデータ |', '| R-02 | 2 行目のデータ |', ''].join('\n'), DEFAULT_READING, 'f');
    assert.deepEqual(rows.map((e) => e.text), ['R-01 | 1 行目のデータ', 'R-02 | 2 行目のデータ'], `区切りの行 ${sep}`);
    assert.deepEqual(rows.map((e) => e.doc_no), ['R-01', 'R-02']);
  }
  // 区切りの行は、すべての欄が「前後の空白、あってもなくてもよい :、1 つ以上の -、あってもなくてもよい :」の行だけ。欄に文字がある行は、区切りの行にしない
  assert.equal(isSeparatorRow('| :-: | --- |'), true);
  assert.equal(isSeparatorRow('|-|'), true);
  assert.equal(isSeparatorRow('| - | 本文 |'), false);
  assert.equal(isSeparatorRow('| 番号 | 項目 |'), false);
  assert.equal(isSeparatorRow('|  |  |'), false);
  console.log('parse-sources.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
