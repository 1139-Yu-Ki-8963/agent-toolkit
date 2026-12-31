#!/usr/bin/env node
// 目的: 直しを書く.mjs の指摘の書く が、直しの案の JSON の status が「書く」のファイルだけを apply-fixes.js で書いて「書いた: 」の行を出すことと、1 件以上書いたときに直した行.json(target、fixed_numbers、変わった行だけの lines)を書くことと、書けないときに終了コード 1、呼び出しと JSON の誤りで終了コード 2 になり、標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行を出すことと、直しの査読の合格の記録がないか、査読のあとに中身が変わったときに 1 つも書かないことを確かめる。形に外れた直しの組と前の記録で 1 つも書かないことと、中身が今と同じファイルを書かないことも確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 直しを書く.mjs の指摘の書く と apply-fixes.js と make-fix-review.mjs(合格の記録を作る reviewKey)と、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { reviewKey } from '../make-fix-review.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/直しを書く.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-fixes-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const require = createRequire(import.meta.url);
const { legacyItem, toSarif } = require('../../../共通/scripts/tests/sarif-fixture.js');
const { identitiesOf } = require('../../../共通/scripts/sarif-findings.js');
// 直す対象の一覧(番号ごとに引用が違う指摘)。直した行.json の件は、この一覧の指紋と規則を持つ
const LIST = toSarif([1, 2, 3, 4, 5].map((n) => legacyItem(n, '直す', { quote: `q${n}` })));
const putList = (folder) => fs.writeFileSync(path.join(folder, '指摘の一覧.json'), JSON.stringify(LIST));
const point = (n) => identitiesOf(LIST).find((x) => x.number === n);
putList(base);
const run = (...a) => spawnSync(process.execPath, [script, '指摘', '書く', ...a], { encoding: 'utf8' });
// 止まるときの 2 行が、理由、次にすることの順に続くことを見る
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
// 直しの査読に合格したときの記録を、今の直しの案と中身から作る(決まり/check-fix-review.sql が書く形)
const approve = (tmp) => {
  fs.mkdirSync(path.join(tmp, '査読'), { recursive: true });
  fs.writeFileSync(path.join(tmp, '査読', '合格.json'), JSON.stringify({ 回: 1, 直し: reviewKey(JSON.parse(fs.readFileSync(path.join(tmp, '直しの案.json'), 'utf8'))) }));
};
// 直しの案の files の、テストが書かない欄を補う。fixes は、行 check-fix-plan に合格した案と同じく、直しの組が持つ番号を 1 件ずつ持つ
const numbersIn = (file) => { try { return [...new Set(JSON.parse(fs.readFileSync(file, 'utf8')).flatMap((e) => e.numbers ?? []))]; } catch { return []; } };
const whole = (f) => { const ns = numbersIn(f.edits); return { file: path.basename(f.path), guessed: false, fixes: (ns.length ? ns : [1]).map((number) => ({ number, line: 1, change: '変えた' })), ...f }; };
const make = (files) => {
  const tmp = fs.mkdtempSync(path.join(base, 'case-'));
  fs.writeFileSync(path.join(tmp, '直しの案.json'), JSON.stringify({ folder: base, project: '/p', files: files(tmp).map(whole), unresolved: [], skip: [], no_recommended: [] }));
  approve(tmp);
  return tmp;
};
const edit = (tmp, name, before, after) => { const e = path.join(tmp, name); fs.writeFileSync(e, JSON.stringify([{ numbers: [1], quote: before, occurrence: 1, before, after }])); return e; };

test('「書く」のファイルだけを書き、「変更なし」のファイルを書かない', { skip: AJV_SKIP }, () => {
  let a, b;
  const tmp = make((t) => {
    a = path.join(t, 'a.css'); fs.writeFileSync(a, '.a { color: #999; }\n');
    b = path.join(t, 'b.css'); fs.writeFileSync(b, '.b { color: #111; }\n');
    return [{ path: a, status: '書く', edits: edit(t, '直しの組-1.json', 'color: #999;', 'color: #111;') }, { path: b, status: '変更なし', edits: edit(t, '直しの組-2.json', 'color: #999;', 'color: #111;') }];
  });
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `書いた: ${a}\n直した行の記録: ${path.join(base, '直した行.json')}\n`);
  assert.equal(fs.readFileSync(a, 'utf8'), '.a { color: #111; }\n');
  assert.equal(fs.readFileSync(b, 'utf8'), '.b { color: #111; }\n');
});

