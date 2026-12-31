#!/usr/bin/env node
// 目的: json-files.mjs が、形に合うファイルの中身を返し、外れ、JSON でない中身、ないファイル、書けないパス、ない形のファイルを、決めた終了コードと理由と次にすることを持つ StopError にすることと、想定外の誤りを終了コード 2 と 2 行にすることと、CommonJS の .js から require で使えることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../json-files.mjs、../../references/決まらなかった箇所.schema.json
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
import { StopError, joinProblems, readShaped, readShapedIfAny, stopLines, writeShaped } from '../json-files.mjs';

const PART = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'json-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'json-files-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const NAME = '決まらなかった箇所';
const good = [{ rule_id: 'Colors-01', file: '/app/a.css', line: 3, reason: '理由' }];
const put = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return p; };
const caught = (fn) => { try { fn(); } catch (e) { return e; } return assert.fail('誤りを投げなかった'); };

test('形に合うファイルは中身を返し、書いたファイルは読み直した中身を返す', { skip: AJV_SKIP }, () => {
  const p = path.join(tmp, 'ok.json');
  assert.deepEqual(writeShaped(p, NAME, good, 'x.mjs'), good);
  assert.deepEqual(readShaped(p, NAME, 'x.mjs'), good);
  assert.equal(readShapedIfAny(path.join(tmp, 'ない.json'), NAME, 'x.mjs'), null);
});

test('形の外れは code 1、JSON でない中身、ないファイル、書けないパス、ない形のファイルは code 2 の StopError', { skip: AJV_SKIP }, () => {
  const bad = caught(() => readShaped(put('bad.json', JSON.stringify([{ ...good[0], line: 0 }])), NAME, 'step 1-1 の x.mjs'));
  assert.ok(bad instanceof StopError);
  assert.equal(bad.code, 1);
  assert.ok(bad.reason.includes('/0/line') && bad.reason.includes(`${NAME}.schema.json`), bad.reason);
  assert.ok(bad.next.startsWith('step 1-1 の x.mjs で bad.json を書き直して'), bad.next);
  assert.equal(caught(() => writeShaped(path.join(tmp, 'out.json'), NAME, [{}], 'x.mjs')).code, 1);
  for (const fn of [() => readShaped(put('broken.json', '{'), NAME, 'x'), () => readShaped(path.join(tmp, 'ない.json'), NAME, 'x'), () => writeShaped(path.join(tmp, 'ない', 'a.json'), NAME, good, 'x'), () => readShaped(put('ok2.json', '[]'), 'ない形', 'x')]) {
    const e = caught(fn);
    assert.ok(e instanceof StopError, String(e));
    assert.equal(e.code, 2);
    assert.ok(e.reason && e.next);
  }
});

test('外れが多いときは 5 件と残りの件数を並べ、理由の末尾の句点は 1 つにする', () => {
  assert.equal(joinProblems(['a', 'b', 'c', 'd', 'e', 'f', 'g']), 'a / b / c / d / e / ほか 2 件');
  assert.equal(stopLines('止まった。', '直す。'), '理由: 止まった。\nユーザーが次にすること: 直す。\n');
});

test('CommonJS の .js から require で使え、形の外れは呼び出し元の終了コードになり、想定外の誤りは終了コード 2 と 2 行になる', { skip: AJV_SKIP }, () => {
  const js = put('use.js', `const j = require(${JSON.stringify(PART)});
const [kind, file] = process.argv.slice(2);
try {
  if (kind === '想定外') throw new TypeError('x');
  process.stdout.write(String(j.readShaped(file, '${NAME}', 'x.js').length));
} catch (e) { process.exitCode = kind === '両方' ? j.reportStopOnBoth(e, 'use.js') : j.reportStop(e, 'use.js'); }
`);
  const run = (...a) => spawnSync(process.execPath, [js, ...a], { encoding: 'utf8' });
  const ok = run('読む', put('ok3.json', JSON.stringify(good)));
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, '1');
  const file = put('bad3.json', '[{}]');
  const shape = run('読む', file);
  assert.equal(shape.status, 1);
  assert.match(shape.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/); // 標準エラーが 2 行だけかを見る
  const both = run('両方', file);
  assert.equal(both.status, 2);
  assert.ok(both.stdout.includes('形のファイル'));
  const odd = run('想定外');
  assert.equal(odd.status, 2);
  assert.match(odd.stderr, /^理由: use\.js が思わぬ誤りで止まった\(x\)。\nユーザーが次にすること: .+\n$/); // 誤りの文が理由に入るかを見る
});
