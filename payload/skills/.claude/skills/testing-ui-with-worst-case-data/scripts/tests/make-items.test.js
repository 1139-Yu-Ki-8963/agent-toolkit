#!/usr/bin/env node
// 目的: make-items.js のテスト。型を最初の はい で決めること、画面に出す名前(heading の text、ないときはキー)、英字の括弧と列の番号の外れ、ふだんの 1 行の 3 つの取り方(ブラウザ側の vm、API、DB の kit-rows.json)、表示する値の一覧、わざと外した記入(形、引用がその行にない、決まらない、選択肢の外)での止まり、make-values.js が items.json を読めること、項目にしない見出し otherHeadings の合格と外れ(failure.json の tag、引用の列の名前、probe.json の holdsRowValue、項目の画面に出す名前と同じ)と items.json の others と、--keys が出す項目の候補と、items.json と --keys の並びが記入とふだんの 1 行のキーの順によらないことを確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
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
const SAMPLE = path.join(__dirname, '.fixtures', 'facts-sample');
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
  { name: 'email', draw: ev('list.js', 3, 'r.email'), heading: { kind: '列名', text: 'メールアドレス', evidence: ev('table.html', 2, '<th>メールアドレス(email)</th>') }, type: types({ q3: yes(ev('members.js', 3, "email: 'taro\x40example.com'")) }), required: no, stops: no, limit: { value: 120, evidence: ev('schema.sql', 4, 'VARCHAR(120)') }, source: ev('members.js', 3, "email: 'taro\x40example.com'") },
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
// items.json の items は名前の順に並ぶので、項目を名前で引くため。
const byName = (items, name) => items.items.find(i => i.name === name);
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
  // items は、記入の順によらず、項目の名前の文字の順に並ぶ。
  assert.deepStrictEqual(r.items.items.map(i => [i.name, i.type, i.required, i.stops, i.label, i.limit]), [['email', 'メール', false, false, 'メールアドレス', 120], ['id', 'そのほか', true, false, 'id', null], ['name', '氏名', true, true, '名前', 40], ['point', '数', false, false, 'ポイント', null], ['role', '文字', false, false, 'role', null]]);
  assert.deepStrictEqual(Object.keys(r.items.normal), ['email', 'id', 'name', 'point', 'role']);
  assert.deepStrictEqual(r.items.normal, { id: 'M-001', name: '架空 太郎', email: 'taro\x40example.com', role: '見本の係', point: 1200 });
  assert.strictEqual(byName(r.items, 'name').limitFrom, 'schema.sql:3');
});
t('items-facts.json の items の並びを入れ替えても、同じ items.json と items-list.md を書く', () => {
  // 記入の順が、項目の候補の並び(DB の列の順や API の応答の順)で変わった場合を作るため。
  const a = setup('ブラウザ側'), b = setup('ブラウザ側'); const d = facts(); d.items.reverse();
  assert.strictEqual(run(a, facts()).code, 0); assert.strictEqual(run(b, d).code, 0);
  for (const f of ['items.json', 'items-list.md']) assert.strictEqual(fs.readFileSync(path.join(b, f), 'utf8'), fs.readFileSync(path.join(a, f), 'utf8'));
});
t('items.json を make-values.js が読める', () => { const r = run(setup('ブラウザ側'), facts()); assert.ok(make(r.items).sets.worst.length > 0); });
t('同じ入力からは、同じ items.json と表示する値の一覧を書く', () => {
  const a = setup('ブラウザ側'), b = setup('ブラウザ側'); run(a, facts()); run(b, facts());
  for (const f of ['items.json', 'items-list.md']) assert.strictEqual(fs.readFileSync(path.join(a, f), 'utf8'), fs.readFileSync(path.join(b, f), 'utf8'));
});
t('表示する値の一覧は、値ごとの 6 行の塊で書き、出どころは「<ファイル>:<行> の <項目の名前>」とする', () => {
  const dir = setup('ブラウザ側'); run(dir, facts());
  const text = fs.readFileSync(path.join(dir, 'items-list.md'), 'utf8');
  assert.ok(text.startsWith('**表示する値の一覧**\n\n**メールアドレス**\n'), text);
  assert.ok(text.includes('\n\n**id**\n- 出どころ: members.js:3 の id\n- 画面に出す名前: id\n- 型: そのほか\n- 必須か: 必須\n- 止まる項目か: 止まらない\n- 上限: 上限なし\n\n**名前**\n'), text);
  assert.ok(text.includes('- 上限: 40(schema.sql:3)\n'));
});
t('API: api-sample.json の api.rows が指す配列の最初の行から、ふだんの 1 行を取る', () => {
  const dir = setup('API'); put(dir, 'api-sample.json', { data: { items: [{ id: 'A-9', name: '別 人', email: 'b\x40example.com', role: null, point: 5 }] } }); put(dir, 'measure.json', { api: { rows: 'data.items' } });
  const r = run(dir, facts()); assert.strictEqual(r.code, 0, r.out);
  assert.deepStrictEqual(r.items.normal, { id: 'A-9', name: '別 人', email: 'b\x40example.com', role: null, point: 5 });
});
// DB の道の kit-rows.json。id は主キー、name は値なしを許さない列、ほかは値なしを許す列。
const col = (nullable, primaryKey) => ({ nullable, primaryKey: !!primaryKey });
const COLUMNS = { id: col(false, true), name: col(false), email: col(true), role: col(true), point: col(true) };
const kitRows = (row, built) => ({ row: Object.assign({ id: 7, name: '三 郎', email: 'c\x40example.com', role: '係', point: 9 }, row), built: !!built, columns: JSON.parse(JSON.stringify(COLUMNS)) });
const dbFacts = () => { const d = facts(); d.items.forEach(i => { i.type.q0 = no; }); return d; };
const KIND_LINE = "export const KINDS = { normal: '通常', rush: '至急' };";
const setupDb = (row, built) => { const dir = setup('DB'); put(dir, 'kit-rows.json', kitRows(row, built)); return dir; };

