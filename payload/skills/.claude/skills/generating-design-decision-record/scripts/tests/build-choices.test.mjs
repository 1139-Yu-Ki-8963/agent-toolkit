#!/usr/bin/env node
// 目的: build-choices.mjs が、決まりの取り出しの結果の文と初めの選択を持つ決定の候補と、script の構文が通り外を読まない選ぶ画面を書くことと、値の候補を役と段ごとに出すこと、部品の初めの区分と前の決定の引き継ぎ(choices.mjs の組み立て)を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-choices.mjs、choices.mjs、write-decisions.mjs、make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeFixture } from '../make-sample.mjs';
import { build, renderHtml } from '../build-choices.mjs';
import { buildCandidates, candidateValue, canonical, fnv, hasType, selectionProblems, sha12 } from '../choices.mjs';
import { parseBuildName, parseDecisions } from '../read-decisions.mjs';
import { renderRecord } from '../decision-record.mjs';
import { buildRecord as buildRecordOf, write } from '../write-decisions.mjs';

const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'build-choices-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

// 前の決定の記録(JSON の文字列)を、組み立ての入力にして、値の決定と部品の決定を組み立てる。
const buildRecord = (c, sel, recordText, date) => buildRecordOf(c, sel, recordText ? parseDecisions(recordText) : { values: [], parts: [] }, date);
// 前の決定の記録の値の決定 1 件と、部品の決定 1 件(作りは [作りの名前、区分] の並び)を、JSON の文字列にする。
const jsonValue = (id, role, token, v) => ({ 決定の番号: id, 役割: role, トークンの名前: token, 値: v, '値の id': 'V090', 根拠: null, 使われた回数: 1, 決めた日: '2026-01-10' });
const jsonPart = (id, tag, group, builds) => ({ 決定の番号: id, タグ: tag, まとまりの番号: group, 作り: builds.map(([name, kind]) => { const s = parseBuildName(name); return { 作りの名前: name, タグ: s.tag, 種類の属性: s.attr, クラス: s.classes, 区分: kind, 別のまとまりに移った: false }; }), 根拠: { ファイル: 'a.html', 行: 1, 引用: 'x' }, 決めた日: '2026-01-10' });
const jsonRecord = (values, parts) => JSON.stringify({ 値: values, 部品: parts });
// 組み立てた決定の全件を、JSON の文字列にして、次の回の入力にする。
const textOf = (r) => renderRecord({ ...emptyData(), values: r.allValues, parts: r.allParts });
const emptyData = () => ({ values: [], parts: [], project: { name: 'x', description: 'x', overview: [] }, sources: [], existing: { form: 'なし', sources: [], max: {} }, tokens: [], rules: [], removed: [], excluded: [], template: null, max: {} });

let valueSeq = 0;
// 出現 [プロパティ, セレクタ] の並びを持つ画面の見た目の現状調査結果の値。
const value = (v, ...at) => ({ id: `V${String(++valueSeq).padStart(3, '0')}`, 値: v, 回数: at.length, 出現: at.map(([プロパティ, セレクタ]) => ({ ファイル: 'a.css', 行: 1, 引用: v, プロパティ, セレクタ })) });
const times = (n, v) => value(v, ...Array(n).fill(['margin', '.x']));
const choice = (c, key) => c.values.find((v) => v.key === key);
const valuesIn = (c, key) => choice(c, key).candidates.map((x) => x.tokens.map((t) => t.value).join(' '));
const part = (id, タグ, クラス, 回数) => ({ id, タグ, クラス, 回数, 出現: [] });

