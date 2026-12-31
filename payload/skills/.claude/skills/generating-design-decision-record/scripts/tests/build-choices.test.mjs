#!/usr/bin/env node
// 目的: build-choices.mjs が、決まりの取り出しの結果の文と初めの選択を持つ決定の候補と、script の構文が通り外を読まない選ぶ画面を書くことと、値の候補を値の使いみちと段ごとに出すことと、見出しの印と理由の出し方、部品の初めの区分と前の決定の引き継ぎ(choices.mjs の組み立て)を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-choices.mjs、choices.mjs、write-decisions.mjs、make-sample.mjs、step-json.mjs、../共通/assets/skill-output-theme.js(build-choices.mjs 経由)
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
import { classRow, existingDesign } from './step-json.mjs';
import { writeFixture, partNumber, groupNumber, valueNumber } from '../make-sample.mjs';
import { appendApproval } from '../approval-record.mjs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build, previousSelection, renderHtml } from '../build-choices.mjs';
import { buildCandidates, candidateValue, canonical, fnv, hasType, selectionProblems, sha64, valuesByRole } from '../choices.mjs';
import { buildFindings, FINDINGS_KEY } from '../../../共通/scripts/usage-table.mjs';
import { parseBuildName, parseDecisions, addSelectionIds, shapeLines, linkedLines, readPlace, writePlace } from '../read-decisions.mjs';
import { renderRecord } from '../decision-record.mjs';
import { buildRecord as buildRecordOf, write } from '../write-decisions.mjs';
import { expandInventory, packInventory } from '../../../共通/scripts/inventory-file.mjs';

// 共通の切り替えの JS(../共通/assets/skill-output-theme.js)の script。画面の script だけを確かめるときに除く
const THEME_SCRIPT = `<script>${fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '共通', 'assets', 'skill-output-theme.js'), 'utf8')}</script>`;
const withoutTheme = (html) => html.replace(THEME_SCRIPT, '');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'build-choices-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

// 前の決定の記録(JSON の文字列)を、組み立ての入力にして、値の決定と部品の決定を組み立てる。
const buildRecord = (c, sel, recordText, date) => buildRecordOf(c, sel, recordText ? parseDecisions(recordText) : { values: [], parts: [] }, date);
// 選択の 値 と 部品 の配列を、決めた形の選択の簡単な書き方から作る。値は { 項目「値の使いみちのキー」の値: [値の内容の番号...] }、部品は { まとまりの内容の番号: { 部品の内容の番号: 区分 } }。
const valuesOf = (obj) => Object.entries(obj).flatMap(([k, ns]) => ns.map((n) => ({ 値の使いみちのキー: k, 値の内容の番号: n })));
const partsOf = (obj) => Object.entries(obj).flatMap(([g, kinds]) => Object.entries(kinds).map(([p, k]) => ({ まとまりの内容の番号: g, 部品の内容の番号: p, 区分: k })));
// 部品とまとまりの内容の番号。部品はタグ、種類の属性、クラスの組から、まとまりは変種の部品の内容の番号から作る。
const pn = (tag, classes, attr = null) => partNumber(tag, attr, classes);
const gn = (...numbers) => groupNumber(numbers);
// 前の決定の記録の値の決定 1 件と、部品の決定 1 件(作りは [作りの名前、区分] の並び)を、JSON の文字列にする。
const jsonValue = (id, role, token, v) => ({ 決定の番号: id, 値の使いみち: role, トークンの名前: token, 値: v, 値の内容の番号: valueNumber('値', v), 根拠: null, 使われた回数: 1, 決めた日: '2026-01-10' });
const jsonPart = (id, tag, group, builds) => ({ 決定の番号: id, タグ: tag, まとまりの内容の番号: group, 作り: builds.map(([name, kind]) => { const s = parseBuildName(name); return { 作りの名前: name, タグ: s.tag, 種類の属性: s.attr, クラス: s.classes, 区分: kind, 別のまとまりに移った: false, 部品の内容の番号: pn(s.tag, s.classes, s.attr) }; }), 根拠: { ファイル: 'a.html', 行: 1, 引用: 'x' }, 決めた日: '2026-01-10' });
const jsonRecord = (values, parts) => JSON.stringify({ 値: values, 部品: parts });
// 前の決定の記録として書く、形のファイルに合う全文のうち、値と部品のほかの 9 個の項目。
const fullFields = () => { const max = Object.fromEntries(['Colors', 'Typography', 'Layout', 'Elevation', 'Shapes', 'Motion', 'Components', 'Accessibility'].map((k) => [k, 0])); return { プロジェクト: { name: '前の見本', description: '前の説明', 'Overview の文': [] }, 出典: [{ '文書の id': 'S1', 題名: 'DESIGN.mdの決定の記録', 場所: 'DESIGN.mdの決定の記録.json', 版: undefined, version: 'なし', 状態: '決定の記録' }], '既にある DESIGN.md': { 形: 'なし', 出典: [], 規則の最大の番号: max, sha256: 'なし' }, ルールの文書のトークン: [], 規則: [], 消す規則: [], 入れなかった決まり: [], 雛形: null, 規則の番号の最大: max }; };
// 組み立てた決定の全件を、JSON の文字列にして、次の回の入力にする。
const textOf = (r) => renderRecord({ ...emptyData(), values: r.allValues, parts: r.allParts });
const emptyData = () => ({ values: [], parts: [], project: { name: 'x', description: 'x', overview: [] }, sources: [], existing: { form: 'なし', sources: [], max: {} }, tokens: [], rules: [], removed: [], excluded: [], template: null, max: {} });