test('直しの組の番号が、直しの案のそのファイルの fixes にないときは、1 つも書かずに終了コード 2 と 2 行', { skip: AJV_SKIP }, () => {
  let a;
  const tmp = make((t) => { a = path.join(t, 'a.css'); fs.writeFileSync(a, '.a { color: #999; }\n'); return [{ path: a, status: '書く', edits: edit(t, '直しの組-1.json', 'color: #999;', 'color: #111;'), fixes: [{ number: 2, line: 1, change: '変えた' }] }]; });
  const r = run(tmp);
  assert.equal(r.status, 2, r.stderr);
  twoLines(r);
  assert.ok(r.stderr.includes(`の番号 1 が、直しの案の ${a} の fixes にない`), r.stderr);
  assert.equal(fs.readFileSync(a, 'utf8'), '.a { color: #999; }\n');
});

test('files が空のときは、何も書かずに 0', { skip: AJV_SKIP }, () => {
  const r = run(make(() => []));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('前の文がなくなったファイルは、終了コード 1 と 2 行', { skip: AJV_SKIP }, () => {
  const tmp = make((t) => { const a = path.join(t, 'a.css'); fs.writeFileSync(a, '.a { color: #222; }\n'); return [{ path: a, status: '書く', edits: edit(t, '直しの組-1.json', 'color: #999;', 'color: #111;') }]; });
  const r = run(tmp);
  assert.equal(r.status, 1);
  twoLines(r);
  // 理由が、書けないファイルと、中身が変わったことを述べることを見る
  assert.match(r.stderr, /^理由: .*a\.css を書けない。step 3-2 のあとにファイルの中身が変わり/m);
});

test('1 つ目を書いて 2 つ目で止まったときは、終了コード 1 で、理由の行が 1 つ目のパスを持つ', { skip: AJV_SKIP }, () => {
  let a, b;
  const tmp = make((t) => {
    a = path.join(t, 'a.css'); fs.writeFileSync(a, '.a { color: #999; }\n');
    b = path.join(t, 'b.css'); fs.writeFileSync(b, '.b { color: #222; }\n');
    return [{ path: a, status: '書く', edits: edit(t, '直しの組-1.json', 'color: #999;', 'color: #111;') }, { path: b, status: '書く', edits: edit(t, '直しの組-2.json', 'color: #999;', 'color: #111;') }];
  });
  const r = run(tmp);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.equal(fs.readFileSync(a, 'utf8'), '.a { color: #111; }\n');
  // 理由の行が、先に書いたファイルのパスを持つことを見る。パスの記号は、字のとおりに探す
  assert.match(r.stderr, new RegExp(`^理由: .*それまでに書いたファイル: ${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm'));
});

test('引数の誤り、JSON がない、形が違うときは、終了コード 2 と 2 行', { skip: AJV_SKIP }, () => {
  let r = run();
  assert.equal(r.status, 2);
  twoLines(r);
  r = run(path.join(base, 'ない'));
  assert.equal(r.status, 2);
  twoLines(r);
  const bad = fs.mkdtempSync(path.join(base, 'bad-'));
  fs.writeFileSync(path.join(bad, '直しの案.json'), JSON.stringify({ files: [{ path: 'x', status: 'ほか' }] }));
  r = run(bad);
  assert.equal(r.status, 2);
  twoLines(r);
});

// 直した行.json を書くテストは、直しの案の folder を、ケースごとの一時フォルダにして読む
const record = (tmp) => JSON.parse(fs.readFileSync(path.join(tmp, '直した行.json'), 'utf8'));
const makeIn = (file, content, edits, name = 'a.css') => {
  const tmp = fs.mkdtempSync(path.join(base, 'rec-'));
  putList(tmp);
  const f = path.join(tmp, name); fs.writeFileSync(f, content);
  const e = path.join(tmp, '直しの組-1.json'); fs.writeFileSync(e, JSON.stringify(edits));
  fs.writeFileSync(path.join(tmp, '直しの案.json'), JSON.stringify({ folder: tmp, project: '/p', files: [whole({ path: f, file: name, status: '書く', edits: e })], unresolved: [], skip: [], no_recommended: [] }));
  approve(tmp);
  return { tmp, f };
};

test('直した行.json は、target と直した番号と、前の文から変わった行だけを持つ', { skip: AJV_SKIP }, () => {
  const { tmp, f } = makeIn('a.css', '.a {\n  color: #999;\n  margin: 0;\n}\n', [{ numbers: [3, 1], quote: 'color: #999;', occurrence: 1, before: 'color: #999;\n  margin: 0;', after: 'color: #111;\n  margin: 0;' }]);
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(record(tmp), { target: path.join(tmp, '指摘の一覧.json'), fixed_numbers: [point(1), point(3)], files: [{ path: f, file: 'a.css', lines: [[2, 2]] }] });
});

test('target は、回の数が最も大きい調べ直しの結果.json にする(数で比べる)', { skip: AJV_SKIP }, () => {
  const { tmp } = makeIn('a.css', '.a { color: #999; }\n', [{ numbers: [1], quote: 'color: #999;', occurrence: 1, before: 'color: #999;', after: 'color: #111;' }]);
  for (const n of [2, 10, 9]) { fs.mkdirSync(path.join(tmp, `調べ直し-${n}`)); fs.writeFileSync(path.join(tmp, `調べ直し-${n}`, '調べ直しの結果.json'), JSON.stringify(LIST)); }
  assert.equal(run(tmp).status, 0);
  assert.equal(record(tmp).target, path.join(tmp, '調べ直し-10', '調べ直しの結果.json'));
});

test('try と finally で包んだ直しは、新しい行だけを記録し、中身を変えずに移した行を記録しない', { skip: AJV_SKIP }, () => {
  const { tmp } = makeIn('a.js', 'function f() {\n  open();\n  close();\n}\n', [{ numbers: [1], quote: 'open();', occurrence: 1, before: 'open();\n  close();', after: 'try {\n    open();\n  } finally {\n    close();\n  }' }], 'a.js');
  assert.equal(run(tmp).status, 0);
  assert.deepEqual(record(tmp).files[0].lines, [[2, 2], [4, 4], [6, 6]]);
  const moved = makeIn('b.js', 'function g() {\n  a();\n  b();\n}\n', [{ numbers: [2], quote: 'a();', occurrence: 1, before: 'a();\n  b();', after: 'b();\n  a();' }], 'b.js');
  assert.equal(run(moved.tmp).status, 0);
  // 形が、行の範囲を 1 件以上持つ画面のファイルだけを求めるので、変わった行が 0 件のファイルは files に入らない
  assert.deepEqual(record(moved.tmp).files, []);
  assert.deepEqual(record(moved.tmp).fixed_numbers, [point(2)]);
});

test('追加する組(insert)は、後の文のすべての行を記録する', { skip: AJV_SKIP }, () => {
  const { tmp } = makeIn('a.css', '.a { color: #111; }\n', [{ numbers: [4], kind: 'insert', insert_after: '.a { color: #111; }', after: '.b {\n  color: #222;\n}' }]);
  assert.equal(run(tmp).status, 0);
  assert.deepEqual(record(tmp).files[0].lines, [[2, 4]]);
});

test('1 件も書かないときは、直した行.json を書かない', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(base, 'none-'));
  fs.writeFileSync(path.join(tmp, '直しの案.json'), JSON.stringify({ folder: tmp, project: '/p', files: [], unresolved: [], skip: [], no_recommended: [] }));
  assert.equal(run(tmp).status, 0);
  assert.equal(fs.existsSync(path.join(tmp, '直した行.json')), false);
});

test('追加する組(insert)は、後の文の空行も含むすべての行を、直した行にする', { skip: AJV_SKIP }, () => {
  const tmp = make((t) => {
    const a = path.join(t, 'a.js'); fs.writeFileSync(a, 'function save() {\n  post();\n}\n');
    const e = path.join(t, '直しの組-1.json');
    fs.writeFileSync(e, JSON.stringify([{ numbers: [3], kind: 'insert', insert_after: 'function save() {', after: '  const k = 1;\n\n  log(k);' }]));
    return [{ path: a, file: 'a.js', status: '書く', edits: e }];
  });
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(base, '直した行.json'), 'utf8')).files[0].lines, [[2, 4]]);
});

test('同じ直す対象の一覧の記録が既にあるときは、前の直した番号を残す。ほかの一覧の記録は引き継がない', { skip: AJV_SKIP }, () => {
  const one = (folder, n, word) => {
    fs.mkdirSync(folder, { recursive: true });
    putList(folder);
    const t = fs.mkdtempSync(path.join(base, 'case-'));
    const a = path.join(t, 'a.css'); fs.writeFileSync(a, `.a { color: ${word}; }\n`);
    const e = path.join(t, 'e.json'); fs.writeFileSync(e, JSON.stringify([{ numbers: [n], quote: `color: ${word};`, occurrence: 1, before: `color: ${word};`, after: 'color: #111;' }]));
    fs.writeFileSync(path.join(t, '直しの案.json'), JSON.stringify({ folder, project: '/p', files: [whole({ path: a, file: 'a.css', status: '書く', edits: e })], unresolved: [], skip: [], no_recommended: [] }));
    approve(t);
    return t;
  };
  const folder = path.join(base, 'merge-a');
  assert.equal(run(one(folder, 1, '#999')).status, 0);
  assert.equal(run(one(folder, 5, '#888')).status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, '直した行.json'), 'utf8')).fixed_numbers, [point(1), point(5)]);
  // 一覧が変わった(target が違う)ときは、前の番号を引き継がない
  const folder2 = path.join(base, 'merge-b');
  fs.mkdirSync(folder2, { recursive: true });
  fs.writeFileSync(path.join(folder2, '直した行.json'), JSON.stringify({ target: '/ほかの一覧.json', fixed_numbers: [9], files: [] }));
  assert.equal(run(one(folder2, 2, '#777')).status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder2, '直した行.json'), 'utf8')).fixed_numbers, [point(2)]);
});

test('前の 直した行.json が形に合わないときは、画面のファイルを書かず、前の記録を置き換えずに 1 で止まる', { skip: AJV_SKIP }, () => {
  const { tmp, f } = makeIn('a.css', '.a {\n  color: #999;\n}\n', [{ numbers: [1], quote: 'color: #999;', occurrence: 1, before: 'color: #999;', after: 'color: #111;' }]);
  const before = JSON.stringify({ target: path.join(tmp, '指摘の一覧.json'), fixed_numbers: [9], files: [{ path: '相対パス', file: 'x.css', lines: [[1, 1]] }] });
  fs.writeFileSync(path.join(tmp, '直した行.json'), before);
  const r = run(tmp);
  assert.equal(r.status, 1);
  // 外れの行が、前の記録の欄の場所から始まることを見る
  assert.match(r.stderr, /^\/files\/0\/path: 値が正規表現 \^\/ に合わない。直し方: /m);
  // 理由が、形に外れた記録のパスと、形のファイルの名前を持つことを見る
  assert.match(r.stderr, /^理由: .+直した行\.json の中身が、形のファイル 直した行\.schema\.json に合わない/m);
  assert.equal(fs.readFileSync(path.join(tmp, '直した行.json'), 'utf8'), before);
  // 画面のファイルが、直す前の色のままであることを見る
  assert.match(fs.readFileSync(f, 'utf8'), /#999/);
});

test('同じ一覧の前の記録の、番号だけの前の形の件は、一覧にあれば指紋と規則を足し、一覧になければ番号だけのまま残す', { skip: AJV_SKIP }, () => {
  const { tmp } = makeIn('a.css', '.a {\n  color: #999;\n}\n', [{ numbers: [1], quote: 'color: #999;', occurrence: 1, before: 'color: #999;', after: 'color: #111;' }]);
  fs.writeFileSync(path.join(tmp, '直した行.json'), JSON.stringify({ target: path.join(tmp, '指摘の一覧.json'), fixed_numbers: [3, 9], files: [] }));
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(record(tmp).fixed_numbers, [point(1), point(3), 9]);
});

test('同じ一覧の前の記録の番号と指紋が、一覧の同じ指摘を指さないときは、1 つも書かずに 1 で止まる', { skip: AJV_SKIP }, () => {
  const { tmp, f } = makeIn('a.css', '.a {\n  color: #999;\n}\n', [{ numbers: [1], quote: 'color: #999;', occurrence: 1, before: 'color: #999;', after: 'color: #111;' }]);
  const before = JSON.stringify({ target: path.join(tmp, '指摘の一覧.json'), fixed_numbers: [{ ...point(3), number: 2 }], files: [] });
  fs.writeFileSync(path.join(tmp, '直した行.json'), before);
  const r = run(tmp);
  assert.equal(r.status, 1, r.stderr);
  assert.ok(r.stderr.includes('/fixed_numbers/0: 番号 2 の指紋と規則が、一覧の指摘 2 と合わない'), r.stderr);
  twoLines(r);
  assert.equal(fs.readFileSync(path.join(tmp, '直した行.json'), 'utf8'), before);
  assert.ok(fs.readFileSync(f, 'utf8').includes('#999'));
});

test('直しの組の番号が一覧にないか、一覧がないときは、1 つも書かずに 2 で止まる', { skip: AJV_SKIP }, () => {
  for (const list of [true, false]) {
    const { tmp, f } = makeIn('a.css', '.a {\n  color: #999;\n}\n', [{ numbers: [9], quote: 'color: #999;', occurrence: 1, before: 'color: #999;', after: 'color: #111;' }]);
    if (!list) fs.rmSync(path.join(tmp, '指摘の一覧.json'));
    const r = run(tmp);
    assert.equal(r.status, 2, r.stderr);
    twoLines(r);
    if (list) assert.ok(r.stderr.includes('の番号 9 が、直す対象の一覧'), r.stderr);
    assert.ok(fs.readFileSync(f, 'utf8').includes('#999'));
    assert.equal(fs.existsSync(path.join(tmp, '直した行.json')), false);
  }
});

test('形に外れた直しの組は、査読に合格していても、1 つも書かずに 2 で止まる', { skip: AJV_SKIP }, () => {
  const c = two();
  fs.writeFileSync(path.join(c.tmp, '直しの組-2.json'), JSON.stringify([{ numbers: [1], quote: 'color: #999;', occurrence: 1, before: 'color: #999;' }]));
  approve(c.tmp);
  const r = run(c.tmp);
  assert.equal(r.status, 2);
  // 外れの行が、直しの組の欠けた欄から始まることを見る
  assert.match(r.stderr, /^\/0\/after: 必須の欄がない/m);
  twoLines(r);
  // 2 つのファイルとも、直す前の色のままであることを見る
  for (const p of c.paths) assert.match(fs.readFileSync(p, 'utf8'), /#999/);
});

test('書けないファイルは 1 で、原因とパスを理由の行に持つ', { skip: AJV_SKIP || (process.getuid?.() === 0 && 'root は権限のないファイルにも書ける') }, () => {
  const { tmp, f } = makeIn('a.css', '.a { color: #999; }\n', [{ numbers: [1], quote: 'color: #999;', occurrence: 1, before: 'color: #999;', after: 'color: #111;' }]);
  fs.chmodSync(f, 0o444);
  const r = run(tmp);
  assert.equal(r.status, 1);
  // 理由が、書けない原因の番号と、先に書いたファイルがないことを持つことを見る
  assert.match(r.stderr, /^理由: .+a\.css を書けない\(apply-fixes\.js の終了コード 2: .+a\.css を書けない\(EACCES\)。それまでに書いたファイル: なし\)。\nユーザーが次にすること: .+/m);
});

test('当てた中身が今と同じファイルは書かず、変更がないことを出す', { skip: AJV_SKIP }, () => {
  const { tmp, f } = makeIn('a.css', '.a { color: #999; }\n', [{ numbers: [1], quote: 'color: #999;', occurrence: 1, before: 'color: #999;', after: 'color: #999;' }]);
  const old = new Date(2020, 0, 1);
  fs.utimesSync(f, old, old);
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes('書いた: '), r.stdout);
  assert.equal(fs.statSync(f).mtimeMs, old.getTime());
});

test('書く前の画面のファイルを、一時フォルダの 元のファイル/ に取っておき、元のファイルの一覧.json に書く', { skip: AJV_SKIP }, () => {
  let a;
  const tmp = make((t) => {
    a = path.join(t, 'c.css'); fs.writeFileSync(a, '.a { color: #999; }\n');
    return [{ path: a, status: '書く', edits: edit(t, '直しの組-1.json', 'color: #999;', 'color: #111;') }];
  });
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  const list = JSON.parse(fs.readFileSync(path.join(tmp, '元のファイルの一覧.json'), 'utf8'));
  assert.equal(list.length, 1);
  assert.equal(list[0].path, a);
  assert.equal(fs.readFileSync(list[0].backup, 'utf8'), '.a { color: #999; }\n');
  assert.equal(fs.readFileSync(a, 'utf8'), '.a { color: #111; }\n');
});

// 査読に合格していないときの 2 行
const NOT_PASSED = '理由: 直しの査読に合格していないか、査読のあとに直しの組か画面のファイルが変わった(それまでに書いたファイル: なし)。\nユーザーが次にすること: step 3-3 の査読から、もう一度実行する。\n';
const two = () => {
  const paths = [];
  const tmp = make((t) => ['a.css', 'b.css'].map((name, i) => {
    const p = path.join(t, name); fs.writeFileSync(p, '.a { color: #999; }\n'); paths.push(p);
    return { path: p, file: name, status: '書く', edits: edit(t, `直しの組-${i + 1}.json`, 'color: #999;', 'color: #111;') };
  }));
  return { tmp, paths, pass: path.join(tmp, '査読', '合格.json') };
};
const notWritten = (c, r, name) => {
  assert.equal(r.status, 1, name);
  assert.ok(r.stderr.endsWith(NOT_PASSED), `${name}: ${r.stderr}`);
  assert.equal(r.stdout, '', name);
  // 画面のファイルが、直す前の色のままであることを見る
  for (const p of c.paths) if (fs.existsSync(p)) assert.match(fs.readFileSync(p, 'utf8'), /color: #999;/, name);
  assert.equal(fs.existsSync(path.join(c.tmp, '元のファイル')), false, name);
};

test('合格の記録がないか、形に合わないときは、1 つも書かず、写しも取らずに 1', { skip: AJV_SKIP }, () => {
  const cases = {
    ない: (c) => fs.rmSync(c.pass),
    'JSON でない': (c) => fs.writeFileSync(c.pass, '合格'),
    空: (c) => fs.writeFileSync(c.pass, 'null'),
    余分な欄: (c) => fs.writeFileSync(c.pass, JSON.stringify({ ...JSON.parse(fs.readFileSync(c.pass, 'utf8')), 印: 'x' })),
    値が違う: (c) => fs.writeFileSync(c.pass, JSON.stringify({ 回: 1, 直し: 'a'.repeat(64) })),
  };
  for (const [name, fn] of Object.entries(cases)) { const c = two(); fn(c); notWritten(c, run(c.tmp), name); }
});

test('査読のあとに直しの組か画面のファイルが変わるか、読めなくなったときは、1 つも書かずに 1', { skip: AJV_SKIP }, () => {
  const cases = {
    直しの組: (c) => edit(c.tmp, '直しの組-2.json', 'color: #999;', 'color: #222;'),
    画面のファイル: (c) => fs.appendFileSync(c.paths[1], '.b { }\n'),
    画面のファイルがない: (c) => fs.rmSync(c.paths[1]),
    直しの組がない: (c) => fs.rmSync(path.join(c.tmp, '直しの組-2.json')),
  };
  for (const [name, fn] of Object.entries(cases)) { const c = two(); fn(c); notWritten(c, run(c.tmp), name); }
});

test('合格した直しは、2 つのファイルとも書く(1 つ目を書いたあとに、合格の記録と比べ直さない)', { skip: AJV_SKIP }, () => {
  const c = two();
  const r = run(c.tmp);
  assert.equal(r.status, 0, r.stderr);
  for (const p of c.paths) assert.equal(fs.readFileSync(p, 'utf8'), '.a { color: #111; }\n');
});

test('「書く」が 0 件のときは、合格の記録がなくても 0', { skip: AJV_SKIP }, () => {
  const tmp = make((t) => { const a = path.join(t, 'a.css'); fs.writeFileSync(a, '.a { color: #111; }\n'); return [{ path: a, status: '変更なし', edits: edit(t, '直しの組-1.json', 'color: #999;', 'color: #111;') }]; });
  fs.rmSync(path.join(tmp, '査読'), { recursive: true });
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});