test('決定の候補と選ぶ画面を書く', () => {
  const project = writeFixture(path.join(D, 'p'));
  const result = path.join(D, 'result');
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(result);
  fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, '振り分け-1.json'), JSON.stringify({ 文: [{ 番号: 1, file: 'a.md', line: 3, text: '<b>必ず</b>  使う。', weight: '直す', 案: '規則: Components' }, { 番号: 2, file: 'a.md', line: 4, text: '背景です。', weight: '', 案: '決まりでない: 背景・由来' }] }));
  assert.deepEqual(build(project, tmp, result), { 値: 6, 部品のまとまり: 1, 文: 2, 保留: 1 });
  const c = JSON.parse(fs.readFileSync(path.join(tmp, '決定の候補.json'), 'utf8'));
  assert.equal(fs.existsSync(path.join(result, '決定の候補.json')), false, '決定の候補は結果のフォルダに書かない');
  assert.deepEqual(c.sentences.map((x) => [x.key, x.kind, x.strong, x.quote]), [['1:1', '規則: Components', true, '必ず 使う。'], ['1:2', '決まりでない: 背景・由来', false, '背景です。']]);
  assert.deepEqual(c.values.filter((v) => v.initial).map((v) => [v.key, v.initial]), [['colors.primary', 'V001'], ['colors.on-primary', 'V002']]);
  assert.deepEqual(choice(c, 'colors.primary').candidates[0].tokens.map((t) => t.valueId), ['V001']);
  assert.deepEqual(c.parts[0].kinds, { C001: '基本', C002: '変種', C003: '変種', C004: '変種' });
  const html = fs.readFileSync(path.join(result, '決定の選択.html'), 'utf8');
  const script = path.join(D, 'client.js');
  fs.writeFileSync(script, html.match(/<script>([\s\S]*)<\/script>/)[1]);
  assert.equal(spawnSync(process.execPath, ['--check', script]).status, 0);
  assert.doesNotMatch(html, /<link |<script src|<img |url\(|<b>必ず/);
  assert.match(html, /初めの選択: 前の決定の記録にある作りは、どのまとまりに移っても、前の区分/);
  assert.match(html, /<li class="so-card" data-choice="colors.error">[\s\S]*?value="保留"[^>]* checked/);
});

test('body の color、.error の color、border の色が、役の候補 1 になり、2 回以上で推奨になる', () => {
  const inventory = {
    値: {
      色: [
        value('#111111', ['color', 'body'], ['color', 'td']),
        value('#cc0000', ['color', '.error'], ['color', '.error']),
        value('#dddddd', ['border', '.card'], ['border-bottom', '.row']),
        value('#999999', ['color', '.note'], ['color', '.note'], ['color', '.note']),
        value('var(--x)', ['color', 'body'], ['color', 'body'], ['color', 'body']),
      ],
    },
  };
  const c = buildCandidates({ inventory, designText: '', recordText: '' });
  for (const [key, v] of [['colors.text', '#111111'], ['colors.error', '#cc0000'], ['colors.border', '#dddddd']]) {
    assert.equal(valuesIn(c, key)[0], v, key);
    // 候補の id は、候補の並びの番号でなく、値の id(V001 の形)とする。
    const id = choice(c, key).candidates[0].id;
    assert.match(id, /^V\d{3}$/, key);
    assert.deepEqual([choice(c, key).recommended, choice(c, key).initial], [id, id], key);
  }
  // 当たらない役は、全体の回数の多い順に並べ、推奨にせず、初めは保留にする。
  assert.equal(valuesIn(c, 'colors.surface')[0], '#999999');
  assert.deepEqual([choice(c, 'colors.surface').recommended, choice(c, 'colors.surface').initial], [null, null]);
  assert.ok(!valuesIn(c, 'colors.text').includes('var(--x)'));
});

test('役の候補は 5 つまでで、当たった回数、全体の回数の順に並び、同じ当たった回数の 2 つは推奨にしない', () => {
  const inventory = {
    値: {
      色: [
        value('#000001', ['background', '.btn'], ['background-color', '.Active'], ['color', '.x'], ['color', '.x']),
        value('#000002', ['background', 'button'], ['color', 'a:hover']),
        ...[3, 4, 5, 6].map((n) => value(`#00000${n}`, ['color', '.x'])),
      ],
    },
  };
  const c = buildCandidates({ inventory, designText: '', recordText: '' });
  assert.deepEqual(valuesIn(c, 'colors.primary'), ['#000001', '#000002', '#000003', '#000004', '#000005']);
  assert.equal(choice(c, 'colors.primary').recommended, null);
});