// 出現 [プロパティ, セレクタ] の並びを持つ画面の見た目の現状調査結果の値。内容の番号は、種類を「値」として作る(種類ごとに同じ値が 2 件ある見本は持たない)。
const value = (v, ...at) => ({ 内容の番号: valueNumber('値', v), 値: v, 回数: at.length, 出現: at.map(([プロパティ, セレクタ]) => ({ ファイル: 'a.css', 行: 1, 引用: v, プロパティ, セレクタ })) });
const times = (n, v) => value(v, ...Array(n).fill(['margin', '.x']));
const choice = (c, key) => c.values.find((v) => v.key === key);
const valuesIn = (c, key) => choice(c, key).candidates.map((x) => x.tokens.map((t) => t.value).join(' '));
const part = (id, タグ, クラス, 回数) => ({ id, 内容の番号: pn(タグ, クラス), タグ, クラス, 回数, 出現: [] });
// 部品のまとまり。変種は、部品の id(C001 の形)の並びで書き、内容の番号は、その部品の内容の番号から作る。
const group = (id, タグ, 回数, 変種, inventoryParts) => ({ id, 内容の番号: groupNumber(変種.map((c) => inventoryParts.find((p) => p.id === c)['内容の番号'])), タグ, 回数, 変種 });
const inv = (parts, groups) => ({ 部品: parts, 部品のまとまり: groups.map(([id, タグ, 回数, 変種]) => group(id, タグ, 回数, 変種, parts)) });

test('決定の候補と選ぶ画面を書く', { skip: AJV_SKIP }, () => {
  const project = writeFixture(path.join(D, 'p'));
  const result = path.join(D, 'result');
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(result);
  fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, '振り分け-1.json'), JSON.stringify({ 文: [classRow(1, '規則: Components', '<b>必ず</b>  使う。', '直す'), classRow(2, '決まりでない: 背景・由来', '背景です。')] }));
  assert.deepEqual(build(project, tmp, result), { 値: 6, 部品のまとまり: 1, 文: 2, 保留: 1 });
  const c = JSON.parse(fs.readFileSync(path.join(tmp, '決定の候補.json'), 'utf8'));
  assert.equal(fs.existsSync(path.join(result, '決定の候補.json')), false, '決定の候補は結果のフォルダに書かない');
  assert.deepEqual(c.sentences.map((x) => [x.key, x.kind, x.strong, x.quote]), [['1:1', '規則: Components', true, '必ず 使う。'], ['1:2', '決まりでない: 背景・由来', false, '背景です。']]);
  assert.deepEqual(c.values.filter((v) => v.initial).map((v) => [v.key, v.initial]), [['colors.primary', valueNumber('色', '#1A5FB4')], ['colors.on-primary', valueNumber('色', '#FFFFFF')]]);
  assert.deepEqual(choice(c, 'colors.primary').candidates[0].tokens.map((t) => t.valueNumber), [valueNumber('色', '#1A5FB4')]);
  const variants = [['btn'], ['btn', 'btn-small'], ['btn', 'order-only'], ['ext-only']].map((cl) => pn('button', cl));
  assert.deepEqual(c.parts[0].kinds, Object.fromEntries(variants.map((p, i) => [p, i === 0 ? '基本' : '変種'])));
  assert.equal(c.parts[0].id, gn(...variants), 'まとまりの番号は、画面の見た目の現状調査結果のまとまりの内容の番号');
  const place = path.join(project, 'design-inventory-results', '2026-01-10-0900');
  assert.equal(readPlace(tmp), place, '番号のつながりの基準フォルダは、決定の候補でなく、一時フォルダの別のファイルに書く');
  assert.equal(c['画面の見た目の現状調査結果のフォルダ'], undefined);
  const html = fs.readFileSync(path.join(result, '決定の選択.html'), 'utf8');
  const script = path.join(D, 'client.js');
  assert.ok(html.includes(THEME_SCRIPT), '明るい表示と暗い表示の切り替えの JS を <head> の中に持つ');
  // 画面の script の中身だけを取り出し、構文を確かめる
  fs.writeFileSync(script, withoutTheme(html).match(/<script>([\s\S]*)<\/script>/)[1]);
  assert.equal(spawnSync(process.execPath, ['--check', script]).status, 0);
  assert.doesNotMatch(html, /<link |<script src|<img |url\(|<b>必ず/);
  assert.match(html, /初めの選択: 前の決定の記録にある作り\(部品の内容の番号が同じ作り\)は、どのまとまりに移っても、前の区分/);
  assert.match(html, new RegExp(`var VERSION = "${sha64(fs.readFileSync(path.join(tmp, '決定の候補.json')))}"`));
  // 画面の入力から選択を集める関数は、決めた形の選択を作る(架空の画面の部品で実行する)。
  const fake = (attrs, value) => ({ getAttribute: (n) => attrs[n], querySelector: () => ({ value }) });
  const items = {
    '[data-choice]': c.values.map((v) => fake({ 'data-choice': v.key }, v.initial ?? '保留')),
    '[data-part]': c.parts.flatMap((g) => g.variants.map((v) => fake({ 'data-part': g.id, 'data-variant': v.id }, g.kinds[v.id]))),
    '[data-sentence]': c.sentences.map((x) => fake({ 'data-sentence': x.key }, x.kind)),
    '[data-conflict]': [],
  };
  // 画面の script の中身だけを取り出し、画面の外で動かす
  const page = withoutTheme(html).match(/<script>([\s\S]*)<\/script>/)[1];
  const collected = JSON.parse(JSON.stringify(vm.runInNewContext(`${page}\ncollect()`, { document: { querySelectorAll: (q) => items[q], getElementById: () => ({ addEventListener() {} }) }, window: {} })));
  assert.deepEqual(Object.keys(collected), ['版', '値', '部品', '文', '食い違い', '決まりの対象', '確かめの印']);
  assert.deepEqual(collected['値'].map((x) => [x['値の使いみちのキー'], x['値の内容の番号']]), [['colors.primary', valueNumber('色', '#1A5FB4')], ['colors.on-primary', valueNumber('色', '#FFFFFF')]], '保留の値の使いみちは件を持たない');
  assert.deepEqual(collected['部品'].map((x) => [x['まとまりの内容の番号'], x['部品の内容の番号'], x['区分']]), variants.map((p, i) => [gn(...variants), p, i === 0 ? '基本' : '変種']));
  const savedFile = path.join(D, 'collected.json');
  fs.writeFileSync(savedFile, JSON.stringify(addSelectionIds(collected)));
  assert.deepEqual(shapeLines('決定の選択', savedFile), [], '画面が集めた選択に、識別と番号を付けると、形のファイルに合う');
  assert.deepEqual(linkedLines('決定の選択', savedFile, place), [], '番号は、画面の見た目の現状調査結果にある');
  assert.match(html, /<li class="so-card" data-choice="colors.error">[\s\S]*?value="保留"[^>]* checked/);
});