t('DB: kit-rows.json の row から取り、問い 0 に はい なら型は そのほか(q0 がない記入は外れ)', () => {
  const miss = run(setupDb(), facts()); assert.strictEqual(miss.code, 0); assert.match(miss.out, /items\[0\]\.type\.q0: 欄「q0」がない/);
  // items[4] は point の項目で、問い 0 に はい と答えて型を そのほか にする項目として選ぶため。
  const d = dbFacts(); d.items[4].type.q0 = yes(ev('schema.sql', 2, 'id INTEGER PRIMARY KEY'));
  const r = run(setupDb(), d); assert.strictEqual(r.code, 0, r.out);
  assert.deepStrictEqual([byName(r.items, 'point').type, r.items.normal.name], ['そのほか', '三 郎']);
});
t('DB: kit-rows.json に built か columns がないときは、ふだんの 1 行を取れずに終了コード 2', () => {
  for (const k of ['built', 'columns']) {
    const dir = setup('DB'); const kr = kitRows(); delete kr[k]; put(dir, 'kit-rows.json', kr);
    // 欠けた欄の名前ごとに、中止の行の頭を確かめる正規表現を作るため。
    const r = run(dir, dbFacts()); assert.strictEqual(r.code, 2, k); assert.match(r.out, new RegExp('^止まる: ふだんの 1 行を取れない\\(kit-rows\\.json の ' + k));
  }
});
t('DB の必須か: AI の記入の required を使わず、列の定義(主キーと値なしを許さない列は必須)から決め、columns にない項目は外れ', () => {
  // AI の記入の required を、列の定義と逆にしても、外れにならないことを見るため。
  const d = dbFacts();
  d.items[0].required = no;
  d.items[1].required = no;
  d.items[2].required = yes(ev('schema.sql', 4, 'email VARCHAR(120)'));
  const r0 = run(setupDb(), d); assert.strictEqual(r0.code, 0, r0.out);
  assert.deepStrictEqual(r0.items.items.map(i => [i.name, i.required]), [['email', false], ['id', true], ['name', true], ['point', false], ['role', false]]);
  // required を書かない記入でも、DB の道は通ることを見るため。
  const e = dbFacts(); for (const it of e.items) delete it.required;
  const r1 = run(setupDb(), e); assert.strictEqual(r1.code, 0, r1.out);
  assert.deepStrictEqual(r1.items.items.map(i => [i.name, i.required]), [['email', false], ['id', true], ['name', true], ['point', false], ['role', false]]);
  const dir = setup('DB'); const kr = kitRows(); delete kr.columns.point; put(dir, 'kit-rows.json', kr);
  const r2 = run(dir, dbFacts()); assert.strictEqual(r2.code, 0); assert.match(r2.out, /items\[4\]\.name: 「point」が、kit-rows\.json の columns/);
});
t('DB: 上限が「ない」の項目は、列が長さの上限を持つとき、列の長さを上限にする(出どころは「DB の列の長さ」)', () => {
  const kr = kitRows(); Object.assign(kr.columns.role, { type: 'varchar(25)', maxLength: 25 });
  const dir = setup('DB'); put(dir, 'kit-rows.json', kr);
  const r = run(dir, dbFacts()); assert.strictEqual(r.code, 0, r.out);
  const role = r.items.items.find(i => i.name === 'role');
  assert.deepStrictEqual([role.limit, role.limitFrom], [25, 'DB の列の長さ']);
  assert.strictEqual(r.items.items.find(i => i.name === 'id').limit, null);
});
t('DB: 記入の型と上限を、kit-rows.json の columns の type と maxLength と照らし、食い違う記入は外れにする', () => {
  const withCols = patch => { const kr = kitRows(); for (const [k, v] of Object.entries(patch)) Object.assign(kr.columns[k], v); const dir = setup('DB'); put(dir, 'kit-rows.json', kr); return run(dir, dbFacts()); };
  const ok = withCols({ email: { type: 'varchar(120)', maxLength: 120 }, name: { type: 'text', maxLength: 40 }, point: { type: 'integer' } });
  assert.strictEqual(ok.code, 0, ok.out); assert.ok(!/^外れ:/m.test(ok.out), ok.out);
  const t1 = withCols({ email: { type: 'integer' } });
  assert.match(t1.out, /^外れ: items\[\d\]\.type: 型「メール」が、kit-rows\.json の columns の「email」の型\(integer: 数\)と合わない/m);
  const t2 = withCols({ point: { type: 'varchar' } });
  assert.match(t2.out, /^外れ: items\[\d\]\.type: 型「数」が、kit-rows\.json の columns の「point」の型\(varchar: 文字\)と合わない/m);
  const l1 = withCols({ name: { type: 'text', maxLength: 30 } });
  assert.match(l1.out, /^外れ: items\[\d\]\.limit\.value: 上限 40 が、kit-rows\.json の columns の「name」の長さの上限 30 を超える/m);
  const none = withCols({ email: { type: 'blob' } });
  assert.ok(!/「email」の型/.test(none.out), none.out);
});
t('normalValue: テストが作った行で値が null、問い 2 が はい の項目に要り、その値を items.json の normal に入れ、make-values.js も使う', () => {
  // items[3] は、テストが作った行で値が null になる role の項目のため。
  const d = dbFacts(); d.items[3].type.q2 = yes(ev('kinds.js', 2, KIND_LINE));
  d.items[3].normalValue = { value: 'normal', evidence: ev('kinds.js', 2, "normal: '通常'") };
  const r = run(setupDb({ role: null }, true), d); assert.strictEqual(r.code, 0, r.out);
  assert.strictEqual(r.items.normal.role, 'normal');
  assert.strictEqual(byName(r.items, 'role').type, 'そのほか');
  const v = make(r.items); assert.strictEqual(v.normal.role, 'normal'); assert.ok(v.sets.worst.every(w => w.role === 'normal'));
});
t('normalValue: 要る項目にない、要らない項目に書いた、根拠が問い 2 と別の行、値が引用にない、は外れ', () => {
  // items[3] は、テストが作った行で値が null になる role の項目のため。
  const need = dbFacts(); need.items[3].type.q2 = yes(ev('kinds.js', 2, KIND_LINE));
  const r1 = run(setupDb({ role: null }, true), need); assert.strictEqual(r1.code, 0); assert.match(r1.out, /items\[3\]\.normalValue: 欄「normalValue」がない/);
  for (const [row, built, q2] of [[{ role: null }, false, true], [{}, true, true], [{ role: null }, true, false]]) {
    // items[3] は、テストが作った行で値が null になる role の項目のため。
    const d = dbFacts(); if (q2) d.items[3].type.q2 = yes(ev('kinds.js', 2, KIND_LINE));
    d.items[3].normalValue = { value: 'normal', evidence: ev('kinds.js', 2, "normal: '通常'") };
    const r = run(setupDb(row, built), d); assert.strictEqual(r.code, 0, JSON.stringify([row, built, q2])); assert.match(r.out, /items\[3\]\.normalValue: 欄「normalValue」は、kit-rows\.json の built が true/);
  }
  // items[3] は、テストが作った行で値が null になる role の項目のため。
  const b = setFacts => { const d = dbFacts(); d.items[3].type.q2 = yes(ev('kinds.js', 2, KIND_LINE)); setFacts(d.items[3]); return run(setupDb({ role: null }, true), d); };
  const r3 = b(it => { it.normalValue = { value: 'normal', evidence: ev('kinds.js', 1, '架空の種別の一覧') }; });
  assert.strictEqual(r3.code, 0); assert.match(r3.out, /items\[3\]\.normalValue\.evidence: 根拠が、問い 2 の根拠と同じファイルの同じ行でない/);
  const r4 = b(it => { it.normalValue = { value: 'express', evidence: ev('kinds.js', 2, "normal: '通常'") }; });
  assert.strictEqual(r4.code, 0); assert.match(r4.out, /items\[3\]\.normalValue\.value: 値「express」が、根拠の引用にない/);
  // ブラウザ側の道でも、items[3] の role に normalValue を書いた外れを作るため。
  const br = run(setup('ブラウザ側'), set(facts(), 3, { normalValue: { value: 'normal', evidence: ev('kinds.js', 2, "normal: '通常'") } }));
  assert.strictEqual(br.code, 0); assert.match(br.out, /items\[3\]\.normalValue: 欄「normalValue」は/);
});
t('--base を渡さないときは、作業フォルダを基準にし、出どころと表示する値の一覧の出どころを、作業フォルダからの相対にそろえる', () => {
  const dir = setup('ブラウザ側'); put(dir, 'items-facts.json', facts());
  const r = spawnSync(process.execPath, [SCRIPT, '--tmp', dir], { encoding: 'utf8', cwd: SAMPLE });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  const it = JSON.parse(fs.readFileSync(path.join(dir, 'items.json'), 'utf8'));
  assert.strictEqual(it.items[0].source.split(':')[0], 'members.js');
  assert.ok(fs.readFileSync(path.join(dir, 'items-list.md'), 'utf8').includes('- 出どころ: members.js:3 の id'));
  const r2 = spawnSync(process.execPath, [SCRIPT, '--tmp', dir], { encoding: 'utf8', cwd: path.dirname(SAMPLE) });
  assert.strictEqual(r2.status, 0, r2.stdout); assert.match(r2.stdout, /^外れ: /);
});
t('根拠のファイルのパス: 絶対パスで書いた出どころと上限も、--base からの相対にそろえ、--base の外は絶対パスで書く', () => {
  const d = facts(); d.items[1].source = ev(path.join(SAMPLE, 'members.js'), 3, "name: '架空 太郎'"); d.items[1].limit.evidence = ev(path.join(SAMPLE, 'schema.sql'), 3, 'VARCHAR(40)');
  const dir = setup('ブラウザ側'); const r = run(dir, d); assert.strictEqual(r.code, 0, r.out);
  const rel = run(setup('ブラウザ側'), facts());
  assert.deepStrictEqual(r.items, rel.items);
  assert.deepStrictEqual([byName(r.items, 'name').source, byName(r.items, 'name').limitFrom], ['members.js:3', 'schema.sql:3']);
  assert.ok(fs.readFileSync(path.join(dir, 'items-list.md'), 'utf8').includes('- 出どころ: members.js:3 の name\n'));
  const out = path.join(root, 'outside.js'); fs.writeFileSync(out, "// 外\nconst x = { name: '架空 太郎' };\n");
  const d2 = facts(); d2.items[1].source = ev(path.relative(SAMPLE, out), 2, "name: '架空 太郎'");
  const r2 = run(setup('ブラウザ側'), d2); assert.strictEqual(r2.code, 0, r2.out);
  assert.strictEqual(byName(r2.items, 'name').source, out + ':2');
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
  assert.strictEqual(r.code, 0);
  assert.match(r.out, /外れ: items\[0\]\.draw: 欄「draw」がない/);
  assert.match(r.out, /items\[1\]\.required\.answer: 選択肢/);
  assert.match(r.out, /items\[2\]\.heading\.kind: 選択肢/);
});
t('わざと外した記入: 引用がその行にない', () => {
  const d = set(facts(), 1, { source: ev('members.js', 4, "name: '架空 太郎'") });
  const r = run(setup('ブラウザ側'), d); assert.strictEqual(r.code, 0); assert.match(r.out, /items\[1\]\.source: members\.js の 4 行目に引用/);
});
t('わざと外した記入: 決まらない が 1 つでもあれば、場所を挙げて終了コード 3', () => {
  const d = facts(); d.items[3].type.q5 = { answer: '決まらない' };
  const r = run(setup('ブラウザ側'), d); assert.deepStrictEqual([r.code, r.out, r.items], [3, '決まらない: items[3].type.q5.answer\n', undefined]);
  assert.strictEqual(r.err, '理由: 決まらない: items[3].type.q5.answer\nユーザーが次にすること: その行が挙げた項目の事実を、対象のファイルと references/問いの例.md で確かめて書き直してから、もう一度実行する\n');
});
t('わざと外した記入: ふだんの 1 行にない項目の名前、heading の文字が引用にない、英字の括弧、列の番号、上限が引用にない', () => {
  const d = facts();
  d.items[0].name = 'ありません';
  d.items[1].heading.text = '氏名';
  d.items[2].heading.text = 'メールアドレス(email)';
  d.items[4].heading.text = '第 3 列'; d.items[4].heading.evidence.quote = '<th>ポイント</th>';
  d.items[1].limit.value = 50;
  const r = run(setup('ブラウザ側'), d); const o = r.out;
  assert.strictEqual(r.code, 0);
  assert.match(o, /items\[0\]\.name: ふだんの 1 行にない項目の名前「ありません」/);
  assert.match(o, /items\[1\]\.heading\.text: 文字「氏名」が、根拠の引用にない/);
  // 理由の文の途中の語だけを合わせ、前の部分の言い回しによらずに確かめるため。
  assert.match(o, /items\[2\]\.heading\.text: .*英字の項目の名前の括弧/);
  // 理由の文の途中の語だけを合わせ、前の部分の言い回しによらずに確かめるため。
  assert.match(o, /items\[4\]\.heading\.text: .*列の番号/);
  assert.match(o, /items\[1\]\.limit\.value: 上限 50/);
});
t('わざと外した記入: 項目の名前が 2 回ある、値が入れ子', () => {
  const d = set(facts(), 4, { name: 'id' });
  const r = run(setup('ブラウザ側'), d); assert.match(r.out, /items\[4\]\.name: 項目の名前「id」が 2 回ある/);
  const dir = setup('API'); put(dir, 'api-sample.json', [{ id: 1, name: { a: 1 }, email: 'x', role: 'y', point: 1 }]); put(dir, 'measure.json', { api: { rows: '' } });
  const r2 = run(dir, facts());
  assert.strictEqual(r2.code, 2);
  assert.strictEqual(r2.out, ''); assert.strictEqual(r2.err, '理由: ふだんのデータに入れ子の項目(name)がある\nユーザーが次にすること: 項目を 1 段の値にした行の並びのデータを持つ画面のパスを確かめてから、もう一度実行する\n');
});
t('入れ子の項目: name に . がある記入と、最上位の項目の値が配列の行は、外れでなく中止(終了コード 2、標準エラーに 2 行)', () => {
  const dir = setup('API'); put(dir, 'api-sample.json', [{ id: 1, name: 'a', meta: { rank: 'R1' }, tags: ['x'] }]); put(dir, 'measure.json', { api: { rows: '' } });
  const d = facts(); d.items = [Object.assign({}, d.items[0], { name: 'meta.rank' }), Object.assign({}, d.items[1], { name: 'tags' })];
  const r = run(dir, d);
  assert.strictEqual(r.code, 2);
  assert.strictEqual(r.err.trim().split('\n').length, 2);
  // 中止の 1 行目が、入れ子の項目を挙げた理由の行であることを確かめるため。
  assert.match(r.err, /^理由: ふだんのデータに入れ子の項目\(meta\.rank、tags\)がある\n/);
  assert.ok(!fs.existsSync(path.join(dir, 'items.json')));
});
t('ブラウザ側の道では、required がない記入は外れ', () => {
  const d = facts(); delete d.items[1].required;
  const r = run(setup('ブラウザ側'), d); assert.strictEqual(r.code, 0); assert.match(r.out, /items\[1\]\.required: 欄「required」がない/);
});
t('わざと外した記入: 2 回直しても外れたら、3 回目は「外れ:」の行のあとに「進展なし:」の行を出し、終了コード 0 で終える', () => {
  const dir = setup('ブラウザ側'); const d = set(facts(), 1, { source: ev('members.js', 4, "name: '架空 太郎'") });
  // 同じ外れを 3 回続けて、3 回目だけが「進展なし:」の行を出すことを見るため。
  assert.deepStrictEqual([1, 2, 3].map(() => { const r = run(dir, d); return [r.code, /^外れ: /.test(r.out), /\n進展なし: items を 2 回直しても外れた\n$/.test(r.out), r.items]; }), [[0, true, false, undefined], [0, true, false, undefined], [0, true, true, undefined]]);
});
// 項目にしない見出し otherHeadings。根拠のファイルは --base の外に置く(出どころは絶対パスになる)。
const OTHER = path.join(root, 'other.html');
fs.writeFileSync(OTHER, '<tr>\n<th>操作</th><!-- rename_btn -->\n<td><button>編集</button>{r.name}</td>\n<th>状態</th>\n');
// 外れの例ごとに 1 か所だけを変えるため。
const otherFacts = (text, line, quote) => { const d = facts(); d.otherHeadings = [{ text: text || '操作', reason: '値を持たない列', evidence: ev(OTHER, line || 2, quote || '<th>操作</th><!-- rename_btn -->') }]; return d; };
const setupOther = (tag, columns) => {
  const dir = setup('ブラウザ側');
  if (tag) put(dir, 'failure.json', { tag, detail: { headings: ['操作'], scope: 'table' } });
  if (columns) put(dir, 'probe.json', { tag: 'unknown-headings', columns });
  return dir;
};
const PROBE_COLS = [{ heading: '操作', holdsRowValue: false }, { heading: '状態', holdsRowValue: true }, { heading: '名前', holdsRowValue: false }];