test('セレクタの型は、型のセレクタとして出るときだけ当たる', () => {
  for (const s of ['body', 'BODY', '.a body', 'div>body', 'html,body', ':is(body)', 'body:hover', 'body.dark', 'body[data-x]', 'body#app']) assert.ok(hasType(s, ['body']), s);
  for (const s of ['.body-text', '.body', '#body', 'tbody', 'bodyx', '[data-body]']) assert.ok(!hasType(s, ['body']), s);
  assert.ok(!hasType('thead', ['th']));
  // 画面の見た目の現状調査結果は、style 属性の宣言のセレクタを「タグ.クラス」にする。
  assert.ok(hasType('td.cell.wide', ['td']));
});

test('候補にしない値を外し、書体の引用符と文字の太さの言葉をそろえる', () => {
  for (const v of ['var(--a)', 'calc(1px + 2px)', '#{$a}', '$a']) assert.equal(candidateValue('色', v), null, v);
  for (const kind of ['文字の大きさ', '角の丸み', '余白']) {
    assert.equal(candidateValue(kind, '50%'), null);
    assert.equal(candidateValue(kind, 'large'), null);
    assert.equal(candidateValue(kind, '1.5rem'), '1.5rem');
  }
  assert.equal(candidateValue('書体', '"Noto Sans JP", \'Arial\''), 'Noto Sans JP, Arial');
  assert.deepEqual(['normal', 'bold', '500', '950', '450', 'bolder'].map((v) => candidateValue('文字の太さ', v)), ['400', '700', '500', null, null, null]);
});

test('段は、回数の多い値を名前の数だけ取って小さい順に名前を当て、値が足りないときは候補を出さない', () => {
  const inventory = { 値: { 余白: [times(5, '16px'), times(4, '4px'), times(3, '2rem'), times(2, '8px'), times(1, '64px')], 角の丸み: [times(9, '4px'), times(9, '8px')] } };
  const c = buildCandidates({ inventory, designText: '', recordText: '' });
  assert.deepEqual(choice(c, 'spacing').candidates[0].tokens.map((t) => [t.token, t.value]), [['spacing.sm', '4px'], ['spacing.md', '8px'], ['spacing.lg', '16px'], ['spacing.xl', '2rem']]);
  // 段の候補の id は、段を作る値の id を「+」でつないだ形とし、選択は値の id の並びで持つ。
  const scale = choice(c, 'spacing').candidates[0];
  assert.equal(choice(c, 'spacing').initial, scale.ids.join('+'));
  assert.deepEqual(scale.ids, scale.tokens.map((t) => t.valueId));
  assert.deepEqual([choice(c, 'rounded').candidates, choice(c, 'rounded').initial], [[], null]);
  const record = buildRecord(c, { 値: { spacing: scale.ids }, 部品: {} }, null, '2026-02-01');
  assert.deepEqual(record.values.map((v) => [v.token, v.value, v.role]), [['spacing.sm', '4px', '余白の段 sm'], ['spacing.md', '8px', '余白の段 md'], ['spacing.lg', '16px', '余白の段 lg'], ['spacing.xl', '2rem', '余白の段 xl']]);
});

test('前の決定の値が候補にあれば初めに選び、候補になければ保留にして前の行を残す', () => {
  const inventory = { 値: { 色: [value('#111111', ['color', 'body'], ['color', 'body']), value('#222222', ['color', '.x'])] } };
  const record = (v) => jsonRecord([jsonValue('D4', '本文の文字の色', 'colors.text', v)], []);
  const found = buildCandidates({ inventory, designText: '', recordText: record('#222222') });
  const idOf = (c, v) => choice(c, 'colors.text').candidates.find((x) => x.tokens[0].value === v).id;
  assert.deepEqual([choice(found, 'colors.text').initial, choice(found, 'colors.text').from], [idOf(found, '#222222'), ['D4']]);
  const gone = buildCandidates({ inventory, designText: '', recordText: record('#333333') });
  assert.deepEqual([choice(gone, 'colors.text').initial, choice(gone, 'colors.text').recommended], [null, idOf(gone, '#111111')]);
  assert.ok(buildRecord(gone, { 値: {}, 部品: {} }, record('#333333'), '2026-02-01').allValues.some((d) => d.id === 'D4' && d.value === '#333333'));
});

