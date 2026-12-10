#!/usr/bin/env node
// 目的: write-prep-decision-files.mjs が、決定の中身のファイルと lib/data.ts を書き、前からあり中身が違うファイルで終了コード 3、前の版の印の lib/data.ts で 4 を返し、--yes と --after-migration の動きと、プロジェクトが持つ lib/data.ts を残すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-prep-decision-files.mjs と write-db-crud.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-prep-decision-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-prep-decision-files-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
let k = 0;
const setup = (contents) => {
  const base = path.join(tmp, `c${k++}`); const e2e = path.join(base, 'e2e'); fs.mkdirSync(path.join(e2e, 'lib'), { recursive: true });
  const file = path.join(base, '決定.json'); fs.writeFileSync(file, JSON.stringify({ '決めたファイル': Object.keys(contents), '中身': contents }));
  return { e2e, file, list: path.join(base, 'list.json') };
};

test('ないファイルを書き、lib/data.ts を作り直し、2 回目は同じなので書かない', () => {
  const s = setup({ 'e2e.config.ts': 'export default 1;\n' });
  let r = run(s.file, s.e2e, 'sqlite', s.list);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).written, ['e2e.config.ts', 'lib/data.ts']);
  r = run(s.file, s.e2e, 'sqlite', s.list);
  assert.equal(r.status, 0); assert.deepEqual(JSON.parse(r.stdout).written, []);
});

test('前からあり中身が違うファイルは 3 で書かず、--yes で書く。project の lib/data.ts は中身のとおりに書く', () => {
  const s = setup({ 'lib/users.mjs': 'export const users = [];\n', 'lib/data.ts': '// プロジェクトの data\n' });
  fs.writeFileSync(path.join(s.e2e, 'lib/users.mjs'), '// 前\n');
  let r = run(s.file, s.e2e, 'project', s.list);
  assert.equal(r.status, 3); assert.match(r.stdout, /^上書き: lib\/users.mjs$/m);
  r = run(s.file, s.e2e, 'project', s.list, '--yes');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(s.e2e, 'lib/data.ts'), 'utf8'), '// プロジェクトの data\n');
});

test('前の版の印の lib/data.ts は 4 で、--after-migration のあとは中止の 2。プロジェクトが持つ lib/data.ts は残す', () => {
  let s = setup({ 'e2e.config.ts': 'x\n' });
  fs.writeFileSync(path.join(s.e2e, 'lib/data.ts'), 'a\n// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──\nb\n// ── 汎用の DB の操作、ここまで ──\n');
  let r = run(s.file, s.e2e, 'sqlite', s.list, '--yes');
  assert.equal(r.status, 4, r.stderr); assert.match(r.stdout, /前の版の印: lib\/data.ts/);
  assert.ok(fs.existsSync(path.join(s.e2e, 'e2e.config.ts')), 'ほかのファイルは書く');
  r = run(s.file, s.e2e, 'sqlite', s.list, '--yes', '--after-migration');
  assert.equal(r.status, 2); assert.match(r.stderr, /^理由: .*汎用の DB の操作を書けない/m);
  s = setup({ 'e2e.config.ts': 'x\n' });
  fs.writeFileSync(path.join(s.e2e, 'lib/data.ts'), '// 雛形: lib/data.ts(write-db-crud.mjs) 2.0.0\n// プロジェクトが持つ。スキルは上書きしない\n');
  r = run(s.file, s.e2e, 'postgres', s.list);
  assert.equal(r.status, 0, r.stderr);
  assert.match(fs.readFileSync(path.join(s.e2e, 'lib/data.ts'), 'utf8'), /プロジェクトが持つ/);
});

test('決定の JSON を読めないときと引数の誤りは 2', () => {
  const r = run(path.join(tmp, 'ない.json'), tmp, 'sqlite', path.join(tmp, 'l.json'));
  assert.equal(r.status, 2); assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run().status, 2);
});
