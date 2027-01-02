#!/usr/bin/env node
// 目的: 直しの案/まとめ.sql/構文.sql が、直しで宣言が届かなくなった名前(lostNames)と構文の壊れ、直しで try か catch の中と finally の両方に置かれた同じ呼び出し(doubledCalls)、コードに出る名前(codeNames)だけを出すかと、確かめる.mjs の loadParsers が、前提ツールがないときに例外を投げるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 直しの案/まとめ.sql/構文.sql、shared/確かめる.mjs、.tools/node_modules の acorn と eslint-scope
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test as nodeTest, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { judgeSync, loadParsers, readCode } from '../../../共通/scripts/shared/確かめる.mjs';

// まとめ.sql/構文.sql の表を、テストが比べる形で出す
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-scope-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const rules = path.join(tmp, '構文を出す.sql');
fs.writeFileSync(rules, `-- 先に: ${path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '直しの案', 'まとめ.sql/構文.sql')}
CREATE TABLE 要る入力(名前 TEXT); INSERT INTO 要る入力 VALUES ('構文');
CREATE VIEW 問題 AS SELECT NULL AS 場所, NULL AS 理由, NULL AS 直し方, 0 AS 終了 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '壊れた', json_group_array(fi) FROM 壊れた UNION ALL SELECT '届かない', json_group_array(名) FROM 届かない UNION ALL SELECT '呼', json_group_array(文) FROM 重なる呼び出し UNION ALL SELECT '名', json_group_array(名) FROM コードの名前;
`);
const compare = (before, after) => judgeSync({ rules, inputs: { 構文: { 中身: [{ fi: 0, 側: '前', 木: readCode(before) }, { fi: 0, 側: '後', 木: readCode(after) }] } } }).出す物;
const lostNames = (before, after) => { const r = compare(before, after); return { broken: r.壊れた.length > 0, names: r.届かない }; };
const doubledCalls = (before, after) => compare(before, after).呼;
const codeNames = (src) => (readCode(src) ? new Set(compare(src, src).名) : null);

const skip = (() => { try { loadParsers(); return false; } catch { return 'パッケージ(.tools/)の acorn か eslint-scope がない'; } })();
const test = (name, f) => nodeTest(name, { skip }, f);
const none = { broken: false, names: [] };
const lost = (...names) => ({ broken: false, names });

const PLAIN = 'function send() {\n  const lamp = light();\n  post();\n  dim(lamp);\n}\n';
const MOVED = 'function send() {\n  try {\n    const lamp = light();\n    post();\n  } catch (e) { note(e); }\n  dim(lamp);\n}\n';

test('lostNames: 宣言を try の中に移して外の参照が残ると、名前を返す', () => assert.deepEqual(lostNames(PLAIN, MOVED), lost('lamp')));

test('lostNames: 参照も try に入れるか、外で宣言して中で代入すると、返さない', () => {
  assert.deepEqual(lostNames(PLAIN, 'function send() {\n  try {\n    const lamp = light();\n    post();\n    dim(lamp);\n  } catch (e) { note(e); }\n}\n'), none);
  assert.deepEqual(lostNames(PLAIN, 'function send() {\n  let lamp;\n  try {\n    lamp = light();\n    post();\n  } catch (e) { note(e); }\n  dim(lamp);\n}\n'), none);
});

test('lostNames: 外側に同じ名前があって、別の宣言に当たるようになったときも返す', () => {
  const outer = "const lamp = 'desk';\n";
  assert.deepEqual(lostNames(outer + PLAIN, outer + MOVED), lost('lamp'));
  // 宣言の行が直しで変わり、行では同じ宣言と分からないときも、深さで見つける
  assert.deepEqual(lostNames(outer + PLAIN, outer + MOVED.replace('light()', 'light(1)')), lost('lamp'));
});

test('lostNames: var は try の中に移しても関数の全体に届くので、返さない', () => assert.deepEqual(lostNames(PLAIN.replace('const', 'var'), MOVED.replace('const', 'var')), none));

test('lostNames: スクリプトの一番外の宣言も見る', () => {
  assert.deepEqual(lostNames('const lamp = light();\ndim(lamp);\n', 'try {\n  const lamp = light();\n} catch (e) { note(e); }\ndim(lamp);\n'), lost('lamp'));
  assert.deepEqual(lostNames('var lamp = light();\ndim(lamp);\n', 'var lamp = light();\npost();\ndim(lamp);\n'), none);
});

test('lostNames: 新しい行の参照は、どの宣言にも当たらず、囲む関数の中に同じ名前の宣言があるときだけ数える', () => {
  const b = 'function send() {\n  try {\n    const lamp = light();\n    post(lamp);\n  } catch (e) {\n    note(e);\n  }\n}\n';
  const add = (line) => b.replace('    note(e);\n  }\n', `    note(e);\n  }\n  ${line}\n`);
  assert.deepEqual(lostNames(b, add('dim(lamp);')), lost('lamp'));
  assert.deepEqual(lostNames(b, add('showAll(shelf);')), none, 'ほかのファイルにある名前');
  const other = 'function other() {\n  const shelf = 1;\n  return shelf;\n}\n';
  assert.deepEqual(lostNames(other + b, other + add('showAll(shelf);')), none, '別の関数の中の宣言');
});

test('lostNames: 前からある行と同じ文を、届かない所に増やしたときも返す', () => {
  const b = 'function send() {\n  try {\n    const lamp = light();\n    dim(lamp);\n  } catch (e) {\n    note(e);\n  }\n}\n';
  assert.deepEqual(lostNames(b, b.replace('    note(e);\n', '    note(e);\n    dim(lamp);\n')), lost('lamp'));
});