test('回数の違う 3 つの作りは基本、変種、変種になり、同じ回数はクラスの少なさと作りの文字の順で決める', () => {
  const inventory = {
    部品: [part('C001', 'button', ['a'], 3), part('C002', 'button', ['b'], 5), part('C003', 'button', ['c'], 1), part('C004', 'div', ['a', 'b'], 2), part('C005', 'div', ['z'], 2), part('C006', 'div', ['y'], 2)],
    部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 9, 変種: ['C002', 'C001', 'C003'] }, { id: 'G002', タグ: 'div', 回数: 6, 変種: ['C004', 'C005', 'C006'] }],
  };
  const c = buildCandidates({ inventory, designText: '', recordText: '' });
  assert.deepEqual(c.parts[0].variants.map((v) => c.parts[0].kinds[v.id]), ['基本', '変種', '変種']);
  assert.deepEqual(c.parts[1].kinds, { C004: '変種', C005: '変種', C006: '基本' });
});

test('作りが 1 つのまとまりは選びにも規則にもせず、記録の前の行を残す', () => {
  const inventory = {
    部品: [part('C001', 'a', ['link'], 3), part('C002', 'button', ['btn'], 2), part('C003', 'button', ['btn', 'small'], 1)],
    部品のまとまり: [{ id: 'G001', タグ: 'a', 回数: 3, 変種: ['C001'] }, { id: 'G002', タグ: 'button', 回数: 3, 変種: ['C002', 'C003'] }],
  };
  const recordText = jsonRecord([], [jsonPart('D1', 'a', 'G001', [['a.link', '基本'], ['a.old', '変種']])]);
  const c = buildCandidates({ inventory, designText: '', recordText });
  assert.deepEqual([c.parts.map((p) => p.tag), c.drop, c.kept.parts], [['button'], [{ id: 'D1', group: 'G001', builds: ['a.link', 'a.old'] }], ['D1: a G001']]);
  const r = buildRecord(c, { 値: {}, 部品: { [c.parts[0].id]: c.parts[0].kinds } }, recordText, '2026-02-01');
  assert.deepEqual(r.parts.map((p) => p.tag), ['button']);
  assert.deepEqual(r.allParts.find((p) => p.id === 'D1').builds.map((b) => `${b.kind}:${b.build}`), ['基本:a.link', '変種:a.old']);
});

