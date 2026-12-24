#!/usr/bin/env node
// 目的: checked-json.js が、ない、読めない、JSON でない、形に合わない、の 4 つを別の理由で止め、書いた中身を読み直して違いを見つけ、中身が同じファイルを書かず、想定していない誤りを 2 行の表示と終了コード 2 にすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の checked-json.js と、references/元のファイルの一覧.schema.jsonと、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { Trouble, readChecked, writeBytes, writeChecked } from '../checked-json.js';

const part = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'checked-json.js');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'checked-json-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const at = (name) => path.join(base, name);
const SCHEMA = '元のファイルの一覧';
const caught = (fn) => { try { fn(); } catch (e) { assert.ok(e instanceof Trouble, String(e)); return e; } return assert.fail('止まらない'); };

test('ない、読めない、JSON でない、形に合わない、を別の理由で止める', { skip: AJV_SKIP }, () => {
  const next = 'step 3-2 から、もう一度返事をする。';
  const none = caught(() => readChecked(at('ない.json'), SCHEMA, { next }));
  // 理由が、ファイルがないことだけを述べることを見る
  assert.match(none.reason, /ない\.json がない。$/);
  assert.equal(none.next, next);
  fs.mkdirSync(at('フォルダ.json'));
  // 理由が、読めない原因の番号を持つことを見る
  assert.match(caught(() => readChecked(at('フォルダ.json'), SCHEMA)).reason, /を読めない\(EISDIR\)/);
  fs.writeFileSync(at('壊れ.json'), '{');
  // 理由が、JSON の書き方の誤りを述べることを見る
  assert.match(caught(() => readChecked(at('壊れ.json'), SCHEMA)).reason, /を JSON として読めない/);
  fs.writeFileSync(at('外れ.json'), '[{"path":"/a"}]');
  const bad = caught(() => readChecked(at('外れ.json'), SCHEMA, { code: 1 }));
  assert.equal(bad.code, 1);
  assert.deepEqual(bad.lines, ['/0/backup: 必須の欄がない。直し方: 欄を足す']);
  // 理由が、合わない形のファイルの名前を持つことを見る
  assert.match(bad.reason, /形のファイル 元のファイルの一覧\.schema\.json に合わない/);
});

test('書いた中身を返し、形に合わない値は、書いた直後に止める', { skip: AJV_SKIP }, () => {
  const value = [{ path: '/a', backup: '/b' }];
  assert.equal(writeChecked(at('書く.json'), value, SCHEMA), true);
  assert.deepEqual(readChecked(at('書く.json'), SCHEMA), value);
  assert.throws(() => writeChecked(at('書く.json'), [], SCHEMA), Trouble);
});

test('中身が同じファイルを書かず、書いた中身が違うときと書けないときは、パスを持つ理由で止まる', () => {
  const file = at('画面.css');
  assert.equal(writeBytes(file, '.a {}\r\n'), true);
  const old = new Date(2020, 0, 1);
  fs.utimesSync(file, old, old);
  assert.equal(writeBytes(file, '.a {}\r\n'), false);
  assert.equal(fs.statSync(file).mtimeMs, old.getTime());
  // 途中までしか書けないファイル
  const half = { ...fs, readFileSync: fs.readFileSync, writeFileSync: (f, b) => fs.writeFileSync(f, b.subarray(0, 2)) };
  const cut = caught(() => writeBytes(file, '.b {}\n', half));
  assert.ok(cut.reason.includes(file) && cut.reason.includes('書くはずだった中身と違う'), cut.reason);
  // 理由が、書けない原因の番号を持つことを見る
  assert.match(caught(() => writeBytes(at('ないフォルダ/a.css'), 'x')).reason, /を書けない\(ENOENT\)/);
});

test('想定していない誤りは、2 行の表示と終了コード 2 で終わり、Trouble は、その終了コードで終わる', () => {
  const run = (code) => spawnSync(process.execPath, ['-e', `const C = require(${JSON.stringify(part)}); C.onUnexpected('例.mjs'); ${code}`], { encoding: 'utf8' });
  const r = run('null.x');
  assert.equal(r.status, 2);
  // 標準エラーが、誤りの場所と 2 行だけであることを見る
  assert.match(r.stderr, /^誤りの場所: at .+\n理由: 例\.mjs が、想定していない誤りで止まった\(.+\)。\nユーザーが次にすること: .+\n$/);
  const t = run("Promise.reject(new C.Trouble(1, '例の理由。', '例の次。', ['外れの行']))");
  assert.equal(t.status, 1);
  assert.equal(t.stderr, '外れの行\n理由: 例の理由。\nユーザーが次にすること: 例の次。\n');
});