test('body の color、.error の color、border の色が、値の使いみちの候補 1 になり、2 回以上で推奨になる', { skip: AJV_SKIP }, () => {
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
  const c = buildCandidates({ inventory, recordText: '' });
  for (const [key, v] of [['colors.text', '#111111'], ['colors.error', '#cc0000'], ['colors.border', '#dddddd']]) {
    assert.equal(valuesIn(c, key)[0], v, key);
    // 候補の id は、候補の並びの番号でなく、値の内容の番号(v- で始まる)とする。
    const id = choice(c, key).candidates[0].id;
    assert.match(id, /^v-[0-9a-f]{16}$/, key);
    assert.deepEqual([choice(c, key).recommended, choice(c, key).initial], [id, id], key);
  }
  // 当たらない値の使いみちは、全体の回数の多い順に並べ、推奨にせず、初めは保留にする。
  assert.equal(valuesIn(c, 'colors.surface')[0], '#999999');
  assert.deepEqual([choice(c, 'colors.surface').recommended, choice(c, 'colors.surface').initial], [null, null]);
  assert.ok(!valuesIn(c, 'colors.text').includes('var(--x)'));
});

test('値の使いみちの候補は 5 つまでで、当たった回数、全体の回数の順に並び、同じ当たった回数の 2 つは推奨にしない', { skip: AJV_SKIP }, () => {
  const inventory = {
    値: {
      色: [
        value('#000001', ['background', '.btn'], ['background-color', '.Active'], ['color', '.x'], ['color', '.x']),
        value('#000002', ['background', 'button'], ['color', 'a.link']),
        ...[3, 4, 5, 6].map((n) => value(`#00000${n}`, ['color', '.x'])),
      ],
    },
  };
  const c = buildCandidates({ inventory, recordText: '' });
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
  assert.equal(candidateValue('書体', '"Example Sans", \'Example Serif\''), 'Example Sans, Example Serif');
  assert.deepEqual(['normal', 'bold', '500', '950', '450', 'bolder'].map((v) => candidateValue('文字の太さ', v)), ['400', '700', '500', null, null, null]);
});

test('段は、回数の多い値を名前の数だけ取って小さい順に名前を当て、値が足りないときは候補を出さない', { skip: AJV_SKIP }, () => {
  const inventory = { 値: { 余白: [times(5, '16px'), times(4, '4px'), times(3, '2rem'), times(2, '8px'), times(1, '64px')], 角の丸み: [times(9, '4px'), times(9, '8px')] } };
  const c = buildCandidates({ inventory, recordText: '' });
  assert.deepEqual(choice(c, 'spacing').candidates[0].tokens.map((t) => [t.token, t.value]), [['spacing.sm', '4px'], ['spacing.md', '8px'], ['spacing.lg', '16px'], ['spacing.xl', '2rem']]);
  // 段の候補の id は、段を作る値の内容の番号を「+」でつないだ形とし、選択は、値の内容の番号の件ごとに項目「値の使いみちのキー」(値は spacing)を持つ。
  const scale = choice(c, 'spacing').candidates[0];
  assert.equal(choice(c, 'spacing').initial, scale.ids.join('+'));
  assert.deepEqual(scale.ids, scale.tokens.map((t) => t.valueNumber));
  assert.deepEqual([choice(c, 'rounded').candidates, choice(c, 'rounded').initial], [[], null]);
  const record = buildRecord(c, { 値: valuesOf({ spacing: scale.ids }), 部品: [] }, null, '2026-02-01');
  assert.deepEqual(record.values.map((v) => [v.token, v.value, v.role]), [['spacing.sm', '4px', '余白の段 sm'], ['spacing.md', '8px', '余白の段 md'], ['spacing.lg', '16px', '余白の段 lg'], ['spacing.xl', '2rem', '余白の段 xl']]);
});

test('前の決定の値の内容の番号が候補にあれば初めに選び、候補になければ保留にして前の決定を外す', { skip: AJV_SKIP }, () => {
  const inventory = { 値: { 色: [value('#111111', ['color', 'body'], ['color', 'body']), value('#222222', ['color', '.x'])] } };
  const record = (v) => jsonRecord([jsonValue('D4', '本文の文字の色', 'colors.text', v)], []);
  const found = buildCandidates({ inventory, recordText: record('#222222') });
  const idOf = (c, v) => choice(c, 'colors.text').candidates.find((x) => x.tokens[0].value === v).id;
  assert.deepEqual([choice(found, 'colors.text').initial, choice(found, 'colors.text').from], [idOf(found, '#222222'), ['D4']]);
  const gone = buildCandidates({ inventory, recordText: record('#333333') });
  assert.deepEqual([choice(gone, 'colors.text').initial, choice(gone, 'colors.text').recommended], [null, idOf(gone, '#111111')]);
  // 決定の記録の値の内容の番号は、今の画面の見た目の現状調査結果にある番号だけを指すので、番号が候補にない前の決定は残さない。
  assert.equal(buildRecord(gone, { 値: [], 部品: [] }, record('#333333'), '2026-02-01').allValues.length, 0);
  assert.deepEqual(gone.kept.values, ['D4: 本文の文字の色(colors.text) #333333']);
});