test('前の決定のまとまりは番号を保ち、新しいまとまりは記録の番号の次から振り、基本の作りを持たせる', () => {
  const inventory = {
    部品: [part('C001', 'button', ['btn'], 9), part('C002', 'div', ['card'], 3), part('C003', 'button', ['link'], 1), part('C004', 'button', ['btn', 'x'], 1), part('C005', 'div', ['card', 'y'], 1), part('C006', 'button', ['link', 'z'], 1)],
    部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 10, 変種: ['C001', 'C004'] }, { id: 'G002', タグ: 'div', 回数: 4, 変種: ['C002', 'C005'] }, { id: 'G003', タグ: 'button', 回数: 2, 変種: ['C003', 'C006'] }],
  };
  const recordText = jsonRecord([], [jsonPart('D1', 'div', 'G001', [['div.card', '基本']]), jsonPart('D2', 'button', 'G002', [['button.old', '基本'], ['button.btn', '変種']])]);
  const c = buildCandidates({ inventory, designText: '', recordText });
  assert.deepEqual(c.parts.map((p) => [p.id, p.kinds]), [['G002', { C001: '基本', C004: '変種' }], ['G001', { C002: '基本', C005: '変種' }], ['G003', { C003: '基本', C006: '変種' }]]);
  // 2 つの決定のまとまりが 1 つになったときは、両方の区分を引き継ぎ、まとめられた行は記録から消す。
  const merged = { ...inventory, 部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 12, 変種: ['C001', 'C002'] }] };
  const m = buildCandidates({ inventory: merged, designText: '- 部品 G007 の規則', recordText });
  assert.deepEqual([m.parts[0].id, m.parts[0].kinds], ['G001', { C001: '変種', C002: '基本' }]);
  const written = buildRecord(m, { 値: {}, 部品: { G001: m.parts[0].kinds } }, recordText, '2026-02-01').allParts;
  assert.deepEqual(written.map((p) => [p.id, p.group, p.builds.map((b) => `${b.kind}:${b.build}`)]), [['D1', 'G001', ['基本:div.card', '変種:button.btn']]]);
  // 画面の見た目の現状調査結果のまとまりの並びを変えても、番号は変わらない。
  const reversed = buildCandidates({ inventory: { ...inventory, 部品のまとまり: [...inventory.部品のまとまり].reverse() }, designText: '', recordText });
  assert.deepEqual(reversed.parts.map((p) => [p.variants[0].build, p.id]).sort(), [['button.btn', 'G002'], ['button.link', 'G003'], ['div.card', 'G001']]);
});

test('色と行の高さは、決めた形の値だけを候補にする', () => {
  for (const v of ['inherit', 'initial', 'unset', 'currentColor', 'transparent', 'red', '#12345678', 'rgb(var(--x))']) assert.equal(candidateValue('色', v), null, v);
  for (const v of ['#1A5FB4', '#fff', 'rgb(1, 2, 3)', 'rgba(1,2,3,0.5)', 'hsl(10, 20%, 30%)', 'hsla(10,20%,30%,0.5)']) assert.equal(candidateValue('色', v), v, v);
  for (const v of ['150%', 'normal', 'inherit', '1.5x']) assert.equal(candidateValue('行の高さ', v), null, v);
  for (const v of ['1.6', '24px', '1.5em', '1.5rem']) assert.equal(candidateValue('行の高さ', v), v, v);
  const body = (v) => ({ ...v, 出現: v.出現.map((o) => ({ ...o, プロパティ: 'color', セレクタ: 'body' })) });
  const inventory = { 値: { 色: [body(times(3, 'red')), body(times(2, 'transparent')), body(times(1, '#111111'))], 行の高さ: [times(3, '150%'), times(2, 'normal'), times(1, '1.6')] } };
  const c = buildCandidates({ inventory, designText: '', recordText: '' });
  assert.deepEqual(valuesIn(c, 'colors.text'), ['#111111']);
  assert.deepEqual(valuesIn(c, 'typography.body-md.lineHeight'), ['1.6']);
});