test('lostNames: strict でないスクリプトの、ブロックの中の関数の宣言は、外から呼べる。strict とモジュールでは返す', () => {
  const b = 'function send() {\n  function done() {}\n  post();\n  done();\n}\n';
  const a = 'function send() {\n  try {\n    function done() {}\n    post();\n  } catch (e) { note(e); }\n  done();\n}\n';
  assert.deepEqual(lostNames(b, a), none);
  assert.deepEqual(lostNames(`'use strict';\n${b}`, `'use strict';\n${a}`), lost('done'));
  assert.deepEqual(lostNames(`${b}export { send };\n`, `${a}export { send };\n`), lost('done'));
});

test('lostNames: 直しで構文が壊れると broken。直す前から読めないファイルは、外れにしない', () => {
  assert.deepEqual(lostNames('post();\n', 'post(;);\n'), { broken: true, names: [] });
  assert.deepEqual(lostNames('post(;);\n', 'post(;);\nnote();\n'), none);
});

const TRY = 'async function send() {\n  try {\n    post();\n    unlock("#form");\n  } catch (e) {\n    note(e);\n  }\n}\n';
const withFinally = (src, body) => src.replace('    note(e);\n  }\n', `    note(e);\n  } finally {\n    ${body}\n  }\n`);

test('doubledCalls: try の中と finally の同じ呼び出しを返す。空白と引用符の違いは同じ文とする', () => {
  assert.deepEqual(doubledCalls(TRY, withFinally(TRY, 'unlock("#form");')), ['unlock("#form");']);
  assert.equal(doubledCalls(TRY, withFinally(TRY, "unlock( '#form' );")).length, 1);
});

test('doubledCalls: catch の中と finally の同じ呼び出しと、await を付けた呼び出しも返す', () => {
  assert.equal(doubledCalls(TRY, withFinally(TRY, 'note(e);')).length, 1);
  const w = TRY.replace('unlock(', 'await unlock(');
  assert.equal(doubledCalls(w, withFinally(w, 'await unlock("#form");')).length, 1);
  assert.equal(doubledCalls(TRY, withFinally(TRY, 'await unlock("#form");')).length, 1, '片方だけの await');
});

test('doubledCalls: finally だけ、引数が違う、finally の直下でない、直す前からある呼び出しは返さない', () => {
  const only = TRY.replace('    unlock("#form");\n', '');
  assert.deepEqual(doubledCalls(TRY, withFinally(only, 'unlock("#form");')), []);
  assert.deepEqual(doubledCalls(TRY, withFinally(TRY, 'unlock("#list");')), []);
  assert.deepEqual(doubledCalls(TRY, withFinally(TRY, 'if (open) { unlock("#form"); }')), []);
  const had = withFinally(TRY, 'unlock("#form");');
  assert.deepEqual(doubledCalls(had, had.replace('post();', 'post(1);')), []);
});

test('doubledCalls: try の中で定義するだけの関数の中は見ず、その場で呼ぶ関数の中は見る', () => {
  const later = TRY.replace('unlock("#form");', 'const later = () => { unlock("#form"); };\n    keep(later);');
  assert.deepEqual(doubledCalls(later, withFinally(later, 'unlock("#form");')), []);
  const now = TRY.replace('unlock("#form");', '(() => { unlock("#form"); })();');
  assert.equal(doubledCalls(now, withFinally(now, 'unlock("#form");')).length, 1);
});

test('doubledCalls: 構文として読めないときは返さない', () => assert.deepEqual(doubledCalls('post(;);', withFinally(TRY, 'unlock("#form");')), []));

test('codeNames: 文字列、正規表現、コメント、「.」の後ろ、「:」の前のキーを入れず、クラスのフィールドを入れる', () => {
  const n = codeNames('const shelf = "word"; /* memo */ // line\nbook.page(shelf, { key: value, short }, /regex/);\nclass Box { size = 1; #lock = 2; }\n');
  for (const x of ['shelf', 'book', 'value', 'short', 'Box', 'size', 'lock']) assert.ok(n.has(x), x);
  for (const x of ['word', 'memo', 'line', 'page', 'key', 'regex']) assert.ok(!n.has(x), x);
});

test('codeNames: [ ] の中の名前は入れる', () => {
  const n = codeNames('book[page] = { [key]: 1 };\n');
  assert.ok(n.has('page') && n.has('key'));
});

test('codeNames: JSX と TypeScript は null', () => {
  assert.equal(codeNames('const a = <div className="b" />;\n'), null);
  assert.equal(codeNames('let a: string = "b";\n'), null);
});

test('module も読む(import と一番外の await)', () => {
  assert.ok(codeNames('import { a } from "./a.js";\nawait a();\n').has('a'));
  assert.deepEqual(lostNames('import { a } from "./a.js";\na();\n', 'import { a } from "./a.js";\nexport const b = a();\n'), none);
});

nodeTest('acorn と eslint-scope がないフォルダを環境変数で渡すと、loadParsers が例外を投げる', () => {
  const url = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '共通', 'scripts', 'shared', '確かめる.mjs')).href;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(url)}); try { m.loadParsers(); } catch (e) { console.log(e.message); process.exit(7); }`], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(os.tmpdir(), 'no-such-tools') } });
  assert.equal(r.status, 7, r.stderr);
  // 例外の文が、足りない前提ツールの名前を持つことを見る
  assert.match(r.stdout, /に acorn がない/);
});
