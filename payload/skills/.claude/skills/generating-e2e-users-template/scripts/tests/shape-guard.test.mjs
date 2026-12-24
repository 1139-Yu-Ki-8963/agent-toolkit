#!/usr/bin/env node
// 目的: shape-guard.mjs が、形に合う値を書いて同じ値を読み戻すか、形に合わない値を書いたときと、書けないフォルダに書くときと、形に合わないファイルとないファイルを読むときに、理由と次にすることを持つ ShapeError を投げるかを、一時フォルダで受け渡す 4 つの形のファイルで確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/shape-guard.mjs と、スキルの references/ の形のファイルと、load-ajv.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { ShapeError, readShaped, writeShaped } from '../shape-guard.mjs';

const at = { path: 'docs/a.md', line: 5 };
// 形の名前ごとの、合う値と、必ず要る欄を 1 つ除くための欄の名前
const VALUES = {
  書く先: [{ repo: '/work/app', usersEnv: '/work/app/e2e/secrets/users.env', e2eExists: false, usersEnvExists: false, inGit: false, excludeFile: null, excludeLine: 'e2e/secrets/', ignored: false }, 'usersEnv'],
  読むファイルの一覧: [{ files: ['docs/a.md'], notSelected: [{ path: 'b.sql', bytes: 1, score: 0, reason: '点数が 3 より小さい' }] }, 'files'],
  利用者の一覧: [{ declared: { ...at, quote: 'この表だけ' }, users: [{ name: 'A', id: 'a', role: '店長', evidence: at, password: null }], outside: [{ id: 'b', evidence: at }] }, 'users'],
  書いた結果: [{ usersEnv: '/work/app/e2e/secrets/users.env', written: true, passwordLines: [{ name: 'A', line: 5 }], inGit: true, excludeFile: '/work/app/.git/info/exclude', excludeAdded: true }, 'written'],
};
const isShapeError = (e) => e instanceof ShapeError && e.reason !== '' && e.next !== '';

test('形に合う値を書いて読み戻し、外れる値とないファイルで止まる', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shape-guard-test-'));
  try {
    assert.throws(() => writeShaped(path.join(tmp, 'ない', '書く先.json'), VALUES.書く先[0]), (e) => isShapeError(e) && e.reason.includes('を書けない(ENOENT)'), '書けないときは、理由と次にすることを持って止まる');
    for (const [name, [value, field]] of Object.entries(VALUES)) {
      const file = path.join(tmp, `${name}.json`);
      assert.throws(() => readShaped(file), isShapeError, `${name}: ファイルがないときは止まる`);
      writeShaped(file, value);
      assert.deepEqual(readShaped(file), value, `${name}: 書いた値を読み戻す`);
      const { [field]: removed, ...lacking } = value;
      assert.throws(() => writeShaped(file, lacking), (e) => isShapeError(e) && e.reason.includes(`/${field}: 必須の欄がない`), `${name}: 必ず要る欄 ${field}(${typeof removed})がない値を書くと止まる`);
      assert.throws(() => readShaped(file), isShapeError, `${name}: 形に合わないファイルを読むと止まる`);
      assert.throws(() => writeShaped(file, { ...value, 余分: 1 }), isShapeError, `${name}: 形にない欄を持つ値を書くと止まる`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