t('otherHeadings: 合格の例は、items.json に others を書き、表示する値の一覧に項目にしない見出しの塊を足す', () => {
  const dir = setupOther('unknown-headings', PROBE_COLS); const r = run(dir, otherFacts());
  assert.strictEqual(r.code, 0, r.out);
  assert.deepStrictEqual(r.items.others, [{ text: '操作', reason: '値を持たない列', source: OTHER + ':2' }]);
  assert.strictEqual(r.items.items.length, 5);
  const text = fs.readFileSync(path.join(dir, 'items-list.md'), 'utf8');
  assert.ok(text.endsWith('\n**項目にしない見出し**\n\n**操作**\n- 理由: 値を持たない列\n- 出どころ: ' + OTHER + ':2\n'), text);
  assert.ok(make(r.items).sets.worst.length > 0);
});
t('otherHeadings を書かないときは、items.json に others を書かない', () => {
  const r = run(setupOther('unknown-headings', PROBE_COLS), facts()); assert.strictEqual(r.code, 0, r.out);
  assert.ok(!Object.hasOwn(r.items, 'others'));
});
t('otherHeadings の外れ: failure.json の tag が unknown-headings でないか、failure.json がない', () => {
  for (const tag of ['not-shown', null]) {
    const r = run(setupOther(tag, PROBE_COLS), otherFacts()); assert.strictEqual(r.code, 0, String(tag));
    // 失敗の種類ごとに期待の文を作り、括弧と点を文字として合わせるため。
    assert.match(r.out, new RegExp('外れ: otherHeadings: 項目にしない見出しは、測るテストの失敗の種類が unknown-headings のときだけ書ける\\(failure\\.json の tag: ' + (tag || 'なし') + '\\)'));
  }
});
t('otherHeadings の外れ: 引用が、ふだんの 1 行の列の名前を語として含む(rename_btn の name は語でない)', () => {
  // other.html の 3 行目の、列 name を描く td を引用にした場合を作るため。
  const r = run(setupOther('unknown-headings', PROBE_COLS), otherFacts('操作', 3, '<td><button>編集</button>{r.name}</td>'));
  assert.strictEqual(r.code, 0); assert.match(r.out, /外れ: otherHeadings\[0\]\.evidence\.quote: 引用が、ふだんの 1 行の列の名前\(name\)を含む/);
});
t('otherHeadings の外れ: probe.json の組の holdsRowValue が false でないか、組がないか、probe.json がない', () => {
  // other.html の 4 行目の、probe.json の組で holdsRowValue が false でない見出しを引用にした場合を作るため。
  const r1 = run(setupOther('unknown-headings', PROBE_COLS), otherFacts('状態', 4, '<th>状態</th>'));
  assert.strictEqual(r1.code, 0); assert.match(r1.out, /外れ: otherHeadings\[0\]\.text: 見出し「状態」は、probe\.json の columns で holdsRowValue が false でない/);
  for (const cols of [[{ heading: '状態', holdsRowValue: false }], undefined]) {
    const r = run(setupOther('unknown-headings', cols), otherFacts());
    assert.strictEqual(r.code, 0); assert.match(r.out, /外れ: otherHeadings\[0\]\.text: 見出し「操作」の組が、probe\.json の columns にない/);
  }
});
t('otherHeadings の外れ: text が、項目の画面に出す名前(heading の text か、heading が ない の項目の name)と同じ', () => {
  // 見出しの文字を、項目の画面に出す名前「名前」と同じにした場合を作るため。
  const r = run(setupOther('unknown-headings', PROBE_COLS.concat([{ heading: 'role', holdsRowValue: false }])), otherFacts('名前', 2, '<th>操作</th>'));
  assert.strictEqual(r.code, 0); assert.match(r.out, /外れ: otherHeadings\[0\]\.text: 見出し「名前」が、項目の画面に出す名前と同じ/);
  const d = otherFacts(); d.otherHeadings[0].text = 'role';
  const r2 = run(setupOther('unknown-headings', PROBE_COLS.concat([{ heading: 'role', holdsRowValue: false }])), d);
  assert.strictEqual(r2.code, 0); assert.match(r2.out, /外れ: otherHeadings\[0\]\.text: 見出し「role」が、項目の画面に出す名前と同じ/);
});
t('otherHeadings の外れ: 形(reason が選択肢の外)と、引用がその行にない', () => {
  const d = otherFacts(); d.otherHeadings[0].reason = '飾り';
  const r = run(setupOther('unknown-headings', PROBE_COLS), d); assert.strictEqual(r.code, 0); assert.match(r.out, /外れ: otherHeadings\[0\]\.reason: 選択肢/);
  const r2 = run(setupOther('unknown-headings', PROBE_COLS), otherFacts('操作', 1, '<th>操作</th>'));
  // 根拠のファイルのパスによらずに、1 行目に引用がない外れの行を確かめるため。
  assert.strictEqual(r2.code, 0); assert.match(r2.out, /外れ: otherHeadings\[0\]\.evidence: .* の 1 行目に引用/);
});