test('回数の違う 3 つの作りは基本、変種、変種になり、同じ回数はクラスの少なさと作りの文字の順で決める', { skip: AJV_SKIP }, () => {
  const inventory = inv(
    [part('C001', 'button', ['a'], 3), part('C002', 'button', ['b'], 5), part('C003', 'button', ['c'], 1), part('C004', 'div', ['a', 'b'], 2), part('C005', 'div', ['z'], 2), part('C006', 'div', ['y'], 2)],
    [['G001', 'button', 9, ['C002', 'C001', 'C003']], ['G002', 'div', 6, ['C004', 'C005', 'C006']]],
  );
  const c = buildCandidates({ inventory, recordText: '' });
  assert.deepEqual(c.parts[0].variants.map((v) => c.parts[0].kinds[v.id]), ['基本', '変種', '変種']);
  assert.deepEqual(c.parts[1].kinds, { [pn('div', ['a', 'b'])]: '変種', [pn('div', ['z'])]: '変種', [pn('div', ['y'])]: '基本' });
});

test('作りが 1 つのまとまりは選びにも規則にもせず、記録の前の行を、今のまとまりの番号に直して残す', { skip: AJV_SKIP }, () => {
  const inventory = inv(
    [part('C001', 'a', ['link'], 3), part('C002', 'button', ['btn'], 2), part('C003', 'button', ['btn', 'small'], 1)],
    [['G001', 'a', 3, ['C001']], ['G002', 'button', 3, ['C002', 'C003']]],
  );
  const recordText = jsonRecord([], [jsonPart('D1', 'a', 'g-eeeeeeeeeeeeeeee', [['a.link', '基本'], ['a.old', '変種']])]);
  // 前の決定の作り a.old は、今の画面の見た目の現状調査結果にない部品なので、部品の内容の番号を持つ作り a.link だけが今の作り 1 つのまとまりと結び付く。
  const c = buildCandidates({ inventory, recordText });
  const single = inventory.部品のまとまり[0]['内容の番号'];
  assert.deepEqual([c.parts.map((p) => p.tag), c.drop, c.kept.parts], [['button'], [{ id: 'D1', group: single, builds: ['a.link', 'a.old'] }], []]);
  const r = buildRecord(c, { 値: [], 部品: partsOf({ [c.parts[0].id]: c.parts[0].kinds }) }, recordText, '2026-02-01');
  assert.deepEqual(r.parts.map((p) => p.tag), ['button']);
  const kept = r.allParts.find((p) => p.id === 'D1');
  assert.deepEqual(kept.builds.map((b) => `${b.kind}:${b.build}`), ['基本:a.link', '変種:a.old']);
  assert.equal(kept.groupNumber, single, 'まとまりの内容の番号は、今のまとまりの番号に直す');
});

test('前の決定のまとまりは、作りの部品の内容の番号で今のまとまりと結び付き、まとまりの内容の番号が変わっても決定の番号を保つ', { skip: AJV_SKIP }, () => {
  const inventory = inv(
    [part('C001', 'button', ['btn'], 9), part('C002', 'div', ['card'], 3), part('C003', 'button', ['link'], 1), part('C004', 'button', ['btn', 'x'], 1), part('C005', 'div', ['card', 'y'], 1), part('C006', 'button', ['link', 'z'], 1)],
    [['G001', 'button', 10, ['C001', 'C004']], ['G002', 'div', 4, ['C002', 'C005']], ['G003', 'button', 2, ['C003', 'C006']]],
  );
  const recordText = jsonRecord([], [jsonPart('D1', 'div', 'g-eeeeeeeeeeeeeeee', [['div.card', '基本']]), jsonPart('D2', 'button', 'g-dddddddddddddddd', [['button.old', '基本'], ['button.btn', '変種']])]);
  const c = buildCandidates({ inventory, recordText });
  const g = (tag, cl) => c.parts.find((p) => p.variants.some((v) => v.id === pn(tag, cl)));
  assert.deepEqual(g('button', ['btn']).kinds, { [pn('button', ['btn'])]: '基本', [pn('button', ['btn', 'x'])]: '変種' });
  assert.equal(g('button', ['btn']).from, '決定の記録 D2');
  assert.deepEqual(g('div', ['card']).kinds, { [pn('div', ['card'])]: '基本', [pn('div', ['card', 'y'])]: '変種' });
  assert.equal(g('div', ['card']).from, '決定の記録 D1');
  assert.deepEqual(g('button', ['link']).kinds, { [pn('button', ['link'])]: '基本', [pn('button', ['link', 'z'])]: '変種' });
  // 2 つの決定のまとまりが 1 つになったときは、両方の区分を引き継ぎ、まとめられた決定は記録から消す。
  const merged = inv(inventory.部品, [['G001', 'button', 12, ['C001', 'C002']]]);
  const m = buildCandidates({ inventory: merged, recordText });
  assert.deepEqual(m.parts[0].kinds, { [pn('button', ['btn'])]: '変種', [pn('div', ['card'])]: '基本' });
  const written = buildRecord(m, { 値: [], 部品: partsOf({ [m.parts[0].id]: m.parts[0].kinds }) }, recordText, '2026-02-01').allParts;
  assert.deepEqual(written.map((p) => [p.id, p.groupNumber, p.builds.map((b) => `${b.kind}:${b.build}`)]), [['D1', m.parts[0].id, ['基本:div.card', '変種:button.btn']]]);
  // 画面の見た目の現状調査結果のまとまりの並びを変えても、結び付く決定の番号は変わらない。
  const reversed = buildCandidates({ inventory: { ...inventory, 部品のまとまり: [...inventory.部品のまとまり].reverse() }, recordText });
  assert.deepEqual(reversed.parts.map((p) => [p.variants[0].build, p.from]).sort(), [['button.btn', '決定の記録 D2'], ['button.link', '画面の見た目の現状調査結果の回数'], ['div.card', '決定の記録 D1']].sort());
});