test('前の記録の作り 3 つ(基本、画面専用、使わない)が 3 つのまとまりに分かれても、3 つとも前の区分が初めの選択になる', () => {
  const inventory = {
    部品: [part('C001', 'button', ['a'], 5), part('C002', 'button', ['x1'], 1), part('C003', 'button', ['b'], 4), part('C004', 'button', ['x2'], 1), part('C005', 'button', ['c'], 3), part('C006', 'button', ['x3'], 1)],
    部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 6, 変種: ['C001', 'C002'] }, { id: 'G002', タグ: 'button', 回数: 5, 変種: ['C003', 'C004'] }, { id: 'G003', タグ: 'button', 回数: 4, 変種: ['C005', 'C006'] }],
  };
  const recordText = jsonRecord([], [jsonPart('D1', 'button', 'G001', [['button.a', '基本'], ['button.b', '画面専用'], ['button.c', '使わない']])]);
  const c = buildCandidates({ inventory, designText: '', recordText });
  const kindOf = (build) => { for (const g of c.parts) for (const v of g.variants) if (v.build === build) return g.kinds[v.id]; };
  assert.deepEqual(['button.a', 'button.b', 'button.c'].map(kindOf), ['基本', '画面専用', '使わない']);
  // 前の基本が別のまとまりに移ったまとまりは、基本を黙って決めずに、知らせを出して人に選ばせる。
  const note = (id) => c.parts.find((g) => g.id === id)?.note;
  assert.deepEqual(c.parts.map((g) => g.note).sort(), ['', '前の基本 button.a が別のまとまりに移った', '前の基本 button.a が別のまとまりに移った']);
  for (const g of c.parts.filter((x) => x.note)) assert.ok(!g.variants.some((v) => g.kinds[v.id] === '基本'), g.id);
  assert.equal(note('G001'), '');
  const result = path.join(D, 'moved');
  fs.mkdirSync(result);
  const html = renderHtml(c, 'v');
  assert.equal((html.match(/data-need-base="/g) ?? []).length, 2);
  assert.match(html, /前の基本が別のまとまりに移った/);
});

test('使わない作りも決定の記録に書き、次の回が読み直せる', () => {
  const inventory = {
    部品: [part('C001', 'button', ['a'], 5), part('C002', 'button', ['b'], 4), part('C003', 'button', ['c'], 3)],
    部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 12, 変種: ['C001', 'C002', 'C003'] }],
  };
  const c = buildCandidates({ inventory, designText: '', recordText: '' });
  const kinds = { C001: '基本', C002: '画面専用', C003: '使わない' };
  const r = buildRecord(c, { 値: {}, 部品: { G001: kinds } }, null, '2026-02-01');
  assert.deepEqual(r.allParts[0].builds.map((b) => `${b.kind}:${b.build}`), ['基本:button.a', '画面専用:button.b', '使わない:button.c']);
  const again = buildCandidates({ inventory, designText: '', recordText: textOf(r) });
  assert.deepEqual(again.parts[0].kinds, kinds);
});

test('前の記録の作り 3 つが作り 1 つのまとまり 3 つに分かれても、3 つの区分を記録に残し、知らせを出し、次の回に戻ると前の区分が初めの選択になる', () => {
  const inventory = {
    部品: [part('C001', 'button', ['a'], 5), part('C002', 'button', ['b'], 4), part('C003', 'button', ['c'], 3)],
    部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 5, 変種: ['C001'] }, { id: 'G002', タグ: 'button', 回数: 4, 変種: ['C002'] }, { id: 'G003', タグ: 'button', 回数: 3, 変種: ['C003'] }],
  };
  const recordText = jsonRecord([], [jsonPart('D1', 'button', 'G001', [['button.a', '基本'], ['button.b', '画面専用'], ['button.c', '使わない']])]);
  const c = buildCandidates({ inventory, designText: '', recordText });
  assert.deepEqual(c.parts, []);
  assert.ok(c.notices.some((n) => n.includes('前の基本 button.a が別のまとまりに移った')));
  const r = buildRecord(c, { 値: {}, 部品: {} }, recordText, '2026-02-01');
  assert.deepEqual(r.allParts[0].builds.map((b) => [b.build, b.kind]), [['button.a', '基本'], ['button.b', '画面専用'], ['button.c', '使わない']]);
  const back = { 部品: inventory.部品, 部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 12, 変種: ['C001', 'C002', 'C003'] }] };
  const again = buildCandidates({ inventory: back, designText: '', recordText: textOf(r) });
  assert.deepEqual(again.parts[0].kinds, { C001: '基本', C002: '画面専用', C003: '使わない' });
});