t('ふだんの 1 行を取れないときは終了コード 2 で「止まる:」、引数の誤りも 2', () => {
  const dir = setup('ブラウザ側', { dataFile: path.join(SAMPLE, 'ない.js') });
  // 出力の頭が、ふだんの 1 行を取れない中止の行であることを確かめるため。
  const r = run(dir, facts()); assert.deepStrictEqual([r.code, /^止まる: ふだんの 1 行を取れない/.test(r.out)], [2, true]);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
});

t('--keys: 道ごとのふだんの 1 行のキーを、キーの文字の順に「項目の候補:」の行で出し、items.json を書かず、行を取れないときは終了コード 2', () => {
  const keys = (dir) => spawnSync(process.execPath, [SCRIPT, '--keys', '--tmp', dir], { encoding: 'utf8' });
  const b = setup('ブラウザ側'); const rb = keys(b);
  assert.deepStrictEqual([rb.status, rb.stdout], [0, Object.keys(loadRows(path.join(SAMPLE, 'members.js'))[0]).sort().map(k => '項目の候補: ' + k).join('\n') + '\n']);
  assert.ok(!fs.existsSync(path.join(b, 'items.json')));
  const a = setup('API'); put(a, 'api-sample.json', { data: { items: [{ id: 'A-9', title: 'x' }] } }); put(a, 'measure.json', { api: { rows: 'data.items' } });
  assert.strictEqual(keys(a).stdout, '項目の候補: id\n項目の候補: title\n');
  const d = setupDb(); assert.deepStrictEqual([keys(d).status, keys(d).stdout.split('\n')[0]], [0, '項目の候補: ' + Object.keys(kitRows().row).sort()[0]]);
  // ふだんの 1 行のキーの順が入れ替わっても、同じ順で出すことを見るため。
  const p = setup('API'); put(p, 'api-sample.json', { data: { items: [{ title: 'x', id: 'A-9' }] } }); put(p, 'measure.json', { api: { rows: 'data.items' } });
  assert.strictEqual(keys(p).stdout, keys(a).stdout);
  const x = setup('ブラウザ側', { dataFile: path.join(SAMPLE, 'ない.js') }); const rx = keys(x);
  assert.deepStrictEqual([rx.status, /^止まる: ふだんの 1 行を取れない/.test(rx.stdout)], [2, true]);
  assert.ok(/^理由: 項目の候補を取れない/m.test(rx.stderr) && /^ユーザーが次にすること: ふだんのデータのファイルか/m.test(rx.stderr), rx.stderr);
});

fs.rmSync(root, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
