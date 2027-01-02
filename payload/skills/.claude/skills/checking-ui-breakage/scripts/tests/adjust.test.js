#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/adjust-decide.sql、決まり/まとめ.sql/adjust-check-notes.sql、決まり/まとめ.sql/adjust-check-result.sql、決まり/まとめ.sql/adjust-summary.sql のテスト。見本の画面 1(1 回目の絞り込みのあとに一覧が初めの表示に戻る)、見本の画面 2(採番なしの文字の主キー)、見本の画面 3(アイコンだけの列)の合わせ方、前の adjust.json の項目が残ること、記録の確かめ(測る前の step で書き直した記入 fills を含む)、--check-result、--summary(kit-db.json の一意の項目の列と、主キーの控えで点検用の行を見分けたことを含む)、同じ入力から同じ adjust.json を書くことを確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node adjust.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs');
const RULES = { '': '決まり/まとめ.sql/adjust-decide.sql', '--check-notes': '決まり/まとめ.sql/adjust-check-notes.sql', '--check-result': '決まり/まとめ.sql/adjust-check-result.sql', '--summary': '決まり/まとめ.sql/adjust-summary.sql' };
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'adjust-test-'));
let failed = 0, n = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const dir = () => { const d = path.join(root, 'w' + (n++)); fs.mkdirSync(d); return d; };
const put = (d, name, v) => fs.writeFileSync(path.join(d, name), typeof v === 'string' ? v : JSON.stringify(v));
const get = (d, name) => { const f = path.join(d, name); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : undefined; };
const call = args => { const r = spawnSync(process.execPath, [SCRIPT].concat(args), { encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const run = (d, mode) => call([RULES[mode || ''], 'tmp:=' + d]);
// 決まりの中の 1 つの計算を、同じ名前の入力のファイルを置いて流し、書いた物か出した行で確かめる。
const decideNarrow = probe => { const d = setup('not-shown', {}, probe); run(d); return { set: get(d, 'adjust.json') || {} }; };
const sameTail = attempts => { const d = dir(); put(d, 'adapter-notes.json', { failure: 'f', probe: 'なし', checks: [], hooks: [], fills: [{ file: 'kit.json', path: 'p', what: 'w', why: 'y' }], attempts }); return Number(/同じ失敗が続いた回数: (\d+)/.exec(run(d, '--check-notes').out)[1]); };
const checkResult = (f, v) => { const d = dir(); put(d, 'values.json', v); put(d, 'facts.json', f); const out = run(d, '--check-result').out; const m = /受け付けた (\d+) 行のすべては/.exec(out); return { problems: out.split('\n').filter(l => l.startsWith('外れ: ')), limit: m ? { inserted: Number(m[1]) } : null }; };
const summaryLines = (adjust, items, notes, kit, kitDb, values) => { const d = dir(); const given = { 'draft.json': {}, 'adjust.json': adjust, 'items.json': items, 'adapter-notes.json': notes, 'kit-rows.json': kit, 'kit-db.json': kitDb, 'values.json': values }; for (const [k, v] of Object.entries(given)) if (v !== undefined) put(d, k, v); const r = run(d, '--summary'); assert.strictEqual(r.code, 0, r.out + r.err); return get(d, 'draft.json').adjusted; };
// 子の表 clients(文字の主キー code)と親の表 groups(数の主キー id)を持たせ、all-rejected と --summary の入力にするため。
const KIT = { built: false, row: { code: 'C-1', memo: null, name: '見本 一郎' }, child: { table: 'clients', row: { code: 'C-1', memo: null, name: '見本 一郎', rank: 2 } }, parent: { table: 'groups', row: { id: 1, title: '見本の組' } }, columns: { code: { nullable: false, primaryKey: true, type: 'TEXT' }, memo: { nullable: false, primaryKey: false, type: 'TEXT' }, name: { nullable: false, primaryKey: false, type: 'TEXT' }, groups__id: { nullable: false, primaryKey: true, type: 'INTEGER' } } };
// 失敗の種類ごとに、failure.json と probe.json(と kit-rows.json)を置いたフォルダを作る。
function setup(tag, detail, probe, extra) {
  const d = dir();
  put(d, 'failure.json', { tag, detail });
  put(d, 'probe.json', Object.assign({ tag }, probe));
  put(d, 'kit-rows.json', KIT);
  for (const [k, v] of Object.entries(extra || {})) put(d, k, v);
  return d;
}
const notShown = (tries, rejected) => setup('not-shown', { state: 'worst', condition: 'normal' }, { tries, rejected: !!rejected });
const rejected = columns => setup('all-rejected', { state: 'worst', reason: '入らない' }, { columns });
const headings = (hs, columns) => setup('unknown-headings', { headings: hs, scope: 'main' }, { columns });

// 見本の画面 1
t('見本の画面 1: 2 回目の絞り込みで出たときは、narrow が { tries: 3, waitMs: 5000, reopen: false }', () => {
  // 2 回目の絞り込みで、短い秒で出た場合を作るため。
  const d = notShown([{ way: 'narrow', shown: false, seconds: 5 }, { way: 'narrow', shown: true, seconds: 1.2 }]);
  const r = run(d); assert.strictEqual(r.code, 0, r.out + r.err);
  // 出た回が早くても、回数 3 と待ち 5000 ミリ秒の下限を使うことを見るため。
  assert.deepStrictEqual(get(d, 'adjust.json'), { narrow: { tries: 3, waitMs: 5000, reopen: false } });
  assert.ok(r.out.startsWith('書いた: ' + path.join(d, 'adjust.json') + '(narrow)'), r.out);
});
t('見本の画面 1: 開き直しで出たときは reopen が true。回数は way の中の何回目か、待ちは秒の 2 倍', () => {
  // 絞り込み 6 回のあと、開き直しの 4 回目に 3.4 秒で出た場合を作るため。
  const tries = Array.from({ length: 6 }, () => ({ way: 'narrow', shown: false, seconds: 5 })).concat([{ way: 'reopen', shown: false, seconds: 5 }, { way: 'reopen', shown: false, seconds: 5 }, { way: 'reopen', shown: false, seconds: 5 }, { way: 'reopen', shown: true, seconds: 3.4 }]);
  const d = notShown(tries); assert.strictEqual(run(d).code, 0);
  // 回数が開き直しの中の 4 回目、待ちが 3.4 秒の 2 倍の 6800 ミリ秒になることを見るため。
  assert.deepStrictEqual(get(d, 'adjust.json'), { narrow: { tries: 4, waitMs: 6800, reopen: true } });
});
t('見本の画面 1: どの回も出ないときと、DB が受け付けなかったときは、終了コード 7 で adjust.json を書かない', () => {
  const d = notShown([{ way: 'narrow', shown: false, seconds: 5 }, { way: 'reopen', shown: false, seconds: 5 }]);
  const r = run(d); assert.strictEqual(r.code, 7); assert.ok(r.out.startsWith('合わせ方がない: '), r.out); assert.strictEqual(get(d, 'adjust.json'), undefined);
  const e = notShown([], true); assert.strictEqual(run(e).code, 7); assert.strictEqual(get(e, 'adjust.json'), undefined);
  // 0.4 秒で出たときも、回数と待ちの下限を使うことを見るため。
  assert.deepStrictEqual(decideNarrow({ tries: [{ way: 'narrow', shown: true, seconds: 0.4 }] }).set, { narrow: { tries: 3, waitMs: 5000, reopen: false } });
});

// 見本の画面 2
t('見本の画面 2: 文字の型の採番なしの主キーは keys.child が mark', () => {
  const d = rejected([{ table: 'clients', column: 'code', why: '採番なしの主キー', type: 'TEXT' }]);
  const r = run(d); assert.strictEqual(r.code, 0, r.out + r.err);
  assert.deepStrictEqual(get(d, 'adjust.json'), { keys: { child: 'mark' } });
});
t('見本の画面 2: 数の型の主キーは max、親の表は keys.parent', () => {
  const d = rejected([{ table: 'clients', column: 'code', why: '採番なしの主キー', type: 'BIGINT' }, { table: 'groups', column: 'id', why: '採番なしの主キー', type: 'varchar(20)' }]);
  assert.strictEqual(run(d).code, 0);
  assert.deepStrictEqual(get(d, 'adjust.json'), { keys: { child: 'max', parent: 'mark' } });
});
t('見本の画面 2: 値なしの列は fill に入る(ふだんの 1 行の値か、型ごとの決まった値)', () => {
  const d = rejected([{ table: 'clients', column: 'rank', why: '値なし', type: 'INTEGER' }, { table: 'clients', column: 'memo', why: '値なし', type: 'TEXT' }, { table: 'groups', column: 'size', why: '値なし', type: 'numeric' }, { table: 'groups', column: 'open', why: '値なし', type: 'boolean' }]);
  assert.strictEqual(run(d).code, 0);
  assert.deepStrictEqual(get(d, 'adjust.json'), { fill: [{ side: 'child', column: 'rank', value: 2 }, { side: 'child', column: 'memo', value: '' }, { side: 'parent', column: 'size', value: 0 }, { side: 'parent', column: 'open', value: false }] });
});
t('見本の画面 2: 長さの列と、型を決められない主キーがあると終了コード 7 で、合わせられる分は書く', () => {
  const d = rejected([{ table: 'clients', column: 'code', why: '採番なしの主キー', type: 'TEXT' }, { table: 'clients', column: 'name', why: '長さ', type: 'VARCHAR(10)' }, { table: 'groups', column: 'id', why: '採番なしの主キー', type: 'BLOB' }]);
  const r = run(d); assert.strictEqual(r.code, 7);
  assert.deepStrictEqual(get(d, 'adjust.json'), { keys: { child: 'mark' } });
  assert.ok(r.out.includes('合わせ方がない: clients.name(長さ)\n'), r.out);
  assert.ok(r.out.includes('合わせ方がない: groups.id(採番なしの主キー)\n'), r.out);
});
t('見本の画面 2: uuid の型の主キーは、目印の文字が入らないので、合わせ方がない(終了コード 7)', () => {
  const d = rejected([{ table: 'clients', column: 'id', why: '採番なしの主キー', type: 'uuid' }]);
  const r = run(d); assert.strictEqual(r.code, 7);
  assert.ok(r.out.includes('合わせ方がない: clients.id(採番なしの主キー)\n'), r.out);
});
t('見本の画面 2: columns が空なら終了コード 7', () => { const d = rejected([]); assert.strictEqual(run(d).code, 7); assert.strictEqual(get(d, 'adjust.json'), undefined); });

// 見本の画面 3
t('見本の画面 3: 値を持たない列の見出しだけなら、終了コード 0 で「書く: 項目にしない見出し」(adjust.json は書かない)', () => {
  const d = headings(['操作', '★'], [{ heading: '名前', holdsRowValue: true }, { heading: '操作', holdsRowValue: false }, { heading: '★', holdsRowValue: false }]);
  const r = run(d); assert.strictEqual(r.code, 0, r.out + r.err);
  assert.strictEqual(r.out, '書く: 項目にしない見出し 「操作」、「★」(step 6-2)\n');
  assert.strictEqual(get(d, 'adjust.json'), undefined);
});
t('見本の画面 3: 値を持つ列か、probe にない見出しが混ざれば終了コード 7', () => {
  assert.strictEqual(run(headings(['操作', '名前'], [{ heading: '名前', holdsRowValue: true }, { heading: '操作', holdsRowValue: false }])).code, 7);
  assert.strictEqual(run(headings(['操作', '備考'], [{ heading: '操作', holdsRowValue: false }])).code, 7);
});

t('前の adjust.json の項目は残り、決めた項目だけ上書きする', () => {
  const d = rejected([{ table: 'clients', column: 'memo', why: '値なし', type: 'TEXT' }]);
  put(d, 'adjust.json', { narrow: { tries: 4, waitMs: 6000, reopen: false }, keys: { parent: 'max' }, fill: [{ side: 'child', column: 'memo', value: 'x' }, { side: 'parent', column: 'title', value: 't' }] });
  assert.strictEqual(run(d).code, 0);
  assert.deepStrictEqual(get(d, 'adjust.json'), { narrow: { tries: 4, waitMs: 6000, reopen: false }, keys: { parent: 'max' }, fill: [{ side: 'parent', column: 'title', value: 't' }, { side: 'child', column: 'memo', value: '' }] });
});
t('同じ入力から 2 回流すと、同じ adjust.json になる', () => {
  const cols = [{ table: 'clients', column: 'code', why: '採番なしの主キー', type: 'TEXT' }, { table: 'clients', column: 'memo', why: '値なし', type: 'TEXT' }];
  const a = rejected(cols), b = rejected(cols);
  run(a); run(b); const first = fs.readFileSync(path.join(a, 'adjust.json'), 'utf8');
  assert.strictEqual(fs.readFileSync(path.join(b, 'adjust.json'), 'utf8'), first);
  run(a); assert.strictEqual(fs.readFileSync(path.join(a, 'adjust.json'), 'utf8'), first);
});
t('tag の食い違い、読めないファイル、引数の誤りは終了コード 2', () => {
  const d = notShown([]); put(d, 'probe.json', { tag: 'all-rejected', columns: [] });
  const r = run(d); assert.strictEqual(r.code, 2); assert.match(r.err, /^理由: 合わせ方を決められない\(.*\)\nユーザーが次にすること: /);
  const e = notShown([]); put(e, 'probe.json', '{ 壊れた');
  assert.strictEqual(run(e).code, 2);
  const u = call(['決まり/まとめ.sql/adjust-decide.sql']); assert.strictEqual(u.code, 2); assert.match(u.err, /使い方に合わない/);
  assert.strictEqual(call(['決まり/まとめ.sql/adjust-decide.sql', 'tmp:=' + d, '--bad']).code, 2);
  const x = setup('x', {}, {}); const rx = run(x); assert.strictEqual(rx.code, 2); assert.match(rx.err, /tag/);
});

// --check-notes
const goodNotes = d => ({ failure: '点検用のデータの画面が描かれない', probe: fs.existsSync(path.join(d, 'probe.json')) ? 'probe.json' : 'なし', checks: [{ test: path.join(d, 'probe', 'look.e2e.ts'), found: '絞り込みの欄が、入力のあと 1 秒で消える' }], hooks: [{ name: 'afterOpen', what: '一覧の読み込みを待つ', why: '開いた直後は初めの表示に戻る' }], attempts: ['A', 'B', 'B'] });
const notesDir = withProbe => { const d = withProbe ? notShown([]) : dir(); fs.mkdirSync(path.join(d, 'probe')); put(path.join(d, 'probe'), 'look.e2e.ts', '// 見本'); return d; };
t('--check-notes: 合格は終了コード 0 で、最後の行に同じ失敗が続いた回数', () => {
  for (const withProbe of [true, false]) {
    const d = notesDir(withProbe); put(d, 'adapter-notes.json', goodNotes(d));
    const r = run(d, '--check-notes'); assert.strictEqual(r.code, 0, r.out + r.err);
    assert.ok(r.out.endsWith('同じ失敗が続いた回数: 2\n'), r.out);
  }
  assert.strictEqual(sameTail(['A', 'A', 'A']), 3); assert.strictEqual(sameTail(['A', 'B']), 1);
});
t('--check-notes: 外れは「外れ: <道>: <理由>」を 1 行ずつで終了コード 1', () => {
  const d = notesDir(true);
  const bad = Object.assign(goodNotes(d), { probe: 'なし', checks: [{ test: path.join(d, 'other.ts'), found: 'x' }, { test: path.join(d, 'probe', 'none.ts'), found: '' }], hooks: [{ name: 'beforeAll', what: 'a', why: 'b' }], attempts: [] });
  put(d, 'adapter-notes.json', bad);
  const r = run(d, '--check-notes'); assert.strictEqual(r.code, 1);
  const lines = r.out.trim().split('\n');
  assert.ok(lines.every(l => l.startsWith('外れ: ')), r.out);
  for (const p of ['probe', 'checks[0].test', 'checks[1].test', 'checks[1].found', 'hooks[0].name', 'attempts']) assert.ok(lines.some(l => l.startsWith('外れ: ' + p + ': ')), p + ' がない: ' + r.out);
  put(d, 'adapter-notes.json', Object.assign(goodNotes(d), { hooks: [] }));
  assert.strictEqual(run(d, '--check-notes').code, 1);
});
// 測る前の step で呼ばれたときの記録。調べるテストを流さず、記入だけを書き直すので、checks と hooks が空で、fills を持つ。
const preNotes = () => ({ failure: 'kit-app/public/members.html と同じ名前か、画面が呼ぶ API のパスを持つサーバー側のスクリプトが 0 件で、画面に値を渡すサーバーのコードを見つけられない。', probe: 'なし', checks: [], hooks: [], fills: [{ file: 'target-fix.json', path: 'serverScripts', what: 'server/routes.py をサーバー側のスクリプトに書いた', why: '経路を辞書 ROUTES で決めていて、名前でも経路の道筋でも見つからない' }], attempts: ['A'] });
t('--check-notes: 測る前の step の記録(hooks が空で、fills が 1 つ以上)は合格。fills の file が kit.json、kit-db.json、target-fix.json のどれでもないか、欄がないときと、hooks と fills がどちらも空のときは外れ', () => {
  const d = dir(); put(d, 'adapter-notes.json', preNotes());
  const r = run(d, '--check-notes'); assert.strictEqual(r.code, 0, r.out + r.err);
  assert.ok(r.out.endsWith('同じ失敗が続いた回数: 1\n'), r.out);
  put(d, 'adapter-notes.json', Object.assign(preNotes(), { fills: [{ file: 'items.json', path: '', what: 'a', why: '' }] }));
  const b = run(d, '--check-notes'); assert.strictEqual(b.code, 1);
  for (const p of ['fills[0].file', 'fills[0].path', 'fills[0].why']) assert.ok(b.out.includes('外れ: ' + p + ': '), p + ' がない: ' + b.out);
  put(d, 'adapter-notes.json', Object.assign(preNotes(), { fills: [] }));
  const c = run(d, '--check-notes'); assert.strictEqual(c.code, 1); assert.ok(c.out.includes('外れ: hooks: hooks と fills のどちらも空'), c.out);
  put(d, 'adapter-notes.json', Object.assign(preNotes(), { fills: 'x' }));
  assert.ok(run(d, '--check-notes').out.includes('外れ: fills: 配列でない'));
});
t('--summary: 測る前の step で書き直した記入 fills を、「記入で合わせたところ:」の行で、アダプタで合わせたところの前に書く', () => {
  assert.deepStrictEqual(summaryLines(undefined, undefined, Object.assign(preNotes(), { hooks: [{ name: 'afterOpen', what: 'a', why: 'b' }] })), [
    '記入で合わせたところ: target-fix.json の serverScripts(server/routes.py をサーバー側のスクリプトに書いた。経路を辞書 ROUTES で決めていて、名前でも経路の道筋でも見つからない)',
    'アダプタで合わせたところ: afterOpen(a。b)',
  ]);
});

// --check-result
const values = () => ({ sets: { sample: [{ code: 'C-1', name: '見本 一郎', rank: 12 }], worst: [{}, {}, {}] }, values: [{ state: 'worst', row: 0, search: ['あ'] }, { state: 'worst', row: 1, search: ['い'] }, { state: 'worst', row: 2, search: ['う'] }, { state: 'worst', row: 2, search: [] }, { state: 'empty', search: [] }] });
const facts = (rowsFound, sampleTexts, rejectedRows) => ({ runs: [{ condition: 'normal', state: 'sample', texts: sampleTexts, errors: [] }, { condition: 'normal', state: 'worst', rowsFound, texts: [], errors: [] }], rejected: (rejectedRows || []).map(row => ({ state: 'worst', row })), db: true });
t('--check-result: 受け付けた点検用の行がすべて出て、ふだんの 1 行の値が出たら合格', () => {
  // 点検用の 3 行のうち 1 行を DB が受け付けなかったので、2 行が出れば全部が出たことになるため。
  const d = dir(); put(d, 'values.json', values()); put(d, 'facts.json', facts(2, ['div:0\t見本 一郎', 'td:列0\tC-0'], [1]));
  const r = run(d, '--check-result'); assert.strictEqual(r.code, 0, r.out + r.err); assert.ok(r.out.startsWith('合格: '), r.out);
});
t('--check-result: 一部だけ出たときと、ふだんの 1 行の値が出ないときは不合格', () => {
  // 受け付けた 3 行のうち 2 行だけが出た、一部だけの場合を作るため。
  const d = dir(); put(d, 'values.json', values()); put(d, 'facts.json', facts(2, ['div:0\t見本 一郎']));
  const r = run(d, '--check-result'); assert.strictEqual(r.code, 1); assert.ok(r.out.includes('一部だけ出た'), r.out);
  // 数字だけの文字「0」で合格にしないことも確かめるため。
  assert.strictEqual(checkResult(facts(3, ['div:0\t別の文字', 'td:0\t0']), values()).problems.length, 1);
  assert.strictEqual(checkResult(facts(3, ['td:0\tC-0']), values()).problems.length, 0);
});
t('--check-result: 1,000 件の状態で、画面の一覧の行(listRows)が DB が受け付けた行より少ないときは、外れにせず、合格の行のあとに「一部だけ:」の 1 行で、受け付けた行の数と理由を出し、実行ごとに変わる画面に出た行の数を出さない', () => {
  const many = (listRows, rejectedIndexes) => { const f = facts(3, ['td:0\tC-0']); f.runs.push({ condition: 'normal', state: 'many', listRows, texts: [], errors: [] }); f.rejected = f.rejected.concat((rejectedIndexes || []).map(index => ({ state: 'many', index }))); return f; };
  // 1,000 件の状態の行の数を、make-values.js の 1,000 件の組と同じにするため。
  const v = values(); v.sets.many = Array.from({ length: 1000 }, () => ({}));
  // 受け付けた 1000 行より少ない 100 行だけが画面に出た場合を作るため。
  const d = dir(); put(d, 'values.json', v); put(d, 'facts.json', many(100));
  const r = run(d, '--check-result'); assert.strictEqual(r.code, 0, r.out + r.err);
  assert.deepStrictEqual(r.out.split('\n'), ['合格: 点検用の行 3 行がすべて画面に出て、ふだんの 1 行の値の文字も出た', '一部だけ: 1,000 件の状態は、DB が受け付けた 1000 行のすべては画面に出なかった(画面が一度に出す数に上限がある(ページ分けか API の上限)。崩れではないので合わせず、レポートに理由を載せる)', '']);
  // 受け付けなかった行の番号の重なり(2 が 2 回)を 1 回と数え、受け付けた行を 998 とすることを見るため。
  assert.deepStrictEqual(checkResult(many(100, [1, 2, 2]), v).limit, { inserted: 998 });
  // 受け付けた 998 行がすべて出たときは、上限なしとすることを見るため。
  assert.strictEqual(checkResult(many(998, [1, 2]), v).limit, null);
  // 数えていないときに上限があると決めないため。
  assert.strictEqual(checkResult(facts(3, ['td:0\tC-0']), v).limit, null);
  // 受け付けた行より多く出たときは、一部だけにしないことを見るため。
  const d2 = dir(); put(d2, 'values.json', v); put(d2, 'facts.json', many(1002));
  assert.ok(!run(d2, '--check-result').out.includes('一部だけ'));
});
t('--summary: 記録の what が句点で終わっても、what と why の間の句点を重ねない(「。。」を出さない)', () => {
  assert.deepStrictEqual(summaryLines(undefined, undefined, { hooks: [{ name: 'patchRow', what: '行の列を値なしにする。', why: '外部キーの違反だった。' }], fills: [{ file: 'kit.json', path: 'screen', what: '画面のパスを書き直した。 ', why: '経路が違った' }] }), [
    '記入で合わせたところ: kit.json の screen(画面のパスを書き直した。経路が違った)',
    'アダプタで合わせたところ: patchRow(行の列を値なしにする。外部キーの違反だった。)',
  ]);
});

// --summary
t('--summary: adjust.json、items.json の others、adapter-notes.json から adjusted を書く', () => {
  const d = dir(); put(d, 'kit-rows.json', KIT); put(d, 'draft.json', { counts: { fixes: 0 } });
  put(d, 'adjust.json', { narrow: { tries: 3, waitMs: 5000, reopen: false }, keys: { child: 'mark', parent: 'max' }, fill: [{ side: 'child', column: 'memo', value: '' }] });
  put(d, 'items.json', { items: [], normal: {}, others: [{ text: '操作', reason: '値を持たない列', source: 'list.tsx:3' }] });
  put(d, 'adapter-notes.json', { checks: [{ test: 'probe/a.ts', found: '絞り込みの欄が消える' }], hooks: [{ name: 'afterOpen', what: '一覧の読み込みを待つ', why: '開いた直後は初めの表示に戻る' }] });
  const r = run(d, '--summary'); assert.strictEqual(r.code, 0, r.out + r.err); assert.ok(r.out.startsWith('書いた: '), r.out);
  const draft = get(d, 'draft.json');
  assert.deepStrictEqual(draft.counts, { fixes: 0 });
  assert.deepStrictEqual(draft.adjusted, [
    '絞り込みのやり直し: 3 回まで、1 回 5 秒待つ(開き直さない)',
    '主キーの値の作り方: clients.code は識別用の文字と番号',
    '主キーの値の作り方: groups.id は今ある最大の番号の次からの番号',
    '値なしの列に入れた値: clients.memo',
    '項目にしない見出し: 「操作」(値を持たない列)',
    'アダプタで合わせたところ: afterOpen(一覧の読み込みを待つ。開いた直後は初めの表示に戻る)',
    'アダプタの前に調べたこと: 絞り込みの欄が消える',
  ]);
});
t('--summary: 合わせたところがないときは空の配列を書く。draft.json がないときは終了コード 2', () => {
  const d = dir(); put(d, 'draft.json', {});
  assert.strictEqual(run(d, '--summary').code, 0); assert.deepStrictEqual(get(d, 'draft.json').adjusted, []);
  assert.deepStrictEqual(summaryLines(undefined, undefined, undefined, undefined), []);
  assert.strictEqual(run(dir(), '--summary').code, 2);
});
t('--summary: kit-db.json の一意の列(子の表と親の表)のうち項目の列を、合わせたところに 1 行ずつ書く。親の表の列で子の表に同じ名前の列があるときは「<親の表の名前>__<列>」の項目で見る。項目でない一意の列は書かない', () => {
  const d = dir(); put(d, 'kit-rows.json', KIT); put(d, 'draft.json', {});
  put(d, 'items.json', { items: [{ name: 'name' }, { name: 'title' }, { name: 'groups__name' }] });
  const u = (column) => ({ column, maxLength: 20, evidence: { file: 'a', line: 1, quote: 'xxxx' } });
  put(d, 'kit-db.json', { child: { table: 'clients', unique: [u('name'), u('code')] }, parent: { table: 'app.groups', unique: [u('title'), u('name'), u('slug')] } });
  assert.strictEqual(run(d, '--summary').code, 0);
  assert.deepStrictEqual(get(d, 'draft.json').adjusted, [
    '一意の項目の列の値: clients.name は、同じ値の行を入れられないので、DB か同じ状態の前の行と重なる点検用の値だけ、末尾 4 文字を行ごとの番号に置き換えた',
    '一意の項目の列の値: app.groups.title は、同じ値の行を入れられないので、DB か同じ状態の前の行と重なる点検用の値だけ、末尾 4 文字を行ごとの番号に置き換えた',
    '一意の項目の列の値: app.groups.name は、同じ値の行を入れられないので、DB か同じ状態の前の行と重なる点検用の値だけ、末尾 4 文字を行ごとの番号に置き換えた',
  ]);
  assert.deepStrictEqual(summaryLines(undefined, { items: [{ name: 'name' }] }, undefined, undefined, { child: { table: 'clients', unique: [u('name')] }, parent: 'ない' }), ['一意の項目の列の値: clients.name は、同じ値の行を入れられないので、DB か同じ状態の前の行と重なる点検用の値だけ、末尾 4 文字を行ごとの番号に置き換えた']);
});
t('--summary: kit-rows.json の目印の列の候補 marks がすべて項目の列(items.json の name と values.json の値の組のキー)か空のときは、主キーの控えで点検用の行を見分けたことを 1 行目に書く。項目でない候補があるときと、marks がないときは書かない', () => {
  const KEYED = '点検用の行の見分け方: 識別用の文字を入れられる列が、すべて項目の列か、ないので、入れた行の主キーを控え(work/worst-case/inserted-keys.json)に書いて点検用の行を見分け、その主キーで消した';
  const d = dir(); put(d, 'draft.json', {});
  put(d, 'kit-rows.json', Object.assign({}, KIT, { marks: [{ side: 'child', column: 'role', name: 'role' }, { side: 'parent', column: 'player_name', name: 'player_name' }] }));
  put(d, 'items.json', { items: [{ name: 'role' }] });
  put(d, 'values.json', { sets: { sample: [{ role: 'ボス', player_name: 'a' }] } });
  assert.strictEqual(run(d, '--summary').code, 0);
  assert.deepStrictEqual(get(d, 'draft.json').adjusted, [KEYED]);
  assert.deepStrictEqual(summaryLines(undefined, undefined, undefined, { marks: [] }), [KEYED]);
  assert.deepStrictEqual(summaryLines(undefined, { items: [{ name: 'role' }] }, undefined, { marks: [{ side: 'child', column: 'memo', name: 'memo' }] }), []);
  assert.deepStrictEqual(summaryLines(undefined, undefined, undefined, KIT), []);
});

fs.rmSync(root, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