test('色と行の高さは、決めた形の値だけを候補にする', { skip: AJV_SKIP }, () => {
  for (const v of ['inherit', 'initial', 'unset', 'currentColor', 'transparent', 'red', '#12345678', 'rgb(var(--x))']) assert.equal(candidateValue('色', v), null, v);
  for (const v of ['#1A5FB4', '#fff', 'rgb(1, 2, 3)', 'rgba(1,2,3,0.5)', 'hsl(10, 20%, 30%)', 'hsla(10,20%,30%,0.5)']) assert.equal(candidateValue('色', v), v, v);
  for (const v of ['150%', 'normal', 'inherit', '1.5x']) assert.equal(candidateValue('行の高さ', v), null, v);
  for (const v of ['1.6', '24px', '1.5em', '1.5rem']) assert.equal(candidateValue('行の高さ', v), v, v);
  const body = (v) => ({ ...v, 出現: v.出現.map((o) => ({ ...o, プロパティ: 'color', セレクタ: 'body' })) });
  const inventory = { 値: { 色: [body(times(3, 'red')), body(times(2, 'transparent')), body(times(1, '#111111'))], 行の高さ: [times(3, '150%'), times(2, 'normal'), times(1, '1.6')] } };
  const c = buildCandidates({ inventory, recordText: '' });
  assert.deepEqual(valuesIn(c, 'colors.text'), ['#111111']);
  assert.deepEqual(valuesIn(c, 'typography.body-md.lineHeight'), ['1.6']);
});

