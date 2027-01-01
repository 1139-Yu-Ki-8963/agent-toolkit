import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { test } from 'node:test'; import { fileURLToPath } from 'node:url';
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-agenda.mjs');
const run = (body) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'a-')); process.on('exit', () => fs.rmSync(d, { recursive: true, force: true })); fs.writeFileSync(path.join(d, 'x.json'), body); const r = spawnSync(process.execPath, [script, 'x.json'], { cwd: d, encoding: 'utf8' }); return { code: r.status, out: r.status === 0 ? fs.readFileSync(path.join(d, '議題の案.md'), 'utf8') : '' }; };
test('追加の議題を書く', () => { assert.match(run('{"title":"予算"}').out, /- 予算/); });
test('読めない入力は 1', () => { assert.equal(run('x').code, 1); });