test('前の基本が作り 1 つのまとまりに移ったときは、残りのまとまりの基本を黙って決めず、知らせを付ける', () => {
  const inventory = {
    部品: [part('C001', 'button', ['a'], 9), part('C002', 'button', ['b'], 4), part('C003', 'button', ['c'], 3)],
    部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 9, 変種: ['C001'] }, { id: 'G002', タグ: 'button', 回数: 7, 変種: ['C002', 'C003'] }],
  };
  const recordText = jsonRecord([], [jsonPart('D1', 'button', 'G001', [['button.a', '基本'], ['button.b', '変種'], ['button.c', '変種']])]);
  const c = buildCandidates({ inventory, designText: '', recordText });
  assert.equal(c.parts.length, 1);
  assert.equal(c.parts[0].note, '前の基本 button.a が別のまとまりに移った');
  assert.ok(!c.parts[0].variants.some((v) => c.parts[0].kinds[v.id] === '基本'));
  assert.deepEqual(c.notices, []);
});

test('閉じ括弧か逆引用符を含む作りも、4 つの区分のどれでも選べ、使わないで記録に書いて読み直せる', () => {
  for (const cls of ['w-[calc(1px)]', 'x`y']) {
    const inventory = {
      部品: [part('C001', 'button', ['a'], 5), part('C002', 'button', [cls], 4)],
      部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 9, 変種: ['C001', 'C002'] }],
    };
    const c = buildCandidates({ inventory, designText: '', recordText: '' });
    const target = c.parts[0].variants.find((v) => v.build === `button.${cls}`);
    const other = c.parts[0].variants.find((v) => v !== target);
    assert.ok(target, cls);
    for (const kind of ['基本', '変種', '画面専用', '使わない']) {
      const kinds = { [other.id]: kind === '基本' ? '変種' : '基本', [target.id]: kind };
      assert.deepEqual(selectionProblems(c, { 値: {}, 部品: { G001: kinds }, 文: {} }), [], `${cls} ${kind}`);
    }
    const kinds = { [other.id]: '基本', [target.id]: '使わない' };
    const r = buildRecord(c, { 値: {}, 部品: { G001: kinds } }, null, '2026-02-01');
    assert.deepEqual(parseDecisions(textOf(r)).problems, [], cls);
    assert.ok(parseDecisions(textOf(r)).parts[0].builds.some((b) => b.build === `button.${cls}` && b.kind === '使わない' && b.classes.includes(cls)), cls);
    const again = buildCandidates({ inventory, designText: '', recordText: textOf(r) });
    assert.equal(again.parts[0].kinds[target.id], '使わない');
  }
});

test('前の記録の作りの一部だけが作り 1 つのまとまりに移ったときも、移った作りの前の区分を記録に残し、部品の規則は作らず、次の回に戻ると前の区分が初めの選択になる', () => {
  const inventory = {
    部品: [part('C001', 'button', ['a'], 9), part('C002', 'button', ['b'], 4), part('C003', 'button', ['c'], 3)],
    部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 9, 変種: ['C001'] }, { id: 'G002', タグ: 'button', 回数: 7, 変種: ['C002', 'C003'] }],
  };
  const recordText = jsonRecord([], [jsonPart('D1', 'button', 'G001', [['button.a', '基本'], ['button.b', '変種'], ['button.c', '画面専用']])]);
  const c = buildCandidates({ inventory, designText: '', recordText });
  assert.deepEqual(c.parts[0].moved, ['button.a']);
  const kinds = { C002: '基本', C003: '画面専用' };
  const r = buildRecord(c, { 値: {}, 部品: { [c.parts[0].id]: kinds } }, recordText, '2026-02-01');
  assert.ok(parseDecisions(textOf(r)).parts[0].builds.some((b) => b.build === 'button.a' && b.kind === '基本' && b.moved === true));
  assert.deepEqual(parseDecisions(textOf(r)).problems, []);
  // write を通すと、決定.json の部品の規則の塊は、移った作りを持たない。
  const project = fs.mkdtempSync(path.join(D, 'moved-p-'));
  const result = fs.mkdtempSync(path.join(D, 'moved-r-'));
  const tmp = fs.mkdtempSync(path.join(D, 'moved-t-'));
  fs.writeFileSync(path.join(tmp, '既にある DESIGN.md.json'), JSON.stringify({ 形: 'なし', name: null, description: null, 出典: [], 規則: [], 最大: {} }));
  fs.writeFileSync(path.join(project, 'DESIGN.mdの決定の記録.json'), recordText);
  const buf = Buffer.from(JSON.stringify(c));
  fs.writeFileSync(path.join(tmp, '決定の候補.json'), buf);
  const sel = { 版: sha12(buf), 値: {}, 部品: { [c.parts[0].id]: kinds }, 文: {} };
  fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify({ ...sel, 確かめの印: fnv(canonical(sel)) }));
  write(project, result, tmp, '2026-02-01', { apply: true });
  const written = JSON.parse(fs.readFileSync(path.join(project, 'DESIGN.mdの決定の記録.json'), 'utf8'));
  const rule = written.規則.find((x) => x.見出し.startsWith('Components-'));
  assert.ok(rule && !rule.規則の文.includes('button.a'), '部品の規則は、移った作りを持たない');
  assert.equal(written.部品.find((x) => x.決定の番号 === 'D1').作り.find((b) => b.作りの名前 === 'button.a').区分, '基本');
  const back = { 部品: inventory.部品, 部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 16, 変種: ['C001', 'C002', 'C003'] }] };
  const again = buildCandidates({ inventory: back, designText: '', recordText: textOf(r) });
  assert.equal(again.parts[0].kinds.C001, '基本');
});

