#!/usr/bin/env node
// 目的: usage-table.mjs が、値の使いみちの表の 11 件の使われ方を、表にする前の判定関数と同じ判定で読むことと、使いみち 1 件の判定(決まっている、決まっていない)、関係する部品の判定、値の使いみちごとの見つかり方の見立て(外の仕組みの CSS、使っていない、1 つに決まらない)、推奨なしの理由を、決めた入力で決めた値にすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の usage-table.mjs と assets/値の使いみちの表.json
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { buildFindings, DECIDED, hasState, hasType, isDecided, lastElement, splitSelectorList, isRelated, isScaleDecided, matchesUse, OUTSIDE_GUESS, pickScale, rankValues, reasonOfScale, reasonOfUsage, REQUEST, SCALES, SPLIT_GUESS, UNDECIDED, UNUSED_GUESS, USAGES } from '../../../共通/scripts/usage-table.mjs';

const usage = (token) => USAGES().find((u) => u['トークンの名前'] === token);

// 表にする前の、スクリプトの中にあった判定関数(同じ判定になることの確かめの基準)。
const PRIMARY = /button|btn|submit|primary|\.active|selected|current/i;
const BODY_TYPES = ['html', 'body', 'p', 'td', 'th', 'li', 'label'];
const background = (p) => p === 'background' || p === 'background-color';
const bodyText = (p, s) => hasType(s, BODY_TYPES);
// 見出しを表すクラスの名前の語を含むセレクタも、見出しとする。
const title = (p, s) => hasType(s, ['h1']) || /title|heading|headline/i.test(s);
const BEFORE = {
  'colors.primary': (p, s) => (background(p) && PRIMARY.test(s)) || (p === 'color' && hasType(s, ['a'])),
  'colors.on-primary': (p, s) => p === 'color' && PRIMARY.test(s),
  'colors.text': (p, s) => p === 'color' && hasType(s, BODY_TYPES),
  // 地の面を表すクラスの名前の語を含むセレクタも、地の面とする。
  'colors.surface': (p, s) => background(p) && (hasType(s, ['html', 'body', 'main']) || /container|wrapper|page/i.test(s)),
  'colors.border': (p) => p.startsWith('border') || p.startsWith('outline'),
  'colors.error': (p, s) => /error|danger|alert|invalid|warn|required/i.test(s),
  'typography.body-md.fontFamily': bodyText,
  'typography.body-md.fontSize': bodyText,
  'typography.body-md.lineHeight': bodyText,
  'typography.headline-lg.fontSize': title,
  'typography.headline-lg.fontWeight': title,
};

test('値の使いみちの表は、11 件の使いみちと 2 件の段を持ち、条件の欄は決めた名前だけを持つ', { skip: AJV_SKIP }, () => {
  assert.deepEqual(USAGES().map((u) => u['トークンの名前']), Object.keys(BEFORE));
  assert.deepEqual(SCALES().map((s) => [s['トークンの名前'], s['段の名前'].length]), [['rounded', 3], ['spacing', 4]]);
  for (const u of USAGES()) {
    for (const k of ['トークンの名前', '名前', '説明', '使われ方の呼び名', '値の種類']) assert.ok(typeof u[k] === 'string' && u[k] !== '', `${u['トークンの名前']} の ${k}`);
    assert.ok(u['説明'].startsWith(u['名前']) && u['説明'].includes('('), '説明は、名前に続けて括弧の中に使われ方を持つ');
    assert.ok(u['使われ方'].length > 0);
    for (const c of u['使われ方']) {
      const keys = Object.keys(c);
      assert.ok(keys.length > 0 && keys.every((k) => ['プロパティが等しい', 'プロパティの頭', '型のセレクタ', '最後の要素の型のセレクタ', 'セレクタの文字の並び', '最後の要素の文字の並び'].includes(k)), JSON.stringify(c));
      // 表の文字の並びが、正規表現として読めることを確かめる(読めないと例外が出る)。
      for (const k of ['セレクタの文字の並び', '最後の要素の文字の並び']) if (c[k]) new RegExp(c[k], 'i');
    }
    assert.ok(Array.isArray(u['当たらないセレクタの形']) && u['当たらないセレクタの形'].length > 0, `${u['トークンの名前']} の当たらないセレクタの形`);
    for (const e of u['当たらないセレクタの形']) {
      const keys = Object.keys(e);
      assert.ok(keys.length === 1 && ['最後の要素のタグ', 'どこかにある状態の語', '最後の要素のクラスの名前に含む語', 'セレクタの文字の並び'].includes(keys[0]), JSON.stringify(e));
      // 表の文字の並びが、正規表現として読めることを確かめる(読めないと例外が出る)。
      if (keys[0] === 'セレクタの文字の並び') new RegExp(e[keys[0]], 'i');
      else assert.ok(Array.isArray(e[keys[0]]) && e[keys[0]].length > 0);
    }
    for (const r of u['関係する部品']) assert.ok(Object.keys(r).length === 1 && ['タグ', '種類の属性', 'クラスの名前に含む語'].includes(Object.keys(r)[0]), JSON.stringify(r));
  }
});

