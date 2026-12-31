#!/usr/bin/env node
// 目的: find-inputs.mjs が、決定の記録と画面の見た目の現状調査結果.json の形とつながりを確かめ、外れ(以前に手で確かめていた外れを含む)を止めること、内容の番号の作り方が決まりの例と同じ番号になること、build-design-md.mjs、決まり/check-design-md-draft.sql、fix-draft.mjs が、読む直前に同じ確かめで止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-inputs.mjs と make-sample.mjs、build-design-md.mjs、決まり/check-design-md-draft.sql、fix-draft.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupId, partId, valueId } from '../../../共通/scripts/content-id.mjs';
import { DECIDE_FIRST, inputProblems, inputStop } from '../find-inputs.mjs';
import { writeProject } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'test-check-inputs-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
let n = 0;
const project = () => { const p = path.join(D, `p${n++}`); fs.mkdirSync(p, { recursive: true }); writeProject(p); return p; };
const recFile = (p) => path.join(p, 'DESIGN.mdの決定の記録.json');
const invFile = (p) => path.join(p, 'design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json');
const edit = (file, fn) => { const j = JSON.parse(fs.readFileSync(file, 'utf8')); const r = fn(j) ?? j; fs.writeFileSync(file, `${JSON.stringify(r, null, 2)}\n`); };
const problems = (p, phase = 'all') => inputProblems(p, phase).map((x) => `${x.場所}: ${x.理由}`);

test('内容の番号は、content-id.mjs の番号の決まりの例と同じ番号になり、クラスの並びと重複に左右されない', () => {
  assert.equal(partId({ タグ: 'button', 種類の属性: null, クラス: ['btn-small', 'btn'] }), 'p-65c61d77ec7a436d');
  assert.equal(partId({ タグ: 'button', 種類の属性: null, クラス: ['btn', 'btn-small', 'btn'] }), 'p-65c61d77ec7a436d');
  assert.equal(partId({ タグ: 'input', 種類の属性: 'checkbox', クラス: ['agree'] }), 'p-5c96c61053e4550f');
  assert.equal(valueId('色', '#1a5fb4'), 'v-ad423486ec66a976');
  assert.equal(groupId(['p-65c61d77ec7a436d', 'p-5c96c61053e4550f']), 'g-11aec519909906d5');
  assert.equal(groupId(['p-5c96c61053e4550f', 'p-65c61d77ec7a436d']), 'g-11aec519909906d5');
});

test('見本のプロジェクトの決定の記録と画面の見た目の現状調査結果は、形もつながりも外れない', { skip: AJV_SKIP }, () => {
  const p = project();
  assert.deepEqual(problems(p), []);
  assert.equal(inputStop(p), null);
});

test('以前に手で確かめていた形の外れは、形のファイルの確かめで外れになる(重さの選択肢、足りない項目、並び、配列でない値、余計な項目)', { skip: AJV_SKIP }, () => {
  const cases = [
    ['重さが選択肢にない', (j) => { j.規則[0].重さ = '大切'; }, /\/規則\/0\/重さ: 値が/],
    ['確かめる場所が選択肢にない', (j) => { j.規則[0].確かめる場所 = '紙'; }, /\/規則\/0\/確かめる場所: 値が/],
    ['項目「雛形」がない', (j) => { delete j.雛形; }, /\/雛形: 必須の欄がない/],
    ['項目「値」が配列でない', (j) => { j.値 = 'x'; }, /\/値: 値の型が array/],
    ['余計な項目がある', (j) => { j.メモ = '残す文'; }, /\/メモ: 形にない欄がある/],
    ['作りの区分が選択肢にない', (j) => { j.部品[0].作り[0].区分 = '大事'; }, /\/部品\/0\/作り\/0\/区分: 値が/],
    ['値の内容の番号の書式が違う', (j) => { j.値[0].値の内容の番号 = 'V001'; }, /\/値\/0\/値の内容の番号: 値が正規表現/],
    ['出典の状態が選択肢にない', (j) => { j.出典[0].状態 = '不明'; }, /\/出典\/0\/状態: 値が/],
  ];
  for (const [name, change, want] of cases) {
    const p = project();
    edit(recFile(p), (j) => { change(j); });
    assert.match(problems(p, 'shape').join('\n'), want, name);
    assert.match(inputStop(p, 'shape').reason, /決めた形と合わない/, name);
  }
});

