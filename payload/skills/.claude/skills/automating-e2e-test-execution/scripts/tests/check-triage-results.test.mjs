#!/usr/bin/env node
// 目的: check-triage-results.mjs が、分類の案と直し方の案の JSON の形、選択肢、根拠の行の引用、ID、直すファイルの置き場と全文、追加する提案、仕分けの行の 11 の欄、案の間の食い違いを見分けるかを確かめる(step 5-2、5-8)
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-triage-results.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeIdCaseSet, writeMatch } from './case-fixture.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-triage-results.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-triage-results-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
// 例 1(注文の一覧と詳細): アプリのリポジトリの e2e のフォルダと、リポジトリの外の元のテストケースの JSON を作る。
const make = () => {
  const repo = fs.mkdtempSync(path.join(tmp, 'app-'));
  const e2e = path.join(repo, 'e2e');
  writeIdCaseSet(e2e, ['TC-003', 'TC-005']);
  w(path.join(e2e, 'cases', '結合', '結合-TC-003.e2e.ts'), "test('x', async ({ screen }) => {\n  await screen.getByRole('button', '取り消す').tap();\n  await screen.getByLabel('パスワード').fill('<パスワードの字>a');\n});\n");
  w(path.join(e2e, 'lib', 'fixtures.ts'), '// 雛形: なし なし\n// プロジェクトが持つ。スキルは上書きしない\nexport const orders = [];\n');
  w(path.join(repo, 'src', 'orders', 'cancel.ts'), "export const cancel = () => '受付';\n");
  return e2e;
};
const run = (mode, e2e, obj) => {
  const json = path.join(e2e, 'work', 'logs', `${mode}.json`);
  w(json, typeof obj === 'string' ? obj : JSON.stringify(obj));
  return spawnSync(process.execPath, [script, mode, e2e, json], { encoding: 'utf8' });
};
const EV = [{ file: 'cases/結合/結合-TC-003.e2e.ts', line: 2, quote: "getByRole('button', '取り消す')" }];
const PASS = { 操作する人: '通った', 事前データと場面: '通った', 手順のとおり: '通った', 確かめる文: '通った' };
const ROW = { ID: 'TC-003', 落ちた実行: 'work/results/all-1', 分類: 'コードの誤り', 原因: '「取り消す」のボタンが見つからない', '4 点の点検': { ...PASS, 手順のとおり: '外れた', 確かめる文: '見ていない' }, 根拠: EV, 提案: null, 変える前の確かめる文: null, 照らした期待結果の番号: null };

test('分類の案: 例 1 の正しい形(コードの誤りと、アプリの不具合の候補と、アプリのリポジトリからの根拠)は合格', () => {
  const e2e = make();
  const bug = { ...ROW, ID: 'TC-005', 分類: 'アプリの不具合', 原因: '状態が「受付」のまま', '4 点の点検': PASS, 根拠: [{ file: 'src/orders/cancel.ts', line: 1, quote: "'受付'" }] };
  const r = run('classify', e2e, { 工程: '結合', 行: [ROW, bug], 判定にかける行: ['TC-005'] });
  assert.equal(r.status, 0, r.stderr);
});

