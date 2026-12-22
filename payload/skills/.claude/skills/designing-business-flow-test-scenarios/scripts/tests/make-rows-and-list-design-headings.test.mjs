#!/usr/bin/env node
// 目的: 同じ名前の見出しが 1 行ずつ残ること、業務の指定と詳細設計のフォルダの読み方、領域のページ、詳細設計の見出しの一覧、番号と分類から作る行の表を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../ の各スクリプト、受注の見本/部分-結合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const require = createRequire(import.meta.url);
const { takeBusiness } = require('../take-business.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.join(here, '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'scope-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (rel, text) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof text === 'string' ? text : JSON.stringify(text)); return f; };
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const node = (script, args, cwd = tmp) => spawnSync(process.execPath, [path.join(scripts, script), ...args], { encoding: 'utf8', cwd, env: { ...process.env, SKILL_ROW_CHECK_LOG: path.join(tmp, '記録.jsonl') } });
const ask = (text, ...answers) => JSON.parse(node('read-request.mjs', [tmp, text, ...answers.flatMap((a) => ['--answer', a])]).stdout);

// ---------- 業務の指定 ----------
put('資料/受注の業務フロー.md', '# 受注の業務フロー\n');

test('依頼の「<業務>の<工程>テストの」から業務を読み、尋ねない', () => {
  const r = ask('資料/ から返品の結合テストのシナリオを作って');
  assert.deepEqual(r['業務の指定'], ['返品']);
  assert.deepEqual(r['足りない項目'], []);
});
test('資料がフォルダで業務が読めないときは、足りない項目に業務の指定を挙げる', () => {
  assert.deepEqual(ask('資料/ から結合テストのシナリオを作って')['足りない項目'], ['業務の指定']);
  assert.deepEqual(ask('このフォルダの結合テストのシナリオを作って。資料は 資料/')['足りない項目'], ['業務の指定']);
});
test('「すべて」と書いたときは、業務の指定が空で、尋ねない', () => {
  for (const r of [ask('資料/ からすべての結合テストのシナリオを作って'), ask('資料/ から結合テストのシナリオを作って', 'すべてでお願いします')]) {
    assert.deepEqual(r['業務の指定'], []);
    assert.deepEqual(r['足りない項目'], []);
  }
  assert.deepEqual(ask('資料/ をすべて読んで結合テストのシナリオを作って')['足りない項目'], ['業務の指定']);
});
test('ファイルを直接渡したときは、業務を尋ねない', () => {
  const r = ask('資料/受注の業務フロー.md から結合テストのシナリオを作って', '候補 1');
  assert.deepEqual(r['業務の指定'], []);
  assert.deepEqual(r['足りない項目'], []);
});
test('回答で業務を受ける(名前だけの回答と、2 回目の回答)', () => {
  assert.deepEqual(ask('資料/ から結合テストのシナリオを作って', '返品と出荷です')['業務の指定'], ['返品', '出荷']);
  const first = ask('結合テストのシナリオを作って', '資料/ です');
  assert.deepEqual(first['足りない項目'], ['業務の指定']);
  const second = ask('結合テストのシナリオを作って', '資料/ です', '返品');
  assert.deepEqual(second['業務の指定'], ['返品']);
  assert.deepEqual(second['足りない項目'], []);
});

// ---------- 詳細設計という名前のフォルダ ----------
test('最後の名前に「詳細設計」を持つパスは詳細設計の資料にする。業務の資料が残らないときは業務の資料のままにする', () => {
  const two = ask('資料は docs/業務 と docs/詳細設計/ にあります。返品の結合テスト');
  assert.deepEqual(two['業務の資料のパス'], ['docs/業務']);
  assert.deepEqual(two['詳細設計の資料のパス'], ['docs/詳細設計/']);
  const one = ask('資料は docs/詳細設計/ にあります。返品の結合テスト');
  assert.deepEqual(one['業務の資料のパス'], ['docs/詳細設計/']);
  assert.deepEqual(one['詳細設計の資料のパス'], []);
});

// ---------- 領域のページ ----------
test('領域のページは残し、業務の語が 2 回以下の同じ名前のファイルは残さない。業務のページがないときは、残すファイルの見出しを落とさない', () => {
  put('域/流れ/返品管理/返品.md', '# 返品\n\n## 流れ\n本文\n');
  put('域/決まり/返品管理.md', '# 返品管理\n\n返品を受ける。返品を戻す。返品を閉じる。\n');
  put('域/古い/返品管理.txt', '# 古い決まり\n\n返品を受ける。返品を戻す。\n');
  const names = (args) => JSON.parse(node('make-toc.mjs', args).stdout)['ファイル'].map((f) => path.relative(tmp, f['パス']).split(path.sep).join('/')).sort();
  assert.deepEqual(names(['--business', '返品', path.join(tmp, '域')]), ['域/決まり/返品管理.md', '域/流れ/返品管理/返品.md']);
  put('頁なし/共通.md', '# 共通\n\n## 出荷の連絡\n本文\n\n## 在庫の引き当て\n本文\n');
  const toc = JSON.parse(node('make-toc.mjs', ['--business', '出荷', path.join(tmp, '頁なし')]).stdout);
  assert.deepEqual(toc['ファイル'][0]['見出し'].map((h) => h['名前']), ['共通', '出荷の連絡', '在庫の引き当て']);
});

// ---------- 業務の名前とドメイン ----------
test('指定が 1 つなら出典が別の名前のページでも指定の名前になり、数字で始まるフォルダはドメインにしない', () => {
  const a = put('名/01-手順/販売/受注の業務フロー.md', '# 受注の業務フロー\n\n## 流れ\n本文\n');
  const b = put('名/02-決まり/共通.md', '# 共通\n');
  const r = takeBusiness(tmp, { ファイル: a, 見出し: '流れ', 行の範囲: '3-4' }, [a, b], ['返品']);
  assert.equal(r['業務'], '返品');
  assert.equal(r['ドメイン'], '販売');
  assert.equal(takeBusiness(tmp, { ファイル: b, 見出し: '共通', 行の範囲: '1' }, [a, b])['ドメイン'], '');
});

// ---------- 詳細設計の見出し ----------
test('list-design-headings.mjs は、承認の経路と外部との連携の見出しだけを、その順に出す', () => {
  put('設/01-連携.md', '# 返品の設計\n\n## 倉庫との連携\n本文\n\n## 画面の項目\n本文\n');
  put('設/02-経路.md', '# 返品の経路\n\n## 差戻しの扱い\n本文\n\n## 変更履歴\n本文\n');
  const r = node('list-design-headings.mjs', [path.join(tmp, '設')]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n').map((l) => [l.split('\t')[0], l.split('\t')[3]]), [['承認の経路', '差戻しの扱い'], ['外部との連携', '倉庫との連携']]);
  assert.equal(node('list-design-headings.mjs', [path.join(tmp, '無い')]).status, 1);
  assert.equal(node('list-design-headings.mjs', []).status, 2);
});

// ---------- 行の表 ----------
test('make-rows.mjs は、番号と分類から行の表を作り(原文は写す)、check-rows.mjs に通る。分類のない行があると外れる', () => {
  put('行/返品.md', '## 流れ\n\n- 締め日を過ぎた返品は、返金にする。[返金](条件.md)\n- 受注を取り消す。\n');
  put('行/条件.md', '返金は翌月にする。\n');
  put('行/束の一覧.json', [{ 部分の番号: 2, 見出し: [{ ファイル: '返品.md', 見出し: '流れ', 行の範囲: '1-4', 行の数: 4 }] }]);
  const dir = path.join(tmp, '行');
  const run = (s) => node(s, [dir, '2'], dir);
  assert.equal(run('extract-rows.mjs').status, 0);
  const row = (n) => ({ 番号: n, 分類: ['どれでもない'], どれでもない: { 理由: '見本' } });
  put('行/束-2-行の分類.json', { 行: [row(1), row(2)], 足す行: [{ ファイル: '条件.md', 行番号: 1, 分類: ['結果'], 結果: { 名前: '返金' } }] });
  const ok = run('make-rows.mjs');
  assert.equal(ok.status, 0, ok.stderr);
  const rows = read(path.join(dir, '束-2-行の表.json'))['行'];
  assert.equal(rows[1]['原文'], '- 受注を取り消す。');
  assert.equal(rows[2]['原文'], '返金は翌月にする。');
  assert.equal(rows[2]['足した'], true);
  const checked = run('check-rows.mjs');
  assert.equal(checked.status, 0, checked.stderr);
  fs.rmSync(path.join(dir, '束-2-行の表.json'));
  put('行/束-2-行の分類.json', { 行: [row(1)] });
  const bad = run('make-rows.mjs');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /番号 2\(返品\.md:4\): 分類がない/);
  assert.ok(!fs.existsSync(path.join(dir, '束-2-行の表.json')));
});

// ---------- 同じ名前の見出し ----------
const heading = (range, kind = '範囲') => ({ ファイル: '返品.md', 見出し: '流れ', 行の範囲: range, 分け方: kind, 決め手になった文: '- 返品を受ける。' });

test('write-scenarios-json.js は、同じ名前の見出しを 1 行ずつ行の順に持ち、流し直すと読んだファイルの行を置き換える。行の範囲のない前の回の行が残るときは止まる', { skip: AJV_SKIP }, () => {
  const sample = path.join(here, '受注の見本', '部分-結合.json');
  const skill = path.join(here, '..', '..');
  const part = read(sample);
  part['見出しの分け方'] = [heading('6-7'), heading('3-4')];
  const partFile = put('部分/a.json', part);
  const out = path.join(tmp, 'out.json');
  const r = node('write-scenarios-json.js', [out, '結合', partFile], skill);
  assert.equal(r.status, 0, r.stderr);
  const rows = () => read(out)['節']['読んだ範囲']['見出しの分け方'].map((x) => x['行の範囲']);
  assert.deepEqual(rows(), ['3-4', '6-7']);
  part['見出しの分け方'] = [heading('3-5'), heading('7-8')];
  put('部分/a.json', part);
  const again = node('write-scenarios-json.js', [out, '結合', partFile, '--prev', out, '--yes'], skill);
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(rows(), ['3-5', '7-8']);
  const old = read(out);
  old['節']['読んだ範囲']['見出しの分け方'] = [{ ...heading('1'), ファイル: '別.md' }].map(({ 行の範囲, ...x }) => ({ ...x, 指摘: '' }));
  const oldFile = put('古い/シナリオ-結合.json', old);
  const stop = node('write-scenarios-json.js', [path.join(tmp, 'o2.json'), '結合', partFile, '--prev', oldFile], skill);
  assert.equal(stop.status, 1);
  assert.match(stop.stderr, /行の範囲を持たない/);
  const found = node('find-prev-json.mjs', [path.join(tmp, '古い'), '結合']);
  assert.equal(found.status, 1);
  assert.match(found.stderr, /別のフォルダへ移すか名前を変えて/);
});

test('split-bundles.mjs は、前の回に読んだ見出しを、名前と何個目かで見分ける', { skip: AJV_SKIP }, () => {
  put('束/見出しの分け方.json', { 確かめる範囲: 'x', 見出しの分け方: [heading('3-4'), heading('6-7')] });
  const prev = put('束/prev.json', { 節: { 読んだ範囲: { 見出しの分け方: [heading('3-4'), heading('6-7', '参照')] } } });
  const r = node('split-bundles.mjs', [path.join(tmp, '束'), prev]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(read(path.join(tmp, '束', '束の一覧.json'))[0]['見出し'].map((h) => h['行の範囲']), ['6-7']);
});
