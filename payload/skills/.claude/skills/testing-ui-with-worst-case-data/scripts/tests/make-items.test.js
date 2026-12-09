#!/usr/bin/env node
// make-items.js のテスト。型を最初の はい で決めること、画面に出す名前(heading の text、ないときはキー)、英字の括弧と列の番号の外れ、ふだんの 1 行の 3 つの取り方(ブラウザ側の vm、API、DB の kit-rows.json)、表示する値の一覧、わざと外した記入(形、引用がその行にない、決まらない、選択肢の外)での止まり、make-values.js が items.json を読めることを確かめる。
// 使い方: node make-items.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { decideType, loadRows, ORDER } = require('../make-items.js');
const { make } = require('../make-values.js');

const SCRIPT = path.join(__dirname, '..', 'make-items.js');
const SAMPLE = path.join(__dirname, 'facts-sample');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'make-items-test-'));
let failed = 0, n = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const ev = (file, line, quote) => ({ file, line, quote });
const yes = e => ({ answer: 'はい', evidence: e });
const no = { answer: 'いいえ' };
const types = (first, q0) => { const o = { q1: no, q2: no, q3: no, q4: no, q5: no, q6: no, q7: no }; if (q0) o.q0 = q0; Object.assign(o, first); return o; };
const facts = () => ({ items: [
  { name: 'id', draw: ev('list.js', 3, 'r.name.charAt(0)'), heading: 'ない', type: types({ q1: yes(ev('schema.sql', 2, 'id INTEGER PRIMARY KEY')) }), required: yes(ev('schema.sql', 2, 'PRIMARY KEY')), stops: no, limit: 'ない', source: ev('members.js', 3, "id: 'M-001'") },
  { name: 'name', draw: ev('list.js', 3, 'r.name.charAt(0)'), heading: { kind: '列名', text: '名前', evidence: ev('table.html', 2, '<th>名前</th>') }, type: types({ q6: yes(ev('members.js', 3, "name: '架空 太郎'")) }), required: yes(ev('schema.sql', 3, 'NOT NULL')), stops: yes(ev('list.js', 3, 'r.name.charAt(0)')), limit: { value: 40, evidence: ev('schema.sql', 3, 'VARCHAR(40)') }, source: ev('members.js', 3, "name: '架空 太郎'") },
  { name: 'email', draw: ev('list.js', 3, 'r.email'), heading: { kind: '列名', text: 'メールアドレス', evidence: ev('table.html', 2, '<th>メールアドレス(email)</th>') }, type: types({ q3: yes(ev('members.js', 3, "email: 'taro@example.com'")) }), required: no, stops: no, limit: { value: 120, evidence: ev('schema.sql', 4, 'VARCHAR(120)') }, source: ev('members.js', 3, "email: 'taro@example.com'") },
  { name: 'role', draw: ev('list.js', 3, 'r.name.charAt(0)'), heading: 'ない', type: types({}), required: no, stops: no, limit: 'ない', source: ev('members.js', 3, "role: '見本の係'") },
  { name: 'point', draw: ev('list.js', 3, 'r.name.charAt(0)'), heading: { kind: '列名', text: 'ポイント', evidence: ev('table.html', 2, '<th>ポイント</th>') }, type: types({ q5: yes(ev('members.js', 3, 'point: 1200')) }), required: no, stops: no, limit: 'ない', source: ev('members.js', 3, 'point: 1200') },
] });
// 作業フォルダに、ふだんのデータのファイルを指す target.json を置いて実行する。
function setup(route, extra) {
  const dir = path.join(root, 'w' + (n++)); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'target.json'), JSON.stringify(Object.assign({ route, dataFile: path.join(SAMPLE, 'members.js') }, extra)));
  return dir;
}
const put = (dir, name, v) => fs.writeFileSync(path.join(dir, name), typeof v === 'string' ? v : JSON.stringify(v));
const run = (dir, data) => {
  if (data !== undefined) put(dir, 'items-facts.json', data);
  const r = spawnSync(process.execPath, [SCRIPT, '--tmp', dir, '--base', SAMPLE], { encoding: 'utf8' });
  const f = path.join(dir, 'items.json');
  return { code: r.status, out: r.stdout, err: r.stderr, items: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : undefined };
};
const set = (d, i, patch) => { d.items[i] = Object.assign({}, d.items[i], patch); return d; };