test('当たらないセレクタの形に当たらないセレクタでは、使われ方は、表にする前の判定関数と、プロパティとセレクタのすべての組で同じ判定になる', { skip: AJV_SKIP }, () => {
  const properties = ['background', 'background-color', 'color', 'border', 'border-bottom', 'outline-color', 'Color', 'font-size', 'margin'];
  const selectors = ['body', 'html,body', 'p.lead', 'a', '.btn', '.btn-primary', 'button', '.Active', '.container', 'main', '.page-wrapper', '.error', '.is-invalid', '.alert-danger', 'h1', 'h1.title', '.page-heading', 'div.card', '.tbody', 'thead', '.headline', '.body-x', 'label', 'li', '.current', '.required'];
  // 画面の背景の色の「.container」などは、表にする前も今も最後の要素が入れ物なので同じ。ここで比べない組は、次の試験が決める。
  // 枠線の色は、今の表では error などの語を持つセレクタを数えず、表にする前の判定と結果が変わるので、その組は比べない。
  const skip = (token, p, s) => token === 'colors.border' && /error|invalid|alert|required/.test(s) && /^(border|outline)/.test(p.toLowerCase());
  for (const [token, before] of Object.entries(BEFORE)) {
    for (const p of properties) for (const s of selectors) {
      if (skip(token, p, s)) continue;
      assert.equal(matchesUse(usage(token), p, s), Boolean(before(p.toLowerCase(), s)), `${token} ${p} ${s}`);
    }
  }
});

// 値の使いみちごとの、数える例と、当たらないセレクタの形で数えない例([プロパティ, セレクタ])。数えない例は、使われ方だけなら当たる形を選ぶ。
const EXAMPLES = {
  'colors.primary': { count: [['background', 'button.btn-primary'], ['color', 'a']], skip: [['background', 'tr.selected td'], ['background', 'li.active'], ['background-color', 'input.readonly.primary'], ['background', 'button:hover'], ['color', 'a:focus']] },
  'colors.on-primary': { count: [['color', 'button.btn-primary']], skip: [['color', 'td.btn-cell'], ['color', 'li.active'], ['color', 'button:disabled']] },
  'colors.text': { count: [['color', 'body'], ['color', 'td.num']], skip: [['color', 'tr.selected td'], ['color', 'label input'], ['color', 'p:hover'], ['color', 'td[readonly]'], ['color', 'table.sample-amount th.sample-item']] },
  'colors.surface': { count: [['background', 'body'], ['background-color', 'html'], ['background', '#app .page-wrapper'], ['background', 'html, body']], skip: [['background-color', '#app input.sample-readonly-text'], ['background-color', 'input.readonly'], ['background-color', 'tr.selected td'], ['background', '.container input'], ['background', '.container .row'], ['background', '.page-item'], ['background', 'body:hover'], ['background', 'select, .container button']] },
  'colors.border': { count: [['border', 'input.text'], ['border-color', 'td'], ['outline-color', 'button.btn']], skip: [['border-color', 'input:focus'], ['border-color', 'input.is-invalid'], ['border-color', 'tr.selected td'], ['border', 'input[disabled]'], ['border-color', 'input.sample-readonly-text'], ['border-color', 'input:read-only']] },
  'colors.error': { count: [['color', '.error'], ['border-color', 'input.is-invalid'], ['background', '.alert-danger']], skip: [['background', 'body.error'], ['background', '.error-page'], ['color', '.error:hover'], ['border-color', '.is-invalid:focus']] },
  'typography.body-md.fontFamily': { count: [['font-family', 'body'], ['font-family', 'p.lead']], skip: [['font-family', 'label input'], ['font-family', 'li.selected'], ['font-family', 'p:hover'], ['font-family', 'table.sample-amount th.sample-item']] },
  'typography.body-md.fontSize': { count: [['font-size', 'td'], ['font-size', 'body']], skip: [['font-size', 'td select'], ['font-size', 'li:focus'], ['font-size', 'p.is-disabled'], ['font-size', 'table.sample-amount th.sample-item']] },
  'typography.body-md.lineHeight': { count: [['line-height', 'body'], ['line-height', 'li']], skip: [['line-height', 'p textarea'], ['line-height', 'td.readonly'], ['line-height', 'table.sample-amount th.sample-item']] },
  'typography.headline-lg.fontSize': { count: [['font-size', 'h1'], ['font-size', '.page-title']], skip: [['font-size', 'th.title'], ['font-size', 'h1:hover'], ['font-size', '.title-input input'], ['font-size', 'tr.heading']] },
  'typography.headline-lg.fontWeight': { count: [['font-weight', 'h1'], ['font-weight', '.card-heading']], skip: [['font-weight', 'td.headline'], ['font-weight', 'h1.selected'], ['font-weight', '.title button']] },
};

