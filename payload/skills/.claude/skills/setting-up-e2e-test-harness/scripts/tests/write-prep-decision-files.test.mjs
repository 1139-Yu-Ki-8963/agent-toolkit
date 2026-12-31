#!/usr/bin/env node
// 目的: 決まり/write-prep-decision-files.sql が、決定の中身のファイルと lib/data.ts を書き、前からあり中身が違うファイルで終了コード 4、前の版の印の lib/data.ts で 6 を返し、--yes と --migration の動きと、プロジェクトが持つ lib/data.ts を残すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/write-prep-decision-files.sql、決まり/lib-data.sql、shared/書き出す.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const OLD_MARKS = ['// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──', '// ── 汎用の DB の操作、ここまで ──'];
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-prep-decision-files-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 決定、e2e のフォルダ、DB の種類、書いたファイルの一覧の順の引数と、--yes と --migration を、決まりの名前つきの引数にする
const run = (...a) => {
  const [f, e2e, kind, list, ...opt] = a;
  const args = a.length === 0 ? [] : [`決定=${f}`, `フォルダ:=${e2e}`, `種類:=${kind}`, `控え:=${list}`];
  for (let i = 0; i < opt.length; i++) args.push(opt[i] === '--yes' ? 'yes:=1' : `移し方=${opt[++i]}`);
  return spawnSync(process.execPath, [script, '決まり/write-prep-decision-files.sql', ...args], { encoding: 'utf8' });
};
let k = 0;
const setup = (contents) => {
  const base = path.join(tmp, `c${k++}`); const e2e = path.join(base, 'e2e'); fs.mkdirSync(path.join(e2e, 'lib'), { recursive: true });
  const file = path.join(base, '決定.json'); fs.writeFileSync(file, JSON.stringify({ '決めたファイル': Object.keys(contents), '中身': contents }));
  return { e2e, file, list: path.join(base, 'list.json') };
};

test('ないファイルを書き、lib/data.ts を作り直し、2 回目は同じなので書かない', { skip: AJV_SKIP }, () => {
  const s = setup({ 'e2e.config.ts': 'export default 1;\n' });
  let r = run(s.file, s.e2e, 'sqlite', s.list);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).written, ['e2e.config.ts', 'lib/data.ts']);
  r = run(s.file, s.e2e, 'sqlite', s.list);
  assert.equal(r.status, 0); assert.deepEqual(JSON.parse(r.stdout).written, []);
});

test('前からあり中身が違うファイルは 4 で書かず、--yes で書く。project の lib/data.ts は中身のとおりに書く', () => {
  const s = setup({ 'lib/users.mjs': 'export const users = [];\n', 'lib/data.ts': '// プロジェクトの data\n' });
  fs.writeFileSync(path.join(s.e2e, 'lib/users.mjs'), '// 前\n');
  let r = run(s.file, s.e2e, 'project', s.list);
  // 上書きの対象の lib/users.mjs が出ることを確かめるため
  assert.equal(r.status, 4); assert.match(r.stdout, /^上書き: lib\/users.mjs$/m);
  r = run(s.file, s.e2e, 'project', s.list, '--yes');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(s.e2e, 'lib/data.ts'), 'utf8'), '// プロジェクトの data\n');
});

test('前の版の印の lib/data.ts は、どのファイルも書かずに 6。移し方を渡すと、聞いてから移して作り直す。プロジェクトが持つ lib/data.ts は残す', { skip: AJV_SKIP }, () => {
  let s = setup({ 'e2e.config.ts': 'x\n' });
  const old = `export function createOrder() {}\r\n${OLD_MARKS[0]}\r\nb\r\n${OLD_MARKS[1]}\r\n`;
  const data = path.join(s.e2e, 'lib/data.ts');
  fs.writeFileSync(data, old);
  let r = run(s.file, s.e2e, 'sqlite', s.list, '--yes');
  // 前の版の印を持つ lib/data.ts が出ることを確かめるため
  assert.equal(r.status, 6, r.stderr); assert.match(r.stdout, /前の版の印: lib\/data.ts/);
  assert.equal(fs.existsSync(path.join(s.e2e, 'e2e.config.ts')), false, 'ほかのファイルも書かない');
  const move = path.join(path.dirname(s.file), '移し方.json');
  const app = 'export function createOrder() {}\n';
  fs.writeFileSync(move, JSON.stringify({ 移す関数: ['createOrder'], 中身: { 'lib/services/app-data.ts': app } }));
  r = run(s.file, s.e2e, 'sqlite', s.list, '--migration', move);
  // 作り直す lib/data.ts を、書く前に聞くことを確かめるため
  assert.equal(r.status, 4, r.stderr); assert.match(r.stdout, /^上書き: lib\/data.ts$/m);
  assert.equal(fs.readFileSync(data, 'utf8'), old);
  r = run(s.file, s.e2e, 'sqlite', s.list, '--yes', '--migration', move);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(s.e2e, 'lib/services/app-data.ts'), 'utf8'), app);
  assert.equal(fs.readFileSync(data, 'utf8').includes(OLD_MARKS[0]), false);
  r = run(s.file, s.e2e, 'sqlite', s.list, '--migration', move);
  assert.equal(r.status, 0, r.stderr); assert.deepEqual(JSON.parse(r.stdout).written, [], '2 回目は書かない');
  s = setup({ 'e2e.config.ts': 'x\n' });
  fs.writeFileSync(path.join(s.e2e, 'lib/data.ts'), '// 雛形: lib/data.ts(write-db-crud.mjs) 2.0.0\n// プロジェクトが持つ。スキルは上書きしない\n');
  r = run(s.file, s.e2e, 'postgres', s.list);
  assert.equal(r.status, 0, r.stderr);
  // lib/data.ts が、プロジェクトが持つ中身のままであることを確かめるため
  assert.match(fs.readFileSync(path.join(s.e2e, 'lib/data.ts'), 'utf8'), /プロジェクトが持つ/);
});

test('決定の JSON を読めないときと引数の誤りは 2', () => {
  const r = run(path.join(tmp, 'ない.json'), tmp, 'sqlite', path.join(tmp, 'l.json'));
  // 「ユーザーが次にすること: 」の行が出ることを確かめるため
  assert.equal(r.status, 2); assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run().status, 2);
});

test('前の版の移し方のファイルを書けないときは、lib/data.ts を作り直さない', { skip: AJV_SKIP }, () => {
  const s = setup({ 'e2e.config.ts': 'x\n' });
  const old = `export function createOrder() {}\n${OLD_MARKS[0]}\n${OLD_MARKS[1]}\n`;
  const data = path.join(s.e2e, 'lib/data.ts');
  fs.writeFileSync(data, old);
  const move = path.join(path.dirname(s.file), '移し方.json');
  fs.writeFileSync(move, JSON.stringify({ 中身: { 'lib/services/app-data.ts': 'export function createOrder() {}\n' } }));
  // 移す先のフォルダの名前をファイルにして、書けないようにする
  fs.writeFileSync(path.join(s.e2e, 'lib/services'), '');
  const r = run(s.file, s.e2e, 'sqlite', s.list, '--yes', '--migration', move);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.equal(fs.readFileSync(data, 'utf8'), old);
});
