#!/usr/bin/env node
// 目的: 合格の条件と、直しの種類ごとの動きを、架空の受注と返品の例で確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプト、assets のファイル、references の形のファイル、.tools/node_modules の Ajv
// 書くもの: 一時フォルダだけ
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { run } from '../run.mjs';
import { applyFixes, createDefinition } from '../definition.mjs';
import vm from 'node:vm';
import { F } from '../definition.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(p, 'utf8');
const voc = JSON.parse(read(path.join(SKILL, 'assets', '言葉の一覧.json')));
const DEF = '入力/入力の定義.json';
const SCREEN = '入力/入力の定義を確かめる.html';

const dirs = [];
const temp = () => { const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'def-')); dirs.push(d); return d; };
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

function project(change) {
  const dir = temp();
  // 資料は、定義のフォルダ(入力/)の下に置く
  fs.mkdirSync(path.join(dir, '入力', '資料', '返品'), { recursive: true });
  fs.writeFileSync(path.join(dir, '入力', '資料', '返品', '業務フロー.md'), '# 返品\n');
  const def = createDefinition(voc);
  def[F.folders]['業務の資料'] = '資料';
  def[F.mapping]['結合'][0]['資料'].push({ '種類': '業務の資料', 'パス': '{業務}/業務フロー.md' });
  change?.(def);
  fs.writeFileSync(path.join(dir, DEF), JSON.stringify(def));
  return dir;
}
const call = (dir, action, fixes) => run(action, DEF, fixes === undefined ? '' : JSON.stringify(fixes), dir);
const defOf = (dir) => JSON.parse(read(path.join(dir, DEF)));
const unchanged = (dir, fn) => {
  const before = read(path.join(dir, DEF));
  const result = fn();
  assert.equal(read(path.join(dir, DEF)), before);
  assert.equal(fs.existsSync(path.join(dir, SCREEN)), false);
  return result;
};
const text = (r) => r.lines.join('\n');

test('条件 1: 正しい定義を確かめると 0 で、何も書かない', { skip: AJV_SKIP }, () => {
  const dir = project();
  const r = unchanged(dir, () => call(dir, '確かめる'));
  assert.equal(r.code, 0, text(r));
});

test('条件 2: 情報の名前を 1 字変えると 1 で、名前が出る', { skip: AJV_SKIP }, () => {
  const dir = project((d) => { d[F.mapping]['結合'][0]['情報'] = '承認や画面遷移の経路x'; });
  const r = unchanged(dir, () => call(dir, '確かめる'));
  assert.equal(r.code, 1);
  assert.match(text(r), /承認や画面遷移の経路x/);
});

test('条件 3: 空の総合の行に資料を足すと、行ができて定義と画面が書かれる', { skip: AJV_SKIP }, () => {
  const dir = project((d) => { d[F.mapping]['総合'] = []; });
  const r = call(dir, '直す', [{ '直し': '資料を足す', '工程': '総合', '情報': '担い手', '種類': '業務の資料', 'パス': '返品/業務フロー.md', '見出し': '担い手' }]);
  assert.equal(r.code, 0, text(r));
  assert.deepEqual(defOf(dir)[F.mapping]['総合'], [{ '情報': '担い手', '資料': [{ '種類': '業務の資料', 'パス': '返品/業務フロー.md', '見出し': '担い手' }] }]);
  assert.ok(fs.existsSync(path.join(dir, SCREEN)));
});

test('条件 4: 受け付けない種類のフォルダは書けない', { skip: AJV_SKIP }, () => {
  const dir = project();
  const r = unchanged(dir, () => call(dir, '直す', [{ '直し': 'フォルダを書く', '種類': '画面設計', 'フォルダ': '資料' }]));
  assert.equal(r.code, 1);
  assert.match(text(r), /画面設計/);
});


test('条件 5: 一覧に無い決めごとは 1', { skip: AJV_SKIP }, () => {
  const dir = project();
  const r = unchanged(dir, () => call(dir, '直す', [{ '直し': '決めを替える', '工程': '結合', '決めごと': '無い決め', '決め': 'x' }]));
  assert.equal(r.code, 1);
});