test('値の使いみちごとに、数える例と、当たらないセレクタの形で数えない例を 1 件以上持ち、すべての使いみちを例が覆う', { skip: AJV_SKIP }, () => {
  assert.deepEqual(Object.keys(EXAMPLES), USAGES().map((u) => u['トークンの名前']));
  for (const [token, { count, skip }] of Object.entries(EXAMPLES)) {
    assert.ok(count.length > 0 && skip.length > 0, token);
    for (const [p, s] of count) assert.equal(matchesUse(usage(token), p, s), true, `${token} は ${s} の ${p} を数える`);
    for (const [p, s] of skip) assert.equal(matchesUse(usage(token), p, s), false, `${token} は ${s} の ${p} を数えない`);
  }
});

test('画面の背景の色: body は数え、読むだけの入力欄と選んだ行のセルは数えず、数えない形ごとに 1 つずつ数えないことを確かめる', { skip: AJV_SKIP }, () => {
  const surface = usage('colors.surface');
  assert.equal(matchesUse(surface, 'background', 'body'), true);
  assert.equal(matchesUse(surface, 'background-color', 'input.readonly'), false);
  assert.equal(matchesUse(surface, 'background-color', 'tr.selected td'), false);
  // 最後の要素のタグ
  for (const t of ['input', 'select', 'textarea', 'button', 'td', 'th', 'tr', 'li']) assert.equal(matchesUse(surface, 'background', `.page-wrapper ${t}`), false, t);
  // 状態(疑似クラス、属性、クラスの名前に含む語)
  for (const s of ['body:hover', 'body:focus', 'body:disabled', 'body[readonly]', 'body[disabled]', 'body.readonly', 'body.selected', 'body.is-disabled', 'body:read-only']) assert.equal(matchesUse(surface, 'background', s), false, s);
  // 最後の要素のクラス
  for (const c of ['input', 'button', 'btn', 'cell', 'row', 'item']) assert.equal(matchesUse(surface, 'background', `div.page-${c}`), false, c);
  // セレクタの並びは、1 つずつ見る
  assert.equal(matchesUse(surface, 'background', 'input.readonly, body'), true);
  // 最後の要素が入れ物でも、祖先の入れ物は数えない
  assert.equal(matchesUse(surface, 'background', '.page-wrapper .panel'), false);
});

test('セレクタの最後の要素と状態の語の読み取り', () => {
  assert.deepEqual(lastElement('#app > ul.menu li.Item:not(.x)[data-a="b c"]'), { text: 'li.Item:not(.x)[data-a="b c"]', tag: 'li', classes: ['item'] });
  assert.deepEqual(lastElement('.a.b'), { text: '.a.b', tag: '', classes: ['a', 'b'] });
  assert.deepEqual(splitSelectorList('a:is(b, c), d ,e'), ['a:is(b, c)', 'd', 'e']);
  assert.equal(hasState('tr.list-selected td', ['selected']), true);
  assert.equal(hasState('select.box', ['selected']), false);
});

const value = (v, ...at) => ({ 内容の番号: `v-${'0'.repeat(15)}${v.length % 10}`, 値: v, 回数: at.length, 出現: at.map(([プロパティ, セレクタ], i) => ({ ファイル: 'a.css', 行: i + 1, 引用: v, プロパティ, セレクタ })) });
const ranked = (hits) => hits.map((n) => ({ hits: n }));

test('使いみち 1 件は、場所が 2 か所以上の値があり、その数が 2 番目の値より多いときだけ、決まっている', () => {
  assert.equal(isDecided(ranked([2, 0])), true);
  assert.equal(isDecided(ranked([3, 2, 2])), true);
  assert.equal(isDecided(ranked([2])), true);
  assert.equal(isDecided(ranked([2, 2])), false);
  assert.equal(isDecided(ranked([1, 0])), false);
  assert.equal(isDecided(ranked([])), false);
});