t('型は、最初の はい で決める(順は q0 から q7)', () => {
  assert.deepStrictEqual(ORDER.map(x => x[0]), ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7']);
  assert.strictEqual(decideType({ q1: yes(1), q5: yes(1) }, false), 'そのほか');
  assert.strictEqual(decideType({ q2: yes(1), q3: yes(1) }, false), 'そのほか');
  assert.deepStrictEqual(['q3', 'q4', 'q5', 'q6', 'q7'].map(q => decideType({ [q]: yes(1) }, false)), ['メール', '日付', '数', '氏名', '住所']);
  assert.strictEqual(decideType(types({}), false), '文字');
  assert.strictEqual(decideType({ q0: yes(1), q5: yes(1) }, true), 'そのほか');
  assert.strictEqual(decideType({ q0: yes(1), q5: yes(1) }, false), '数');
});
t('ブラウザ側: items.json の型、必須か、止まるか、画面に出す名前、上限、ふだんの 1 行を書く', () => {
  const dir = setup('ブラウザ側'); const r = run(dir, facts());
  assert.strictEqual(r.code, 0, r.out);
  assert.deepStrictEqual(r.items.items.map(i => [i.name, i.type, i.required, i.stops, i.label, i.limit]), [['id', 'そのほか', true, false, 'id', null], ['name', '氏名', true, true, '名前', 40], ['email', 'メール', false, false, 'メールアドレス', 120], ['role', '文字', false, false, 'role', null], ['point', '数', false, false, 'ポイント', null]]);
  assert.deepStrictEqual(r.items.normal, { id: 'M-001', name: '架空 太郎', email: 'taro@example.com', role: '見本の係', point: 1200 });
  assert.strictEqual(r.items.items[1].limitFrom, 'schema.sql:3');
});
t('items.json を make-values.js が読める', () => { const r = run(setup('ブラウザ側'), facts()); assert.ok(make(r.items).sets.worst.length > 0); });
t('同じ入力からは、同じ items.json と表示する値の一覧を書く', () => {
  const a = setup('ブラウザ側'), b = setup('ブラウザ側'); run(a, facts()); run(b, facts());
  for (const f of ['items.json', 'items-list.md']) assert.strictEqual(fs.readFileSync(path.join(a, f), 'utf8'), fs.readFileSync(path.join(b, f), 'utf8'));
});
t('表示する値の一覧は、値ごとの 6 行の塊で書く', () => {
  const dir = setup('ブラウザ側'); run(dir, facts());
  const text = fs.readFileSync(path.join(dir, 'items-list.md'), 'utf8');
  assert.ok(text.startsWith('**表示する値の一覧**\n\n**id**\n- 出どころ: members.js の id\n- 画面に出す名前: id\n- 型: そのほか\n- 必須か: 必須\n- 止まる項目か: 止まらない\n- 上限: 上限なし\n\n**名前**\n'));
  assert.ok(text.includes('- 上限: 40(schema.sql:3)\n'));
});
t('API: api-sample.json の api.rows が指す配列の最初の行から、ふだんの 1 行を取る', () => {
  const dir = setup('API'); put(dir, 'api-sample.json', { data: { items: [{ id: 'A-9', name: '別 人', email: 'b@example.com', role: null, point: 5 }] } }); put(dir, 'measure.json', { api: { rows: 'data.items' } });
  const r = run(dir, facts()); assert.strictEqual(r.code, 0, r.out);
  assert.deepStrictEqual(r.items.normal, { id: 'A-9', name: '別 人', email: 'b@example.com', role: null, point: 5 });
});
t('DB: kit-rows.json の row から取り、問い 0 に はい なら型は そのほか(q0 がない記入は外れ)', () => {
  const dir = setup('DB'); put(dir, 'kit-rows.json', { row: { id: 7, name: '三 郎', email: 'c@example.com', role: '係', point: 9 } });
  const miss = run(dir, facts()); assert.strictEqual(miss.code, 1); assert.match(miss.out, /items\[0\]\.type\.q0: 欄「q0」がない/);
  const d = facts(); d.items.forEach(i => { i.type.q0 = no; }); d.items[4].type.q0 = yes(ev('schema.sql', 2, 'id INTEGER PRIMARY KEY'));
  const dir2 = setup('DB'); put(dir2, 'kit-rows.json', { row: { id: 7, name: '三 郎', email: 'c@example.com', role: '係', point: 9 } });
  const r = run(dir2, d); assert.strictEqual(r.code, 0, r.out);
  assert.deepStrictEqual([r.items.items[4].type, r.items.normal.name], ['そのほか', '三 郎']);
});
t('ふだんのデータの読み方: export const、export default、型つきの .ts、.json', () => {
  const w = path.join(root, 'rows'); fs.mkdirSync(w);
  fs.writeFileSync(path.join(w, 'a.mjs'), "export const ROWS = [{ code: 'A-1' }];\n");
  fs.writeFileSync(path.join(w, 'b.js'), "export default [{ code: 'B-1' }];\n");
  fs.writeFileSync(path.join(w, 'c.ts'), "interface Row { code: string }\nexport const ROWS: Row[] = [{ code: 'C-1' }];\n");
  fs.writeFileSync(path.join(w, 'd.json'), '[{ "code": "D-1" }]');
  fs.writeFileSync(path.join(w, 'e.js'), "const A = [{ code: 'E-1' }];\nconst B = [{ code: 'E-2' }];\n");
  assert.deepStrictEqual(['a.mjs', 'b.js', 'c.ts', 'd.json'].map(f => loadRows(path.join(w, f))[0].code), ['A-1', 'B-1', 'C-1', 'D-1']);
  assert.throws(() => loadRows(path.join(w, 'e.js')), /1 つに決まらない/);
  assert.strictEqual(loadRows(path.join(w, 'e.js'), 'B')[0].code, 'E-2');
});

t('わざと外した記入: 形が違う(欄がない、選択肢の外)', () => {
  const d = facts(); delete d.items[0].draw; d.items[1].required.answer = 'たぶん'; d.items[2].heading.kind = '題';
  const r = run(setup('ブラウザ側'), d);
  assert.strictEqual(r.code, 1);
  assert.match(r.out, /外れ: items\[0\]\.draw: 欄「draw」がない/);
  assert.match(r.out, /items\[1\]\.required\.answer: 選択肢/);
  assert.match(r.out, /items\[2\]\.heading\.kind: 選択肢/);
});
t('わざと外した記入: 引用がその行にない', () => {
  const d = set(facts(), 1, { source: ev('members.js', 4, "name: '架空 太郎'") });
  const r = run(setup('ブラウザ側'), d); assert.strictEqual(r.code, 1); assert.match(r.out, /items\[1\]\.source: members\.js の 4 行目に引用/);
});
t('わざと外した記入: 決まらない が 1 つでもあれば、場所を挙げて終了コード 3', () => {
  const d = facts(); d.items[3].type.q5 = { answer: '決まらない' };
  const r = run(setup('ブラウザ側'), d); assert.deepStrictEqual([r.code, r.out, r.items], [3, '決まらない: items[3].type.q5.answer\n', undefined]);
});
t('わざと外した記入: ふだんの 1 行にない項目の名前、heading の文字が引用にない、英字の括弧、列の番号、上限が引用にない', () => {
  const d = facts();
  d.items[0].name = 'ありません';
  d.items[1].heading.text = '氏名';
  d.items[2].heading.text = 'メールアドレス(email)';
  d.items[4].heading.text = '第 3 列'; d.items[4].heading.evidence.quote = '<th>ポイント</th>';
  d.items[1].limit.value = 50;
  const r = run(setup('ブラウザ側'), d); const o = r.out;
  assert.strictEqual(r.code, 1);
  assert.match(o, /items\[0\]\.name: ふだんの 1 行にない項目の名前「ありません」/);
  assert.match(o, /items\[1\]\.heading\.text: 文字「氏名」が、根拠の引用にない/);
  assert.match(o, /items\[2\]\.heading\.text: .*英字の項目の名前の括弧/);
  assert.match(o, /items\[4\]\.heading\.text: .*列の番号/);
  assert.match(o, /items\[1\]\.limit\.value: 上限 50/);
});
t('わざと外した記入: 項目の名前が 2 回ある、値が入れ子', () => {
  const d = set(facts(), 4, { name: 'id' });
  const r = run(setup('ブラウザ側'), d); assert.match(r.out, /items\[4\]\.name: 項目の名前「id」が 2 回ある/);
  const dir = setup('API'); put(dir, 'api-sample.json', [{ id: 1, name: { a: 1 }, email: 'x', role: 'y', point: 1 }]); put(dir, 'measure.json', { api: { rows: '' } });
  const r2 = run(dir, facts());
  assert.strictEqual(r2.code, 2);
  assert.strictEqual(r2.out, '理由: ふだんのデータに入れ子の項目(name)がある\nユーザーが次にすること: 項目を 1 段の値にした行の並びのデータを持つ画面のパスを確かめてから、もう一度実行する\n中止までの成果物: なし\n');
});
t('入れ子の項目: name に . がある記入と、最上位の項目の値が配列の行は、外れでなく中止(終了コード 2、3 行)', () => {
  const dir = setup('API'); put(dir, 'api-sample.json', [{ id: 1, name: 'a', meta: { rank: 'R1' }, tags: ['x'] }]); put(dir, 'measure.json', { api: { rows: '' } });
  const d = facts(); d.items = [Object.assign({}, d.items[0], { name: 'meta.rank' }), Object.assign({}, d.items[1], { name: 'tags' })];
  const r = run(dir, d);
  assert.strictEqual(r.code, 2);
  assert.strictEqual(r.out.trim().split('\n').length, 3);
  assert.match(r.out, /^理由: ふだんのデータに入れ子の項目\(meta\.rank、tags\)がある\n/);
  assert.ok(!fs.existsSync(path.join(dir, 'items.json')));
});
t('わざと外した記入: 2 回直しても外れたら、3 回目で止まる', () => {
  const dir = setup('ブラウザ側'); const d = set(facts(), 1, { source: ev('members.js', 4, "name: '架空 太郎'") });
  assert.deepStrictEqual([1, 2, 3].map((x, i) => { const r = run(dir, d); return r.code; }), [1, 1, 3]);
});
t('ふだんの 1 行を取れないときは終了コード 2 で「止まる:」、引数の誤りも 2', () => {
  const dir = setup('ブラウザ側', { dataFile: path.join(SAMPLE, 'ない.js') });
  const r = run(dir, facts()); assert.deepStrictEqual([r.code, /^止まる: ふだんの 1 行を取れない/.test(r.out)], [2, true]);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
});

fs.rmSync(root, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
