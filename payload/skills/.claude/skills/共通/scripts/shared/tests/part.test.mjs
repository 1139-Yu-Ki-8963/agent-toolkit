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
    const p = path.join(d, 'scripts', '決まり/run-checks.sql');
    assert.equal(スキル.part(p), path.join(共通, 'scripts', '決まり/run-checks.sql'));
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, '');
    assert.equal(スキル.part(p), p);
    const outside = path.join(d, 'work', 'assets', 'x.json');
    assert.equal(スキル.part(outside), outside);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('「-- 先に:」「-- 続けて:」の道は、スキルの側にも、共通の側にも届く', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inc-'));
  try {
    fs.writeFileSync(path.join(d, 'SKILL.md'), '');
    const dir = path.join(d, 'scripts');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'a.sql'), '-- 先に: 決まり/run-checks.sql\nSELECT 1;');
    assert.ok(!fs.existsSync(path.join(dir, '決まり/run-checks.sql')));
    assert.doesNotThrow(() => { try { judgeSync({ rules: path.join(dir, 'a.sql') }); } catch (e) { if (e.code === 'ENOENT') throw e; } });
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