test('段は、値が段の名前の数だけそろい、すべての値が 2 か所以上にあるときだけ、決まっている', { skip: AJV_SKIP }, () => {
  const rounded = SCALES().find((s) => s['トークンの名前'] === 'rounded');
  const items = (counts) => counts.map((n, i) => ({ value: `${i + 1}px`, count: n, occurrences: [], number: `v-${i}` }));
  assert.equal(isScaleDecided(rounded, items([3, 2, 2])), true);
  assert.equal(isScaleDecided(rounded, items([3, 2, 1])), false);
  assert.equal(isScaleDecided(rounded, items([3, 2])), false);
  const inventory = { 値: { 角の丸み: [value('4px', ['border-radius', '.a'], ['border-radius', '.b']), value('8px', ['border-radius', '.a']), value('16px', ['border-radius', '.a'], ['border-radius', '.c'])] } };
  assert.deepEqual(pickScale(inventory, rounded).map((x) => x.value), ['4px', '8px', '16px']);
  // 理由の文が、足りない値の名前か、候補にできる値の数を挙げるかを見る(括弧は、文の中の文字として探す)
  assert.match(reasonOfScale(rounded, pickScale(inventory, rounded)), /2 か所未満にしかない値がある\(8px\)/);
  assert.match(reasonOfScale(rounded, pickScale({ 値: { 角の丸み: [value('4px', ['border-radius', '.a'])] } }, rounded)), /段の名前の数\(3 つ\)そろわない\(候補にできる値は 1 種類\)/);
});

test('関係する部品は、タグ、種類の属性、クラスの名前に含む語のどれかに当たる部品', { skip: AJV_SKIP }, () => {
  const primary = usage('colors.primary');
  const part = (タグ, 種類の属性, クラス) => ({ タグ, 種類の属性, クラス, 回数: 1 });
  assert.equal(isRelated(primary, part('button', null, [])), true);
  assert.equal(isRelated(primary, part('input', 'submit', [])), true);
  assert.equal(isRelated(primary, part('input', 'text', [])), false);
  assert.equal(isRelated(primary, part('div', null, ['x-Button'])), true);
  assert.equal(isRelated(primary, part('div', null, ['my-btn-lg'])), true);
  assert.equal(isRelated(primary, part('div', null, ['card'])), false);
  assert.equal(isRelated(usage('colors.text'), part('button', null, ['btn'])), false, '関係する部品がない使いみち');
});

// 案件の中で決まっている値と、決まっていない値と、定義がリポジトリにない部品を持つ、架空の調査の結果。
const inventory = () => ({
  値: {
    色: [
      value('#111111', ['color', 'body'], ['color', 'td']),
      value('#f0f0f0', ['background', '.sample-button']),
      value('#d0e8ff', ['background-color', 'tr.list-selected td']),
    ],
  },
  部品: [
    { タグ: 'div', 種類の属性: null, クラス: ['x-button'], 回数: 4 },
    { タグ: 'button', 種類の属性: 'submit', クラス: ['btn'], 回数: 2 },
    { タグ: 'span', 種類の属性: null, クラス: ['badge'], 回数: 9 },
  ],
  外部: { 読み込み: [], 定義のないクラス: ['x-button'] },
});
const finding = (list, token) => list.find((f) => f['値の使いみち']['トークンの名前'] === token);

test('値の使いみちごとの見つかり方: 案件の中で決まっている使いみちは、見立てと人にしてほしいことを持たない', { skip: AJV_SKIP }, () => {
  const f = finding(buildFindings(inventory()), 'colors.text');
  // 番号は、接頭辞と 16 桁の 16 進数の形だけを受ける形のファイルに合わせる
  assert.match(f.内容の番号, /^u-[0-9a-f]{16}$/);
  const { id: _id, 内容の番号: _content, ...rest } = f;
  assert.deepEqual(rest, { 値の使いみち: { 説明: '本文の文字の色(本文のタグの文字の色)', トークンの名前: 'colors.text' }, 判定: DECIDED, 見つかった値: [{ 値: '#111111', 場所の数: 2, 場所: [{ ファイル: 'a.css', 行: 1, セレクタ: 'body' }, { ファイル: 'a.css', 行: 2, セレクタ: 'td' }] }], 関係する部品: [], 見立て: null, 人にしてほしいこと: null });
});