test('前の記録の作り 3 つ(基本、画面専用、使わない)が 3 つのまとまりに分かれても、3 つとも前の区分が初めの選択になる', { skip: AJV_SKIP }, () => {
  const inventory = inv(
    [part('C001', 'button', ['a'], 5), part('C002', 'button', ['x1'], 1), part('C003', 'button', ['b'], 4), part('C004', 'button', ['x2'], 1), part('C005', 'button', ['c'], 3), part('C006', 'button', ['x3'], 1)],
    [['G001', 'button', 6, ['C001', 'C002']], ['G002', 'button', 5, ['C003', 'C004']], ['G003', 'button', 4, ['C005', 'C006']]],
  );
  const recordText = jsonRecord([], [jsonPart('D1', 'button', 'g-eeeeeeeeeeeeeeee', [['button.a', '基本'], ['button.b', '画面専用'], ['button.c', '使わない']])]);
  const c = buildCandidates({ inventory, recordText });
  const kindOf = (build) => { for (const g of c.parts) for (const v of g.variants) if (v.build === build) return g.kinds[v.id]; };
  assert.deepEqual(['button.a', 'button.b', 'button.c'].map(kindOf), ['基本', '画面専用', '使わない']);
  // 前の基本が別のまとまりに移ったまとまりは、基本を黙って決めずに、知らせを出して人に選ばせる。
  assert.deepEqual(c.parts.map((g) => g.note).sort(), ['', '前の基本 button.a が別のまとまりに移った', '前の基本 button.a が別のまとまりに移った']);
  for (const g of c.parts.filter((x) => x.note)) assert.ok(!g.variants.some((v) => g.kinds[v.id] === '基本'), g.id);
  const html = renderHtml(c, 'v');
  assert.equal((html.match(/data-need-base="/g) ?? []).length, 2);
  assert.match(html, /前の基本が別のまとまりに移った/);
});

test('使わない作りも決定の記録に書き、次の回が読み直せる', { skip: AJV_SKIP }, () => {
  const inventory = inv([part('C001', 'button', ['a'], 5), part('C002', 'button', ['b'], 4), part('C003', 'button', ['c'], 3)], [['G001', 'button', 12, ['C001', 'C002', 'C003']]]);
  const c = buildCandidates({ inventory, recordText: '' });
  const kinds = { [pn('button', ['a'])]: '基本', [pn('button', ['b'])]: '画面専用', [pn('button', ['c'])]: '使わない' };
  const r = buildRecord(c, { 値: [], 部品: partsOf({ [c.parts[0].id]: kinds }) }, null, '2026-02-01');
  assert.deepEqual(r.allParts[0].builds.map((b) => `${b.kind}:${b.build}`), ['基本:button.a', '画面専用:button.b', '使わない:button.c']);
  const again = buildCandidates({ inventory, recordText: textOf(r) });
  assert.deepEqual(again.parts[0].kinds, kinds);
});

test('前の記録の作り 3 つが作り 1 つのまとまり 3 つに分かれても、3 つの区分を記録に残し、知らせを出し、次の回に戻ると前の区分が初めの選択になる', { skip: AJV_SKIP }, () => {
  const parts = [part('C001', 'button', ['a'], 5), part('C002', 'button', ['b'], 4), part('C003', 'button', ['c'], 3)];
  const inventory = inv(parts, [['G001', 'button', 5, ['C001']], ['G002', 'button', 4, ['C002']], ['G003', 'button', 3, ['C003']]]);
  const recordText = jsonRecord([], [jsonPart('D1', 'button', 'g-eeeeeeeeeeeeeeee', [['button.a', '基本'], ['button.b', '画面専用'], ['button.c', '使わない']])]);
  const c = buildCandidates({ inventory, recordText });
  assert.deepEqual(c.parts, []);
  assert.ok(c.notices.some((n) => n.includes('前の基本 button.a が別のまとまりに移った')));
  const r = buildRecord(c, { 値: [], 部品: [] }, recordText, '2026-02-01');
  assert.deepEqual(r.allParts[0].builds.map((b) => [b.build, b.kind]), [['button.a', '基本'], ['button.b', '画面専用'], ['button.c', '使わない']]);
  assert.ok(inventory.部品のまとまり.some((g) => g['内容の番号'] === r.allParts[0].groupNumber), 'まとまりの内容の番号は、今の画面の見た目の現状調査結果にある番号');
  const back = inv(parts, [['G001', 'button', 12, ['C001', 'C002', 'C003']]]);
  const again = buildCandidates({ inventory: back, recordText: textOf(r) });
  assert.deepEqual(again.parts[0].kinds, { [pn('button', ['a'])]: '基本', [pn('button', ['b'])]: '画面専用', [pn('button', ['c'])]: '使わない' });
});

test('前の基本が作り 1 つのまとまりに移ったときは、残りのまとまりの基本を黙って決めず、知らせを付ける', { skip: AJV_SKIP }, () => {
  const inventory = inv([part('C001', 'button', ['a'], 9), part('C002', 'button', ['b'], 4), part('C003', 'button', ['c'], 3)], [['G001', 'button', 9, ['C001']], ['G002', 'button', 7, ['C002', 'C003']]]);
  const recordText = jsonRecord([], [jsonPart('D1', 'button', 'g-eeeeeeeeeeeeeeee', [['button.a', '基本'], ['button.b', '変種'], ['button.c', '変種']])]);
  const c = buildCandidates({ inventory, recordText });
  assert.equal(c.parts.length, 1);
  assert.equal(c.parts[0].note, '前の基本 button.a が別のまとまりに移った');
  assert.ok(!c.parts[0].variants.some((v) => c.parts[0].kinds[v.id] === '基本'));
  assert.deepEqual(c.notices, []);
});

test('閉じ括弧か逆引用符を含む作りも、4 つの区分のどれでも選べ、使わないで記録に書いて読み直せる', { skip: AJV_SKIP }, () => {
  for (const cls of ['w-[calc(1px)]', 'x`y']) {
    const inventory = inv([part('C001', 'button', ['a'], 5), part('C002', 'button', [cls], 4)], [['G001', 'button', 9, ['C001', 'C002']]]);
    const c = buildCandidates({ inventory, recordText: '' });
    const target = c.parts[0].variants.find((v) => v.build === `button.${cls}`);
    const other = c.parts[0].variants.find((v) => v !== target);
    assert.ok(target, cls);
    for (const kind of ['基本', '変種', '画面専用', '使わない']) {
      const kinds = { [other.id]: kind === '基本' ? '変種' : '基本', [target.id]: kind };
      assert.deepEqual(selectionProblems(c, { 値: [], 部品: partsOf({ [c.parts[0].id]: kinds }), 文: {} }), [], `${cls} ${kind}`);
    }
    const kinds = { [other.id]: '基本', [target.id]: '使わない' };
    const r = buildRecord(c, { 値: [], 部品: partsOf({ [c.parts[0].id]: kinds }) }, null, '2026-02-01');
    assert.deepEqual(parseDecisions(textOf(r)).problems, [], cls);
    assert.ok(parseDecisions(textOf(r)).parts[0].builds.some((b) => b.build === `button.${cls}` && b.kind === '使わない' && b.classes.includes(cls)), cls);
    const again = buildCandidates({ inventory, recordText: textOf(r) });
    assert.equal(again.parts[0].kinds[target.id], '使わない');
  }
});

test('前の記録の作りの一部だけが作り 1 つのまとまりに移ったときも、移った作りの前の区分を記録に残し、部品の規則は作らず、次の回に戻ると前の区分が初めの選択になる', { skip: AJV_SKIP }, () => {
  const parts = [part('C001', 'button', ['a'], 9), part('C002', 'button', ['b'], 4), part('C003', 'button', ['c'], 3)];
  const inventory = inv(parts, [['G001', 'button', 9, ['C001']], ['G002', 'button', 7, ['C002', 'C003']]]);
  const recordText = jsonRecord([], [jsonPart('D1', 'button', 'g-eeeeeeeeeeeeeeee', [['button.a', '基本'], ['button.b', '変種'], ['button.c', '画面専用']])]);
  const c = buildCandidates({ inventory, recordText });
  assert.deepEqual(c.parts[0].moved, [pn('button', ['a'])]);
  const kinds = { [pn('button', ['b'])]: '基本', [pn('button', ['c'])]: '画面専用' };
  const r = buildRecord(c, { 値: [], 部品: partsOf({ [c.parts[0].id]: kinds }) }, recordText, '2026-02-01');
  assert.ok(parseDecisions(textOf(r)).parts[0].builds.some((b) => b.build === 'button.a' && b.kind === '基本' && b.moved === true));
  assert.deepEqual(parseDecisions(textOf(r)).problems, []);
  // write を通すと、決定の記録の部品の規則の塊は、移った作りを持たない。
  const project = writeFixture(fs.mkdtempSync(path.join(D, 'moved-p-')));
  const invFile = path.join(project, 'design-inventory-results', '2026-01-10-0900', '画面の見た目の現状調査結果.json');
  const fixture = expandInventory(JSON.parse(fs.readFileSync(invFile, 'utf8')));
  const result = fs.mkdtempSync(path.join(D, 'moved-r-'));
  const tmp = fs.mkdtempSync(path.join(D, 'moved-t-'));
  // 見本の画面の見た目の現状調査結果に、決定の候補が指す番号を持たせるため、候補は見本の画面の見た目の現状調査結果から作り直す。
  const fixed = { ...fixture, 部品: parts.map((p, i) => ({ ...fixture.部品[i], id: p.id, 内容の番号: p['内容の番号'], クラス: p.クラス })), 部品のまとまり: inventory.部品のまとまり };
  fs.writeFileSync(invFile, JSON.stringify(packInventory(fixed), null, 2));
  const c2 = buildCandidates({ inventory: fixed, recordText });
  writePlace(tmp, path.dirname(invFile));
  fs.writeFileSync(path.join(tmp, '既にある DESIGN.md.json'), JSON.stringify(existingDesign()));
  const recordFile = path.join(project, 'DESIGN.mdの決定の記録.json');
  fs.writeFileSync(recordFile, JSON.stringify({ ...JSON.parse(recordText), ...fullFields() }));
  const buf = Buffer.from(JSON.stringify(c2));
  fs.writeFileSync(path.join(tmp, '決定の候補.json'), buf);
  const sel = { 版: sha64(buf), 値: [], 部品: partsOf({ [c2.parts[0].id]: kinds }), 文: {}, 食い違い: {} };
  sel['確かめの印'] = fnv(canonical(sel));
  fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(addSelectionIds(sel)));
  appendApproval(result, sha64(buf), sel['確かめの印'], '2026-02-01');
  write(project, result, tmp, '2026-02-01', { apply: true });
  const written = JSON.parse(fs.readFileSync(recordFile, 'utf8'));
  const rule = written.規則.find((x) => x.見出し.startsWith('Components-'));
  assert.ok(rule && !rule.規則の文.includes('button.a'), '部品の規則は、移った作りを持たない');
  assert.equal(written.部品.find((x) => x.決定の番号 === 'D1').作り.find((b) => b.作りの名前 === 'button.a').区分, '基本');
  const back = inv(parts, [['G001', 'button', 16, ['C001', 'C002', 'C003']]]);
  const again = buildCandidates({ inventory: back, recordText: textOf(r) });
  assert.equal(again.parts[0].kinds[pn('button', ['a'])], '基本');
});

test('前から作り 1 つのまとまりの決定が、同じ作り 1 つのまとまりにあるときは、前の基本が移った知らせを出さない', { skip: AJV_SKIP }, () => {
  const inventory = inv([part('C001', 'a', ['link'], 3)], [['G001', 'a', 3, ['C001']]]);
  const recordText = jsonRecord([], [jsonPart('D1', 'a', inventory.部品のまとまり[0]['内容の番号'], [['a.link', '基本']])]);
  assert.deepEqual(buildCandidates({ inventory, recordText }).notices, []);
});

test('部品の作りの名前は、種類の属性を持つ部品が「タグ[type=値].クラス」、持たない部品が「タグ.クラス」で、種類の属性は引用の文からでなく部品の項目から読む', { skip: AJV_SKIP }, () => {
  const widget = (id, 種類の属性, クラス, 回数, 引用) => ({ id, 内容の番号: pn('x-widget', クラス, 種類の属性), タグ: 'x-widget', 種類の属性, クラス, 回数, 出現: [{ ファイル: 'a.html', 行: 1, 引用 }] });
  const parts = [widget('C001', 'text', ['wide'], 5, '<x-widget type="password" class="wide">'), widget('C002', 'checkbox', [], 3, '<x-widget class="x">'), widget('C003', null, ['wide'], 1, '<x-widget type="text" class="wide">')];
  const inventory = inv(parts, [['G001', 'x-widget', 9, ['C001', 'C002', 'C003']]]);
  const c = buildCandidates({ inventory, recordText: '' });
  assert.deepEqual(c.parts[0].variants.map((v) => [v.build, v.attr, v.classes]), [['x-widget[type=text].wide', 'text', ['wide']], ['x-widget[type=checkbox]', 'checkbox', []], ['x-widget.wide', null, ['wide']]]);
  const kinds = { [parts[0]['内容の番号']]: '基本', [parts[1]['内容の番号']]: '変種', [parts[2]['内容の番号']]: '使わない' };
  const r = buildRecord(c, { 値: [], 部品: partsOf({ [c.parts[0].id]: kinds }) }, null, '2026-02-01');
  assert.deepEqual(r.allParts[0].builds.map((b) => [b.build, b.attr, b.kind]), [['x-widget[type=text].wide', 'text', '基本'], ['x-widget[type=checkbox]', 'checkbox', '変種'], ['x-widget.wide', null, '使わない']]);
  // 次の回は、種類の属性を持つ作りも持たない作りも、前の区分が初めの選択になる。
  const again = buildCandidates({ inventory, recordText: textOf(r) });
  assert.deepEqual(again.parts[0].kinds, kinds);
});

// 値の使いみち 1 件の画面の HTML(見出しから、保留の選びまで)。
const htmlOf = (c) => renderHtml(JSON.parse(JSON.stringify(c)), 'v');
// 値の使いみち 1 件のカードだけを取り出す。名前の「.」は、文字の「.」として探す
const itemOf = (html, key) => html.match(new RegExp(`<li class="so-card" data-choice="${key.replace(/\./g, '\\.')}">[\\s\\S]*?</ul></li>`))[0];
const count = (text, word) => text.split(word).length - 1;

test('推奨がある値の使いみちは、推奨の候補にだけ印「推奨」を付け、ほかの候補には印を付けず、見出しの印と理由を出さない', { skip: AJV_SKIP }, () => {
  const inventory = { 値: { 色: [value('#111111', ['color', 'body'], ['color', 'td']), value('#222222', ['color', 'p'])] } };
  const item = itemOf(htmlOf(buildCandidates({ inventory, recordText: '' })), 'colors.text');
  assert.equal(count(item, '推奨</b>'), 1);
  assert.match(item, /<label><input type="radio" name="v-colors.text" value="v-[0-9a-f]{16}" aria-label="[^"]+" checked><b class="so-tag so-tag-ok">推奨<\/b><\/label><br>[^]*#111111/);
  assert.doesNotMatch(item, /推奨でない|推奨なし|理由:/);
});

test('推奨がない値の使いみちは、候補ごとの「推奨でない」を出さず、見出しの横に印「推奨なし」を 1 回だけ出し、その下に理由を 1 行で出す', { skip: AJV_SKIP }, () => {
  const inventory = { 値: { 色: [value('#f0f0f0', ['background', '.sample-button']), value('#d0e8ff', ['background-color', 'tr.list-selected td'])] }, 部品: [{ タグ: 'div', 種類の属性: null, クラス: ['x-button'], 回数: 4 }], 外部: { 定義のないクラス: ['x-button'] } };
  const item = itemOf(htmlOf(buildCandidates({ inventory, recordText: '' })), 'colors.primary');
  assert.equal(count(item, '推奨なし'), 1);
  assert.equal(count(item, '理由:'), 1);
  assert.doesNotMatch(item, /推奨でない|so-tag-ok/);
  assert.match(item, /<b>主の色\(ボタンの背景の色\)<\/b> <code class="so-code">colors\.primary<\/code> <b class="so-tag so-tag-warn">推奨なし<\/b><p class="reason">理由: この使いみちらしい使われ方\(ボタンの背景\)が 2 か所以上ある値がない。外の仕組みの CSS\(画面が読み込む部品の仕組みの CSS\)で決まると見られる\(調査の結果の「値の使いみちごとの見つかり方」\)<\/p>/);
  // 候補は、当たった回数が同じなので、全体の回数と値の順に、印なしで並ぶ。
  assert.equal(count(item, 'type="radio"'), 3);
});

test('推奨なしの理由は、調査の結果に「値の使いみちごとの見つかり方」があるときは、その使いみちの見立てを写し、ないときは同じ決まりで作る', { skip: AJV_SKIP }, () => {
  const base = { 値: { 色: [value('#f0f0f0', ['background', '.sample-button'])] }, 部品: [{ タグ: 'div', 種類の属性: null, クラス: ['x-button'], 回数: 4 }], 外部: { 定義のないクラス: ['x-button'] } };
  const withoutKey = choice(buildCandidates({ inventory: base, recordText: '' }), 'colors.primary').reason;
  const findings = buildFindings(base);
  findings.find((f) => f.値の使いみち.トークンの名前 === 'colors.primary').見立て = '調査の結果に書かれた見立て';
  const withKey = choice(buildCandidates({ inventory: { ...base, [FINDINGS_KEY]: findings }, recordText: '' }), 'colors.primary').reason;
  assert.match(withoutKey, /外の仕組みの CSS/);
  assert.match(withKey, /。調査の結果に書かれた見立て\(調査の結果の「値の使いみちごとの見つかり方」\)$/);
  // 推奨がある使いみちは、理由を持たない。
  assert.equal(choice(buildCandidates({ inventory: { 値: { 色: [value('#111111', ['color', 'body'], ['color', 'td'])] } }, recordText: '' }), 'colors.text').reason, null);
});

test('推奨がない段は、候補ごとの印を出さず、見出しの横に印「推奨なし」と理由を 1 回だけ出す', { skip: AJV_SKIP }, () => {
  const inventory = { 値: { 余白: [times(5, '16px'), times(4, '4px'), times(3, '2rem'), times(1, '8px')] } };
  const c = buildCandidates({ inventory, recordText: '' });
  assert.equal(choice(c, 'spacing').recommended, null);
  const item = itemOf(htmlOf(c), 'spacing');
  assert.equal(count(item, '推奨なし'), 1);
  assert.match(item, /理由: 余白の段に当てる値のうち、2 か所未満にしかない値がある\(8px\)/);
  assert.doesNotMatch(item, /推奨でない/);
  // 候補にできる値が足りない段も、理由を持つ。
  assert.match(itemOf(htmlOf(c), 'rounded'), /理由: 角の丸みの段に当てる値が、段の名前の数\(3 つ\)そろわない/);
});

test('決定の選択の HTML に、推奨でないの文字と、画面や表示の役の言葉を出さない', { skip: AJV_SKIP }, () => {
  const inventory = { 値: { 色: [value('#f0f0f0', ['background', '.sample-button'])] } };
  const html = htmlOf(buildCandidates({ inventory, recordText: '' }));
  assert.ok(!html.includes('推奨でない'));
  assert.ok(!html.includes('役'));
});

test('前の版の決定の選択(欄「役のキー」)は、「値の使いみちのキー」として読み、前の選択として引き継げる。新しい版の選択は、古い欄を受けない', { skip: AJV_SKIP }, () => {
  const result = fs.mkdtempSync(path.join(D, 'old-sel-r-'));
  const N = valueNumber('色', '#1A5FB4');
  // 前の版の欄の名前は、この試験の中だけで、読み替えの入力として書く。
  const oldSel = { 版: 'a'.repeat(12), 値: [{ 役のキー: 'colors.primary', 値の内容の番号: N }], 部品: [], 文: {}, 食い違い: {}, 確かめの印: '00000000' };
  fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(oldSel));
  const prev = previousSelection(D, result);
  // 識別と番号を持たない前の版には、読むときに付ける。
  const item = addSelectionIds({ 値: [{ 値の使いみちのキー: 'colors.primary', 値の内容の番号: N }], 部品: [] })['値'][0];
  assert.deepEqual(prev['値'], [item]);
  assert.deepEqual([...valuesByRole(prev)], [['colors.primary', [N]]]);
  // 形のファイルそのものは、新しい欄だけを受ける。
  assert.notEqual(shapeLines('決定の選択', path.join(result, '決定の選択.json')).length, 0);
  const fresh = fs.mkdtempSync(path.join(D, 'new-sel-r-'));
  fs.writeFileSync(path.join(fresh, '決定の選択.json'), JSON.stringify({ ...oldSel, 値: [item] }));
  assert.equal(shapeLines('決定の選択', path.join(fresh, '決定の選択.json')).length, 0);
  assert.deepEqual(previousSelection(D, fresh)['値'], [item]);
});