test('外れは 1 回で全部出し、何も書かない', { skip: AJV_SKIP }, () => {
  const dir = project((d) => {
    d[F.mapping]['結合'][0]['資料'] = [
      { '種類': '業務の資料', 'パス': '../外.md' },
      { '種類': '業務の資料', 'パス': '返品\\業務フロー.md' },
      { '種類': '業務の資料', 'パス': '{拠点}/a.md' },
      { '種類': '業務の資料', 'パス': '返品/無い.md' },
    ];
    delete d[F.rules];
  });
  const r = unchanged(dir, () => call(dir, '確かめる'));
  for (const word of ['..', '「\\」', '{拠点}', '返品/無い.md', F.rules]) assert.ok(text(r).includes(word), word);
});

test('フォルダの無い種類は「確かめていない」', { skip: AJV_SKIP }, () => {
  const dir = project((d) => { d[F.mapping]['結合'][1]['資料'].push({ '種類': '詳細設計', 'パス': 'x.md' }); });
  const r = call(dir, '確かめる');
  assert.equal(r.code, 0, text(r));
  assert.match(text(r), /確かめていない/);
});

test('資料と備考とフォルダとパスの中の値の直し', { skip: AJV_SKIP }, () => {
  const dir = project();
  const row = { '工程': '結合', '情報': '承認や画面遷移の経路' };
  const r = call(dir, '直す', [
    { '直し': '備考を書く', ...row, '備考': 'メモ' },
    { '直し': '資料を消す', ...row, 'パス': '{業務}/業務フロー.md' },
    { '直し': 'パスの中の値を消す', '値': '{業務}' },
    { '直し': 'パスの中の値を足す', '値': '{拠点}', '決まり方': 'フォルダにあるものを全部' },
    { '直し': '種類を消す', '種類': '業務の資料' },
    { '直し': '備考を書く', ...row, '備考': '' },
  ]);
  assert.equal(r.code, 0, text(r));
  const d = defOf(dir);
  assert.deepEqual(d[F.mapping]['結合'][0], { '情報': '承認や画面遷移の経路', '資料': [] });
  assert.deepEqual(d[F.values], [{ '値': '{拠点}', '決まり方': 'フォルダにあるものを全部' }]);
  assert.deepEqual(d[F.folders], {});
});

test('拒む直し', { skip: AJV_SKIP }, () => {
  const row = { '工程': '結合', '情報': '承認や画面遷移の経路' };
  for (const fix of [
    { '直し': '資料を足す', ...row, '種類': '業務の資料', 'パス': '{業務}/業務フロー.md' },
    { '直し': '資料を消す', ...row, 'パス': '無い.md' },
    { '直し': '種類を消す', '種類': '業務の資料' },
    { '直し': 'パスの中の値を足す', '値': '{業務}', '決まり方': 'チャットで渡す' },
    { '直し': 'パスの中の値を消す', '値': '{業務}' },
    { '直し': '知らない' },
    { '直し': '__proto__' },
  ]) {
    const dir = project();
    const r = unchanged(dir, () => call(dir, '直す', [fix]));
    assert.equal(r.code, 1, JSON.stringify(fix));
  }
});

test('新しく作る: 作れて、2 回目は書き換えない', { skip: AJV_SKIP }, () => {
  const dir = temp();
  const r = call(dir, '新しく作る');
  assert.equal(r.code, 0, text(r));
  assert.deepEqual(defOf(dir)[F.values], [{ '値': '{業務}', '決まり方': 'チャットで渡す' }]);
  assert.equal(call(dir, '確かめる').code, 0);
  const before = read(path.join(dir, DEF));
  assert.equal(call(dir, '新しく作る').code, 1);
  assert.equal(read(path.join(dir, DEF)), before);
});