test('前から作り 1 つのまとまりの決定が、同じ作り 1 つのまとまりにあるときは、前の基本が移った知らせを出さない', () => {
  const inventory = { 部品: [part('C001', 'a', ['link'], 3)], 部品のまとまり: [{ id: 'G001', タグ: 'a', 回数: 3, 変種: ['C001'] }] };
  const recordText = jsonRecord([], [jsonPart('D1', 'a', 'G001', [['a.link', '基本']])]);
  assert.deepEqual(buildCandidates({ inventory, designText: '', recordText }).notices, []);
});

test('部品の作りの名前は、種類の属性を持つ部品が「タグ[type=値].クラス」、持たない部品が「タグ.クラス」で、種類の属性は引用の文からでなく部品の項目から読む', () => {
  const widget = (id, 種類の属性, クラス, 回数, 引用) => ({ id, タグ: 'x-widget', 種類の属性, クラス, 回数, 出現: [{ ファイル: 'a.html', 行: 1, 引用 }] });
  const inventory = {
    部品: [widget('C001', 'text', ['wide'], 5, '<x-widget type="password" class="wide">'), widget('C002', 'checkbox', [], 3, '<x-widget class="x">'), widget('C003', null, ['wide'], 1, '<x-widget type="text" class="wide">')],
    部品のまとまり: [{ id: 'G001', タグ: 'x-widget', 回数: 9, 変種: ['C001', 'C002', 'C003'] }],
  };
  const c = buildCandidates({ inventory, designText: '', recordText: '' });
  assert.deepEqual(c.parts[0].variants.map((v) => [v.build, v.attr, v.classes]), [['x-widget[type=text].wide', 'text', ['wide']], ['x-widget[type=checkbox]', 'checkbox', []], ['x-widget.wide', null, ['wide']]]);
  const kinds = { C001: '基本', C002: '変種', C003: '使わない' };
  const r = buildRecord(c, { 値: {}, 部品: { G001: kinds } }, null, '2026-02-01');
  assert.deepEqual(r.allParts[0].builds.map((b) => [b.build, b.attr, b.kind]), [['x-widget[type=text].wide', 'text', '基本'], ['x-widget[type=checkbox]', 'checkbox', '変種'], ['x-widget.wide', null, '使わない']]);
  // 次の回は、種類の属性を持つ作りも持たない作りも、前の区分が初めの選択になる。
  const again = buildCandidates({ inventory, designText: '', recordText: textOf(r) });
  assert.deepEqual(again.parts[0].kinds, kinds);
});