test('項目の並びが形のファイルの required の順と違う決定の記録は、つながりの確かめで外れになる', { skip: AJV_SKIP }, () => {
  const p = project();
  edit(recFile(p), (j) => ({ 規則: j.規則, ...j }));
  assert.deepEqual(problems(p, 'shape'), []);
  assert.match(problems(p, 'links').join('\n'), /項目の並びが形のファイルの required の順/);
});

test('画面の見た目の現状調査結果の形の外れは、画面の見た目の現状調査結果の外れとして挙がり、調べ直しの案内で止まる', { skip: AJV_SKIP }, () => {
  const p = project();
  edit(invFile(p), (j) => { delete j.部品のまとまり[0].内容の番号; });
  assert.equal(inputProblems(p, 'shape').filter((x) => x.直し方 === DECIDE_FIRST).length, 0);
  assert.match(problems(p, 'shape').join('\n'), /画面の見た目の現状調査結果 \/部品のまとまり\/0\/内容の番号: 必須の欄がない/);
  assert.match(inputStop(p, 'shape').next, /reporting-repository-design-inventory/);
});

test('番号が指す先がない決定の記録は外れになる(値の内容の番号、まとまりの内容の番号、部品の内容の番号)', { skip: AJV_SKIP }, () => {
  const p = project();
  edit(recFile(p), (j) => { j.値[0].値の内容の番号 = 'v-0123456789abcdef'; j.部品[0].まとまりの内容の番号 = 'g-0123456789abcdef'; });
  const text = problems(p).join('\n');
  assert.match(text, /\/値\/0\/値の内容の番号: 値 v-0123456789abcdef が/);
  assert.match(text, /\/部品\/0\/まとまりの内容の番号: 値 g-0123456789abcdef が/);
  const q = project();
  edit(invFile(q), (j) => { j.部品 = j.部品.filter((c) => c.id !== 'C005'); });
  assert.match(problems(q).join('\n'), /\/部品\/1\/作り\/0\/部品の内容の番号: 値 p-[0-9a-f]{16} が 画面の見た目の現状調査結果.json の \/部品\/\*\/内容の番号 にない/);
  assert.match(inputStop(q).next, /reporting-repository-design-inventory/);
});

test('部品の作りの部品の内容の番号が、作りのタグと種類の属性とクラスから作る番号と違うと外れになる', { skip: AJV_SKIP }, () => {
  const p = project();
  edit(recFile(p), (j) => { j.部品[0].作り[0].部品の内容の番号 = j.部品[0].作り[1].部品の内容の番号; });
  assert.match(problems(p).join('\n'), /\/部品\/0\/作り\/0\/部品の内容の番号: 値 p-[0-9a-f]{16} が、作りのタグと種類の属性とクラスから作る番号/);
  assert.match(inputStop(p).next, /generating-design-decision-record を先に流して/);
});

test('引用が、そのファイルのその行にない根拠と、画面の見た目の現状調査結果の引用は外れになる', { skip: AJV_SKIP }, () => {
  const p = project();
  edit(recFile(p), (j) => { j.値[0].根拠.引用 = 'ない文'; j.部品[0].根拠.行 = 99; });
  const text = problems(p).join('\n');
  assert.match(text, /決定の記録 \/値\/0\/根拠\/引用: css\/main.css の 2 行に引用がない/);
  assert.match(text, /決定の記録 \/部品\/0\/根拠\/行: src\/order.html は \d+ 行で、99 行がない/);
  const q = project();
  edit(invFile(q), (j) => { j.引用の一覧.find((x) => x.id === j.CSS変数[0].引用の番号[0]).引用 = 'ない文'; });
  assert.match(problems(q).join('\n'), /画面の見た目の現状調査結果 \/引用の一覧\/\d+\/引用: css\/main.css の 1 行に引用がない/);
});

test('画面の見た目の現状調査結果が古い形(引用の一覧がない)のときは、流し直す案内で止まる', () => {
  const p = project();
  edit(invFile(p), (j) => { delete j.引用の一覧; });
  assert.match(inputStop(p).reason, /古い形/);
  assert.match(inputStop(p).next, /reporting-repository-design-inventory で画面の見た目の現状調査を流し直す/);
});