test('値の使いみちごとの見つかり方: 場所が 1 か所ずつの値だけで、関係する部品のクラスの定義がリポジトリにないときは、外の仕組みの CSS で決まると見られる', { skip: AJV_SKIP }, () => {
  const f = finding(buildFindings(inventory()), 'colors.primary');
  assert.equal(f.判定, UNDECIDED);
  // 選んだ行のセル(tr.list-selected td)の背景は、主の色の使われ方に数えない。
  assert.deepEqual(f.見つかった値.map((v) => [v.値, v.場所の数, v.場所[0].セレクタ]), [['#f0f0f0', 1, '.sample-button']]);
  assert.deepEqual(f.関係する部品, [{ 部品: 'div.x-button', 回数: 4, 定義がリポジトリにないクラス: ['x-button'] }, { 部品: 'button[type=submit].btn', 回数: 2, 定義がリポジトリにないクラス: [] }]);
  assert.equal(f.見立て, OUTSIDE_GUESS);
  assert.equal(f.人にしてほしいこと, REQUEST);
});

test('値の使いみちごとの見つかり方: 値も関係する部品もないときは使っていないと見られ、関係する部品の定義が揃うときは 1 つに決まらないと見られる', { skip: AJV_SKIP }, () => {
  const none = finding(buildFindings(inventory()), 'colors.error');
  assert.deepEqual([none.判定, none.見つかった値, none.関係する部品, none.見立て, none.人にしてほしいこと], [UNDECIDED, [], [], UNUSED_GUESS, REQUEST]);
  const defined = inventory();
  defined.外部.定義のないクラス = [];
  assert.equal(finding(buildFindings(defined), 'colors.primary').見立て, SPLIT_GUESS);
  const tie = { 値: { 色: [value('#111111', ['color', 'body'], ['color', 'td']), value('#222222', ['color', 'p'], ['color', 'li'])] } };
  assert.deepEqual([finding(buildFindings(tie), 'colors.text').判定, finding(buildFindings(tie), 'colors.text').見立て], [UNDECIDED, SPLIT_GUESS]);
});

test('値の使いみちごとの見つかり方は、表の使いみちの数だけ、表の順に出し、値は 5 種類まで、場所は 5 か所までにする', { skip: AJV_SKIP }, () => {
  const many = { 値: { 色: [value('#000001', ...Array(7).fill(['color', 'body'])), ...[2, 3, 4, 5, 6, 7].map((n) => value(`#00000${n}`, ['color', 'p']))] } };
  const list = buildFindings(many);
  assert.deepEqual(list.map((f) => f['値の使いみち']['トークンの名前']), USAGES().map((u) => u['トークンの名前']));
  const text = finding(list, 'colors.text');
  assert.equal(text.見つかった値.length, 5);
  assert.deepEqual([text.見つかった値[0].場所の数, text.見つかった値[0].場所.length], [7, 5]);
});

test('推奨なしの理由は、使われ方の呼び名と、調査の結果の見立てを写す', { skip: AJV_SKIP }, () => {
  const f = finding(buildFindings(inventory()), 'colors.primary');
  assert.equal(reasonOfUsage(usage('colors.primary'), f), `この使いみちらしい使われ方(ボタンの背景)が 2 か所以上ある値がない。${OUTSIDE_GUESS}(調査の結果の「値の使いみちごとの見つかり方」)`);
  const tie = { 値: { 色: [value('#111111', ['color', 'body'], ['color', 'td']), value('#222222', ['color', 'p'], ['color', 'li'])] } };
  // 同じ数の値が 2 つあるときの理由の文は、使われ方の呼び名から始まる
  assert.match(reasonOfUsage(usage('colors.text'), finding(buildFindings(tie), 'colors.text')), /^この使いみちらしい使われ方\(本文のタグの文字\)の場所の数が、1 番多い値と 2 番目の値で同じ。/);
});

test('値の並べ方は、使われ方の場所の数、全体の回数、値の順', { skip: AJV_SKIP }, () => {
  const list = rankValues({ 値: { 色: [value('#bbbbbb', ['color', 'x']), value('#aaaaaa', ['color', 'x']), value('#cccccc', ['color', 'x'], ['color', 'y'], ['color', 'z']), value('#dddddd', ['color', 'body'])] } }, usage('colors.text'));
  assert.deepEqual(list.map((c) => [c.x.value, c.hits]), [['#dddddd', 1], ['#cccccc', 0], ['#aaaaaa', 0], ['#bbbbbb', 0]]);
});