test('分類の案: 実在しない引用、選択肢にない分類、JSON にない ID、判定にかける行の食い違いを、直し方を添えて標準エラーに出す', () => {
  const e2e = make();
  const bad = { ...ROW, ID: 'TC-999', 分類: '不明', 根拠: [{ file: 'cases/結合/結合-TC-003.e2e.ts', line: 2, quote: 'ない字' }] };
  const r = run('classify', e2e, { 工程: '結合', 行: [bad], 判定にかける行: ['TC-999'] });
  assert.equal(r.status, 1);
  // 根拠の行が引用の字を持たないことが、直し方を添えて出ることを確かめる
  assert.match(r.stderr, /2 行目が、引用「ない字」を持たない\(直し方: /);
  // 決まっていない分類「不明」が出ることを確かめる
  assert.match(r.stderr, /分類「不明」が/);
  // 元のテストケースにない ID が出ることを確かめる
  assert.match(r.stderr, /ID「TC-999」が元のテストケースの JSON の欄「ID」にない/);
  // 判定にかける行の ID が、アプリの不具合の行と合わない外れを確かめる
  assert.match(r.stderr, /判定にかける行\(TC-999\)が、分類がアプリの不具合の行の ID\(なし\)と同じでない/);
  assert.equal(r.stdout, '');
  // 中止の表示に写す 2 行を、classify の文で、直す箇所の行のすべてを括弧に入れて出す。
  const err = r.stderr.trim().split('\n');
  assert.ok(err.at(-2).startsWith('理由: 分類の案が確かめに合わない(') && err.at(-2).includes('分類「不明」が') && err.at(-2).includes('判定にかける行(TC-999)'), r.stderr);
  assert.equal(err.at(-1), 'ユーザーが次にすること: 標準エラーの行が指す根拠のファイルか、場所のファイル `cases/結合/テストケースの場所.json` が指す元のテストケースの JSON を直してから、もう一度実行する。');
});

test('分類の案: 伏せた字「<パスワードの字>」を含む引用は、分けた部分が行にあれば合格し、確かめる文が外れた行は変える前の文と番号を求める', () => {
  const e2e = make();
  const masked = { ...ROW, 根拠: [{ file: 'cases/結合/結合-TC-003.e2e.ts', line: 3, quote: "fill('<パスワードの字>a')" }] };
  assert.equal(run('classify', e2e, { 工程: '結合', 行: [masked], 判定にかける行: [] }).status, 0);
  const r = run('classify', e2e, { 工程: '結合', 行: [{ ...ROW, '4 点の点検': { ...PASS, 確かめる文: '外れた' } }], 判定にかける行: [] });
  assert.equal(r.status, 1);
  // 外れた確かめる文に、直す前の文か期待結果の番号を求める行が出ることを確かめる
  assert.match(r.stderr, /変える前の確かめる文か、照らした期待結果の番号\(数字の字\)がない/);
});

// 仕分けの表の 11 列を欄に持つ仕分けの行を作る。
const TRIAGE = (o) => ({ ID: 'TC-005', 落ちた実行: 'work/results/all-1', 分類: '準備の不足', 原因: '注文の一覧が 0 件', '4 点の点検': '操作する人 通った、事前データと場面 外れた、手順のとおり 見ていない、確かめる文 見ていない', '判定(はいの数/人数)': 'なし', 根拠: 'lib/fixtures.ts:3', 直したファイル: 'lib/fixtures.ts', 直したか: 'はい', 変える前の確かめる文: 'なし', 変えた後の確かめる文: 'なし', ...o });
const FIXOK = { 工程: '結合', 直すファイル: [{ パス: 'lib/fixtures.ts', ID: ['TC-005'], 根拠: [{ file: 'lib/fixtures.ts', line: 3, quote: 'orders = []' }], 全文: '// 雛形: なし なし\n// プロジェクトが持つ。スキルは上書きしない\nexport const orders = [1, 2, 3];\n' }], 追加する提案: [], 改造した部品: [{ パス: 'lib/fixtures.ts', 何を調べて書いたか: '注文を 3 件作る fixture を追加した' }], 仕分けの行: [TRIAGE({})] };

test('直し方の案: 例 2(図書の貸し出しと返却の構成)の正しい形は合格し、置き場の外のパスと、改造した部品の抜けと、直したかの食い違いを出す', () => {
  const e2e = make();
  const ok = FIXOK;
  assert.equal(run('fix', e2e, ok).status, 0);
  const ng = { ...ok, 直すファイル: [...ok.直すファイル, { パス: 'lib/users.mjs', ID: ['TC-003'], 根拠: EV, 全文: 'x' }], 改造した部品: [], 仕分けの行: [TRIAGE({ ID: 'TC-003', 分類: 'アプリの不具合', 直したファイル: 'lib/fixtures.ts', 直したか: 'はい' })] };
  const r = run('fix', e2e, ng);
  assert.equal(r.status, 1);
  // 定義の置き場の外の lib/users.mjs が出ることを確かめる
  assert.match(r.stderr, /パス「lib\/users\.mjs」が、定義 assets\/e2e-layout\.json でこのスキルが作るか書き換える置き場にない/);
  // 直したプロジェクトの部品が改造した部品にない外れを確かめる
  assert.match(r.stderr, /プロジェクトの部品を直すのに、改造した部品にない/);
  // アプリの不具合の行を直した扱いにする外れを確かめる
  assert.match(r.stderr, /分類がアプリの不具合なのに、直したかが「はい」/);
  // 中止の表示に写す 2 行を、fix の文で出す。
  assert.match(r.stderr, /^理由: 直し方の案が確かめに合わない\(.*プロジェクトの部品を直すのに、改造した部品にない.*\)。$/m);
  // 「ユーザーが次にすること: 」の行が、根拠か元の JSON を直す指示を持つことを確かめる
  assert.match(r.stderr, /^ユーザーが次にすること: 標準エラーの行が指す根拠のファイルか、場所のファイル `cases\/結合\/テストケースの場所\.json` が指す元のテストケースの JSON を直してから、もう一度実行する。$/m);
  // 合格のときは、中止の 2 行を出さない。
  assert.equal(run('fix', e2e, ok).stderr, '');
});

test('直し方の案: .. を持つパス、名前の決まった置き場(lib/data.ts)、ほかの工程のテストのファイル、試しのファイルは、このスキルが書く置き場にしない', () => {
  const e2e = make();
  const row = (p) => ({ パス: p, ID: ['TC-003'], 根拠: EV, 全文: 'x\n' });
  for (const p of ['lib/services/../../../../etc/passwd', 'lib/data.ts', 'cases/単体/単体-TC-003.e2e.ts', 'cases/結合/試し-TC-003.e2e.ts']) {
    const r = run('fix', e2e, { 工程: '結合', 直すファイル: [row(p)], 追加する提案: [], 改造した部品: [], 仕分けの行: [] });
    assert.equal(r.status, 1, p);
    assert.ok(r.stderr.includes(`パス「${p}」が、定義 assets/e2e-layout.json でこのスキルが作るか書き換える置き場にない`), `${p}: ${r.stderr}`);
  }
  assert.equal(run('fix', e2e, { 工程: '結合', 直すファイル: [row('cases/結合/結合-TC-003.e2e.ts'), row('cases/結合/テストデータの計画.json')], 追加する提案: [], 改造した部品: [], 仕分けの行: [] }).status, 0);
});

test('直し方の案: 突き合わせと仕分けを直すファイルに持つ案と、ほかの書き換えてよい置き場(記録、準備情報)を直すファイルに持つ案は外れ', () => {
  const e2e = make();
  const row = (p) => ({ パス: p, ID: ['TC-003'], 根拠: EV, 全文: 'x\n' });
  for (const p of ['cases/結合/突き合わせ.json', 'cases/結合/仕分け.json']) {
    const r = run('fix', e2e, { 工程: '結合', 直すファイル: [row(p)], 追加する提案: [], 改造した部品: [], 仕分けの行: [] });
    assert.equal(r.status, 1, p);
    assert.ok(r.stderr.includes(`パス「${p}」は突き合わせか仕分けなので、直すファイルに入れられない`), `${p}: ${r.stderr}`);
  }
  for (const p of ['cases/結合/記録.json', 'info/準備情報.json']) {
    const r = run('fix', e2e, { 工程: '結合', 直すファイル: [row(p)], 追加する提案: [], 改造した部品: [], 仕分けの行: [] });
    assert.equal(r.status, 1, p);
    assert.ok(r.stderr.includes(`パス「${p}」が、テストのファイル、lib/ の部品、テストデータの計画のどれでもない`), `${p}: ${r.stderr}`);
  }
});

test('直し方の案: 全文のない直すファイル、欄の欠けた追加する提案と JSON にない ID、配列でない追加する提案、空の列を持つ仕分けの行を出す', () => {
  const e2e = make();
  const noText = { ...FIXOK, 直すファイル: [{ ...FIXOK.直すファイル[0], 全文: '' }] };
  let r = run('fix', e2e, noText);
  assert.equal(r.status, 1);
  // 空の全文が、直すファイルの番号とパスを持って出ることを確かめる
  assert.match(r.stderr, /直すファイル\[0\]\(lib\/fixtures\.ts\): 全文が空でない文字でない/);
  r = run('fix', e2e, { ...FIXOK, 追加する提案: [{ ID: 'TC-003', 元の文: '1. 押す。', 直す案: '', 根拠: 'a' }, { ID: 'TC-999', 元の文: 'a', 直す案: 'b', 根拠: 'c' }] });
  assert.equal(r.status, 1);
  // 追加する提案の空の直す案が出ることを確かめる
  assert.match(r.stderr, /追加する提案\[0\]\(TC-003\): 欄 直す案 が空でない文字でない/);
  // 追加する提案の、元にない ID が出ることを確かめる
  assert.match(r.stderr, /追加する提案\[1\]\(TC-999\): ID「TC-999」が元のテストケースの JSON の欄「ID」にない/);
  const { 追加する提案: _drop, ...noAdds } = FIXOK;
  r = run('fix', e2e, noAdds);
  assert.equal(r.status, 1);
  // 欄「追加する提案」のない案が配列の外れになることを確かめる
  assert.match(r.stderr, /欄「追加する提案」が配列でない/);
  r = run('fix', e2e, { ...FIXOK, 仕分けの行: [TRIAGE({ '判定(はいの数/人数)': '', 変えた後の確かめる文: undefined })] });
  assert.equal(r.status, 1);
  // 仕分けの行の空の欄と欠けた欄の名前が並んで出ることを確かめる
  assert.match(r.stderr, /仕分けの行\[0\]\(TC-005\): 欄 判定\(はいの数\/人数\)、変えた後の確かめる文 が空でない文字でない/);
  // 追加する提案が 4 つの欄を持ち、ID が JSON にあれば合格する。
  assert.equal(run('fix', e2e, { ...FIXOK, 追加する提案: [{ ID: 'TC-003', 元の文: '1. 押す。', 直す案: '1. 「取り消す」を押す。', 根拠: 'テストケースの手順を、この e2e の道具ではそのまま行えない(x)' }] }).status, 0);
});

test('分類の案: 順の違う引用と、1 字の引用と、分類に合わない提案と変える前の確かめる文と、数の型の番号を出す', () => {
  const e2e = make();
  const swapped = { ...ROW, 根拠: [{ file: 'cases/結合/結合-TC-003.e2e.ts', line: 2, quote: "'取り消す'<パスワードの字>getByRole" }] };
  const one = { ...ROW, 根拠: [{ file: 'cases/結合/結合-TC-003.e2e.ts', line: 2, quote: '(' }] };
  const extra = { ...ROW, 提案: 'でたらめ', 変える前の確かめる文: 'x' };
  const num = { ...ROW, '4 点の点検': { ...PASS, 確かめる文: '外れた' }, 変える前の確かめる文: "await expect(a).toHaveText('b')", 照らした期待結果の番号: 3 };
  const r = run('classify', e2e, { 工程: '結合', 行: [swapped, one, extra, num], 判定にかける行: [] });
  assert.equal(r.status, 1);
  // 伏せ字の入れ方が違う引用が、根拠の行にない外れになることを確かめる
  assert.match(r.stderr, /行\[0\].*引用「'取り消す'<パスワードの字>getByRole」を持たない/);
  // 括弧 1 字の引用も、行にない外れになることを確かめる
  assert.match(r.stderr, /行\[1\].*引用「\(」を持たない/);
  // null でない欄「提案」が外れになることを確かめる
  assert.match(r.stderr, /提案が null でない/);
  // 確かめる文が外れていないのに直す前の文がある外れを確かめる
  assert.match(r.stderr, /確かめる文が外れていないのに/);
  // 4 行目の期待結果の番号が数の型のとき、外れになることを確かめる
  assert.match(r.stderr, /行\[3\].*照らした期待結果の番号\(数字の字\)がない/);
});

test('元のテストケースの JSON がスキーマの形を満たさないときは、例外で終わらず、中止の 2 行を出す', () => {
  const e2e = make();
  const json = JSON.parse(fs.readFileSync(path.join(e2e, 'cases', '結合', 'テストケースの場所.json'), 'utf8'))['テストケースの JSON'];
  fs.writeFileSync(json, '{"工程":"結合"}');
  const r = run('classify', e2e, { 工程: '結合', 行: [ROW], 判定にかける行: [] });
  assert.equal(r.status, 2, r.stderr);
  // 元の JSON が形を満たさないとき、理由の行が呼び出しの誤りを持つことを確かめる
  assert.match(r.stderr, /^理由: 分類の案が確かめに合わない\(呼び出しの誤り: 場所のファイルか、それが指す元のテストケースの JSON を読めない/m);
});

test('呼び出しの誤りと、JSON でない結果は、終了コード 2 で標準エラーに出す', () => {
  const e2e = make();
  const a = spawnSync(process.execPath, [script, 'classify'], { encoding: 'utf8' });
  assert.equal(a.status, 2);
  // 引数が足りないとき、標準エラーが「呼び出しの誤り: 」で始まることを確かめる
  assert.match(a.stderr, /^呼び出しの誤り: /);
  // 中止の表示に写す 2 行を出す。工程を読む前なので、<工程> は埋めない。
  assert.match(a.stderr, /^理由: 分類の案が確かめに合わない\(呼び出しの誤り: 引数が足りないか、1 つ目が classify か fix でない\)。$/m);
  // 「ユーザーが次にすること: 」の行が、工程を埋めない場所のファイルのパスを持つことを確かめる
  assert.match(a.stderr, /^ユーザーが次にすること: .*`cases\/<工程>\/テストケースの場所\.json`/m);
  const b = run('classify', e2e, '{ 壊れた');
  assert.equal(b.status, 2);
  // 壊れた入力が JSON として読めないと出ることを確かめる
  assert.match(b.stderr, /JSON として読めない/);
  // 「理由: 」の行が、JSON として読めない誤りを括弧に持つことを確かめる
  assert.match(b.stderr, /^理由: 分類の案が確かめに合わない\(呼び出しの誤り: .*JSON として読めない.*\)。$/m);
  // 「ユーザーが次にすること: 」の行も出ることを確かめる
  assert.match(b.stderr, /^ユーザーが次にすること: /m);
});
