#!/usr/bin/env node
// 目的: check-link-proposals.mjs が、案の組 1 つのつながりの案の JSON のうち、根拠のファイルと行が番号の指す組の記載の場所と同じこと、つながりの案の 2 つの引用が同じ語であること、案が重ならないこと、組の記載のすべての番号が案か案なしの一覧か決まらない問いに入っていること、1 つの下流に 5 件以上の上流が当たる案がないこと、案なしの番号の一覧と決まらない問いの番号が組の記載にあること、欄「決まらない問い」が答え「決まらない」を持たないことを確かめ、--show で組の記載を出すことを確かめる。形(check-shape.mjs)と番号(check-links.mjs)の確かめは、同じ案と組の記載のフォルダで流れる
// 引数: なし
// 読むもの: ../check-link-proposals.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { verifyProposals } from '../check-link-proposals.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { inputArgs, prepare, runScript } from './pipeline-helper.mjs';
import { put, tmpDir } from './ledger-fixture.mjs';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const runNode = (name, args) => spawnSync(process.execPath, [path.join(SKILL, 'scripts', name), ...args], { encoding: 'utf8' });
// 形の確かめは Ajv を使うので、.tools/ に Ajv 一式がそろわないときは、理由を出して飛ばす
if (AJV_SKIP) {
  console.log(`check-link-proposals.test.mjs: 飛ばした(${AJV_SKIP})`);
  process.exit(0);
}
const tmp = tmpDir('check-link-proposals-');
try {
  // 純粋な確かめ
  const group = { 組の番号: 3, up: [{ key: 'U1', place: 'a.md 1 行', text: '貸出の履歴を会員が見られる' }, { key: 'U2', place: 'a.md 2 行', text: '返却は閉館時間外でも受け付ける' }, { key: 'U3', place: 'a.md 3 行', text: '画面は別に決める' }], down: [{ key: 'D1', place: 'b.md 1 行', text: '貸出の履歴を画面に一覧で出す' }, { key: 'D2', place: 'b.md 2 行', text: '館内の案内表示' }] };
  const ok = { 組の番号: 3, つながりの案: [{ 上流の番号: 'U1', 下流の番号: 'D1', 上流の根拠のファイル: 'a.md', 上流の根拠の行: 1, 上流の根拠の引用: '貸出の履歴', 下流の根拠のファイル: 'b.md', 下流の根拠の行: 1, 下流の根拠の引用: '貸出の履歴' }], 下流なしの案: [{ 上流の番号: 'U3', 根拠のファイル: 'a.md', 根拠の行: 3, 根拠の引用: '別に決める' }], 上流なしの案: [{ 下流の番号: 'D2', 根拠のファイル: 'b.md', 根拠の行: 2, 根拠の引用: '案内表示' }], 案なしの番号の一覧: ['U2'], 決まらない問い: [] };
  assert.deepEqual(verifyProposals(ok, group), []);
  const errs = (mut) => { const d = structuredClone(ok); mut(d); return verifyProposals(d, group).join('、'); };
  assert.match(errs((d) => { d.つながりの案[0].下流の根拠の引用 = '返却'; }), /上流の根拠の引用と下流の根拠の引用が、同じ語でない/);
  assert.match(errs((d) => { d.つながりの案[0].上流の根拠の行 = 2; }), /番号 U1 の組の記載の場所\(a\.md 1 行\)と違う/);
  assert.match(errs((d) => { d.つながりの案[0].下流の根拠のファイル = 'c.md'; }), /番号 D1 の組の記載の場所\(b\.md 1 行\)と違う/);
  assert.match(errs((d) => { d.案なしの番号の一覧 = []; }), /U2 が、どの案にも/);
  assert.match(errs((d) => { d.下流なしの案[0].根拠の行 = 9; }), /番号 U3 の組の記載の場所/);
  assert.match(errs((d) => { d.上流なしの案[0].根拠のファイル = 'x.md'; }), /番号 D2 の組の記載の場所/);
  assert.match(errs((d) => { d.決まらない問い = [{ 番号: 'U2', 問い: '問い 1', 答え: '決まらない' }]; d.案なしの番号の一覧 = []; }), /U2 の問い 1が「決まらない」/);
  assert.deepEqual(errs((d) => { d.決まらない問い = [{ 番号: 'U2', 問い: '問い 1', 答え: '決まらない' }]; d.案なしの番号の一覧 = []; }).includes('どの案にも'), false, '決まらない問いに入れた番号は、案なしの一覧になくてよい');
  assert.match(errs((d) => { d.組の番号 = 4; }), /組の番号/);
  assert.match(errs((d) => { d.つながりの案.push({ ...d.つながりの案[0] }); }), /重なる/);
  assert.match(errs((d) => { d.案なしの番号の一覧.push('Z'); }), /案なしの番号の一覧 の Z が、組の記載にない/);
  assert.match(errs((d) => { d.決まらない問い = [{ 番号: 'Z', 問い: '問い 2', 答え: '決まらない' }]; }), /決まらない問い の Z が、組の記載にない/);
  // 1 つの下流に 5 件の上流が当たる案は、当たらない
  const wide = { 組の番号: 1, up: ['a', 'b', 'c', 'd', 'e'].map((k) => ({ key: k, place: 'p', text: `共通 ${k}` })), down: [{ key: 'D', place: 'q', text: '共通の文' }] };
  const five = { 組の番号: 1, つながりの案: wide.up.map((u) => ({ 上流の番号: u.key, 下流の番号: 'D', 上流の根拠のファイル: 'p', 上流の根拠の行: 1, 上流の根拠の引用: '共通', 下流の根拠のファイル: 'q', 下流の根拠の行: 1, 下流の根拠の引用: '共通' })), 下流なしの案: [], 上流なしの案: [], 案なしの番号の一覧: [], 決まらない問い: [] };
  assert.match(verifyProposals(five, wide).join('、'), /5 件以上の上流が当たる/);
  five.つながりの案.pop();
  assert.deepEqual(verifyProposals(five, { ...wide, up: wide.up.slice(0, 4) }), [], '4 件までは当たる');
  assert.ok(verifyProposals([], group)[0].includes('組でない'));

  // コマンド: 小さい見本の組 1 つ
  const root = path.join(tmp, 'p');
  const work = path.join(tmp, 'work');
  prepare(root, work, 'link');
  assert.equal(runScript('find-unlinked-groups.mjs', [work, ...inputArgs(root)]).status, 0);
  const show = runScript('check-link-proposals.mjs', [work, '--show', '1']);
  assert.equal(show.status, 0, show.stderr);
  const g = JSON.parse(show.stdout);
  assert.deepEqual([g.組の番号, g.上流の工程, g.下流の工程], [1, '要件', '基本設計']);
  assert.deepEqual(g.上流の記載.map((x) => x.番号), ['REQ-0003', 'REQ-0005', 'REQ-0006', 'REQ-0007']);
  assert.ok(g.上流の記載[0].場所.includes('貸出業務.md') && g.上流の記載[0].文.includes('返却'));
  assert.ok(fs.existsSync(path.join(work, '組の記載', '1', '組の記載.json')), 'step 5-2 が、組のフォルダに組の記載.json を書く');
  assert.deepEqual(g.下流の記載.map((x) => x.番号), ['BD-0004'], '番号のない基本設計 BD-0004 が、下流の候補');
  const file = path.join(work, 'つながりの案', '1.json');
  assert.equal(runScript('check-link-proposals.mjs', [work, '1']).status, 2, '案のファイルがないとき');
  const empty = { 組の番号: 1, つながりの案: [], 下流なしの案: [], 上流なしの案: [], 案なしの番号の一覧: ['REQ-0003', 'REQ-0005', 'REQ-0006', 'REQ-0007', 'BD-0004'], 決まらない問い: [] };
  put(work, 'つながりの案/1.json', JSON.stringify(empty));
  const good = runScript('check-link-proposals.mjs', [work, '1']);
  assert.equal(good.status, 0, good.stderr);
  assert.equal(good.stdout.trim(), '1.json: 合う');
  empty.案なしの番号の一覧.pop();
  fs.writeFileSync(file, JSON.stringify(empty));
  const bad = runScript('check-link-proposals.mjs', [work, '1']);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /理由: .*BD-0004/);
  assert.match(bad.stderr, /ユーザーが次にすること: /);
  // 結果に「決まらない」があるときは、終了コード 3(直して確かめ直す対象でなく、中止)
  fs.writeFileSync(file, JSON.stringify({ ...empty, 案なしの番号の一覧: ['REQ-0006', 'REQ-0007', 'BD-0004', 'REQ-0005'], 決まらない問い: [{ 番号: 'REQ-0003', 問い: '問い 3', 答え: '決まらない' }] }));
  const undecided = runScript('check-link-proposals.mjs', [work, '1']);
  assert.equal(undecided.status, 3);
  assert.match(undecided.stderr, /ユーザーが次にすること: /);
  // 共通の確かめ: 形(check-shape.mjs)と番号(check-links.mjs)は、同じ案と組のフォルダで確かめる
  {
    const schema = path.join(SKILL, 'references', 'つながりの案.schema.json');
    const links = path.join(SKILL, 'references', 'つながりの案.つながり.json');
    const groupDir = path.join(work, '組の記載', '1');
    const shapeOk = runNode('check-shape.mjs', [schema, file]);
    assert.equal(shapeOk.status, 0, shapeOk.stderr);
    const goodFile = path.join(tmp, '1-good.json');
    const loc = (items, no) => { const m = /^(.*) ([0-9]+) 行$/.exec(items.find((x) => x.番号 === no).場所); return { file: m[1], line: Number(m[2]) }; };
    const u = loc(g.上流の記載, 'REQ-0005');
    const d = loc(g.下流の記載, 'BD-0004');
    assert.ok(fs.existsSync(path.join(groupDir, u.file)) && fs.existsSync(path.join(groupDir, d.file)), 'step 5-2 が、場所のファイルの写しを組のフォルダに置く');
    const mk = (mut) => ({ 組の番号: 1, つながりの案: [{ 上流の番号: 'REQ-0005', 下流の番号: 'BD-0004', 上流の根拠のファイル: u.file, 上流の根拠の行: u.line, 上流の根拠の引用: '再発行', 下流の根拠のファイル: d.file, 下流の根拠の行: d.line, 下流の根拠の引用: '再発行', ...mut }], 下流なしの案: [], 上流なしの案: [], 案なしの番号の一覧: ['REQ-0003', 'REQ-0006', 'REQ-0007'], 決まらない問い: [] });
    fs.writeFileSync(goodFile, JSON.stringify(mk({})));
    assert.equal(runNode('check-shape.mjs', [schema, goodFile]).status, 0);
    assert.equal(runNode('check-links.mjs', [links, goodFile, groupDir]).status, 0);
    // 引用が行にないとき、行が違うとき、ファイルがないときは、check-links.mjs が外す
    fs.writeFileSync(goodFile, JSON.stringify(mk({ 上流の根拠の引用: '返却箱' })));
    const noQuote = runNode('check-links.mjs', [links, goodFile, groupDir]);
    assert.equal(noQuote.status, 1);
    assert.match(noQuote.stderr, /上流の根拠の引用: .* 行に引用がない/);
    fs.writeFileSync(goodFile, JSON.stringify(mk({ 下流の根拠の行: 9999 })));
    assert.match(runNode('check-links.mjs', [links, goodFile, groupDir]).stderr, /下流の根拠の行/);
    fs.writeFileSync(goodFile, JSON.stringify(mk({ 下流の根拠のファイル: 'docs/ない.md' })));
    assert.match(runNode('check-links.mjs', [links, goodFile, groupDir]).stderr, /ファイル docs\/ない\.md がない/);
    // 場所と違うファイルと行は、check-link-proposals.mjs が外す
    fs.writeFileSync(file, JSON.stringify(mk({ 上流の根拠の行: u.line + 1 })));
    const wrongLine = runScript('check-link-proposals.mjs', [work, '1']);
    assert.equal(wrongLine.status, 1);
    assert.match(wrongLine.stderr, /組の記載の場所/);
    fs.writeFileSync(file, JSON.stringify(mk({})));
    const placed = runScript('check-link-proposals.mjs', [work, '1']);
    assert.equal(placed.status, 0, placed.stderr);
    fs.writeFileSync(goodFile, JSON.stringify({ ...mk({}), つながりの案: [{ ...mk({}).つながりの案[0], 上流の番号: 'X9' }] }));
    const missing = runNode('check-links.mjs', [links, goodFile, groupDir]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /X9/);
    fs.writeFileSync(goodFile, JSON.stringify({ 組の番号: 1, つながりの案: [], 下流なしの案: [], 上流なしの案: [], 案なしの番号の一覧: [] }));
    assert.equal(runNode('check-shape.mjs', [schema, goodFile]).status, 1, '欄「決まらない問い」がない案は、形に合わない');
  }
  fs.writeFileSync(file, '{ これは JSON ではない');
  assert.equal(runScript('check-link-proposals.mjs', [work, '1']).status, 1);
  assert.equal(runScript('check-link-proposals.mjs', [work, '999']).status, 2);
  assert.equal(runScript('check-link-proposals.mjs', [work]).status, 2);
  assert.equal(runScript('check-link-proposals.mjs', [work, '--show', 'x']).status, 2);
  console.log('check-link-proposals.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
