#!/usr/bin/env node
// このスキルのテストで使うスクリプト
// 目的: スキルのテストの表(名前が .表.json で終わる JSON)をすべて見つけ、行ごとにスクリプトを流して、終了コード、出る字、出ない字、書いたファイルを確かめる
// 引数: [スキルかテストのフォルダ]...。なしは、このファイルがあるフォルダ。フォルダの下の *.表.json をすべて流す
// 読むもの: 表の JSON と、表が指すスクリプトと見本のファイル。表の書き方は share5/表の書き方.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある。表が 1 つもないときは 1
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const roots = process.argv.slice(2);
if (!roots.length) roots.push(path.dirname(fileURLToPath(import.meta.url)));
const find = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory()) return e.name === 'node_modules' || e.name.startsWith('.') ? [] : find(p);
  return e.name.endsWith('.表.json') ? [p] : [];
});
const tables = roots.flatMap((r) => find(path.resolve(r))).sort();
if (!tables.length) test('表が 1 つ以上ある', () => assert.fail('*.表.json がない: ' + roots.join(' ')));

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'table-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const at = (obj, pointer) => { const keys = pointer.split('/'); const last = keys.pop(); return [keys.reduce((o, k) => o[k], obj), last]; };
const text = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
let n = 0;

for (const file of tables) {
  const dir = path.dirname(file);
  const table = JSON.parse(fs.readFileSync(file, 'utf8'));
  const sample = (name) => { const v = table.見本[name]; return typeof v === 'string' ? JSON.parse(fs.readFileSync(path.join(dir, v), 'utf8')) : structuredClone(v); };
  for (const row of table.場合) {
    for (const each of row.各 ?? [null]) {
      const c = each === null ? row : JSON.parse(JSON.stringify(row).replaceAll('$各', each));
      test(`${path.basename(file, '.表.json')}: ${c.名}${each === null ? '' : `(${each})`}`, () => {
        const work = path.join(tmp, String(n++));
        fs.mkdirSync(work);
        const input = c.見本 === undefined ? {} : sample(c.見本);
        if (c.消す !== undefined) for (const p of [c.消す].flat()) { const [o, k] = at(input, p); delete o[k]; }
        for (const [p, v] of c.置く ?? []) { const [o, k] = at(input, p); o[k] = v; }
        const main = path.join(work, '入力.json');
        fs.writeFileSync(main, c.字 ?? JSON.stringify(c.値 !== undefined ? c.値 : input));
        const fill = (s) => s.replaceAll('<入力>', main).replaceAll('<一時>', work).replaceAll('<種類>', c.見本).replaceAll('<テスト>', dir).replaceAll('<スクリプト>', path.join(dir, '..'));
        for (const [p, v] of Object.entries({ ...table.ファイル, ...c.ファイル })) {
          if (v === null) continue;
          fs.mkdirSync(path.dirname(path.join(work, p)), { recursive: true });
          fs.writeFileSync(path.join(work, p), fill(text(v)));
        }
        const env = { ...process.env };
        delete env.NODE_TEST_CONTEXT;
        for (const [k, v] of Object.entries({ ...table.環境, ...c.環境 })) env[k] = fill(v);
        const r = spawnSync(process.execPath, [path.join(dir, '..', c.スクリプト ?? table.スクリプト), ...(c.引数 ?? table.引数 ?? []).map(fill)], {
          encoding: 'utf8', cwd: work, env, input: c.標準入力 === undefined ? '' : fill(text(c.標準入力)),
        });
        const out = r.stdout + r.stderr;
        const has = (body, yes, no, where) => {
          for (const s of yes ?? []) assert.ok(body.includes(fill(s)), `${where}に、出るはずの字がない: ${s}\n${body}`);
          for (const s of no ?? []) assert.ok(!body.includes(fill(s)), `${where}に、出ないはずの字がある: ${s}\n${body}`);
        };
        assert.equal(r.status, c.終了 ?? 0, out);
        has(out, c.出る, c.出ない, '出力');
        if (c.標準出力 !== undefined) assert.equal(r.stdout, fill(c.標準出力));
        for (const [p, want] of Object.entries(c.書く ?? {})) {
          const q = path.join(work, p);
          if (want === null) assert.ok(!fs.existsSync(q), `書かないはずのファイルがある: ${p}`);
          else has(fs.readFileSync(q, 'utf8'), want.出る, want.出ない, p);
        }
      });
    }
  }
}
