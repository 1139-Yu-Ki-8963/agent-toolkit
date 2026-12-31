#!/usr/bin/env node
// 目的: 架空の返品の資料の流れの表を count-flows.mjs に渡し、結合の流れの種類と 1 件の単位の外れ、区分、種類、数え方を確かめる。資料から流れを切り出す判断(条件の値で処理が変わるか)は実行者がするので、ここでは確かめない。
// 引数: なし(node --test で実行する)
// 読むもの: ../count-flows.mjs、../../../共通/assets/テストの決めごと.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'count-flows.mjs');
const defaults = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'assets', 'テストの決めごと.json'), 'utf8'))['結合']
  .map((x) => ({ 決めごと: x['決めごと'], 値: x['既定'] }));
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'count-flows-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

const DOC = '返品の業務フロー.md';
fs.writeFileSync(path.join(root, DOC), [
  '# 返品の業務フロー', '',
  '- 担当者が申請し、係長、課長、部長の順に承認する。',
  '- 承認する人は差し戻せる。',
  '- 最後の承認で、倉庫システムへ出荷の依頼を送り、在庫の記録を戻す。', '',
].join('\n'));
const source = { ファイル: DOC, 見出し: '返品の業務フロー', 行の範囲: '3-5' };

const flow = (type, over = {}) => ({
  流れ: type, 経路の種類: type, 出どころ: '業務の資料', 申請の種類: '', 段: [{ 名前: '返品の画面', 種類: '画面' }, { 名前: '返品の処理', 種類: '処理' }],
  承認する人: [], 渡すもの: ['返品の内容'], 例か決まりがある: true, 出典: [source], ...over,
});
const APPROVERS = ['係長', '課長', '部長'];
const order = (over = {}) => flow('承認の順', { 段: APPROVERS.map((p) => ({ 名前: `${p}の承認`, 種類: '承認' })), 承認する人: APPROVERS, ...over });
const back = (person) => flow('差戻し', { 流れ: `${person}の差戻し`, 承認する人: [person] });
const linked = (name, over = {}) => flow('処理と連携', { 流れ: name, きっかけ: '承認', 相手: ['自分のシステム'], ...over });
const base = () => [order(), ...APPROVERS.map(back)];