test('決定の記録がないときと、画面の見た目の現状調査結果がないときは、それぞれの案内で止まる', () => {
  const p = project();
  fs.rmSync(invFile(p));
  assert.match(inputStop(p).reason, /画面の見た目の現状調査結果.json がない/);
  fs.rmSync(path.join(p, 'design-inventory-results'), { recursive: true });
  assert.match(inputStop(p).reason, /下にフォルダがない/);
  const q = project();
  fs.rmSync(recFile(q));
  assert.match(inputStop(q).next, /generating-design-decision-record を先に流して/);
});

test('build-design-md.mjs、決まり/check-design-md-draft.sql、fix-draft.mjs は、読む直前の確かめに外れた決定の記録で、中身を書かずに終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  const p = project();
  edit(recFile(p), (j) => { j.規則[0].重さ = '大切'; });
  const tmp = path.join(D, `t${n++}`);
  fs.mkdirSync(tmp, { recursive: true });
  const run = (script, args) => spawnSync(process.execPath, [path.join(HERE, '..', script), ...args], { encoding: 'utf8' });
  const a = run('build-design-md.mjs', [p, tmp]);
  assert.equal(a.status, 1);
  assert.match(a.stderr, /^理由: 決定の記録 .*\/規則\/0\/重さ/);
  assert.equal(fs.readdirSync(tmp).length, 0);
  fs.writeFileSync(path.join(tmp, 'DESIGN.mdの下書き.md'), '---\nname: x\n---\n');
  // 一時フォルダの JSON は形に合うものを置き、決定の記録の外れだけで止まることを確かめる。
  fs.writeFileSync(path.join(tmp, '組み立ての記録.json'), JSON.stringify({ 規則の件数: 1, 追加した規則: [], 置き換えた規則: [], 消した規則: [], 入れなかった決まりの件数: 0, 食い違ったトークン: [], 同じ値で名前が違うトークン: [], 追加した部品: [], 前の版の形から移した組: [], 仮の値: [], 雛形: 'なし', 書き換えの有無: '書く', 決定の記録のsha256: '0'.repeat(64), 決めた値の件数: 0, 採らなかったトークン: [] }));
  fs.writeFileSync(path.join(tmp, '検査の結果.json'), JSON.stringify({ errors: 0, warnings: 0, errorFindings: [], contrast: { errors: 0, counts: { translucent: 0, existing: 0, 'rule-document': 0, new: 0 }, items: [], pass: true }, decidedContrast: [], otherWarnings: [], missing: [], violations: [], unreflected: [], pass: true }));
  const b = run('../../共通/scripts/shared/書き出す.mjs', ['決まり/check-design-md-draft.sql', '--事実', 'tool-facts.mjs', 'tools:=x', `tmp:=${tmp}`, `project:=${p}`]);
  assert.equal(b.status, 1);
  assert.match(b.stderr, /^理由: 決定の記録 .*\/規則\/0\/重さ/);
  const c = run('fix-draft.mjs', ['--tools', 'x', '--tmp', tmp, '--project', p]);
  assert.equal(c.status, 1);
  assert.match(c.stderr, /^理由: 決定の記録 .*\/規則\/0\/重さ/);
});

test('前の版の欄「役割」を持つ決定の記録は、「値の使いみち」として読んで形を通し、新しい版の形のファイルそのものは、古い欄を受けない', { skip: AJV_SKIP }, () => {
  const p = project();
  // 前の版の欄の名前は、この試験の中だけで、読み替えの入力として書く。
  edit(recFile(p), (j) => { j.値 = j.値.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k === '値の使いみち' ? '役割' : k, v]))); });
  assert.deepEqual(problems(p), []);
  assert.equal(inputStop(p), null);
  const shape = spawnSync(process.execPath, [path.join(HERE, '..', '../../共通/scripts/shared', '確かめる.mjs'), '形', path.join(HERE, '..', '..', 'references', 'DESIGN.mdの決定の記録.schema.json'), recFile(p)], { encoding: 'utf8' });
  assert.equal(shape.status, 1);
});
