#!/usr/bin/env node
// 目的: facts.js のテスト。形の外れ、引用がその行にない、決まらない、選択肢の外、外れた回数(3 回目で止まる)、確かめの step の形への直し(soften)、合格、外れを 1 行ずつ出すこと、ファイルと行の確かめ、id の過不足を確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node facts.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { checkFacts, finish, soften, KINDS } = require('../facts.js');

const SCRIPT = path.join(__dirname, '..', 'facts.js');
const BASE = path.join(__dirname, '.fixtures', 'facts-sample');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'facts-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const ev = (file, line, quote) => ({ file, line, quote });
const good = () => ({ answers: [{ id: 'q1-1', answer: 'はい', evidence: ev('list.js', 3, 'r.name.charAt(0)') }, { id: 'q3', answer: 'いいえ' }] });
const run = (kind, data, name, extra) => {
  const f = path.join(tmp, name + '.json');
  fs.writeFileSync(f, typeof data === 'string' ? data : JSON.stringify(data));
  const r = spawnSync(process.execPath, [SCRIPT, kind, f, '--tmp', path.join(tmp, 'work-' + name), '--base', BASE].concat(extra || []), { encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const check = (data, opts) => checkFacts('target-answers', data, Object.assign({ baseDir: BASE }, opts));

t('記入の種類は 8 つ', () => assert.deepStrictEqual(KINDS, ['request', 'target-answers', 'items', 'switch', 'kit', 'kit-db', 'texts', 'overwrite']));
t('アダプタの上書きの答え overwrite は、4 つの答えと決まらないのどれかで、上書きすると上書きしないは引用を要る', () => {
  for (const a of ['聞く', '聞けない']) assert.strictEqual(checkFacts('overwrite', { answer: a }).ok, true, a);
  for (const a of ['上書きする', '上書きしない']) {
    assert.deepStrictEqual(checkFacts('overwrite', { answer: a }).violations.map(v => v.path), ['quote'], a);
    assert.strictEqual(checkFacts('overwrite', { answer: a, quote: '既にあるアダプタは変えないで' }).ok, true, a);
  }
  assert.deepStrictEqual(checkFacts('overwrite', { answer: '決まらない' }).undecided, ['answer']);
  assert.strictEqual(checkFacts('overwrite', { answer: '残す' }).violations[0].path, 'answer');
});
t('合格する記入は、外れも決まらないも持たない', () => assert.deepStrictEqual(check(good()), { ok: true, violations: [], undecided: [] }));
t('形が違う記入(答えの欄がない、決まっていない欄がある)は、外れを 1 つずつ出す', () => {
  const r = check({ answers: [{ id: 'q3' }, { id: 'q2-1', answer: 'いいえ', memo: 'x' }] });
  assert.deepStrictEqual(r.violations.map(v => v.path + '|' + v.reason), ['answers[0].answer|欄「answer」がない', 'answers[1].memo|決まっていない欄「memo」がある']);
});
t('選択肢の外の答えは外れ', () => { const r = check({ answers: [{ id: 'q3', answer: 'たぶん' }] }); assert.match(r.violations[0].reason, /選択肢\(はい、いいえ、決まらない\)/); });
t('はいの答えに根拠がないと外れ', () => { const r = check({ answers: [{ id: 'q3', answer: 'はい' }] }); assert.strictEqual(r.violations[0].path, 'answers[0].evidence'); });
t('引用が 4 文字より短いと外れ', () => { const d = good(); d.answers[0].evidence.quote = 'r.n'; assert.match(check(d).violations[0].reason, /4 文字以上/); });
// 引用がない行を指し、括弧を文字として合わせて理由の文を確かめるため。
t('引用がその行にないと外れ', () => { const d = good(); d.answers[0].evidence.line = 2; assert.match(check(d).violations[0].reason, /2 行目に引用「r.name.charAt\(0\)」がない/); });
t('行が範囲の外、ファイルがないときは外れ', () => {
  // ファイルの行の数より大きい行を指す場合を作るため。
  const d = good(); d.answers[0].evidence.line = 99; assert.match(check(d).violations[0].reason, /99 行目がない/);
  d.answers[0].evidence = ev('ない.js', 1, 'abcdef'); assert.match(check(d).violations[0].reason, /読めない/);
});
t('引用は前後の空白を無視せず、行の部分一致で確かめる', () => {
  const d = good(); d.answers[0].evidence.quote = 'charAt(0)  +'; assert.strictEqual(check(d).violations.length, 1);
  // 3 行目にある引用の部分一致で合格することを見るため。
  d.answers[0].evidence.quote = 'return rows.map'; d.answers[0].evidence.line = 3; assert.strictEqual(check(d).violations.length, 0);
});
t('決まらないは、場所を挙げる', () => { const r = check({ answers: [{ id: 'q3', answer: '決まらない' }] }); assert.deepStrictEqual([r.ok, r.violations.length, r.undecided], [false, 0, ['answers[0].answer']]); });
t('id の過不足と重なりは外れ', () => {
  const r = check({ answers: [{ id: 'q3', answer: 'いいえ' }, { id: 'q3', answer: 'いいえ' }, { id: 'q1-9', answer: 'いいえ' }] }, { expectedIds: ['q3', 'q2-1'] });
  assert.deepStrictEqual(r.violations.map(v => v.reason), ['id「q3」の答えが 2 回ある', 'id「q1-9」は、問いの一覧にない', 'id「q2-1」の答えがない']);
});
t('file、line、text を持つ組は、ファイルとその行があるかを確かめる', () => {
  const ok = { fixes: [{ no: 1, title: 'a', expected: 'b', actual: 'c', frameLabel: '', fix: 'd', where: [{ file: 'list.js', line: 3, text: '直す' }] }], decisions: [] };
  assert.strictEqual(checkFacts('texts', ok, { baseDir: BASE }).ok, true);
  // ファイルの行の数より大きい行を指す場合を作るため。
  ok.fixes[0].where[0].line = 50;
  assert.match(checkFacts('texts', ok, { baseDir: BASE }).violations[0].reason, /50 行目がない/);
});
t('where の file は、絶対パスと「..」を含むパスなら外れ', () => {
  const mk = file => ({ fixes: [{ no: 1, title: 'a', expected: 'b', actual: 'c', frameLabel: '', fix: 'd', where: [{ file, line: 3, text: '直す' }] }], decisions: [] });
  for (const f of [path.join(BASE, 'list.js'), '../facts-sample/list.js', 'C:\\x.js']) assert.match(checkFacts('texts', mk(f), { baseDir: BASE }).violations[0].reason, /相対パスでない/);
  assert.strictEqual(checkFacts('texts', mk('list.js'), { baseDir: BASE }).ok, true);
});
t('extra の外れは、形が合ったあとに追加される', () => assert.strictEqual(check(good(), { extra: () => [{ path: 'x', reason: 'y' }] }).violations[0].path, 'x'));
const goodDb = () => ({
  service: { name: 'db', evidence: ev('list.js', 3, 'r.name.charAt(0)') },
  child: { table: 'clients', primaryKey: 'id', unique: [{ column: 'code', maxLength: 14, evidence: ev('list.js', 3, 'r.name.charAt(0)') }], evidence: ev('list.js', 3, 'r.name.charAt(0)') },
  parent: { table: 'groups', primaryKey: 'gid', joinColumn: 'group_id', unique: [], evidence: ev('list.js', 3, 'r.name.charAt(0)') },
  login: 'ない', filterColumn: 'ない',
});
t('kit-db: 合う記入は合格し、親の表なし(ない)と一意の列の長さ(ない)も合格', () => {
  assert.strictEqual(checkFacts('kit-db', goodDb(), { baseDir: BASE }).ok, true);
  const d = goodDb(); d.parent = 'ない'; d.child.unique[0].maxLength = 'ない';
  assert.strictEqual(checkFacts('kit-db', d, { baseDir: BASE }).ok, true);
});
t('kit-db: 形の外れ(足りない欄、決まっていない欄、選択肢の外、名前の形、長さ 0)は、道と理由を出す', () => {
  const a = goodDb(); delete a.parent.joinColumn; a.extra = 1;
  const b = goodDb(); b.parent = 'あり'; b.child.unique[0].maxLength = 0; b.service.name = '1 db'; b.child.table = 'a b';
  // 外れの出る順によらずに、場所の集まりを比べるため。
  assert.deepStrictEqual(checkFacts('kit-db', a, { baseDir: BASE }).violations.map(v => v.path).sort(), ['extra', 'parent.joinColumn']);
  // 外れの出る順によらずに、場所の集まりを比べるため。
  assert.deepStrictEqual(checkFacts('kit-db', b, { baseDir: BASE }).violations.map(v => v.path).sort(), ['child.table', 'child.unique[0].maxLength', 'parent', 'service.name']);
});
t('kit-db: 引用がその行にないと外れ、決まらないは場所を挙げる', () => {
  const a = goodDb(); a.child.evidence.quote = 'ありえない引用';
  assert.match(checkFacts('kit-db', a, { baseDir: BASE }).violations[0].reason, /引用「ありえない引用」がない/);
  const b = goodDb(); b.parent = '決まらない'; b.child.unique = '決まらない';
  const r = checkFacts('kit-db', b, { baseDir: BASE });
  assert.deepStrictEqual([r.violations.length, r.undecided], [0, ['child.unique', 'parent']]);
});
t('kit-db: parent は、child と同じ形の一意の列 unique を持ち、ないと外れ。unique の根拠の行と決まらないも、child と同じく確かめる', () => {
  const a = goodDb(); delete a.parent.unique;
  assert.deepStrictEqual(checkFacts('kit-db', a, { baseDir: BASE }).violations.map(v => v.path), ['parent.unique']);
  const b = goodDb(); b.parent.unique = [{ column: 'gname', maxLength: 30, evidence: ev('list.js', 3, 'ありえない引用') }];
  assert.deepStrictEqual(checkFacts('kit-db', b, { baseDir: BASE }).violations.map(v => v.path), ['parent.unique[0].evidence']);
  const c = goodDb(); c.parent.unique = [{ column: 'gname', maxLength: 'ない', evidence: ev('list.js', 3, 'r.name.charAt(0)') }];
  assert.strictEqual(checkFacts('kit-db', c, { baseDir: BASE }).ok, true);
  const d = goodDb(); d.parent.unique = '決まらない';
  assert.deepStrictEqual(checkFacts('kit-db', d, { baseDir: BASE }).undecided, ['parent.unique']);
});
t('8 つの記入の種類の schema が、ajv で読める', () => { for (const k of KINDS) checkFacts(k, {}, { baseDir: BASE }); });

t('CLI: 合格は終了コード 0、外れは 1 で、1 行ずつ「外れ:」を出す', () => {
  assert.strictEqual(run('target-answers', good(), 'ok').code, 0);
  const d = good(); d.answers[0].evidence.quote = 'ありえない引用';
  const r = run('target-answers', d, 'ng1');
  assert.strictEqual(r.code, 1);
  // 出力の頭が、answers[0].evidence の外れの行であることを確かめるため。
  assert.match(r.out, /^外れ: answers\[0\]\.evidence: /);
});
t('CLI: 2 回直しても外れたら、3 回目で終了コード 6 と「止まる:」', () => {
  const d = good(); d.answers[0].evidence.quote = 'ありえない引用';
  // 同じ外れを 3 回続けて、外れた回数を数えさせるため。
  const codes = [1, 2, 3].map(() => run('target-answers', d, 'ng2'));
  assert.deepStrictEqual(codes.map(c => c.code), [1, 1, 6]);
  // 3 回目の出力が止まる行であることを見るため。
  assert.match(codes[2].out, /止まる: target-answers を 2 回直しても外れた/);
});
t('CLI: 合格すると外れた回数が消える', () => {
  const d = good(); d.answers[0].evidence.quote = 'ありえない引用';
  run('target-answers', d, 'ng3'); run('target-answers', good(), 'ng3');
  assert.strictEqual(fs.existsSync(path.join(tmp, 'work-ng3', 'attempts', 'target-answers')), false);
});
t('CLI: 決まらないは「決まらない: <場所>」で終了コード 6(外れの回数に数えない)', () => {
  const r = run('target-answers', { answers: [{ id: 'q3', answer: '決まらない' }] }, 'un');
  assert.deepStrictEqual([r.code, r.out], [6, '決まらない: answers[0].answer\n']);
  assert.strictEqual(fs.existsSync(path.join(tmp, 'work-un', 'attempts')), false);
});
t('CLI: JSON として読めない記入は外れ、引数の誤りは 2', () => {
  assert.match(run('target-answers', '{x', 'bad').out, /外れ: \$: JSON として読めない/);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT, 'nothing', 'x', '--tmp', tmp], { encoding: 'utf8' }).status, 2);
});
t('CLI: tmp の target-questions.json の id で過不足を確かめる', () => {
  const w = path.join(tmp, 'work-ids'); fs.mkdirSync(w, { recursive: true });
  fs.writeFileSync(path.join(w, 'target-questions.json'), JSON.stringify({ questions: [{ id: 'q3' }, { id: 'q2-1' }] }));
  const f = path.join(tmp, 'ids.json'); fs.writeFileSync(f, JSON.stringify({ answers: [{ id: 'q3', answer: 'いいえ' }] }));
  const r = spawnSync(process.execPath, [SCRIPT, 'target-answers', f, '--tmp', w, '--base', BASE], { encoding: 'utf8' });
  assert.deepStrictEqual([r.status, r.stdout], [1, '外れ: answers: id「q2-1」の答えがない\n']);
});
t('finish: 外れの回数は種類ごとに数える', () => {
  const v = { ok: false, violations: [{ path: 'a', reason: 'b' }], undecided: [] };
  const w = path.join(tmp, 'work-fin');
  assert.deepStrictEqual([finish('items', v, w).code, finish('kit', v, w).code, finish('items', v, w).code, finish('items', v, w).code], [1, 1, 1, 6]);
});
t('soften: 外れは終了コード 0 と「外れ:」の行、2 回直しても外れたときは「止まる:」の行を「進展なし:」の行に替えて 0、決まらないは 6 のまま', () => {
  assert.deepStrictEqual(soften({ code: 1, lines: ['外れ: a: b'] }), { code: 0, lines: ['外れ: a: b'] });
  assert.deepStrictEqual(soften({ code: 6, lines: ['外れ: a: b', '止まる: items を 2 回直しても外れた'] }), { code: 0, lines: ['外れ: a: b', '進展なし: items を 2 回直しても外れた'] });
  assert.deepStrictEqual(soften({ code: 6, lines: ['決まらない: a'] }), { code: 6, lines: ['決まらない: a'] });
  assert.deepStrictEqual(soften({ code: 0, lines: [] }), { code: 0, lines: [] });
});
t('CLI: --form は、記入の種類ごとの形(references/ の JSON Schema)をそのまま出し、知らない種類は 2', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--form', 'texts'], { encoding: 'utf8' });
  assert.deepStrictEqual([r.status, r.stdout], [0, fs.readFileSync(path.join(__dirname, '..', '..', 'references', 'texts.schema.json'), 'utf8')]);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT, '--form', 'nai']).status, 2);
});

fs.rmSync(tmp, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
