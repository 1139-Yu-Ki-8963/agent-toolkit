#!/usr/bin/env node
// 目的: 決まり/部品の候補.sql(動作 入れる)が、人が選んだ承認の候補を出どころと部品と見た理由つきの部品に追加し、同じ作りの名前の候補を 1 つの部品にまとめ、組とまとまりと総数と内容の番号と値の使いみちごとの見つかり方を作り直し、選ばなかった候補を入れず、中身が変わった候補の前の承認を使わずに、その候補だけの質問の文を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/部品の候補.sql、部品の候補の補助.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { collect } from '../collect-inventory.mjs';
import { approve, candidateId, checkAll, choose } from './部品の候補の補助.mjs';
import { CANDIDATES, writeFixture, writeMechanismFixture } from '../make-sample.mjs';
import { buildFindings, FINDINGS_KEY } from '../../../共通/scripts/usage-table.mjs';
import { readInventory, writeInventory } from '../../../共通/scripts/inventory-file.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const project = writeMechanismFixture(writeFixture(path.join(tmp, 'p')));
const { 番号: _number, ...base } = CANDIDATES.候補[0];
const one = { 名前: 'div.toast.toast-info', ...base };
const checked = { 候補: [{ 番号: 1, ...one }, { 番号: 2, ...one, 名前: 'div[type=info].toast', 行: 2, 引用: "document.createElement('div')" }].map((c) => ({ 識別: candidateId(c), ...c })), 外した候補: [] };

// 集めた調査結果に、候補の一覧 list のうち、答えの文 answer が選んだ候補を入れた調査結果を返す
let n = 0;
const add = (list, answer) => {
  const dir = path.join(tmp, `w${n++}`);
  const results = path.join(dir, 'r');
  fs.mkdirSync(results, { recursive: true });
  const file = path.join(results, '画面の見た目の現状調査結果.json');
  writeInventory(file, collect(project, '2026-01-15T09:00'));
  const before = readInventory(file);
  const checkedFile = path.join(dir, '確かめた部品の候補.json');
  fs.writeFileSync(checkedFile, JSON.stringify({ 候補: list.map((c) => ({ 識別: candidateId(c), ...c })), 外した候補: [] }));
  approve(results, checkedFile, [answer]);
  const r = choose('入れる', checkedFile, results);
  assert.equal(r.status, 0, r.stderr);
  return { before, inv: readInventory(file), results };
};

test('選んだ候補だけを、出どころと部品と見た理由つきの部品にし、総数、組、まとまり、内容の番号を作り直す', { skip: AJV_SKIP }, () => {
  const { before: old, inv, results } = add(checked.候補, '2');
  const before = old.部品.length;
  const p = inv.部品.at(-1);
  assert.equal(inv.部品.length, before + 1);
  assert.deepEqual([p.id, p.タグ, p.種類の属性, p.クラス, p.出どころ], [`C${String(before + 1).padStart(3, '0')}`, 'div', 'info', ['toast'], '実行者が見つけ人が認めた']);
  // 識別と番号は中身から計算されるので、値でなく、形のファイルが決めた形だけを見る
  assert.match(p.内容の番号, /^p-[0-9a-f]{16}$/);
  assert.equal(inv.調べた範囲.部品の総数, before + 1);
  assert.ok(inv.部品のまとまり.some((g) => g.変種.includes(p.id)));
  assert.deepEqual(checkAll(project, results), { code: 0, lines: [] });
});

test('同じ作りの名前の候補は、1 つの部品にまとめて回数を数える', { skip: AJV_SKIP }, () => {
  const { inv } = add([{ 番号: 1, ...one }, { 番号: 2, ...one, 行: 4, 引用: 'el.textContent = text;' }], 'すべて');
  const p = inv.部品.at(-1);
  assert.equal(p.回数, 2);
  assert.equal(p.出現.length, 2);
});

test('コマンドは、入れない承認で JSON を書き換えず、承認の番号の候補を部品にし、中身が変わった候補だけを聞き直して終了コード 1', { skip: AJV_SKIP }, () => {
  const results = path.join(tmp, 'r');
  fs.mkdirSync(results);
  const file = path.join(results, '画面の見た目の現状調査結果.json');
  writeInventory(file, collect(project, '2026-01-15T09:00'));
  const list = path.join(tmp, '確かめた部品の候補.json');
  fs.writeFileSync(list, JSON.stringify(checked));
  const run = () => choose('入れる', list, results);
  const none = run();
  assert.equal(none.status, 1, '承認がない');
  // 理由の文を直してもテストが落ちないように、2 行の形だけを見る
  assert.match(none.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  assert.deepEqual(JSON.parse(none.stdout).聞く候補の番号, [1, 2]);
  approve(results, list, ['1 件も入れない']);
  const before = fs.readFileSync(file, 'utf8');
  assert.equal(run().status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  approve(results, list, ['1,2']);
  const ok = run();
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).入れた候補の件数, 2);
  assert.equal(readInventory(file).部品.filter((p) => p.出どころ === '実行者が見つけ人が認めた').length, 2);
  fs.writeFileSync(list, JSON.stringify({ ...checked, 候補: [checked.候補[0], { ...checked.候補[1], 部品と見た理由: '別の理由' }] }));
  const added = fs.readFileSync(file, 'utf8');
  const stale = run();
  assert.equal(stale.status, 1, '中身が変わった候補の、前の答えを使わない');
  const again = JSON.parse(stale.stdout);
  assert.deepEqual([again.聞く候補の件数, again.聞く候補の番号], [1, [2]], '中身が変わった候補だけを聞き直す');
  assert.ok(!again.質問の文の一覧[0].質問の文.includes('候補 1:'));
  assert.equal(fs.readFileSync(file, 'utf8'), added);
  assert.equal(choose('入れる', '', '').status, 2);
});

test('部品を足すと、関係する部品を含む値の使いみちごとの見つかり方を、足した部品で作り直す', { skip: AJV_SKIP }, () => {
  const { before, inv } = add([{ 番号: 1, ...one, 名前: 'div.btn-added', 行: 5, 引用: 'return el;' }], '1');
  const primary = (x) => x[FINDINGS_KEY].find((f) => f.値の使いみち.トークンの名前 === 'colors.primary');
  assert.ok(!primary(before).関係する部品.some((r) => r.部品 === 'div.btn-added'));
  assert.deepEqual(primary(inv).関係する部品.find((r) => r.部品 === 'div.btn-added'), { 部品: 'div.btn-added', 回数: 1, 定義がリポジトリにないクラス: [] });
  assert.equal(JSON.stringify(inv[FINDINGS_KEY]), JSON.stringify(buildFindings(inv)));
});