test('画面を作り直す: 定義は変えず HTML だけを書く。コマンドとしても動く', { skip: AJV_SKIP }, () => {
  const dir = project();
  const before = read(path.join(dir, DEF));
  // 隣のシナリオのスキルの有無で変わる「確かめていない」の行を除いて、結果の報告を比べる
  assert.equal(execFileSync('node', [path.join(SKILL, 'scripts', 'run.mjs'), '画面を作り直す', DEF], { cwd: dir, encoding: 'utf8' }).split('\n').filter((l) => !l.startsWith('確かめていない')).join('\n'), ['```text', 'すること: 画面を作り直す', `定義: ${DEF}`, '定義のフォルダ: 入力', '外れ: 0 件', `書いたファイル: ${SCREEN}`, '実行の終了コード: 0', '```', ''].join('\n'));
  assert.equal(read(path.join(dir, DEF)), before);
  const html = read(path.join(dir, SCREEN));
  // 外のファイルを読む書き方が、1 つも HTML に入っていないかを見る
  assert.doesNotMatch(html, /<(link|img|iframe)\b|<script[^>]+src=|@import|url\(|\bfetch\(/);
  // 画面に埋め込んだ script が、構文の誤りなく読めるかを見るために、中身を取り出す
  for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(code);
  const bad = spawnSync('node', [path.join(SKILL, 'scripts', 'run.mjs'), '消す', DEF], { cwd: dir });
  assert.equal(bad.status, 2);
});



test('新しく作るは、渡されたファイル名の場所に作る。無い定義は中止する', { skip: AJV_SKIP }, () => {
  const dir = temp();
  assert.throws(() => run('確かめる', '入力の定義.json', '', dir), /定義が無い/);
  assert.equal(run('新しく作る', '入力の定義.json', '', dir).code, 0);
  assert.ok(fs.existsSync(path.join(dir, '入力の定義.json')));
});

test('資料のフォルダの相対パスは、定義のファイルがあるフォルダから数え、条件の表と新しい 2 つの情報を持つ定義が外れ 0 件になる', { skip: AJV_SKIP }, () => {
  const dir = temp();
  fs.mkdirSync(path.join(dir, '入力', '資料'), { recursive: true });
  fs.writeFileSync(path.join(dir, '入力', '資料', '返品.md'), '# 返品\n');
  const def = createDefinition(voc);
  def['チャットで渡す情報'] = def['チャットで渡す情報'].filter((c) => c['必須']);
  assert.deepEqual(def['チャットで渡す情報'].map((c) => c['情報']), ['業務の名前', '工程', 'この定義のファイル', '出力先のフォルダ']);
  def[F.folders]['業務の資料'] = '資料';
  for (const phase of ['結合', '総合']) for (const name of ['画面の項目と操作の名前', '状態の値']) def[F.mapping][phase].find((r) => r['情報'] === name)['資料'].push({ '種類': '業務の資料', 'パス': '返品.md' });
  fs.writeFileSync(path.join(dir, DEF), JSON.stringify(def));
  const r = run('確かめる', DEF, '', dir);
  assert.equal(r.code, 0, text(r));
});

const RUN = path.join(SKILL, 'scripts', 'run.mjs');
test('直しはファイルから読み、同じ中身のときは 3、直しがないときは 2 で終わる', { skip: AJV_SKIP }, () => {
  const dir = project();
  const fixFile = path.join(temp(), '直し.json');
  const cli = (...args) => spawnSync('node', [RUN, ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(cli('直す', DEF).status, 2, '直しの引数がない');
  assert.equal(cli('確かめる', DEF, '--fixes', fixFile).status, 2, '直すでないときの --fixes');
  fs.writeFileSync(fixFile, 'x');
  const none = cli('直す', DEF, '--fixes', fixFile);
  assert.equal(none.status, 2);
  // 1 行目が理由で、次の行がユーザーのすることかを見る
  assert.match(none.stderr, /^理由: 直しがないか、JSON の配列でない\nユーザーが次にすること: /);
  fs.writeFileSync(fixFile, JSON.stringify([{ '直し': '備考を書く', '工程': '結合', '情報': '状態の値', '備考': "it's \"メモ\"" }]));
  const fixed = cli('直す', DEF, '--fixes', fixFile);
  assert.equal(fixed.status, 0, fixed.stderr);
  assert.ok(fixed.stdout.includes(`書いたファイル: ${DEF}、${SCREEN}\n`));
  assert.equal(defOf(dir)[F.mapping]['結合'].find((r) => r['情報'] === '状態の値')['備考'], "it's \"メモ\"");
  const again = cli('直す', DEF, '--fixes', fixFile);
  assert.equal(again.status, 3);
  assert.ok(again.stdout.includes(`書いたファイル: なし\n中身が同じで書かなかったファイル: ${DEF}、${SCREEN}\n実行の終了コード: 3\n`));
});

test('形にない欄と空の備考は外れになり、validate の外れと一緒に、同じ所を 2 回言わずに出る', { skip: AJV_SKIP }, () => {
  const extra = project((d) => { d[F.mapping]['結合'][0]['メモ'] = 'x'; d[F.mapping]['結合'][1]['情報'] = '無い名前'; });
  const r = unchanged(extra, () => call(extra, '確かめる'));
  assert.equal(r.code, 1);
  assert.match(text(r), /外れ: 2 件/);
  assert.match(text(r), /メモ: 形にない欄がある/);
  const empty = project((d) => { d[F.mapping]['結合'][0]['備考'] = ''; });
  assert.match(text(unchanged(empty, () => call(empty, '確かめる'))), /備考: 文字列が 1 文字未満/);
});

test('新しく作るは、中身の違う確認の画面があると、何も書かない', { skip: AJV_SKIP }, () => {
  const dir = temp();
  fs.writeFileSync(path.join(dir, '入力の定義を確かめる.html'), '別の定義の画面');
  const r = run('新しく作る', '入力の定義.json', '', dir);
  assert.equal(r.code, 1);
  assert.match(text(r), /中身の違う確認の画面がすでにある/);
  assert.deepEqual(fs.readdirSync(dir), ['入力の定義を確かめる.html']);
  assert.equal(read(path.join(dir, '入力の定義を確かめる.html')), '別の定義の画面');
});

test('資料の型が違う定義は、「直す」でも外れの場所と直し方を言い、何も書かない', { skip: AJV_SKIP }, () => {
  const dir = project((d) => { d[F.mapping]['結合'][0]['資料'] = '返品/業務フロー.md'; });
  const r = unchanged(dir, () => call(dir, '直す', [{ '直し': '資料を足す', '工程': '結合', '情報': '承認や画面遷移の経路', '種類': '業務の資料', 'パス': '返品/業務フロー.md' }]));
  assert.equal(r.code, 1);
  // 外れの行が、場所と直し方の両方を持つかを見る
  assert.match(text(r), /結合\/0\/資料: .*直し方: /);
});

test('外れのすべての行が、直し方を持つ', { skip: AJV_SKIP }, () => {
  const dir = project((d) => {
    d[F.chat] = [{ '情報': '無い情報', '必須': true }];
    d[F.values] = [{ '値': '拠点', '決まり方': 'x' }];
    d[F.rules] = { '結合': [{ '決めごと': '無い決め', '値': 'x' }], '単体': [] };
    d[F.mapping]['結合'][0]['資料'] = [{ '種類': '画面設計', 'パス': '/a\\..' }, { '種類': '業務の資料', 'パス': '返品/無い.md' }];
  });
  const rows = call(dir, '確かめる').lines.filter((l) => l.startsWith('- '));
  assert.ok(rows.length >= 8, rows.join('\n'));
  for (const row of rows) assert.ok(row.includes('直し方: '), row);
});

test('同じパスの資料は「種類」で 1 件に決まり、種類まで同じ重複は 1 件だけ消える', { skip: AJV_SKIP }, () => {
  const doc = (kind) => ({ '種類': kind, 'パス': '返品/業務フロー.md' });
  const fix = { '直し': '資料を消す', '工程': '結合', '情報': '承認や画面遷移の経路', 'パス': '返品/業務フロー.md' };
  const def = JSON.parse(read(path.join(project(), DEF)));
  const apply = (docs, f) => { const d = structuredClone(def); d[F.mapping]['結合'][0]['資料'] = docs; const r = applyFixes(d, [f], voc); return [r.errors.length, r.def[F.mapping]['結合'][0]['資料']]; };
  const two = [doc('業務の資料'), doc('詳細設計')];
  assert.deepEqual(apply(two, fix), [1, two]);
  assert.deepEqual(apply(two, { ...fix, '種類': '詳細設計' }), [0, [doc('業務の資料')]]);
  assert.deepEqual(apply([doc('業務の資料'), doc('業務の資料')], fix), [0, [doc('業務の資料')]]);
});

test('壊れた欄と、無い欄と、形にない欄は、直し「欄を作り直す」で直る', { skip: AJV_SKIP }, () => {
  const cases = [[F.chat, [{ '情報': '無い情報', '必須': true }]], [F.chat, [{ '情報': '工程', '必須': 'はい' }]], [F.folders, []], [F.mapping, 'x'], [F.rules, undefined], ['メモ', 'x']];
  for (const [field, broken] of cases) {
    const dir = project((d) => { d[field] = broken; });
    const before = call(dir, '確かめる');
    assert.equal(before.code, 1);
    assert.ok(text(before).includes(`{"直し":"欄を作り直す","欄":"${field}"}`), text(before));
    const r = call(dir, '直す', [{ '直し': '欄を作り直す', '欄': field }]);
    assert.equal(r.code, 0, text(r));
    assert.equal(call(dir, '確かめる').code, 0);
  }
});

test('リンクを通ったパスで実行しても、確かめが動く', { skip: AJV_SKIP }, () => {
  // スキルのフォルダへのリンクから ../../共通 をたどると、字の計算でリンクの隣になるので、スキルの置き場ごとリンクする
  const skills = path.join(temp(), 'リンク');
  fs.symlinkSync(path.join(SKILL, '..'), skills, 'dir');
  const link = path.join(skills, path.basename(path.resolve(SKILL)));
  for (const [name, args, code] of [['run', [], 2], ['make-sample', [], 2]])
    assert.equal(spawnSync('node', [path.join(link, 'scripts', name + '.mjs'), ...args]).status, code, name);
  for (const args of [['決まり/find-definition.sql'], ['決まり/言葉の一覧.sql', '--無い引数']]) assert.equal(spawnSync('node', [path.join(link, 'scripts', '../../共通/scripts/shared', '書き出す.mjs'), ...args]).status, 2, args[0]);
});

test('オブジェクトでない定義は、「直す」でも例外にならず、直し方を言う', { skip: AJV_SKIP }, () => {
  for (const broken of ['null', '[]', '"x"']) {
    const dir = project();
    fs.writeFileSync(path.join(dir, DEF), broken);
    const r = unchanged(dir, () => call(dir, '直す', [{ '直し': '欄を作り直す', '欄': F.chat }]));
    assert.equal(r.code, 1);
    // 外れの行が、起きたことと直し方の両方を持つかを見る
    assert.match(text(r), /オブジェクトでない。直し方: 別のパスで/);
  }
});

test('外れの行が案内する直しを渡すと、壊れた所だけが消えて、確かめに通る', { skip: AJV_SKIP }, () => {
  const good = { '種類': '業務の資料', 'パス': '返品/業務フロー.md' };
  const row = (d) => d[F.mapping]['結合'][0];
  const cases = {
    '備考が数': (d) => { row(d)['備考'] = 5; },
    '備考が空': (d) => { row(d)['備考'] = ''; },
    '形にない欄': (d) => { row(d)['メモ'] = 'x'; },
    '資料が並びでない': (d) => { row(d)['資料'] = 'x'; },
    '資料の行に種類が無い': (d) => { row(d)['資料'].push({ 'パス': 'a.md' }); },
    '資料の行の形にない欄': (d) => { row(d)['資料'].push({ ...good, 'パス': '返品/別.md', 'メモ': 'x' }); },
    '見出しが数': (d) => { row(d)['資料'].push({ ...good, 'パス': '返品/画面.md', '見出し': 1 }); },
    '受け付けない種類の資料': (d) => { row(d)['資料'].push({ '種類': '画面設計', 'パス': 'a.md' }); },
    '決まらないパス': (d) => { row(d)['資料'].push({ ...good, 'パス': '../外.md' }, { ...good, 'パス': 'a\\b.md' }, { ...good, 'パス': '/a.md' }, { ...good, 'パス': '{}/a.md' }); },
    '無い情報の名前': (d) => { d[F.mapping]['結合'].push({ '情報': '無い情報', '資料': [] }); },
    '行がオブジェクトでない': (d) => { d[F.mapping]['結合'].push('x', null); },
    '無い工程': (d) => { d[F.mapping]['単体'] = []; d[F.rules]['単体'] = 'x'; },
    '受け付けない種類のフォルダ': (d) => { d[F.folders]['画面設計'] = 'a'; },
    'フォルダが数': (d) => { d[F.folders]['詳細設計'] = 1; },
    '値の行の誤り': (d) => { d[F.values].push({ '値': '拠点', '決まり方': 'x' }, { ...d[F.values][0] }, 'x', { '値': '{拠点}', '決まり方': 'x' }); },
    '決めごとの行の誤り': (d) => { d[F.rules]['結合'].push({ '決めごと': '無い決め', '値': 'x' }, { '決めごと': voc['決めごと']['結合'][0]['名前'], '値': voc['決めごと']['結合'][0]['選べる値'][0], '根拠': 1 }); },
  };
  for (const [name, breakIt] of Object.entries(cases)) {
    const dir = project((d) => { d[F.mapping]['結合'][1]['備考'] = '残す備考'; d[F.mapping]['総合'][0]['資料'] = [good]; breakIt(d); });
    const before = call(dir, '確かめる');
    assert.equal(before.code, 1, name);
    // 外れの行から、案内された直しの JSON を取り出す
    const fixes = before.lines.filter((l) => l.startsWith('- ')).flatMap((l) => { const m = l.match(/\{"直し":[^}]*(?:\{\})?[^}]*\}/); assert.ok(m, l); return JSON.parse(m[0]); });
    const r = call(dir, '直す', fixes);
    assert.equal(r.code, 0, name + '\n' + text(before) + '\n' + text(r));
    assert.match(text(r), /消した中身: /, name);
    const after = defOf(dir);
    assert.equal(after[F.mapping]['結合'].find((x) => x['情報'] === voc['求める情報']['結合'][1]['名前'])['備考'], '残す備考', name);
    assert.deepEqual(after[F.mapping]['総合'][0]['資料'], [good], name);
    assert.equal(call(dir, '確かめる').code, 0, name);
  }
});

test('使われている値の決まり方は、場所を消す直しと足す直しを一緒に渡すと直る', { skip: AJV_SKIP }, () => {
  const dir = project((d) => { d[F.values] = [{ '値': '{業務}', '決まり方': 'x' }]; d[F.mapping]['結合'][0]['資料'] = [{ '種類': '業務の資料', 'パス': '{業務}/業務フロー.md' }]; });
  const r = call(dir, '直す', [{ '直し': 'パスの中の値を足す', '値': '{業務}', '決まり方': 'チャットで渡す' }, { '直し': '場所を消す', '場所': '/' + F.values + '/0' }]);
  assert.equal(r.code, 0, text(r));
  assert.deepEqual(defOf(dir)[F.values], [{ '値': '{業務}', '決まり方': 'チャットで渡す' }]);
  const other = project();
  assert.equal(unchanged(other, () => call(other, '直す', [{ '直し': '場所を消す', '場所': '/' + F.values + '/9' }])).code, 1);
});

test('形に合わない直しは、何件目のどの欄かを言い、正しい直しが一緒でも何も書かない', { skip: AJV_SKIP }, () => {
  const good = { '直し': 'フォルダを書く', '種類': '詳細設計', 'フォルダ': 'b' };
  const add = { '直し': '資料を足す', '工程': '結合', '情報': '承認や画面遷移の経路', '種類': '業務の資料', 'パス': 'a.md' };
  const cases = [
    [1, '知らない直し'], [null, '知らない直し'], [[], '知らない直し'], [{}, '知らない直し'], [{ '直し': ['資料を足す'] }, '知らない直し'], [{ '直し': 'toString' }, '知らない直し'],
    [{ '直し': '場所を消す' }, '場所: 必須の欄がない'], [{ '直し': '場所を消す', '場所': {} }, '場所: 値の型が'], [{ '直し': '場所を消す', '場所': '' }, '場所: 文字列が 1 文字未満'], [{ '直し': '場所を消す', '場所': '/資料のフォルダ/業務の資料', '余分': 1 }, '余分: 形にない欄'],
    [{ '直し': '欄を作り直す', '欄': 5 }, '欄: 値の型が'],
    [{ ...add, '工程': '単体' }, '工程「単体」は選べない'], [{ ...add, '種類': '画面設計' }, '種類「画面設計」は選べない'], [{ ...add, 'パス': 1 }, 'パス: 値の型が'], [{ ...add, '見出し': 1 }, '見出し: 値の型が'],
  ];
  for (const [fix, says] of cases) {
    const dir = project();
    const r = unchanged(dir, () => call(dir, '直す', [good, fix]));
    assert.equal(r.code, 1, JSON.stringify(fix));
    const rows = r.lines.filter((l) => l.startsWith('- '));
    assert.equal(rows.length, 1, JSON.stringify(fix) + '\n' + rows.join('\n'));
    assert.ok(rows[0].startsWith('- 直しの 2 件目') && rows[0].includes(says) && rows[0].includes('直し方: '), rows[0]);
  }
  const dir = project();
  assert.equal(unchanged(dir, () => call(dir, '直す', [])).code, 1);
});