function count(flows, cannot, { rows, excluded, nodes } = {}) {
  const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
  const put = (name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
  put('置き場.json', { 工程: '結合', テストの決めごと: defaults, 確定した置き場: [{ 情報: '承認や画面遷移の経路', 種類: '業務の資料', ...source, 行の範囲: '1-5' }] });
  put('流れの表.json', { 確かめる範囲: '返品の承認を確かめる。', 流れ: flows.map((f, i) => ({ 番号: i + 1, ...f })), ...(cannot ? { できない操作: cannot } : {}), ...(excluded ? { 流れにしない行: excluded } : {}) });
  put('束の一覧.json', rows ? [{ 部分の番号: 2 }] : []);
  if (rows) put('束-2-行の表.json', { 行: rows });
  if (nodes) put('承認のノードの表.json', { ノード: nodes, 照らし合わせ: [] });
  const r = spawnSync(process.execPath, [script, dir, root], { encoding: 'utf8' });
  const out = r.status === 0 ? JSON.parse(fs.readFileSync(path.join(dir, '数えた流れ.json'), 'utf8'))['数えた流れ'] : [];
  return { status: r.status, stderr: r.stderr, out };
}
const passed = (flows, cannot) => { const r = count(flows, cannot); assert.equal(r.status, 0, r.stderr); return r.out; };
const failed = (flows, ...words) => {
  const r = count(flows);
  assert.equal(r.status, 1, r.stderr);
  for (const word of words) assert.ok(r.stderr.includes(word), `${word} が出ていない: ${r.stderr}`);
};
const summary = (out) => out.filter((c) => c['数える']).map((c) => [c['流れ'], c['区分'], c['種類']]);

test('承認する人が 3 人のとき、差戻しが 3 件要り、差し戻せない人は「できない操作」に書くと通る', { skip: AJV_SKIP }, () => {
  assert.equal(passed(base()).filter((c) => c['数える']).length, 4);
  failed([order(), back('係長'), back('課長')], '承認する人「部長」');
  passed([order(), back('係長'), back('課長')], [{ 承認する人: '部長', 操作: '差戻し', 出典: source }]);
  failed([order(), flow('差戻し', { 承認する人: APPROVERS })], '差し戻す人 1 人につき 1 件');
});

test('最後の承認で動く処理が 2 つあると、承認の順 1 件と処理と連携 2 件になり、処理を段に入れると外れになる', { skip: AJV_SKIP }, () => {
  const out = passed([...base(), linked('出荷の依頼', { 相手: ['倉庫システム', 'メール'] }), linked('在庫の記録を戻す')]);
  assert.deepEqual(summary(out).filter(([, , k]) => k === '主要'), [['承認の順', '内部結合', '主要'], ['出荷の依頼', '外部結合', '主要'], ['在庫の記録を戻す', '内部結合', '主要']]);
  const withProcess = order({ 段: [...order().段, { 名前: '在庫を戻す処理', 種類: '処理' }] });
  failed([withProcess, ...APPROVERS.map(back)], '在庫を戻す処理', '承認する段でない');
});

test('条件の値ごとに分けて書いた処理は、値ごとに数えて、どれも主要にする', { skip: AJV_SKIP }, () => {
  const byValue = ['現金', '振込'].map((v) => linked('返金の記録を作る', { 条件: { 名前: '返金の方法', 値: v } }));
  assert.equal(summary(passed([...base(), ...byValue])).filter(([name, , k]) => name === '返金の記録を作る' && k === '主要').length, 2);
});

test('渡す値が変わるだけの処理を 1 行で書いた表は、1 件のまま数える', { skip: AJV_SKIP }, () => {
  const out = passed([...base(), linked('返金の記録を作る', { 渡すもの: ['返金の方法', '返金の金額'] })]);
  assert.equal(summary(out).filter(([name]) => name === '返金の記録を作る').length, 1);
});

test('代理の申請と代理の承認は、別の 1 件ずつになり、例外にする', { skip: AJV_SKIP }, () => {
  const proxies = ['申請', '承認'].map((v) => flow('代理', { 流れ: `代理の${v}`, 操作: v }));
  assert.deepEqual(summary(passed([...base(), ...proxies])).slice(4), [['代理の申請', '内部結合', '例外'], ['代理の承認', '内部結合', '例外']]);
});

test('相手がほかのシステム、メール、お知らせ、ファイルの流れと、きっかけが時刻の流れは、外部結合になる', { skip: AJV_SKIP }, () => {
  const flows = [...['倉庫システム', 'メール', 'お知らせ', 'ファイル'].map((to) => linked(to, { 相手: [to] })), linked('夜の集計', { きっかけ: '時刻' }), linked('在庫の記録')];
  assert.deepEqual(summary(passed([...base(), ...flows])).slice(4).map(([, k]) => k), ['外部結合', '外部結合', '外部結合', '外部結合', '外部結合', '内部結合']);
});

test('残りが次へ進む失敗は数え、何も渡らない失敗は、既定では数えない', { skip: AJV_SKIP }, () => {
  const out = passed([...base(), flow('失敗', { 流れ: '通知の依頼の失敗', 渡すもの: ['返品の記録'] }), flow('失敗', { 流れ: '入力の誤り', 渡すもの: [] })]);
  assert.deepEqual(out.slice(4).map((c) => [c['流れ'], c['数える'], c['種類']]), [['通知の依頼の失敗', true, '例外'], ['入力の誤り', false, '例外']]);
});

test('値を渡さない画面の操作は、画面が移っても数えない', { skip: AJV_SKIP }, () => {
  const screen = (name, gives) => flow('画面の流れ', { 流れ: name, 始まる画面: '一覧の画面', 操作: name, 行き先: '詳細の画面', 段: [{ 名前: '一覧の画面', 種類: '画面' }, { 名前: '詳細の画面', 種類: '画面' }], 渡すもの: gives });
  assert.deepEqual(passed([...base(), screen('戻る', []), screen('返品を開く', ['返品の番号'])]).slice(4).map((c) => [c['数える'], c['種類']]), [[false, '主要'], [true, '主要']]);
});

test('種類が表に無い流れ、欄が足りない流れ、承認の順の申請の段は、外れになる', { skip: AJV_SKIP }, () => {
  failed([...base(), flow('外部連携')], '経路の種類「外部連携」');
  failed([...base(), flow('業務の結果')], '経路の種類「業務の結果」');
  failed([...base(), flow('処理と連携')], 'きっかけ が無い', '相手 が無い');
  failed([...base(), flow('画面の流れ')], '始まる画面 が無い', '操作 が無い', '行き先 が無い');
  failed([order({ 段: [{ 名前: '返品の申請', 種類: '申請' }, ...order().段] }), ...APPROVERS.map(back)], '返品の申請');
});

test('詳細設計にだけある申請の種類は、代理する操作が違えば、ほかの代理と同じ流れにしない', { skip: AJV_SKIP }, () => {
  const proxy = (v, over) => flow('代理', { 流れ: `代理の${v}`, 操作: v, ...over });
  const design = path.join(root, '返品の設計.md');
  fs.writeFileSync(design, '# 返品の設計\n\n- 代理の承認ができる。\n');
  const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
  const src = { ファイル: '返品の設計.md', 見出し: '返品の設計', 行の範囲: '3' };
  const flows = [...base(), proxy('申請'), proxy('承認', { 出どころ: '詳細設計', 申請の種類: '特急', 出典: [src] })].map((f, i) => ({ 番号: i + 1, ...f }));
  fs.writeFileSync(path.join(dir, '置き場.json'), JSON.stringify({ 工程: '結合', テストの決めごと: defaults, 確定した置き場: [{ 情報: 'a', 種類: '業務の資料', ...source, 行の範囲: '1-5' }, { 情報: 'a', 種類: '詳細設計', ...src, 行の範囲: '1-3' }] }));
  fs.writeFileSync(path.join(dir, '流れの表.json'), JSON.stringify({ 確かめる範囲: 'x', 流れ: flows }));
  fs.writeFileSync(path.join(dir, '束の一覧.json'), '[]');
  const r = spawnSync(process.execPath, [script, dir, root], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['数えない'].length, 0);
});

test('行の表の「外部連携」の行が、どの流れの出典にも無いと外れになり、流れに足すか「流れにしない行」に理由を書くと通る', { skip: AJV_SKIP }, () => {
  const rows = [
    { ファイル: DOC, 行番号: 3, 原文: '- 担当者が申請し、係長、課長、部長の順に承認する。', 分類: ['承認の経路'] },
    { ファイル: DOC, 行番号: 5, 原文: '- 最後の承認で、倉庫システムへ出荷の依頼を送り、在庫の記録を戻す。', 分類: ['外部連携'] },
  ];
  const at = (range) => [{ ...source, 行の範囲: range }];
  const flows = base().map((f) => ({ ...f, 出典: at('3-4') }));
  const out = count(flows, undefined, { rows });
  assert.equal(out.status, 1, out.stderr);
  assert.ok(out.stderr.includes(`${DOC}:5「- 最後の承認で、`), out.stderr);
  assert.ok(!out.stderr.includes(`${DOC}:3「`), out.stderr);
  const added = count([...flows, linked('出荷の依頼', { 相手: ['倉庫システム'], 出典: at('5') })], undefined, { rows });
  assert.equal(added.status, 0, added.stderr);
  const excluded = count(flows, undefined, { rows, excluded: [{ ファイル: DOC, 行: 5, 理由: '倉庫の係が電話で伝える、システムの外の手作業' }] });
  assert.equal(excluded.status, 0, excluded.stderr);
  for (const bad of [{ ファイル: DOC, 行: 5, 理由: '' }, { ファイル: DOC, 行: 2, 理由: 'x' }]) {
    assert.equal(count(flows, undefined, { rows, excluded: [bad] }).status, 1);
  }
});

test('承認のノードの表で「許可」の操作の流れが無いと外れになり、流れを足すと通る', { skip: AJV_SKIP }, () => {
  const nodes = [{ ノード: '係長の承認', 引戻し: '許可', 取止め: '不許可', 否認: '—', 保留: '不許可', 代理: '不許可' }];
  const out = count(base(), undefined, { nodes });
  assert.equal(out.status, 1, out.stderr);
  assert.ok(out.stderr.includes('「許可」の引戻し'), out.stderr);
  const added = count([...base(), flow('引戻し')], undefined, { nodes });
  assert.equal(added.status, 0, added.stderr);
});

test('相手が自分のシステムの処理は内部結合、値を送る先がほかのシステムの処理は外部結合になり、渡すものが空の画面の操作と失敗は、既定では数えない', { skip: AJV_SKIP }, () => {
  const operation = flow('画面の流れ', { 流れ: '一覧へ戻る', 始まる画面: '詳細の画面', 操作: '戻る', 行き先: '一覧の画面', 渡すもの: [] });
  const out = passed([...base(), linked('在庫の記録を戻す'), linked('出荷の依頼', { 相手: ['倉庫システム'] }), operation, flow('失敗', { 流れ: '登録のあとの画面の移りの失敗', 渡すもの: [] })]);
  assert.deepEqual(out.slice(4).map((c) => [c['区分'], c['数える']]), [['内部結合', true], ['外部結合', true], ['内部結合', false], ['内部結合', false]]);
});
