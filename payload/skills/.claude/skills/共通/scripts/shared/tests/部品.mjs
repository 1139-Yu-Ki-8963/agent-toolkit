// 共有の部品のテストが使う補助。部品は scripts/shared/ の下の物を読む。共通/scripts/shared/ にない部品は、各スキルの写し(全部同じ中身)を読む
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SHARED = path.resolve(here, '..');
export const SKILLS = path.resolve(here, '../../../..');
export const runner = path.join(SHARED, '確かめる.mjs');
export const writer = path.join(SHARED, '書き出す.mjs');

// 部品を持つスキルの名前。写しの中身が同じでないと、1 本を調べても全部を調べたことにならないので、止める
// 共通/ にまとまった部品を、まとめる前に持っていたスキルのうち名前の順で先頭の物
const HELD = {
  'つながり.sql': 'automating-e2e-test-execution',
  'テストケース.sql': 'automating-e2e-test-execution',
  'シナリオ.sql': 'designing-black-box-test-cases',
  '下書き.sql': 'setting-up-e2e-test-data',
  '記録.sql': 'automating-e2e-test-execution',
  '写真の判定.sql': 'fixing-ui-against-design-md',
  '仕分け.sql': 'automating-e2e-test-execution',
  'テスト仕様書/画面.json': 'automating-e2e-test-execution',
  'テスト仕様書/画面.sql': 'automating-e2e-test-execution',
  'テスト仕様書/画面.html': 'automating-e2e-test-execution',
  'テスト仕様書/画面.css': 'automating-e2e-test-execution',
  'テスト仕様書/形だけ.sql': 'automating-e2e-test-execution',
  'テスト仕様書/種類の既定.md': 'automating-e2e-test-execution',
  'テスト仕様書/観点表の既定.md': 'automating-e2e-test-execution',
  '引用.sql': 'fixing-ui-against-design-md'
};
export function skillOf(name) {
  const skills = fs.readdirSync(SKILLS).sort().filter((s) => s.normalize('NFC') !== '共通' && fs.existsSync(path.join(SKILLS, s, 'scripts', 'shared', name)));
  if (!skills.length && HELD[name] && fs.existsSync(path.join(SHARED, name))) return HELD[name];
  assert.ok(skills.length, `部品 ${name} がない`);
  const first = fs.readFileSync(path.join(SKILLS, skills[0], 'scripts', 'shared', name));
  for (const s of skills) assert.ok(fs.readFileSync(path.join(SKILLS, s, 'scripts', 'shared', name)).equals(first), `${s} の ${name} の中身が違う`);
  return skills[0];
}
export function part(name) {
  const own = path.join(SHARED, name);
  return fs.existsSync(own) ? own : path.join(SKILLS, skillOf(name), 'scripts', 'shared', name);
}
export function tmp(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shared-part-')));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
export function put(dir, name, body) {
  const p = path.join(dir, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof body === 'string' ? body : JSON.stringify(body));
  return p;
}
export const node = (args, opts = {}) => spawnSync(process.execPath, args, { encoding: 'utf8', ...opts });
