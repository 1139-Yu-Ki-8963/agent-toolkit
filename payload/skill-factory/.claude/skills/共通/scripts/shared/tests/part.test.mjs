// 目的: 共通/ にまとめた物の読み口(スキル.part と、決まりの「-- 先に:」「-- 続けて:」)を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import スキル from '../../スキル.js';
import { judgeSync } from '../確かめる.mjs';

const 共通 = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('スキルの道は、元の場所の物を先にし、ないときだけ共通の同じ相対の道にする。スキルの外の道は替えない', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'part-'));
  try {
    fs.writeFileSync(path.join(d, 'SKILL.md'), '');
    const p = path.join(d, 'scripts', '決まり/まとめ.sql/run-checks.sql');
    assert.equal(スキル.part(p), path.join(共通, 'scripts', '決まり/まとめ.sql/run-checks.sql'));
    const own = path.join(d, 'scripts', '決まり', 'まとめ.sql');
    fs.mkdirSync(path.dirname(own), { recursive: true });
    fs.writeFileSync(own, '-- ■ ほかの決まり.sql\nSELECT 1;\n');
    assert.equal(スキル.part(p), path.join(共通, 'scripts', '決まり/まとめ.sql/run-checks.sql'), 'スキルのまとめにない名前は、共通のまとめから引く');
    fs.writeFileSync(own, '-- ■ ほかの決まり.sql\nSELECT 1;\n-- ■ run-checks.sql\nSELECT 2;\n');
    assert.equal(スキル.part(p), p);
    const outside = path.join(d, 'work', 'assets', 'x.json');
    assert.equal(スキル.part(outside), outside);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('まとめた決まりは、その決まりの行だけを読む。隣の決まりの宣言は入らない。ない名前は、読めない誤りになる', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cut-'));
  try {
    const file = path.join(d, 'まとめ.sql');
    fs.writeFileSync(file, '-- 前書き\n-- ■ 消す.sql\n-- 消してよい: {"フォルダ":"{置き場}","名前":".*"}\nSELECT 1;\n-- ■ 消さない.sql\nSELECT 2;\n');
    assert.equal(スキル.readSql(path.join(file, '消さない.sql')), 'SELECT 2;\n');
    assert.equal(スキル.readSql(path.join(file, '消す.sql')), '-- 消してよい: {"フォルダ":"{置き場}","名前":".*"}\nSELECT 1;\n');
    assert.throws(() => スキル.readSql(path.join(file, 'ない.sql')), { code: 'ENOENT' });
    assert.equal(スキル.sqlFolder(path.join(file, '消す.sql')), d);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('「-- 先に:」「-- 続けて:」の道は、スキルの側にも、共通の側にも届く', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inc-'));
  try {
    fs.writeFileSync(path.join(d, 'SKILL.md'), '');
    const dir = path.join(d, 'scripts');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'a.sql'), '-- 先に: 決まり/まとめ.sql/run-checks.sql\nSELECT 1;');
    assert.ok(!fs.existsSync(path.join(dir, '決まり/まとめ.sql/run-checks.sql')));
    assert.doesNotThrow(() => { try { judgeSync({ rules: path.join(dir, 'a.sql') }); } catch (e) { if (e.code === 'ENOENT') throw e; } });
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
